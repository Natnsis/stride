package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"unicode/utf8"
)

type server struct {
	db    *sql.DB
	vault *vault
	// bot is nil when Telegram sign-in is not set up.
	bot      *bot
	devLogin bool
	// secure marks cookies as HTTPS only.
	secure bool
}

// apiError is an error whose message is meant for the person using the app.
type apiError struct {
	status  int
	message string
}

func (e apiError) Error() string { return e.message }

func fail(status int, format string, args ...any) error {
	return apiError{status, fmt.Sprintf(format, args...)}
}

type handler func(w http.ResponseWriter, r *http.Request) error

func (h handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	err := h(w, r)
	if err == nil {
		return
	}
	var known apiError
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &known):
	case errors.As(err, &tooLarge):
		known = apiError{http.StatusRequestEntityTooLarge, fmt.Sprintf("That is too large. The limit is %s.", sizeText(tooLarge.Limit))}
	case r.Context().Err() != nil:
		return // The person left before the answer was ready.
	default:
		slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "error", err)
		known = apiError{http.StatusInternalServerError, "Something went wrong."}
	}
	writeJSON(w, known.status, map[string]string{"error": known.message})
}

func sizeText(bytes int64) string {
	if bytes < 1<<20 {
		return fmt.Sprintf("%d KB", bytes>>10)
	}
	return fmt.Sprintf("%d MB", bytes>>20)
}

func writeJSON(w http.ResponseWriter, status int, value any) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(value)
}

func noContent(w http.ResponseWriter) error {
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func readJSON(w http.ResponseWriter, r *http.Request, into any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	decoder.DisallowUnknownFields()
	err := decoder.Decode(into)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return err
	}
	if err != nil {
		return fail(http.StatusBadRequest, "The request is not valid: %s.", strings.TrimPrefix(err.Error(), "json: "))
	}
	if _, err := decoder.Token(); err != io.EOF {
		return fail(http.StatusBadRequest, "The request is not valid JSON.")
	}
	return nil
}

// cleanText trims a required piece of text and checks its length.
func cleanText(field, value string, max int) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", fail(http.StatusBadRequest, "%s is required.", field)
	}
	if utf8.RuneCountInString(value) > max {
		return "", fail(http.StatusBadRequest, "%s can be at most %d characters.", field, max)
	}
	return value, nil
}

func (s *server) routes(origin string) (http.Handler, error) {
	mux := http.NewServeMux()
	open := func(pattern string, h handler) { mux.Handle(pattern, h) }
	// member routes need a signed-in person.
	member := func(pattern string, h func(w http.ResponseWriter, r *http.Request, me user) error) {
		open(pattern, func(w http.ResponseWriter, r *http.Request) error {
			me, err := s.currentUser(r)
			if err != nil {
				return err
			}
			return h(w, r, me)
		})
	}

	open("GET /api/health", func(w http.ResponseWriter, r *http.Request) error {
		return writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})
	// Tells the sign-in page which ways of signing in are on.
	open("GET /api/auth/options", func(w http.ResponseWriter, r *http.Request) error {
		return writeJSON(w, http.StatusOK, map[string]any{"telegram": s.bot != nil, "devLogin": s.devLogin})
	})
	open("POST /api/auth/telegram/start", s.telegramStart)
	open("POST /api/auth/telegram/verify", s.telegramVerify)
	if s.devLogin {
		open("POST /api/auth/dev", s.devSignIn)
	}
	open("POST /api/auth/sign-out", s.signOut)

	member("GET /api/me", s.getMe)
	member("PATCH /api/me", s.updateMe)
	member("PUT /api/me/avatar", s.putAvatar)
	member("DELETE /api/me/avatar", s.deleteAvatar)
	member("GET /api/users/{id}/avatar", s.getAvatar)

	member("GET /api/group", s.getGroup)
	member("POST /api/group", s.createGroup)
	member("PATCH /api/group", s.updateGroup)
	member("POST /api/group/join", s.joinByCode)
	member("POST /api/group/leave", s.leaveGroup)
	member("DELETE /api/group/members/{id}", s.removeMember)
	member("GET /api/public-groups", s.publicGroups)
	member("POST /api/public-groups/{id}/request", s.requestJoin)
	member("DELETE /api/public-groups/{id}/request", s.cancelJoin)
	member("POST /api/join-requests/{id}/{answer}", s.answerJoin)

	member("GET /api/entries", s.listEntries)
	member("POST /api/entries", s.createEntry)
	member("PATCH /api/entries/{id}", s.updateEntry)
	member("DELETE /api/entries/{id}", s.deleteEntry)
	member("GET /api/entries/{id}/proof", s.getProof)
	member("PUT /api/entries/{id}/proof", s.putProof)
	member("DELETE /api/entries/{id}/proof", s.deleteProof)

	member("GET /api/friends", s.listFriends)
	member("POST /api/friends/{id}", s.requestFriend)
	member("DELETE /api/friends/{id}", s.removeFriend)
	member("POST /api/friend-requests/{id}/{answer}", s.answerFriend)

	member("GET /api/notifications", s.notifications)
	member("POST /api/notifications/read", s.markRead)

	open("/", func(w http.ResponseWriter, r *http.Request) error { return fail(http.StatusNotFound, "Not found.") })

	// Refuses changes that a page on another site tries to make with someone's cookie.
	guard := http.NewCrossOriginProtection()
	if err := guard.AddTrustedOrigin(origin); err != nil {
		return nil, fmt.Errorf("APP_ORIGIN: %w", err)
	}
	guard.SetDenyHandler(handler(func(w http.ResponseWriter, r *http.Request) error {
		return fail(http.StatusForbidden, "Request came from another site.")
	}))
	guarded := guard.Handler(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")
		guarded.ServeHTTP(w, r)
	}), nil
}

// accepted reads the {answer} part of a request route.
func accepted(r *http.Request) (bool, error) {
	switch r.PathValue("answer") {
	case "accept":
		return true, nil
	case "reject":
		return false, nil
	}
	return false, fail(http.StatusNotFound, "Not found.")
}
