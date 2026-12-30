package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"
)

// telegram is an app with a bot whose messages are kept here instead of being sent.
type telegram struct {
	app
	sent *[]string
}

func newTelegram(t *testing.T) telegram {
	a := newApp(t, false)
	sent := &[]string{}
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/fail") {
			w.Write([]byte(`{"ok":false,"description":"nope"}`))
			return
		}
		var message struct {
			Text  string          `json:"text"`
			Reply json.RawMessage `json:"reply_markup"`
		}
		json.NewDecoder(r.Body).Decode(&message)
		*sent = append(*sent, message.Text+string(message.Reply))
		w.Write([]byte(`{"ok":true,"result":{}}`))
	}))
	t.Cleanup(fake.Close)
	a.server.bot = newBot(fake.URL, "secret-token")
	name := "TestBot"
	a.server.bot.name.Store(&name)
	return telegram{a, sent}
}

func (g telegram) start() (attempt, link string) {
	w := g.send("", "POST", "/auth/telegram/start", nil)
	var reply struct{ Attempt, Link string }
	json.Unmarshal(w.Body.Bytes(), &reply)
	link, ok := strings.CutPrefix(reply.Link, "https://t.me/TestBot?start=")
	if w.Code != 200 || !ok {
		g.Fatal(w.Code, w.Body)
	}
	return reply.Attempt, link
}

// message sends JSON to the bot as Telegram would, and returns its answer.
func (g telegram) message(from int64, extra object) string {
	g.Helper()
	m := object{"from": object{"id": from, "first_name": "Abebe", "last_name": "Bikila"}, "chat": object{"id": from, "type": "private"}}
	for k, v := range extra {
		m[k] = v
	}
	data, _ := json.Marshal(m)
	var message telegramMessage
	json.Unmarshal(data, &message)
	before := len(*g.sent)
	if err := g.server.handleMessage(g.Context(), message); err != nil {
		g.Fatal(err)
	}
	if len(*g.sent) == before {
		return ""
	}
	return (*g.sent)[len(*g.sent)-1]
}

func (g telegram) contact(from, owner int64) string {
	g.Helper()
	return g.message(from, object{"contact": object{"phone_number": "251911000111", "user_id": owner}})
}

func (g telegram) verify(attempt, code string) *httptest.ResponseRecorder {
	return g.send("", "POST", "/auth/telegram/verify", object{"attempt": attempt, "code": code})
}

func codeIn(t *testing.T, text string) string {
	t.Helper()
	found := regexp.MustCompile(`<code>(\d{6})</code>`).FindStringSubmatch(text)
	if found == nil {
		t.Fatalf("no code in %q", text)
	}
	return found[1]
}

func wrong(code string) string {
	if code == "000000" {
		return "111111"
	}
	return "000000"
}

func TestTelegramSignIn(t *testing.T) {
	g := newTelegram(t)
	attempt, link := g.start()
	g.equal(g.verify(attempt, "123456").Code, 400)
	if got := g.message(7, object{"text": "/start " + link}); !strings.Contains(got, "request_contact") {
		t.Fatal(got)
	}
	if got := g.contact(7, 8); !strings.Contains(got, "someone else") {
		t.Fatal(got)
	}
	g.equal(g.verify(attempt, "123456").Code, 400)
	code := codeIn(t, g.contact(7, 7))
	g.equal(g.verify(attempt, wrong(code)).Code, 400)
	w := g.verify(attempt, code)
	g.equal(w.Code, 204)
	g.equal(g.verify(attempt, code).Code, 410)
	me := client{app: g.app, cookie: strings.Split(w.Header().Get("Set-Cookie"), ";")[0]}
	saved := me.want(200, "GET", "/me", nil)
	g.equal([]any{at(saved, "name"), at(saved, "phone")}, []any{"Abebe Bikila", "+251911000111"})

	// The second time there is no phone step, and it is the same account.
	me.want(200, "PATCH", "/me", object{"name": "Abe"})
	attempt, link = g.start()
	w = g.verify(attempt, codeIn(t, g.message(7, object{"text": "/start " + link})))
	again := client{app: g.app, cookie: strings.Split(w.Header().Get("Set-Cookie"), ";")[0]}.want(200, "GET", "/me", nil)
	g.equal([]any{at(again, "id"), at(again, "name"), at(again, "phone")}, []any{at(saved, "id"), "Abe", "+251911000111"})
}

func TestTelegramAttacks(t *testing.T) {
	g := newTelegram(t)
	mine, link := g.start()
	other, _ := g.start()
	g.message(7, object{"text": "/start " + link})
	code := codeIn(t, g.contact(7, 7))

	if got := g.message(9, object{"text": "/start " + link}); !strings.Contains(got, "expired") {
		t.Fatal("a second account used the link:", got)
	}
	g.equal(g.verify(other, code).Code, 400) // Another browser.
	g.equal(g.message(7, object{"text": "/start " + link, "chat": object{"id": -5, "type": "group"}}), "")

	for range maxCodeTries {
		g.equal(g.verify(mine, wrong(code)).Code, 400)
	}
	g.equal(g.verify(mine, code).Code, 410)

	// Asking for a new code does not give more tries.
	attempt, link := g.start()
	g.message(7, object{"text": "/start " + link})
	code = codeIn(t, g.contact(7, 7))
	for range maxCodeTries {
		g.verify(attempt, wrong(code))
	}
	g.equal(g.verify(attempt, codeIn(t, g.contact(7, 7))).Code, 410)

	attempt, link = g.start()
	g.message(7, object{"text": "/start " + link})
	code = codeIn(t, g.contact(7, 7))
	if _, err := g.server.db.Exec(`UPDATE login_attempts SET expires_at = ?`, time.Now().Unix()-1); err != nil {
		t.Fatal(err)
	}
	g.equal(g.verify(attempt, code).Code, 410)
	if got := g.contact(7, 7); !strings.Contains(got, "expired") {
		t.Fatal(got)
	}
}

func TestBotErrorsHideTheToken(t *testing.T) {
	b := newBot("http://127.0.0.1:1", "secret-token")
	err := b.call(t.Context(), "getMe", struct{}{}, nil)
	if err == nil || strings.Contains(err.Error(), "secret-token") {
		t.Fatal(err)
	}
	if err := newTelegram(t).server.bot.call(t.Context(), "fail", struct{}{}, nil); err == nil || !strings.Contains(err.Error(), "nope") {
		t.Fatal(err)
	}
}
