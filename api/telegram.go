package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const (
	linkLife     = 10 * time.Minute
	codeLife     = 5 * time.Minute
	maxCodeTries = 5
)

// bot talks to Telegram. Its token must never end up in an error or a log.
type bot struct {
	address string
	client  *http.Client
	// name is empty until Telegram has been reached.
	name atomic.Pointer[string]
}

func newBot(host, token string) *bot {
	return &bot{address: host + "/bot" + token + "/", client: &http.Client{Timeout: 70 * time.Second}}
}

type telegramUser struct {
	ID        int64  `json:"id"`
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Username  string `json:"username"`
}

type telegramMessage struct {
	From *telegramUser `json:"from"`
	Chat struct {
		ID   int64  `json:"id"`
		Type string `json:"type"`
	} `json:"chat"`
	Text    string `json:"text"`
	Contact *struct {
		PhoneNumber string `json:"phone_number"`
		UserID      int64  `json:"user_id"`
	} `json:"contact"`
}

func (b *bot) call(ctx context.Context, method string, body, result any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, b.address+method, bytes.NewReader(data))
	if err != nil {
		return errors.New("telegram: bad address")
	}
	r.Header.Set("Content-Type", "application/json")
	response, err := b.client.Do(r)
	if err != nil {
		// The full error contains the address, and with it the token.
		var inner *url.Error
		if errors.As(err, &inner) {
			err = inner.Err
		}
		return fmt.Errorf("telegram %s: %w", method, err)
	}
	defer response.Body.Close()
	var reply struct {
		OK          bool            `json:"ok"`
		Description string          `json:"description"`
		Result      json.RawMessage `json:"result"`
	}
	if err := json.NewDecoder(response.Body).Decode(&reply); err != nil {
		return fmt.Errorf("telegram %s: %w", method, err)
	}
	if !reply.OK {
		return fmt.Errorf("telegram %s: %s", method, reply.Description)
	}
	if result == nil {
		return nil
	}
	return json.Unmarshal(reply.Result, result)
}

var (
	sharePhone = map[string]any{
		"keyboard":          [][]any{{map[string]any{"text": "Share my phone number", "request_contact": true}}},
		"resize_keyboard":   true,
		"one_time_keyboard": true,
	}
	noKeyboard = map[string]any{"remove_keyboard": true}
)

func (b *bot) say(ctx context.Context, chat int64, text string, keyboard any) error {
	return b.call(ctx, "sendMessage", map[string]any{"chat_id": chat, "text": text, "parse_mode": "HTML", "reply_markup": keyboard}, nil)
}

// runBot receives messages until ctx ends. It asks Telegram for them, so the server needs no public address.
func (s *server) runBot(ctx context.Context) {
	var offset int64
	for wait := time.Second; ctx.Err() == nil; {
		err := s.receive(ctx, &offset)
		if err == nil {
			wait = time.Second
			continue
		}
		if ctx.Err() != nil {
			return
		}
		slog.Warn("bot will try again", "in", wait, "error", err)
		select {
		case <-ctx.Done():
		case <-time.After(wait):
		}
		wait = min(wait*2, time.Minute)
	}
}

func (s *server) receive(ctx context.Context, offset *int64) error {
	if s.bot.name.Load() == nil {
		var me telegramUser
		if err := s.bot.call(ctx, "getMe", struct{}{}, &me); err != nil {
			return err
		}
		s.bot.name.Store(&me.Username)
		slog.Info("Telegram bot is ready", "name", "@"+me.Username)
	}
	var updates []struct {
		ID      int64            `json:"update_id"`
		Message *telegramMessage `json:"message"`
	}
	if err := s.bot.call(ctx, "getUpdates", map[string]any{"offset": *offset, "timeout": 50, "allowed_updates": []string{"message"}}, &updates); err != nil {
		return err
	}
	for _, update := range updates {
		*offset = update.ID + 1
		if update.Message == nil {
			continue
		}
		if err := s.handleMessage(ctx, *update.Message); err != nil {
			slog.Error("bot message failed", "error", err)
		}
	}
	return nil
}

func telegramSignInID(id int64) string { return "telegram:" + strconv.FormatInt(id, 10) }

func (s *server) handleMessage(ctx context.Context, m telegramMessage) error {
	if m.From == nil || m.Chat.Type != "private" {
		return nil
	}
	if m.Contact != nil {
		return s.receivePhone(ctx, m)
	}
	if link, ok := strings.CutPrefix(m.Text, "/start "); ok {
		return s.receiveLink(ctx, m, strings.TrimSpace(link))
	}
	return s.bot.say(ctx, m.Chat.ID, "To sign in, open Stride and press <b>Continue with Telegram</b>.", noKeyboard)
}

const linkExpired = "This sign-in link has expired. Go back to Stride and press <b>Continue with Telegram</b> again."

// receiveLink is the first message, sent by pressing Start.
func (s *server) receiveLink(ctx context.Context, m telegramMessage, link string) error {
	account := telegramSignInID(m.From.ID)
	// The first Telegram account to open a link is the only one that can use it.
	claimed, err := exec(ctx, s.db, `UPDATE login_attempts SET telegram_index = ?1
		WHERE link_index = ?2 AND expires_at > ?3 AND coalesce(telegram_index, ?1) = ?1`,
		s.vault.index("telegram", account), s.vault.index("link", link), time.Now().Unix())
	if err != nil {
		return err
	}
	if claimed == 0 {
		return s.bot.say(ctx, m.Chat.ID, linkExpired, noKeyboard)
	}
	var isKnown bool
	if err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE sign_in_index = ?)`, s.vault.index("sign-in", account)).Scan(&isKnown); err != nil {
		return err
	}
	if isKnown {
		return s.sendCode(ctx, m, nil)
	}
	return s.bot.say(ctx, m.Chat.ID, "Welcome to Stride. Press <b>Share my phone number</b> below to create your account.\n\nYour number is stored encrypted and is not shown to anyone else.", sharePhone)
}

func (s *server) receivePhone(ctx context.Context, m telegramMessage) error {
	// Contacts can be forwarded, so only the sender's own number counts.
	if m.Contact.UserID != m.From.ID {
		return s.bot.say(ctx, m.Chat.ID, "That is someone else's number. Press <b>Share my phone number</b> to send your own.", sharePhone)
	}
	phone := "+" + strings.TrimPrefix(m.Contact.PhoneNumber, "+")
	return s.sendCode(ctx, m, &phone)
}

// sendCode answers with the code to type into Stride. phone is nil for people who already have an account.
func (s *server) sendCode(ctx context.Context, m telegramMessage, phone *string) error {
	number, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%06d", number)
	account := telegramSignInID(m.From.ID)
	name, err := cleanText("Name", string(firstRunes(m.From.FirstName+" "+m.From.LastName, 60)), 60)
	if err != nil {
		name = "New member"
	}
	var browser string
	err = s.db.QueryRowContext(ctx, `SELECT browser_index FROM login_attempts WHERE telegram_index = ? AND expires_at > ? ORDER BY rowid DESC LIMIT 1`,
		s.vault.index("telegram", account), time.Now().Unix()).Scan(&browser)
	if errors.Is(err, sql.ErrNoRows) {
		return s.bot.say(ctx, m.Chat.ID, linkExpired, noKeyboard)
	}
	if err != nil {
		return err
	}
	// The code is tied to one browser, so it is useless anywhere else.
	if _, err := exec(ctx, s.db, `UPDATE login_attempts SET code_index = ?, who = ?, expires_at = ? WHERE browser_index = ?`,
		s.vault.index("code "+browser, code), s.vault.sealJSON("login "+browser, identity{account, name, phone}), time.Now().Add(codeLife).Unix(), browser); err != nil {
		return err
	}
	return s.bot.say(ctx, m.Chat.ID, fmt.Sprintf("Your Stride code is <code>%s</code>\n\nType it where you pressed Continue with Telegram. It works for 5 minutes.\n\n<b>Did someone send you here?</b> Then do not share this code. It lets them into your account.", code), noKeyboard)
}

func firstRunes(text string, max int) []rune {
	runes := []rune(text)
	return runes[:min(max, len(runes))]
}

// telegramStart begins a sign-in. The browser keeps `attempt`, and the link takes the person to the bot.
func (s *server) telegramStart(w http.ResponseWriter, r *http.Request) error {
	if s.bot == nil {
		return fail(http.StatusNotFound, "Telegram sign-in is not set up.")
	}
	name := s.bot.name.Load()
	if name == nil {
		return fail(http.StatusServiceUnavailable, "Telegram cannot be reached right now. Try again soon.")
	}
	ctx, attempt, link := r.Context(), rand.Text(), rand.Text()
	if _, err := exec(ctx, s.db, `DELETE FROM login_attempts WHERE expires_at <= ?`, time.Now().Unix()); err != nil {
		return err
	}
	if _, err := exec(ctx, s.db, `INSERT INTO login_attempts (browser_index, link_index, expires_at) VALUES (?, ?, ?)`,
		s.vault.index("browser", attempt), s.vault.index("link", link), time.Now().Add(linkLife).Unix()); err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, map[string]any{"attempt": attempt, "link": "https://t.me/" + *name + "?start=" + link, "seconds": int(linkLife.Seconds())})
}

func (s *server) telegramVerify(w http.ResponseWriter, r *http.Request) error {
	var body struct{ Attempt, Code string }
	if err := readJSON(w, r, &body); err != nil {
		return err
	}
	ctx, browser := r.Context(), s.vault.index("browser", body.Attempt)
	var code sql.NullString
	var sealed []byte
	// Counting and reading in one step means that guesses sent at the same time are all counted.
	err := s.db.QueryRowContext(ctx, `UPDATE login_attempts SET tries = tries + (code_index IS NOT NULL)
		WHERE browser_index = ? AND expires_at > ? AND tries < ? RETURNING code_index, who`, browser, time.Now().Unix(), maxCodeTries).Scan(&code, &sealed)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(http.StatusGone, "This code has expired or was tried too often. Start again.")
	}
	if err != nil {
		return err
	}
	if !code.Valid {
		return fail(http.StatusBadRequest, "Get your code from the Stride bot in Telegram first.")
	}
	if code.String != s.vault.index("code "+browser, body.Code) {
		return fail(http.StatusBadRequest, "That code is not right. Check the last message from the Stride bot.")
	}
	var who identity
	if err := s.vault.openJSON("login "+browser, sealed, &who); err != nil {
		return err
	}
	// A code works once, even when it is sent twice at the same time.
	used, err := exec(ctx, s.db, `DELETE FROM login_attempts WHERE browser_index = ?`, browser)
	if err != nil {
		return err
	}
	if used == 0 {
		return fail(http.StatusGone, "This code was already used. Start again.")
	}
	return s.startSession(w, r, who)
}
