// Command api serves Stride's data to the web app.
package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

// loadEnv reads KEY=value lines from .env. Variables that are already set win.
func loadEnv() {
	data, err := os.ReadFile(".env")
	if err != nil {
		return
	}
	for line := range strings.Lines(string(data)) {
		key, value, ok := strings.Cut(strings.TrimSpace(line), "=")
		if _, isSet := os.LookupEnv(key); ok && !isSet && !strings.HasPrefix(key, "#") {
			os.Setenv(key, value)
		}
	}
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func run() error {
	loadEnv()
	origin := env("APP_ORIGIN", "http://localhost:5173")
	token := os.Getenv("TELEGRAM_BOT_TOKEN")
	if token == "" {
		return errors.New("TELEGRAM_BOT_TOKEN is missing. Get one from @BotFather")
	}
	s := &server{bot: newBot("https://api.telegram.org", token), secure: strings.HasPrefix(origin, "https:")}

	vault, err := newVault(os.Getenv("ENCRYPTION_KEY"))
	if err != nil {
		return err
	}
	db, err := openDB(env("DATABASE", "data/stride.db"))
	if err != nil {
		return err
	}
	defer db.Close()
	if err := vault.checkKey(db); err != nil {
		return err
	}
	s.db, s.vault = db, vault
	routes, err := s.routes(origin)
	if err != nil {
		return err
	}

	address := net.JoinHostPort(env("HOST", "127.0.0.1"), env("PORT", "8787"))
	web := &http.Server{Addr: address, Handler: routes, ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 2 * time.Minute, WriteTimeout: 2 * time.Minute, IdleTimeout: 2 * time.Minute}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go s.runBot(ctx)
	stopped := make(chan error, 1)
	go func() { stopped <- web.ListenAndServe() }()
	log.Printf("Stride API on http://%s/api", address)
	select {
	case err := <-stopped:
		return err
	case <-ctx.Done():
	}
	// Lets requests that are under way finish first.
	finish, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return web.Shutdown(finish)
}
