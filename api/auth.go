package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"
)

const (
	cookieName  = "stride_session"
	sessionLife = 30 * 24 * time.Hour
)

type identity struct {
	SignInID string
	Name     string
	// Phone is nil when it was not asked for this time.
	Phone *string
}

func (s *server) devSignIn(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Email, Name string }
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	name, err := cleanText("Name", body.Name, 60)
	if err != nil {
		return err
	}
	address, err := mail.ParseAddress(body.Email)
	if err != nil {
		return fail(http.StatusBadRequest, "That email is not valid.")
	}
	return s.startSession(w, r, identity{"dev:" + strings.ToLower(address.Address), name, nil})
}

// hashToken is what gets stored, so a leaked database cannot be used to sign in.
func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// saveUser finds or creates the person who signed in.
func (s *server) saveUser(ctx context.Context, tx *sql.Tx, who identity) (id string, err error) {
	index := s.vault.index("sign-in", who.SignInID)
	var sealed []byte
	err = tx.QueryRowContext(ctx, `SELECT id, profile FROM users WHERE sign_in_index = ?`, index).Scan(&id, &sealed)
	if errors.Is(err, sql.ErrNoRows) {
		id = rand.Text()
		_, err = exec(ctx, tx, `INSERT INTO users (id, sign_in_index, profile, tower, color, created_at) VALUES (?, ?, ?, ?, 'ink', ?)`,
			id, index, s.vault.sealJSON("user "+id, profile{who.Name, who.Phone}), randomTower(nil), now())
		return id, err
	}
	if err != nil {
		return "", err
	}
	var saved profile
	if err := s.vault.openJSON("user "+id, sealed, &saved); err != nil {
		return "", err
	}
	// The name stays as the person set it in Stride.
	if who.Phone == nil {
		return id, nil
	}
	saved.Phone = who.Phone
	_, err = exec(ctx, tx, `UPDATE users SET profile = ? WHERE id = ?`, s.vault.sealJSON("user "+id, saved), id)
	return id, err
}

func (s *server) startSession(w http.ResponseWriter, r *http.Request, who identity) error {
	ctx, token := r.Context(), rand.Text()+rand.Text()
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		id, err := s.saveUser(ctx, tx, who)
		if err != nil {
			return err
		}
		if _, err := exec(ctx, tx, `DELETE FROM sessions WHERE expires_at < ?`, time.Now().Unix()); err != nil {
			return err
		}
		_, err = exec(ctx, tx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`, hashToken(token), id, time.Now().Add(sessionLife).Unix())
		return err
	})
	if err != nil {
		return err
	}
	http.SetCookie(w, s.cookie(token, int(sessionLife.Seconds())))
	return noContent(w)
}

func (s *server) cookie(value string, maxAge int) *http.Cookie {
	return &http.Cookie{Name: cookieName, Value: value, Path: "/", MaxAge: maxAge, HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteLaxMode}
}

func (s *server) currentUser(r *http.Request) (user, error) {
	signInFirst := fail(http.StatusUnauthorized, "Sign in first.")
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return user{}, signInFirst
	}
	var me user
	secret, err := s.scanPerson(s.db.QueryRowContext(r.Context(), `SELECT `+personColumns+` FROM sessions s JOIN users u ON u.id = s.user_id `+personJoin+`
		WHERE s.token_hash = ? AND s.expires_at > ?`, hashToken(cookie.Value), time.Now().Unix()), &me.person)
	me.Phone = secret.Phone
	if errors.Is(err, sql.ErrNoRows) {
		return user{}, signInFirst
	}
	return me, err
}

func (s *server) signOut(w http.ResponseWriter, r *http.Request) error {
	if cookie, err := r.Cookie(cookieName); err == nil {
		if _, err := exec(r.Context(), s.db, `DELETE FROM sessions WHERE token_hash = ?`, hashToken(cookie.Value)); err != nil {
			return err
		}
	}
	http.SetCookie(w, s.cookie("", -1))
	return noContent(w)
}
