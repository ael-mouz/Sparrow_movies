# Sparrow — Hypertube

A web app to search and stream legally distributable films over BitTorrent, styled as a cinema.
Built for the 42 *Hypertube* subject, plus watch rooms with tickets, seats, chat and calls.

See [docs/PLAN.md](docs/PLAN.md) for the architecture and phases.

## Run it

```sh
cp .env.example .env   # fill in the values; never commit .env
docker compose up --build
```

App on http://localhost:8080, dev mail inbox on http://localhost:8025.

## Develop

```sh
npm install
npm run migrate --workspace backend   # needs Postgres and DATABASE_URL in .env
npm run dev                            # API on :3000, Vite on :5173 (proxies /api)
npm run lint && npm run typecheck && npm test
```

## Repo history

This repo absorbed `YTSwebsite` and `webtorrentTEST` with their full history (see `git log -- legacy/`).
Their code was removed from the tree because it relied on the YTS API and the `webtorrent` library,
both forbidden by the subject.
