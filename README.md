# stride

Private income-tower race for groups of up to three.

- [`frontend/`](frontend/README.md): the web app (React, TypeScript, Vite, Tailwind), installable on phones
- [`api/`](api/README.md): the API (Go, SQLite)
- `design/stitch/`: HTML exported from the Stitch project

Start the API first (see its README for the one-time setup), then the web app:

```sh
cd api && go run .                          # http://127.0.0.1:8787/api
cd frontend && npm install && npm run dev   # http://localhost:5173
```

The web app sends `/api` requests on to the API. When hosted, both must be served from the same address.
