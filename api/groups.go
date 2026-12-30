package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
)

const maxMembers = 3

type group struct {
	id, name, inviteCode string
	isPublic             bool
	adminID              string
}

// Read these columns with scanGroup.
const groupColumns = `g.id, g.name, g.invite_code, g.is_public, g.admin_id`

func (s *server) scanGroup(row scanner, g *group, extra ...any) error {
	var name, code []byte
	if err := row.Scan(append([]any{&g.id, &name, &code, &g.isPublic, &g.adminID}, extra...)...); err != nil {
		return err
	}
	if err := s.vault.openJSON("group name "+g.id, name, &g.name); err != nil {
		return err
	}
	return s.vault.openJSON("invite code "+g.id, code, &g.inviteCode)
}

type memberJSON struct {
	person
	Joined  string  `json:"joined"`
	IsAdmin bool    `json:"isAdmin"`
	Entries []entry `json:"entries"`
}

type groupJSON struct {
	ID         string       `json:"id"`
	Name       string       `json:"name"`
	InviteCode string       `json:"inviteCode"`
	IsPublic   bool         `json:"isPublic"`
	IsAdmin    bool         `json:"isAdmin"`
	Members    []memberJSON `json:"members"`
}

// publicMemberJSON is all that people outside a group may see.
type publicMemberJSON struct {
	ID    string  `json:"id"`
	Name  string  `json:"name"`
	Tower string  `json:"tower"`
	Color string  `json:"color"`
	Total float64 `json:"total"`
}

// publicGroupJSON has no invite code, since a code skips the admin's approval.
type publicGroupJSON struct {
	ID        string             `json:"id"`
	Name      string             `json:"name"`
	IsMine    bool               `json:"isMine"`
	IsFull    bool               `json:"isFull"`
	Requested bool               `json:"requested"`
	Members   []publicMemberJSON `json:"members"`
}

// findGroup returns nil when there is no match.
func (s *server) findGroup(ctx context.Context, q queryer, where string, args ...any) (*group, error) {
	var g group
	err := s.scanGroup(q.QueryRowContext(ctx, `SELECT `+groupColumns+` FROM groups g `+where, args...), &g)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &g, nil
}

func (s *server) groupOf(ctx context.Context, q queryer, userID string) (*group, error) {
	return s.findGroup(ctx, q, `JOIN members m ON m.group_id = g.id WHERE m.user_id = ?`, userID)
}

func (s *server) adminGroup(ctx context.Context, q queryer, userID string) (*group, error) {
	g, err := s.groupOf(ctx, q, userID)
	if err != nil {
		return nil, err
	}
	if g == nil {
		return nil, fail(http.StatusNotFound, "You are not in a group.")
	}
	if g.adminID != userID {
		return nil, fail(http.StatusForbidden, "Only the group admin can do that.")
	}
	return g, nil
}

func (s *server) notify(ctx context.Context, q queryer, userID, text string) error {
	id := rand.Text()
	_, err := exec(ctx, q, `INSERT INTO notices (id, user_id, text, created_at) VALUES (?, ?, ?, ?)`, id, userID, s.vault.sealJSON("notice "+id, text), now())
	return err
}

func newInviteCode() string {
	// No 0, O, 1 or I, which are easy to mix up. 32 letters, so % is not biased.
	const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 10)
	rand.Read(b)
	for i := range b {
		b[i] = letters[int(b[i])%len(letters)]
	}
	return "RACE-" + string(b[:5]) + "-" + string(b[5:])
}

// leave takes someone out of their group. It passes on the admin role, and deletes a group left empty.
func (s *server) leave(ctx context.Context, tx *sql.Tx, userID string) error {
	g, err := s.groupOf(ctx, tx, userID)
	if err != nil || g == nil {
		return err
	}
	if _, err := exec(ctx, tx, `DELETE FROM members WHERE user_id = ?`, userID); err != nil {
		return err
	}
	var next string
	err = tx.QueryRowContext(ctx, `SELECT user_id FROM members WHERE group_id = ? ORDER BY joined_at, rowid LIMIT 1`, g.id).Scan(&next)
	if errors.Is(err, sql.ErrNoRows) {
		_, err = exec(ctx, tx, `DELETE FROM groups WHERE id = ?`, g.id)
		return err
	}
	if err != nil || g.adminID != userID {
		return err
	}
	if _, err := exec(ctx, tx, `UPDATE groups SET admin_id = ? WHERE id = ?`, next, g.id); err != nil {
		return err
	}
	return s.notify(ctx, tx, next, "You are now the admin of "+g.name+".")
}

// join moves someone into a group and deals them a tower nobody else there has.
func (s *server) join(ctx context.Context, tx *sql.Tx, userID string, g *group) error {
	taken, err := list(ctx, tx, func(r *sql.Rows, tower *string) error { return r.Scan(tower) },
		`SELECT u.tower FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?`, g.id)
	if err != nil {
		return err
	}
	if len(taken) >= maxMembers {
		return fail(http.StatusConflict, "%s is full.", g.name)
	}
	if err := s.leave(ctx, tx, userID); err != nil {
		return err
	}
	if _, err := exec(ctx, tx, `INSERT INTO members (user_id, group_id, joined_at) VALUES (?, ?, ?)`, userID, g.id, now()); err != nil {
		return err
	}
	if _, err := exec(ctx, tx, `UPDATE users SET tower = ? WHERE id = ?`, randomTower(taken), userID); err != nil {
		return err
	}
	// Requests to other groups no longer apply.
	_, err = exec(ctx, tx, `DELETE FROM join_requests WHERE user_id = ?`, userID)
	return err
}

// membersOf lists members with their approved entries.
func (s *server) membersOf(ctx context.Context, q queryer, g *group) ([]memberJSON, error) {
	members, err := list(ctx, q, func(r *sql.Rows, m *memberJSON) error {
		_, err := s.scanPerson(r, &m.person, &m.Joined)
		m.Joined, m.IsAdmin, m.Entries = m.Joined[:min(10, len(m.Joined))], m.ID == g.adminID, []entry{}
		return err
	}, `SELECT `+personColumns+`, m.joined_at FROM members m JOIN users u ON u.id = m.user_id `+personJoin+`
		WHERE m.group_id = ? ORDER BY m.joined_at, m.rowid`, g.id)
	if err != nil {
		return nil, err
	}
	entries, err := s.entriesWhere(ctx, q, `JOIN members m ON m.user_id = e.user_id WHERE m.group_id = ? AND e.visibility = 'approved'`, g.id)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		for i := range members {
			if members[i].ID == e.userID {
				members[i].Entries = append(members[i].Entries, e)
			}
		}
	}
	return members, nil
}

// sendGroup answers with the person's group, or null when they have none.
func (s *server) sendGroup(w http.ResponseWriter, r *http.Request, status int, userID string) error {
	g, err := s.groupOf(r.Context(), s.db, userID)
	if err != nil {
		return err
	}
	if g == nil {
		return writeJSON(w, status, nil)
	}
	members, err := s.membersOf(r.Context(), s.db, g)
	if err != nil {
		return err
	}
	return writeJSON(w, status, groupJSON{g.id, g.name, g.inviteCode, g.isPublic, g.adminID == userID, members})
}

func (s *server) getGroup(w http.ResponseWriter, r *http.Request, me user) error {
	return s.sendGroup(w, r, http.StatusOK, me.ID)
}

func (s *server) addGroup(ctx context.Context, q queryer, g *group) error {
	_, err := exec(ctx, q, `INSERT INTO groups (id, name, invite_code, invite_index, is_public, admin_id) VALUES (?, ?, ?, ?, ?, ?)`,
		g.id, s.vault.sealJSON("group name "+g.id, g.name), s.vault.sealJSON("invite code "+g.id, g.inviteCode), s.vault.index("invite", g.inviteCode), g.isPublic, g.adminID)
	return err
}

func (s *server) createGroup(w http.ResponseWriter, r *http.Request, me user) error {
	var body struct {
		Name     string
		IsPublic bool
	}
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	name, err := cleanText("Name", body.Name, 60)
	if err != nil {
		return err
	}
	ctx := r.Context()
	err = s.inTx(ctx, func(tx *sql.Tx) error {
		current, err := s.groupOf(ctx, tx, me.ID)
		if err != nil {
			return err
		}
		if current != nil {
			return fail(http.StatusConflict, "Leave your group before you create another.")
		}
		g := &group{rand.Text(), name, newInviteCode(), body.IsPublic, me.ID}
		if err := s.addGroup(ctx, tx, g); err != nil {
			return err
		}
		return s.join(ctx, tx, me.ID, g)
	})
	if err != nil {
		return err
	}
	return s.sendGroup(w, r, http.StatusCreated, me.ID)
}

func (s *server) updateGroup(w http.ResponseWriter, r *http.Request, me user) error {
	var body struct {
		Name     *string
		IsPublic *bool
	}
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	g, err := s.adminGroup(r.Context(), s.db, me.ID)
	if err != nil {
		return err
	}
	var sealed []byte // Stays nil, and the name as it is, when none was sent.
	if body.Name != nil {
		name, err := cleanText("Name", *body.Name, 60)
		if err != nil {
			return err
		}
		sealed = s.vault.sealJSON("group name "+g.id, name)
	}
	if _, err := exec(r.Context(), s.db, `UPDATE groups SET name = coalesce(?, name), is_public = coalesce(?, is_public) WHERE id = ?`, sealed, body.IsPublic, g.id); err != nil {
		return err
	}
	return s.sendGroup(w, r, http.StatusOK, me.ID)
}

func (s *server) joinByCode(w http.ResponseWriter, r *http.Request, me user) error {
	var body struct{ Code string }
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	ctx := r.Context()
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		g, err := s.findGroup(ctx, tx, `WHERE g.invite_index = ?`, s.vault.index("invite", strings.ToUpper(strings.TrimSpace(body.Code))))
		if err != nil {
			return err
		}
		if g == nil {
			return fail(http.StatusNotFound, "No group found with that code. You can request to join a public group.")
		}
		current, err := s.groupOf(ctx, tx, me.ID)
		if err != nil {
			return err
		}
		if current != nil && current.id == g.id {
			return fail(http.StatusConflict, "You are already in this group.")
		}
		return s.join(ctx, tx, me.ID, g)
	})
	if err != nil {
		return err
	}
	return s.sendGroup(w, r, http.StatusOK, me.ID)
}

func (s *server) leaveGroup(w http.ResponseWriter, r *http.Request, me user) error {
	if err := s.inTx(r.Context(), func(tx *sql.Tx) error { return s.leave(r.Context(), tx, me.ID) }); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) removeMember(w http.ResponseWriter, r *http.Request, me user) error {
	ctx, id := r.Context(), r.PathValue("id")
	if id == me.ID {
		return fail(http.StatusBadRequest, "Leave the group instead of removing yourself.")
	}
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		g, err := s.adminGroup(ctx, tx, me.ID)
		if err != nil {
			return err
		}
		removed, err := exec(ctx, tx, `DELETE FROM members WHERE user_id = ? AND group_id = ?`, id, g.id)
		if err != nil {
			return err
		}
		if removed == 0 {
			return fail(http.StatusNotFound, "That person is not in your group.")
		}
		return s.notify(ctx, tx, id, "You were removed from "+g.name+".")
	})
	if err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) publicGroups(w http.ResponseWriter, r *http.Request, me user) error {
	type row struct {
		group
		requested bool
	}
	ctx := r.Context()
	rows, err := list(ctx, s.db, func(r *sql.Rows, x *row) error { return s.scanGroup(r, &x.group, &x.requested) },
		`SELECT `+groupColumns+`, EXISTS (SELECT 1 FROM join_requests WHERE group_id = g.id AND user_id = ?)
		FROM groups g WHERE g.is_public = 1 ORDER BY g.rowid DESC LIMIT 50`, me.ID)
	if err != nil {
		return err
	}
	// The same rolling 90 days as "Quarter" on the Board.
	today := time.Now()
	from, to := today.AddDate(0, 0, -89).Format(time.DateOnly), today.Format(time.DateOnly)
	groups := []publicGroupJSON{}
	for _, x := range rows {
		members, err := s.membersOf(ctx, s.db, &x.group)
		if err != nil {
			return err
		}
		g := publicGroupJSON{ID: x.id, Name: x.name, IsFull: len(members) >= maxMembers, Requested: x.requested}
		for _, m := range members {
			var cents int64
			for _, e := range m.Entries {
				if e.Date >= from && e.Date <= to {
					cents += e.cents()
				}
			}
			g.IsMine = g.IsMine || m.ID == me.ID
			g.Members = append(g.Members, publicMemberJSON{m.ID, m.Name, m.Tower, m.Color, float64(cents) / 100})
		}
		groups = append(groups, g)
	}
	slices.SortStableFunc(groups, func(a, b publicGroupJSON) int {
		if a.IsMine != b.IsMine {
			if a.IsMine {
				return -1
			}
			return 1
		}
		return strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return writeJSON(w, http.StatusOK, groups)
}

func (s *server) requestJoin(w http.ResponseWriter, r *http.Request, me user) error {
	ctx := r.Context()
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		g, err := s.findGroup(ctx, tx, `WHERE g.id = ? AND g.is_public = 1`, r.PathValue("id"))
		if err != nil {
			return err
		}
		if g == nil {
			return fail(http.StatusNotFound, "Group not found.")
		}
		current, err := s.groupOf(ctx, tx, me.ID)
		if err != nil {
			return err
		}
		if current != nil {
			return fail(http.StatusConflict, "Leave your group before you ask to join another.")
		}
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM members WHERE group_id = ?`, g.id).Scan(&count); err != nil {
			return err
		}
		if count >= maxMembers {
			return fail(http.StatusConflict, "%s is full.", g.name)
		}
		_, err = exec(ctx, tx, `INSERT INTO join_requests (id, user_id, group_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`, rand.Text(), me.ID, g.id, now())
		return err
	})
	if err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) cancelJoin(w http.ResponseWriter, r *http.Request, me user) error {
	if _, err := exec(r.Context(), s.db, `DELETE FROM join_requests WHERE user_id = ? AND group_id = ?`, me.ID, r.PathValue("id")); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) answerJoin(w http.ResponseWriter, r *http.Request, me user) error {
	accept, err := accepted(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	err = s.inTx(ctx, func(tx *sql.Tx) error {
		g, err := s.adminGroup(ctx, tx, me.ID)
		if err != nil {
			return err
		}
		var applicant string
		err = tx.QueryRowContext(ctx, `SELECT user_id FROM join_requests WHERE id = ? AND group_id = ?`, r.PathValue("id"), g.id).Scan(&applicant)
		if errors.Is(err, sql.ErrNoRows) {
			return fail(http.StatusNotFound, "That request is no longer waiting.")
		}
		if err != nil {
			return err
		}
		if accept {
			if err := s.join(ctx, tx, applicant, g); err != nil {
				return err
			}
			return s.notify(ctx, tx, applicant, "Your request was approved. You are now in "+g.name+".")
		}
		if _, err := exec(ctx, tx, `DELETE FROM join_requests WHERE id = ?`, r.PathValue("id")); err != nil {
			return err
		}
		return s.notify(ctx, tx, applicant, "Your request to join "+g.name+" was declined.")
	})
	if err != nil {
		return err
	}
	return noContent(w)
}
