# Stride API

Go with SQLite. Data, including proof files and photos, is in `data/stride.db`.

```sh
cp .env.example .env   # then fill in the bot token and the key
go run .           # http://127.0.0.1:8787/api
go test ./...
```

Signing in sets a session cookie. Errors come back as `{ "error": "message" }`.

| Request | Does |
| --- | --- |
| `POST /auth/telegram/start` | Begin a sign-in: gives the link to the bot, and an `attempt` for the browser to keep |
| `POST /auth/telegram/verify` `{attempt, code}` | Finish it with the code the bot sent |
| `POST /auth/sign-out` | Sign out |
| `GET`, `PATCH /me` | Your name, color and tower |
| `PUT`, `DELETE /me/avatar` | Change your photo (the body is the image, up to 1 MB), or remove it |
| `GET /users/:id/avatar` | Someone's uploaded photo |
| `GET`, `POST`, `PATCH /group` | Your group with its members and approved entries |
| `POST /group/join` `{code}` | Join by invite code, leaving your current group |
| `POST /group/leave` | Leave. The next member becomes admin |
| `DELETE /group/members/:id` | Remove someone (admin) |
| `GET /public-groups` | Public Group Races, with each person's total for the last 90 days |
| `POST`, `DELETE /public-groups/:id/request` | Ask to join, or take it back |
| `POST /join-requests/:id/accept` or `/reject` | Answer an applicant (admin) |
| `GET /entries` | Your entries, newest first |
| `POST /entries`, `PATCH`, `DELETE /entries/:id` | Change your entries |
| `PUT /entries/:id/proof?name=` | Upload a proof. The body is the file, up to 10 MB |
| `GET`, `DELETE /entries/:id/proof` | View or download it, or remove it |
| `GET /friends`, `POST`, `DELETE /friends/:id` | Friends and requests |
| `POST /friend-requests/:id/accept` or `/reject` | Answer a friend request |
| `GET /notifications`, `POST /notifications/read` | The bell |

## Who can see what

- Private entries are only ever sent to their owner.
- Approved entries and their proofs are only sent to people in the same group.
- People outside a public group see names, towers, colors and totals.

## Signing in with Telegram

1. The web app opens the bot with a link that works for 10 minutes, for the first Telegram account that uses it.
2. New people share their phone number with the bot. Only their own number is accepted.
3. The bot sends a 6-digit code. It works for 5 minutes, for 5 tries, once, and only in the browser that asked.

Accounts belong to the Telegram id, since phone numbers change hands. The server asks Telegram for messages, so it needs no
public address, but only one server at a time can run with the same bot token. Use a separate bot for development.

## Encryption

Phone numbers, names, photos, group names, invite codes, entries, amounts, proofs and notices are encrypted (AES-256-GCM) before they
reach the database. The key is `ENCRYPTION_KEY`, which is never stored in it, so a stolen database or backup cannot be read.

- Whoever has both the server's key and the database can read the data. This is not end-to-end encryption.
- Not encrypted: ids, who is in which group, who is friends with whom, which entries are private, tower and color, file sizes, and times.
- Losing the key loses all data. The server refuses to start with the wrong one.

## Deploying

`deploy/deploy.sh root@server` tests, builds and installs a new version, and goes back to the previous one if it does not start.

First time on a server: create a `stride-api` system user and `/opt/stride-api`, put the settings from `.env.example` in
`/etc/stride-api.env` (readable by root only, `APP_ORIGIN` set to the public address, `DATABASE=/var/lib/stride-api/stride.db`),
install `deploy/stride-api.service` and `deploy/nginx.conf`, then run `certbot --nginx`.
