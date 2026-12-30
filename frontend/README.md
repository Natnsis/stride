# Stride web app

```sh
npm install
npm run dev
npm run build
npm run preview   # serves the build, with offline support
```

- `src/pages`: Sign-in, Board, Activity, Group settings
- `src/store.tsx`: loads everything from the API and makes changes through it
- `src/api.ts`: sends requests

The API must be running. `/api` is passed on to `http://127.0.0.1:8787` in development.

It can be installed as an app. Browsers only allow that over HTTPS or on `localhost`, and the dev server has no offline support.
Offline, the app opens but cannot load data.

## Deploying

`npm run deploy` builds the app and puts it on Cloudflare. `worker/index.ts` passes `/api` on to the API server, whose address is
the secret `API_ORIGIN` (`npx wrangler secret put API_ORIGIN`).
