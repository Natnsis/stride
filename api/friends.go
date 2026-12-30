package main

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"
)

func (s *server) listFriends(w http.ResponseWriter, r *http.Request, me user) error {
	friends, err := list(r.Context(), s.db, func(r *sql.Rows, p *person) error {
		_, err := s.scanPerson(r, p)
		return err
	}, `SELECT `+personColumns+` FROM friendships f
		JOIN users u ON u.id = CASE f.from_id WHEN ?1 THEN f.to_id ELSE f.from_id END `+personJoin+`
		WHERE ?1 IN (f.from_id, f.to_id) AND f.accepted = 1`, me.ID)
	if err != nil {
		return err
	}
	slices.SortFunc(friends, func(a, b person) int { return strings.Compare(a.Name, b.Name) })
	// Ids only: people who have not accepted yet share nothing more.
	requested, err := list(r.Context(), s.db, func(r *sql.Rows, id *string) error { return r.Scan(id) },
		`SELECT to_id FROM friendships WHERE from_id = ? AND accepted = 0`, me.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, map[string]any{"friends": friends, "requested": requested})
}

func (s *server) requestFriend(w http.ResponseWriter, r *http.Request, me user) error {
	ctx, other := r.Context(), r.PathValue("id")
	if other == me.ID {
		return fail(http.StatusBadRequest, "You cannot add yourself.")
	}
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		// Only people you can see in the app: your group, or a public one.
		var visible bool
		err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM members m JOIN groups g ON g.id = m.group_id
			WHERE m.user_id = ? AND (g.is_public = 1 OR g.id = (SELECT group_id FROM members WHERE user_id = ?)))`, other, me.ID).Scan(&visible)
		if err != nil {
			return err
		}
		if !visible {
			return fail(http.StatusNotFound, "Person not found.")
		}
		var from string
		var isAccepted bool
		err = tx.QueryRowContext(ctx, `SELECT from_id, accepted FROM friendships
			WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1)`, me.ID, other).Scan(&from, &isAccepted)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			_, err = exec(ctx, tx, `INSERT INTO friendships (id, from_id, to_id, created_at) VALUES (?, ?, ?, ?)`, rand.Text(), me.ID, other, now())
			return err
		case err != nil:
			return err
		case isAccepted:
			return fail(http.StatusConflict, "You are already friends.")
		case from == other:
			return fail(http.StatusConflict, "They already sent you a request. Accept it in your notifications.")
		}
		return nil // Already asked.
	})
	if err != nil {
		return err
	}
	return noContent(w)
}

// removeFriend ends a friendship, or takes back a request you sent.
func (s *server) removeFriend(w http.ResponseWriter, r *http.Request, me user) error {
	if _, err := exec(r.Context(), s.db, `DELETE FROM friendships
		WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1 AND accepted = 1)`, me.ID, r.PathValue("id")); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) answerFriend(w http.ResponseWriter, r *http.Request, me user) error {
	accept, err := accepted(r)
	if err != nil {
		return err
	}
	ctx, id := r.Context(), r.PathValue("id")
	err = s.inTx(ctx, func(tx *sql.Tx) error {
		var from string
		err := tx.QueryRowContext(ctx, `SELECT from_id FROM friendships WHERE id = ? AND to_id = ? AND accepted = 0`, id, me.ID).Scan(&from)
		if errors.Is(err, sql.ErrNoRows) {
			return fail(http.StatusNotFound, "That request is no longer waiting.")
		}
		if err != nil {
			return err
		}
		if !accept {
			_, err = exec(ctx, tx, `DELETE FROM friendships WHERE id = ?`, id)
			return err
		}
		if _, err := exec(ctx, tx, `UPDATE friendships SET accepted = 1 WHERE id = ?`, id); err != nil {
			return err
		}
		return s.notify(ctx, tx, from, me.Name+" accepted your friend request.")
	})
	if err != nil {
		return err
	}
	return noContent(w)
}

type requestJSON struct {
	ID        string `json:"id"`
	CreatedAt string `json:"createdAt"`
	Person    person `json:"person"`
}

type noticeJSON struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Read      bool   `json:"read"`
	CreatedAt string `json:"createdAt"`
}

// notifications is everything behind the bell.
func (s *server) notifications(w http.ResponseWriter, r *http.Request, me user) error {
	ctx := r.Context()
	scan := func(r *sql.Rows, x *requestJSON) error {
		_, err := s.scanPerson(r, &x.Person, &x.ID, &x.CreatedAt)
		return err
	}
	joins, err := list(ctx, s.db, scan, `SELECT `+personColumns+`, r.id, r.created_at FROM join_requests r
		JOIN groups g ON g.id = r.group_id JOIN users u ON u.id = r.user_id `+personJoin+`
		WHERE g.admin_id = ? ORDER BY r.created_at DESC`, me.ID)
	if err != nil {
		return err
	}
	friends, err := list(ctx, s.db, scan, `SELECT `+personColumns+`, r.id, r.created_at FROM friendships r
		JOIN users u ON u.id = r.from_id `+personJoin+`
		WHERE r.to_id = ? AND r.accepted = 0 ORDER BY r.created_at DESC`, me.ID)
	if err != nil {
		return err
	}
	notices, err := list(ctx, s.db, func(r *sql.Rows, n *noticeJSON) error {
		var text []byte
		if err := r.Scan(&n.ID, &text, &n.Read, &n.CreatedAt); err != nil {
			return err
		}
		return s.vault.openJSON("notice "+n.ID, text, &n.Text)
	},
		`SELECT id, text, read, created_at FROM notices WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50`, me.ID)
	if err != nil {
		return err
	}
	waiting := len(joins) + len(friends)
	for _, n := range notices {
		if !n.Read {
			waiting++
		}
	}
	return writeJSON(w, http.StatusOK, map[string]any{"waiting": waiting, "joinRequests": joins, "friendRequests": friends, "notices": notices})
}

func (s *server) markRead(w http.ResponseWriter, r *http.Request, me user) error {
	if _, err := exec(r.Context(), s.db, `UPDATE notices SET read = 1 WHERE user_id = ?`, me.ID); err != nil {
		return err
	}
	return noContent(w)
}
