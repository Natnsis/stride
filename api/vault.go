package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
)

// vault encrypts what goes into the database. Its key is kept outside the database,
// so a copy of the database alone cannot be read.
type vault struct {
	aead     cipher.AEAD
	indexKey []byte
}

func newVault(encoded string) (*vault, error) {
	key, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(key) != 32 {
		return nil, errors.New("ENCRYPTION_KEY must be 32 random bytes in base64. Make one with: openssl rand -base64 32")
	}
	dataKey, err := hkdf.Key(sha256.New, key, nil, "stride data", 32)
	if err != nil {
		return nil, err
	}
	indexKey, err := hkdf.Key(sha256.New, key, nil, "stride index", 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(dataKey)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	return &vault{aead, indexKey}, nil
}

// seal encrypts data. `where` names the row it belongs to, so it cannot be moved to another row.
func (v *vault) seal(where string, data []byte) []byte {
	return v.aead.Seal(nil, nil, data, []byte(where))
}

func (v *vault) open(where string, sealed []byte) ([]byte, error) {
	data, err := v.aead.Open(nil, nil, sealed, []byte(where))
	if err != nil {
		return nil, fmt.Errorf("cannot decrypt %s: %w", where, err)
	}
	return data, nil
}

func (v *vault) sealJSON(where string, value any) []byte {
	data, err := json.Marshal(value)
	if err != nil {
		panic(err) // Only plain structs and strings are passed in.
	}
	return v.seal(where, data)
}

func (v *vault) openJSON(where string, sealed []byte, into any) error {
	data, err := v.open(where, sealed)
	if err != nil {
		return err
	}
	return json.Unmarshal(data, into)
}

// index turns a value into a fingerprint, so a row can be found without storing the value.
func (v *vault) index(kind, value string) string {
	mac := hmac.New(sha256.New, v.indexKey)
	mac.Write([]byte(kind + ":" + value))
	return hex.EncodeToString(mac.Sum(nil))
}

// checkKey stops the server from starting with a different key than the database was made with.
func (v *vault) checkKey(db *sql.DB) error {
	if _, err := db.Exec(`INSERT INTO key_check (id, sealed) VALUES (1, ?) ON CONFLICT DO NOTHING`, v.seal("key check", nil)); err != nil {
		return err
	}
	var sealed []byte
	if err := db.QueryRow(`SELECT sealed FROM key_check`).Scan(&sealed); err != nil {
		return err
	}
	if _, err := v.open("key check", sealed); err != nil {
		return errors.New("ENCRYPTION_KEY is not the key this database was made with")
	}
	return nil
}
