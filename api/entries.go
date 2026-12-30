package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"io"
	"math"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

type proof struct {
	Name    string `json:"name"`
	Type    string `json:"type"`
	Size    int64  `json:"size"`
	IsImage bool   `json:"isImage"`
}

// entryData is the encrypted part of an entry.
type entryData struct {
	Date   string  `json:"date"`
	Name   string  `json:"name"`
	Reason string  `json:"reason"`
	Amount float64 `json:"amount"`
}

func (e entryData) cents() int64 { return int64(math.Round(e.Amount * 100)) }

type entry struct {
	ID string `json:"id"`
	entryData
	Visibility string `json:"visibility"`
	Proof      *proof `json:"proof"`
	userID     string
}

type proofInfo struct{ Name, Type string }

// entriesWhere returns entries, newest first. Dates are encrypted, so sorting happens here and not in SQL.
func (s *server) entriesWhere(ctx context.Context, q queryer, where string, args ...any) ([]entry, error) {
	entries, err := list(ctx, q, func(r *sql.Rows, e *entry) error {
		var data, info []byte
		var size sql.NullInt64
		if err := r.Scan(&e.ID, &e.userID, &e.Visibility, &data, &info, &size); err != nil {
			return err
		}
		if info != nil {
			var about proofInfo
			if err := s.vault.openJSON("proof info "+e.ID, info, &about); err != nil {
				return err
			}
			e.Proof = &proof{about.Name, about.Type, size.Int64, strings.HasPrefix(about.Type, "image/")}
		}
		return s.vault.openJSON("entry "+e.ID, data, &e.entryData)
	}, `SELECT e.id, e.user_id, e.visibility, e.data, p.info, p.size FROM entries e LEFT JOIN proofs p ON p.entry_id = e.id `+where+` ORDER BY e.created_at DESC`, args...)
	slices.SortStableFunc(entries, func(a, b entry) int { return strings.Compare(b.Date, a.Date) })
	return entries, err
}

func (s *server) ownEntry(ctx context.Context, q queryer, userID, id string) (entry, error) {
	found, err := s.entriesWhere(ctx, q, `WHERE e.id = ? AND e.user_id = ?`, id, userID)
	if err != nil {
		return entry{}, err
	}
	if len(found) == 0 {
		return entry{}, fail(http.StatusNotFound, "Entry not found.")
	}
	return found[0], nil
}

func (s *server) addEntry(ctx context.Context, q queryer, userID string, e entry) error {
	_, err := exec(ctx, q, `INSERT INTO entries (id, user_id, visibility, data, created_at) VALUES (?, ?, ?, ?, ?)`,
		e.ID, userID, e.Visibility, s.vault.sealJSON("entry "+e.ID, e.entryData), now())
	return err
}

// entryInput is used to create and to edit. Fields left out stay as they are.
type entryInput struct {
	Date, Name, Reason, Visibility *string
	Amount                         *float64
}

func (in entryInput) apply(e *entry) (err error) {
	if in.Date != nil {
		e.Date = *in.Date
	}
	if in.Name != nil {
		e.Name = *in.Name
	}
	if in.Reason != nil {
		e.Reason = *in.Reason
	}
	if in.Visibility != nil {
		e.Visibility = *in.Visibility
	}
	if in.Amount != nil {
		e.Amount = *in.Amount
	}

	if _, err := time.Parse(time.DateOnly, e.Date); err != nil {
		return fail(http.StatusBadRequest, "Date must be a real date like 2027-03-01.")
	}
	if e.Name, err = cleanText("Name", e.Name, 80); err != nil {
		return err
	}
	if e.Reason, err = cleanText("Reason", e.Reason, 200); err != nil {
		return err
	}
	if e.Visibility != "approved" && e.Visibility != "private" {
		return fail(http.StatusBadRequest, "Visibility must be approved or private.")
	}
	cents := math.Round(e.Amount * 100)
	if cents < 1 || cents > 1e11 {
		return fail(http.StatusBadRequest, "Amount must be between 0.01 and 1,000,000,000.")
	}
	if math.Abs(e.Amount*100-cents) > 1e-4 {
		return fail(http.StatusBadRequest, "Amount can have at most two decimals.")
	}
	e.Amount = cents / 100
	return nil
}

func (s *server) listEntries(w http.ResponseWriter, r *http.Request, me user) error {
	entries, err := s.entriesWhere(r.Context(), s.db, `WHERE e.user_id = ?`, me.ID)
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, entries)
}

func (s *server) createEntry(w http.ResponseWriter, r *http.Request, me user) error {
	var in entryInput
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	e := entry{ID: rand.Text()}
	if err := in.apply(&e); err != nil {
		return err
	}
	if err := s.addEntry(r.Context(), s.db, me.ID, e); err != nil {
		return err
	}
	return writeJSON(w, http.StatusCreated, e)
}

func (s *server) updateEntry(w http.ResponseWriter, r *http.Request, me user) error {
	var in entryInput
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	ctx := r.Context()
	var e entry
	err := s.inTx(ctx, func(tx *sql.Tx) (err error) {
		if e, err = s.ownEntry(ctx, tx, me.ID, r.PathValue("id")); err != nil {
			return err
		}
		if err := in.apply(&e); err != nil {
			return err
		}
		_, err = exec(ctx, tx, `UPDATE entries SET visibility = ?, data = ? WHERE id = ?`, e.Visibility, s.vault.sealJSON("entry "+e.ID, e.entryData), e.ID)
		return err
	})
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, e)
}

func (s *server) deleteEntry(w http.ResponseWriter, r *http.Request, me user) error {
	deleted, err := exec(r.Context(), s.db, `DELETE FROM entries WHERE id = ? AND user_id = ?`, r.PathValue("id"), me.ID)
	if err != nil {
		return err
	}
	if deleted == 0 {
		return fail(http.StatusNotFound, "Entry not found.")
	}
	return noContent(w)
}

// putProof takes the file itself as the body, and its name from ?name=
func (s *server) putProof(w http.ResponseWriter, r *http.Request, me user) error {
	ctx, id := r.Context(), r.PathValue("id")
	name, err := cleanText("File name", r.URL.Query().Get("name"), 200)
	if err != nil {
		return err
	}
	// Checked before the upload, so nobody sends a large file for nothing.
	if _, err := s.ownEntry(ctx, s.db, me.ID, id); err != nil {
		return err
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxProofBytes))
	if err != nil {
		return err
	}
	if len(data) == 0 {
		return fail(http.StatusBadRequest, "The file is empty.")
	}
	kind := fileType(name, data)
	if kind == "" {
		return fail(http.StatusUnsupportedMediaType, "That file type is not supported. Use an image, PDF, Word, Excel, CSV or text file.")
	}
	var e entry
	err = s.inTx(ctx, func(tx *sql.Tx) (err error) {
		// The entry may have been deleted during the upload.
		if _, err := s.ownEntry(ctx, tx, me.ID, id); err != nil {
			return err
		}
		if _, err := exec(ctx, tx, `INSERT OR REPLACE INTO proofs (entry_id, info, size, data) VALUES (?, ?, ?, ?)`,
			id, s.vault.sealJSON("proof info "+id, proofInfo{name, kind}), len(data), s.vault.seal("proof "+id, data)); err != nil {
			return err
		}
		e, err = s.ownEntry(ctx, tx, me.ID, id)
		return err
	})
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, e)
}

func (s *server) deleteProof(w http.ResponseWriter, r *http.Request, me user) error {
	e, err := s.ownEntry(r.Context(), s.db, me.ID, r.PathValue("id"))
	if err != nil {
		return err
	}
	if _, err := exec(r.Context(), s.db, `DELETE FROM proofs WHERE entry_id = ?`, e.ID); err != nil {
		return err
	}
	return noContent(w)
}

// getProof opens images in the browser and downloads everything else.
func (s *server) getProof(w http.ResponseWriter, r *http.Request, me user) error {
	id := r.PathValue("id")
	var info, sealed []byte
	err := s.db.QueryRowContext(r.Context(), `SELECT p.info, p.data FROM proofs p JOIN entries e ON e.id = p.entry_id
		WHERE e.id = ?1 AND (e.user_id = ?2 OR (e.visibility = 'approved' AND EXISTS (
			SELECT 1 FROM members a JOIN members b ON a.group_id = b.group_id WHERE a.user_id = ?2 AND b.user_id = e.user_id)))`,
		id, me.ID).Scan(&info, &sealed)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusNotFound, "Proof not found.")
	}
	if err != nil {
		return err
	}
	var about proofInfo
	if err := s.vault.openJSON("proof info "+id, info, &about); err != nil {
		return err
	}
	data, err := s.vault.open("proof "+id, sealed)
	if err != nil {
		return err
	}
	place := "attachment"
	if strings.HasPrefix(about.Type, "image/") {
		place = "inline"
	}
	w.Header().Set("Content-Disposition", place+"; filename*=UTF-8''"+strings.ReplaceAll(url.QueryEscape(about.Name), "+", "%20"))
	return writeFile(w, about.Type, data)
}
