package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const origin = "http://localhost:5173"

type app struct {
	*testing.T
	handler http.Handler
	server  *server
	file    string
}

func testVault(t *testing.T, fill byte) *vault {
	v, err := newVault(base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{fill}, 32)))
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func newApp(t *testing.T, devLogin bool) app {
	file := filepath.Join(t.TempDir(), "test.db")
	db, err := openDB(file)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	vault := testVault(t, 1)
	if err := vault.checkKey(db); err != nil {
		t.Fatal(err)
	}
	s := &server{db: db, vault: vault, devLogin: devLogin}
	handler, err := s.routes(origin)
	if err != nil {
		t.Fatal(err)
	}
	return app{t, handler, s, file}
}

type object = map[string]any

func (a app) send(cookie, method, path string, body any, headers ...string) *httptest.ResponseRecorder {
	var reader io.Reader
	switch b := body.(type) {
	case nil:
	case string:
		reader = strings.NewReader(b)
	default:
		data, _ := json.Marshal(b)
		reader = bytes.NewReader(data)
	}
	r := httptest.NewRequest(method, "/api"+path, reader)
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	for i := 0; i < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	a.handler.ServeHTTP(w, r)
	return w
}

type client struct {
	app
	cookie, id string
}

func (a app) person(name string) client {
	a.Helper()
	w := a.send("", "POST", "/auth/dev", object{"email": name + "@example.com", "name": name})
	if w.Code != 204 {
		a.Fatalf("sign in: %d %s", w.Code, w.Body)
	}
	c := client{app: a, cookie: strings.Split(w.Header().Get("Set-Cookie"), ";")[0]}
	c.id = c.want(200, "GET", "/me", nil).(object)["id"].(string)
	return c
}

// want checks the status and returns the decoded answer.
func (c client) want(status int, method, path string, body any) any {
	c.Helper()
	w := c.send(c.cookie, method, path, body)
	if w.Code != status {
		c.Fatalf("%s %s: got %d, want %d: %.200s", method, path, w.Code, status, w.Body)
	}
	var value any
	json.Unmarshal(w.Body.Bytes(), &value)
	return value
}

func (a app) equal(got, want any) {
	a.Helper()
	if fmt.Sprint(got) != fmt.Sprint(want) {
		a.Fatalf("got %v, want %v", got, want)
	}
}

// at walks into decoded JSON: at(v, "members", 0, "name").
func at(value any, path ...any) any {
	for _, step := range path {
		switch step := step.(type) {
		case string:
			value = value.(object)[step]
		case int:
			value = value.([]any)[step]
		}
	}
	return value
}

func size(value any) int { return len(value.([]any)) }

func income(changes object) object {
	e := object{"date": "2027-03-01", "name": "Logo", "reason": "Rebrand", "visibility": "approved", "amount": 1500.25}
	for k, v := range changes {
		e[k] = v
	}
	return e
}

const png = "\x89PNG\r\n\x1a\n\x00\x00"

func (a app) group(isPublic bool) (admin client, id, code string) {
	admin = a.person("admin")
	made := admin.want(201, "POST", "/group", object{"name": "Trio", "isPublic": isPublic})
	return admin, at(made, "id").(string), at(made, "inviteCode").(string)
}

func TestSessions(t *testing.T) {
	a := newApp(t, true)
	a.equal(a.send("", "GET", "/me", nil).Code, 401)
	who := object{"email": "g@example.com", "name": "Gia"}
	a.equal(a.send("", "POST", "/auth/dev", who, "Origin", "https://evil.example").Code, 403)
	a.equal(a.send("", "POST", "/auth/dev", who, "Sec-Fetch-Site", "cross-site").Code, 403)
	w := a.send("", "POST", "/auth/dev", who, "Origin", origin)
	a.equal(w.Code, 204)
	set := w.Header().Get("Set-Cookie")
	if !strings.Contains(set, "HttpOnly") || !strings.Contains(set, "SameSite=Lax") {
		t.Fatal(set)
	}
	c := client{app: a, cookie: strings.Split(set, ";")[0]}
	c.want(200, "GET", "/me", nil)
	c.want(204, "POST", "/auth/sign-out", nil)
	c.want(401, "GET", "/me", nil)
}

func TestDevSignInIsOffByDefault(t *testing.T) {
	a := newApp(t, false)
	a.equal(a.send("", "POST", "/auth/dev", object{"email": "a@example.com", "name": "A"}).Code, 404)
}

func TestProfileAndPhoto(t *testing.T) {
	a := newApp(t, true)
	me, _, code := a.group(false)
	other, stranger := a.person("other"), a.person("stranger")
	other.want(200, "POST", "/group/join", object{"code": code})
	a.equal(at(me.want(200, "PATCH", "/me", object{"color": "violet", "name": " Ana "}), "name"), "Ana")
	a.equal(at(me.want(200, "GET", "/me", nil), "color"), "violet")
	me.want(400, "PATCH", "/me", object{"color": "nope"})
	me.want(400, "PATCH", "/me", object{"email": "new@example.com"})
	me.want(400, "PATCH", "/me", "{broken")

	first := at(me.want(200, "PUT", "/me/avatar", png), "avatar").(string)
	w := other.send(other.cookie, "GET", strings.TrimPrefix(first, "/api"), nil)
	a.equal(w.Code, 200)
	a.equal(w.Header().Get("Content-Type"), "image/png")
	a.equal(w.Body.String(), png)
	stranger.want(404, "GET", strings.TrimPrefix(first, "/api"), nil)
	me.want(415, "PUT", "/me/avatar", "%PDF-1.4")
	me.want(413, "PUT", "/me/avatar", png+strings.Repeat("x", maxAvatarBytes))
	a.equal(at(me.want(200, "DELETE", "/me/avatar", nil), "avatar"), nil)
	a.equal(a.send("", "GET", strings.TrimPrefix(first, "/api"), nil).Code, 401)
}

func TestEntries(t *testing.T) {
	a := newApp(t, true)
	me, other := a.person("me"), a.person("other")
	a.equal(size(me.want(200, "GET", "/entries", nil)), 0)
	for _, day := range []int{5, 12, 1} {
		me.want(201, "POST", "/entries", income(object{"date": fmt.Sprintf("2027-03-%02d", day), "visibility": "private"}))
	}
	all := me.want(200, "GET", "/entries", nil)
	a.equal([]any{size(all), at(all, 0, "date"), at(all, 1, "date"), at(all, 2, "date"), at(all, 0, "amount")}, []any{3, "2027-03-12", "2027-03-05", "2027-03-01", 1500.25})
	a.equal(size(other.want(200, "GET", "/entries", nil)), 0)

	path := "/entries/" + at(all, 0, "id").(string)
	edited := me.want(200, "PATCH", path, object{"amount": 9.99})
	a.equal([]any{at(edited, "amount"), at(edited, "name")}, []any{9.99, "Logo"})
	other.want(404, "PATCH", path, object{"amount": 1})
	other.want(404, "DELETE", path, nil)
	me.want(204, "DELETE", path, nil)
	me.want(404, "DELETE", path, nil)
	for _, bad := range []object{{"amount": 0}, {"amount": -5}, {"amount": 1.234}, {"date": "2027-02-30"}, {"name": " "}, {"visibility": "public"}} {
		me.want(400, "POST", "/entries", income(bad))
	}
	me.want(400, "POST", "/entries", object{"name": "Only a name"})
}

func TestGroups(t *testing.T) {
	a := newApp(t, true)
	admin, _, code := a.group(false)
	b, c, d := a.person("b"), a.person("c"), a.person("d")
	b.want(404, "POST", "/group/join", object{"code": "RACE-NOPE"})
	b.want(200, "POST", "/group/join", object{"code": strings.ToLower(code)})
	b.want(409, "POST", "/group/join", object{"code": code})
	full := c.want(200, "POST", "/group/join", object{"code": code})
	seen := map[any]bool{}
	for i := range 3 {
		seen[at(full, "members", i, "tower")] = true
	}
	a.equal(len(seen), 3)
	if text := fmt.Sprint(full); strings.Contains(text, "@example.com") {
		t.Fatal("emails must stay private")
	}

	// Being turned away must not cost someone the group they have.
	a.equal(at(d.want(201, "POST", "/group", object{"name": "Mine"}), "isPublic"), false)
	d.want(409, "POST", "/group/join", object{"code": code})
	a.equal(at(d.want(200, "GET", "/group", nil), "name"), "Mine")

	b.want(403, "PATCH", "/group", object{"isPublic": true})
	b.want(403, "DELETE", "/group/members/"+c.id, nil)
	admin.want(204, "DELETE", "/group/members/"+c.id, nil)
	a.equal(c.want(200, "GET", "/group", nil), nil)
	admin.want(204, "POST", "/group/leave", nil)
	a.equal(at(b.want(200, "GET", "/group", nil), "isAdmin"), true)
	b.want(204, "POST", "/group/leave", nil)
	c.want(404, "POST", "/group/join", object{"code": code})
}

func TestLastPlacesAreNotOversold(t *testing.T) {
	a := newApp(t, true)
	admin, _, code := a.group(false)
	var people []client
	for i := range 8 {
		people = append(people, a.person(fmt.Sprint("p", i)))
	}
	codes := make([]int, len(people))
	var all sync.WaitGroup
	for i, p := range people {
		all.Go(func() { codes[i] = p.send(p.cookie, "POST", "/group/join", object{"code": code}).Code })
	}
	all.Wait()
	count := map[int]int{}
	for _, c := range codes {
		count[c]++
	}
	a.equal(count, map[int]int{200: 2, 409: 6})
	a.equal(size(at(admin.want(200, "GET", "/group", nil), "members")), 3)
}

func TestPublicGroups(t *testing.T) {
	a := newApp(t, true)
	admin, id, code := a.group(false)
	b := a.person("b")
	request := "/public-groups/" + id + "/request"
	b.want(404, "POST", request, nil)
	a.equal(size(b.want(200, "GET", "/public-groups", nil)), 0)
	admin.want(200, "PATCH", "/group", object{"isPublic": true})
	if text := fmt.Sprint(b.want(200, "GET", "/public-groups", nil)); strings.Contains(text, code) {
		t.Fatal("the invite code must stay private")
	}

	b.want(204, "POST", request, nil)
	b.want(204, "POST", request, nil)
	a.equal(at(b.want(200, "GET", "/public-groups", nil), 0, "requested"), true)
	bell := admin.want(200, "GET", "/notifications", nil)
	a.equal(at(bell, "waiting"), 1)
	a.equal(at(bell, "joinRequests", 0, "person", "name"), "b")
	answer := "/join-requests/" + at(bell, "joinRequests", 0, "id").(string)
	b.want(404, "POST", answer+"/accept", nil)
	admin.want(404, "POST", answer+"/maybe", nil)
	admin.want(204, "POST", answer+"/accept", nil)
	admin.want(404, "POST", answer+"/accept", nil)
	a.equal(at(b.want(200, "GET", "/group", nil), "name"), "Trio")
	a.equal(at(b.want(200, "GET", "/notifications", nil), "notices", 0, "text"), "Your request was approved. You are now in Trio.")
	b.want(204, "POST", "/notifications/read", nil)
	a.equal(at(b.want(200, "GET", "/notifications", nil), "waiting"), 0)

	c := a.person("c")
	c.want(204, "POST", request, nil)
	c.want(204, "DELETE", request, nil)
	a.equal(at(admin.want(200, "GET", "/notifications", nil), "waiting"), 0)
}

func TestProofs(t *testing.T) {
	a := newApp(t, true)
	admin, _, code := a.group(true)
	mate, outsider := a.person("mate"), a.person("outsider")
	mate.want(200, "POST", "/group/join", object{"code": code})
	entry := "/entries/" + at(admin.want(201, "POST", "/entries", income(nil)), "id").(string)
	path := entry + "/proof"

	saved := admin.want(200, "PUT", path+"?name=my%20caf%C3%A9.png", png)
	a.equal(at(saved, "proof"), object{"name": "my café.png", "type": "image/png", "size": len(png), "isImage": true})
	w := mate.send(mate.cookie, "GET", path, nil)
	a.equal(w.Body.String(), png)
	a.equal(w.Header().Get("Content-Disposition"), "inline; filename*=UTF-8''my%20caf%C3%A9.png")
	a.equal(w.Header().Get("X-Content-Type-Options"), "nosniff")
	mate.want(404, "PUT", path+"?name=a.png", png)

	outsider.want(404, "GET", path, nil)

	admin.want(200, "PUT", path+"?name=a.pdf", "%PDF-1.4")
	if got := mate.send(mate.cookie, "GET", path, nil).Header().Get("Content-Disposition"); !strings.HasPrefix(got, "attachment") {
		t.Fatal(got)
	}
	admin.want(415, "PUT", path+"?name=a.html", "<script>")
	admin.want(415, "PUT", path+"?name=fake.pdf", "<script>")
	admin.want(400, "PUT", path+"?name=a.txt", "")
	admin.want(400, "PUT", path, png)
	admin.want(413, "PUT", path+"?name=a.txt", strings.Repeat("x", maxProofBytes+1))
	admin.want(200, "PUT", path+"?name=a.txt", strings.Repeat("x", maxProofBytes))

	admin.want(200, "PATCH", entry, object{"visibility": "private"})
	mate.want(404, "GET", path, nil)
	a.equal(size(at(mate.want(200, "GET", "/group", nil), "members", 0, "entries")), 0)
	admin.want(204, "DELETE", path, nil)
	admin.want(404, "GET", path, nil)
}

func TestFriends(t *testing.T) {
	a := newApp(t, true)
	admin, _, _ := a.group(true)
	b := a.person("b")
	admin.want(404, "POST", "/friends/"+b.id, nil) // b has no group, so nobody can see them.
	admin.want(400, "POST", "/friends/"+admin.id, nil)
	ask := func() string {
		b.want(204, "POST", "/friends/"+admin.id, nil)
		return "/friend-requests/" + at(admin.want(200, "GET", "/notifications", nil), "friendRequests", 0, "id").(string)
	}
	request := ask()
	a.equal(size(at(b.want(200, "GET", "/friends", nil), "requested")), 1)
	b.want(404, "POST", request+"/accept", nil)
	admin.want(204, "POST", request+"/reject", nil)
	admin.want(204, "POST", ask()+"/accept", nil)
	a.equal(at(admin.want(200, "GET", "/friends", nil), "friends", 0, "id"), b.id)
	b.want(409, "POST", "/friends/"+admin.id, nil)
	admin.want(204, "DELETE", "/friends/"+b.id, nil)
	a.equal(size(at(b.want(200, "GET", "/friends", nil), "friends")), 0)
}

func TestPublicGroupsShowOnlyTotals(t *testing.T) {
	a := newApp(t, true)
	admin, _, _ := a.group(true)
	day := func(ago int) string { return time.Now().AddDate(0, 0, -ago).Format(time.DateOnly) }
	admin.want(201, "POST", "/entries", income(object{"date": day(0), "amount": 100.5}))
	admin.want(201, "POST", "/entries", income(object{"date": day(89), "amount": 10}))
	admin.want(201, "POST", "/entries", income(object{"date": day(90), "amount": 1}))
	admin.want(201, "POST", "/entries", income(object{"date": day(1), "visibility": "private"}))
	member := at(a.person("outsider").want(200, "GET", "/public-groups", nil), 0, "members", 0).(object)
	a.equal(member, object{"id": admin.id, "name": "admin", "tower": member["tower"], "color": "ink", "total": 110.5})
}

func TestDatabaseIsUnreadable(t *testing.T) {
	a := newApp(t, true)
	admin := a.person("Secretname")
	made := admin.want(201, "POST", "/group", object{"name": "Secretgroup", "isPublic": true})
	entry := at(admin.want(201, "POST", "/entries", income(object{"name": "Secretincome", "reason": "Secretreason", "date": "2031-05-06", "amount": 7654321.12})), "id").(string)
	admin.want(200, "PUT", "/entries/"+entry+"/proof?name=Secretfile.txt", "Secretcontents")
	admin.want(200, "PUT", "/me/avatar", png+"Secretphoto")
	b := a.person("other")
	b.want(204, "POST", "/public-groups/"+at(made, "id").(string)+"/request", nil)
	admin.want(204, "POST", "/join-requests/"+at(admin.want(200, "GET", "/notifications", nil), "joinRequests", 0, "id").(string)+"/accept", nil)

	var raw []byte
	for _, suffix := range []string{"", "-wal"} {
		data, err := os.ReadFile(a.file + suffix)
		if err != nil {
			t.Fatal(err)
		}
		raw = append(raw, data...)
	}
	if !bytes.Contains(raw, []byte(entry)) {
		t.Fatal("the check is not looking at the real data")
	}
	for _, secret := range []string{"Secret", "secretname", "@example.com", "2031-05-06", "7654321", "765432112", "Your request was approved", at(made, "inviteCode").(string), "\x89PNG", strings.TrimPrefix(admin.cookie, cookieName+"=")} {
		if bytes.Contains(raw, []byte(secret)) {
			t.Errorf("%q can be read in the database file", secret)
		}
	}

	// Another key does not open it, and data cannot be moved to another row.
	if err := testVault(t, 2).checkKey(a.server.db); err == nil {
		t.Error("the wrong key was accepted")
	}
	second := at(admin.want(201, "POST", "/entries", income(nil)), "id").(string)
	if _, err := a.server.db.Exec(`UPDATE entries SET data = (SELECT data FROM entries WHERE id = ?) WHERE id = ?`, entry, second); err != nil {
		t.Fatal(err)
	}
	admin.want(500, "GET", "/entries", nil)
}

func TestSeed(t *testing.T) {
	a := newApp(t, true)
	if err := a.server.seed(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := a.server.seed(t.Context()); err == nil {
		t.Fatal("seeding twice must fail")
	}
	maya := a.person("maya")
	a.equal(size(at(maya.want(200, "GET", "/group", nil), "members")), 3)
	a.equal(at(maya.want(200, "GET", "/group", nil), "isPublic"), false)
	a.equal(size(maya.want(200, "GET", "/public-groups", nil)), 4)
	a.equal(at(maya.want(200, "GET", "/notifications", nil), "waiting"), 1)
}
