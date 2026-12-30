package main

import (
	"bytes"
	"net/http"
	"path"
	"strconv"
	"strings"
)

// maxProofBytes must match MAX_PROOF_BYTES in src/proofs.ts in the frontend.
const maxProofBytes = 10 << 20

const (
	oldOffice = "\xd0\xcf\x11\xe0"
	zip       = "PK\x03\x04"
	office    = "application/vnd.openxmlformats-officedocument."
)

var images = []struct{ start, kind string }{
	{"\xff\xd8\xff", "image/jpeg"},
	{"\x89PNG\r\n\x1a\n", "image/png"},
	{"GIF8", "image/gif"},
}

// documents without a start are plain text.
var documents = map[string]struct{ start, kind string }{
	".pdf":  {"%PDF", "application/pdf"},
	".doc":  {oldOffice, "application/msword"},
	".xls":  {oldOffice, "application/vnd.ms-excel"},
	".docx": {zip, office + "wordprocessingml.document"},
	".xlsx": {zip, office + "spreadsheetml.sheet"},
	".csv":  {"", "text/csv; charset=utf-8"},
	".txt":  {"", "text/plain; charset=utf-8"},
}

// fileType works out the type from the bytes, not from what the sender claims.
// It returns "" when the file is not allowed.
func fileType(name string, data []byte) string {
	for _, image := range images {
		if bytes.HasPrefix(data, []byte(image.start)) {
			return image.kind
		}
	}
	if len(data) >= 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		return "image/webp"
	}
	document, ok := documents[strings.ToLower(path.Ext(name))]
	if !ok || !bytes.HasPrefix(data, []byte(document.start)) || (document.start == "" && bytes.IndexByte(data, 0) >= 0) {
		return ""
	}
	return document.kind
}

func writeFile(w http.ResponseWriter, kind string, data []byte) error {
	h := w.Header()
	h.Set("Content-Type", kind)
	h.Set("Content-Length", strconv.Itoa(len(data)))
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	w.Write(data) // If this fails the connection is gone, and so is the chance to send an error.
	return nil
}
