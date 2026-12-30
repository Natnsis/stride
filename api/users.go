package main

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Keep both lists in step with src/types.ts and src/colors.ts in the frontend.
var (
	towers = []string{"eiffel", "bigben", "flatiron", "pagoda", "pisa", "skyscraper", "arc", "louvre"}
	colors = []string{"ink", "slate", "blue", "sky", "cyan", "teal", "mint", "emerald", "green", "lime", "olive", "gold", "amber", "orange", "coral", "red", "burgundy", "ruby", "rose", "orchid", "violet", "indigo", "lavender", "mocha"}
)

const maxAvatarBytes = 1 << 20

// person is what other people may see.
type person struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Avatar *string `json:"avatar"`
	Tower  string  `json:"tower"`
	Color  string  `json:"color"`
}

type user struct {
	person
	Phone *string `json:"phone"`
}

// profile is the encrypted part of a user.
type profile struct {
	Name  string
	Phone *string
}

// Use these two together with users AS u, and read the columns with scanPerson.
const (
	personColumns = `u.id, u.profile, coalesce(av.version, 0), u.tower, u.color`
	personJoin    = `LEFT JOIN avatars av ON av.user_id = u.id`
)

type scanner interface{ Scan(into ...any) error }

// scanPerson reads personColumns, followed by any extra columns.
func (s *server) scanPerson(row scanner, p *person, extra ...any) (secret profile, err error) {
	var sealed []byte
	var version int64
	if err := row.Scan(append([]any{&p.ID, &sealed, &version, &p.Tower, &p.Color}, extra...)...); err != nil {
		return secret, err
	}
	if err := s.vault.openJSON("user "+p.ID, sealed, &secret); err != nil {
		return secret, err
	}
	p.Name, p.Avatar = secret.Name, nil
	if version > 0 {
		// The version changes with the photo, so browsers can cache it.
		address := fmt.Sprintf("/api/users/%s/avatar?v=%d", p.ID, version)
		p.Avatar = &address
	}
	return secret, nil
}

// randomTower picks a tower that nobody in taken has.
func randomTower(taken []string) string {
	free := slices.DeleteFunc(slices.Clone(towers), func(t string) bool { return slices.Contains(taken, t) })
	return free[rand.IntN(len(free))]
}

func (s *server) getMe(w http.ResponseWriter, r *http.Request, me user) error {
	return writeJSON(w, http.StatusOK, me)
}

func (s *server) updateMe(w http.ResponseWriter, r *http.Request, me user) error {
	var body struct{ Name, Color *string }
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	if body.Name != nil {
		name, err := cleanText("Name", *body.Name, 60)
		if err != nil {
			return err
		}
		me.Name = name
	}
	if body.Color != nil {
		if !slices.Contains(colors, *body.Color) {
			return fail(http.StatusBadRequest, "That color does not exist.")
		}
		me.Color = *body.Color
	}
	ctx := r.Context()
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		var current person
		secret, err := s.scanPerson(tx.QueryRowContext(ctx, `SELECT `+personColumns+` FROM users u `+personJoin+` WHERE u.id = ?`, me.ID), &current)
		if err != nil {
			return err
		}
		if body.Name == nil {
			me.Name = current.Name
		}
		if body.Color == nil {
			me.Color = current.Color
		}
		secret.Name = me.Name
		_, err = exec(ctx, tx, `UPDATE users SET profile = ?, color = ? WHERE id = ?`, s.vault.sealJSON("user "+me.ID, secret), me.Color, me.ID)
		return err
	})
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, me)
}

// putAvatar takes the image itself as the body.
func (s *server) putAvatar(w http.ResponseWriter, r *http.Request, me user) error {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxAvatarBytes))
	if err != nil {
		return err
	}
	if !strings.HasPrefix(fileType("", data), "image/") {
		return fail(http.StatusUnsupportedMediaType, "Use a JPG, PNG, WebP or GIF photo.")
	}
	if _, err := exec(r.Context(), s.db, `INSERT OR REPLACE INTO avatars (user_id, data, version) VALUES (?, ?, ?)`, me.ID, s.vault.seal("avatar "+me.ID, data), time.Now().UnixMilli()); err != nil {
		return err
	}
	return s.refreshedMe(w, r)
}

// deleteAvatar goes back to initials.
func (s *server) deleteAvatar(w http.ResponseWriter, r *http.Request, me user) error {
	if _, err := exec(r.Context(), s.db, `DELETE FROM avatars WHERE user_id = ?`, me.ID); err != nil {
		return err
	}
	return s.refreshedMe(w, r)
}

func (s *server) refreshedMe(w http.ResponseWriter, r *http.Request) error {
	me, err := s.currentUser(r)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, me)
}

// getAvatar shows photos to the person, their group, their friends, and whoever they sent a request to.
func (s *server) getAvatar(w http.ResponseWriter, r *http.Request, me user) error {
	id := r.PathValue("id")
	var sealed []byte
	err := s.db.QueryRowContext(r.Context(), `SELECT data FROM avatars WHERE user_id = ?1 AND (
		user_id = ?2
		OR EXISTS (SELECT 1 FROM members a JOIN members b ON a.group_id = b.group_id WHERE a.user_id = ?1 AND b.user_id = ?2)
		OR EXISTS (SELECT 1 FROM friendships WHERE (from_id = ?1 AND to_id = ?2) OR (from_id = ?2 AND to_id = ?1 AND accepted = 1))
		OR EXISTS (SELECT 1 FROM join_requests r JOIN groups g ON g.id = r.group_id WHERE r.user_id = ?1 AND g.admin_id = ?2))`, id, me.ID).Scan(&sealed)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusNotFound, "Photo not found.")
	}
	if err != nil {
		return err
	}
	data, err := s.vault.open("avatar "+id, sealed)
	if err != nil {
		return err
	}
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	return writeFile(w, fileType("", data), data)
}
