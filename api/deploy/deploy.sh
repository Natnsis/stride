#!/bin/sh
# Builds the API and puts it on the server: deploy/deploy.sh root@server
set -eu
server=${1:?usage: deploy/deploy.sh user@server}
cd "$(dirname "$0")/.."
go vet ./... && go test ./...
out=$(mktemp)
trap 'rm -f "$out"' EXIT
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags='-s -w' -o "$out" .
scp -q "$out" "$server:/opt/stride-api/server.new"
# Goes back to the previous version when the new one does not answer.
ssh "$server" 'set -e
cd /opt/stride-api
chmod 755 server.new
[ ! -f server ] || cp server server.old
mv server.new server
systemctl restart stride-api
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 1
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then echo "Stride API is running"; exit 0; fi
done
echo "The new version did not start" >&2
journalctl -u stride-api -n 20 --no-pager >&2
if [ -f server.old ]; then mv server.old server; systemctl restart stride-api; echo "Went back to the previous version" >&2; fi
exit 1'
