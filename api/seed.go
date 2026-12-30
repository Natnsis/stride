package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"strings"
	"time"
)

//go:embed sample
var samplePhotos embed.FS

type samplePerson struct {
	name, color string
	// days ago, name, reason, amount
	entries []sampleEntry
}

type sampleEntry struct {
	daysAgo      int
	name, reason string
	amount       float64
}

// seed fills an empty development database with made-up people. Sign in as maya@example.com to see it.
func (s *server) seed(ctx context.Context) error {
	if !s.devLogin {
		return errors.New("seed is for local development, and needs DEV_LOGIN=1")
	}
	groups := []struct {
		name   string
		people []samplePerson
	}{
		{"Trio Ledger 2027", []samplePerson{
			{"Maya Lin", "indigo", []sampleEntry{{0, "Design Retainer", "Q1 milestone payout saved", 20000}, {4, "Logo Package", "Bakery rebrand, final files", 1500}, {8, "Advisory Sprint", "Architecture review fee", 10000}, {23, "Workshop Fee", "Weekend systems session", 2000}, {34, "Consulting Retainer", "Monthly advisory hours", 4500}, {61, "Template Sales", "Dashboard kit, first batch", 3000}, {73, "Speaking Fee", "Design meetup", 2500}, {94, "Holiday Shop", "Gift card designs", 5000}, {108, "Site Refresh", "Local gym website", 6500}}},
			{"David Okafor", "orange", []sampleEntry{{1, "Code Audit", "Payments service review", 7500}, {4, "Contract Work", "Backend migration, phase one", 16000}, {5, "Support Plan", "Monthly support contract", 2500}, {18, "Plugin Licence", "Team licence renewal", 3000}, {40, "Salary Savings", "Set aside from pay", 8000}, {66, "Year-End Bonus", "Paid by employer", 6000}, {80, "Tutoring", "Four evening sessions", 2000}}},
			{"Elena Rostova", "orchid", []sampleEntry{{2, "Poster Commission", "Theatre season poster", 4000}, {17, "Print Sales", "Seasonal collection", 11000}, {26, "Studio Workshop", "Two-day printmaking class", 5000}, {38, "Gallery Sale", "Three framed originals", 14000}, {52, "Teaching", "Course fee", 7000}, {66, "Image Licensing", "Annual licence to a publisher", 9000}}},
		}},
		{"Builders Trio", []samplePerson{
			{"Amara Bello", "teal", []sampleEntry{{2, "Kitchen Refit", "Final stage payment", 18000}, {31, "Loft Conversion", "Second instalment", 28000}}},
			{"Tomas Novak", "coral", []sampleEntry{{11, "Timber Frame", "Garden studio build", 21000}, {47, "Stair Joinery", "Oak staircase, fitted", 17000}}},
			{"Priya Nair", "violet", []sampleEntry{{7, "Floor Plans", "Two family homes", 15000}, {54, "Permit Package", "Drawings and filing", 13000}}},
		}},
		{"Indie Founders", []samplePerson{
			{"Leo Martins", "lime", []sampleEntry{{1, "App Subscriptions", "Monthly payout", 14000}, {29, "App Subscriptions", "Monthly payout", 13000}, {60, "App Subscriptions", "Monthly payout", 12000}}},
			{"Hana Sato", "rose", []sampleEntry{{13, "Course Launch", "First cohort", 17000}, {45, "Newsletter Sponsor", "Four issues", 8000}}},
		}},
		{"Night Shift", []samplePerson{
			{"Omar Haddad", "sky", []sampleEntry{{3, "Overtime", "Ward cover", 17500}, {65, "Tutoring", "Exam season", 4500}}},
			{"Grace Kim", "gold", []sampleEntry{{10, "Translation", "Medical leaflets", 11000}, {51, "Night Rota", "Extra shifts", 8000}}},
			{"Felix Braun", "emerald", []sampleEntry{{16, "Sound Design", "Short film score", 16000}, {39, "Studio Hire", "Six sessions", 10000}}},
		}},
		{"Market Street", []samplePerson{
			{"Sofia Rossi", "ruby", []sampleEntry{{8, "Stall Sales", "Two weeks", 7000}, {36, "Catering", "Wedding for ninety", 18000}}},
			{"Daniel Cohen", "amber", []sampleEntry{{12, "Wholesale Order", "Three local shops", 18000}, {48, "Online Shop", "Monthly orders", 11000}}},
		}},
	}

	isFirst := true
	err := s.inTx(ctx, func(tx *sql.Tx) error {
		var users int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM users`).Scan(&users); err != nil {
			return err
		}
		if users > 0 {
			return errors.New("the database already has people in it, so nothing was added")
		}
		add := func(p samplePerson) (string, error) {
			first := strings.ToLower(strings.Fields(p.name)[0])
			id, err := s.saveUser(ctx, tx, identity{"dev:" + first + "@example.com", p.name, nil})
			if err != nil {
				return "", err
			}
			if _, err := exec(ctx, tx, `UPDATE users SET color = ? WHERE id = ?`, p.color, id); err != nil {
				return "", err
			}
			if photo, err := samplePhotos.ReadFile("sample/avatar-" + first + ".jpg"); err == nil {
				if _, err := exec(ctx, tx, `INSERT INTO avatars (user_id, data, version) VALUES (?, ?, 1)`, id, s.vault.seal("avatar "+id, photo)); err != nil {
					return "", err
				}
			}
			for _, x := range p.entries {
				data := entryData{time.Now().AddDate(0, 0, -x.daysAgo).Format(time.DateOnly), x.name, x.reason, x.amount}
				if err := s.addEntry(ctx, tx, id, entry{ID: rand.Text(), entryData: data, Visibility: "approved"}); err != nil {
					return "", err
				}
			}
			return id, nil
		}
		for _, sample := range groups {
			g := &group{id: rand.Text(), name: sample.name, inviteCode: newInviteCode(), isPublic: !isFirst} // Your own group starts private, like any new one.
			for i, p := range sample.people {
				id, err := add(p)
				if err != nil {
					return err
				}
				if i == 0 {
					g.adminID = id
					if err := s.addGroup(ctx, tx, g); err != nil {
						return err
					}
				}
				if err := s.join(ctx, tx, id, g); err != nil {
					return err
				}
			}
			if isFirst {
				isFirst = false
				applicant, err := add(samplePerson{name: "Jonas Weber", color: "olive"})
				if err != nil {
					return err
				}
				if _, err := exec(ctx, tx, `INSERT INTO join_requests (id, user_id, group_id, created_at) VALUES (?, ?, ?, ?)`, rand.Text(), applicant, g.id, now()); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err == nil {
		fmt.Println("Added sample people. Sign in as maya@example.com, david@example.com or any other first name.")
	}
	return err
}
