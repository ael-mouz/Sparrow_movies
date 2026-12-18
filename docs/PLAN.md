# Gloam: architecture and phases

This repo is the single home for the project. It merges three earlier repos
with their full git history:

| Old repo | Where its history lives | What happened to the code |
|---|---|---|
| `Sparrow_movies` (renamed `gloam`) | root history, code moved to `frontend/` | rebuilt on Vite + TypeScript (Phase 0) |
| `YTSwebsite` | merged into `legacy/ytswebsite/`, then removed | used the YTS API, which the subject forbids (not a legal source) |
| `webtorrentTEST` | merged into `legacy/webtorrent-test/`, then removed | used `webtorrent`, which the subject bans |

`git log -- legacy/` shows the old work if you need it.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS 4, React Router, TanStack Query, i18next | fast dev server, no CRA warnings, typed API calls, multi-language |
| 3D cinema | three.js via @react-three/fiber + drei | declarative 3D in React; 2D mode is plain CSS/SVG |
| Backend | Node 22, Express 5, TypeScript, zod validation | one language end to end |
| Database | PostgreSQL 16 with `pg` and parameterized queries only | no SQL injection by construction |
| Auth | argon2id password hashes, httpOnly session cookie (JWT), Passport strategies for 42 + GitHub (+ Google bonus), email reset links via nodemailer (Mailpit in dev) | subject III.1 |
| Public API | OAuth2 `client_credentials` on `POST /oauth/token`, Bearer tokens | subject III.4 |
| Torrent | **our own** BitTorrent client: bencode, HTTP/UDP trackers, peer wire protocol, sequential piece picking | webtorrent/peerflix/pulsar are banned |
| Video | ffmpeg (spawned, non-blocking) remuxes/transcodes mkv/avi to fragmented mp4/webm on the fly; HTTP range streaming | subject III.3 |
| Subtitles | OpenSubtitles REST API (free key) + `.srt` files shipped inside archive.org items, served as WebVTT | subject III.3 |
| Sources | archive.org (Feature Films collection, torrents at `/download/<id>/<id>_archive.torrent`) + publicdomaintorrents.info + the Blender open films (webtorrent.io torrents) | legal sources, at least two |
| Metadata | TMDb (free key), OMDb fallback | ratings, cast, posters |
| Realtime | Socket.IO for rooms, seats, chat, playback sync; WebRTC mesh for voice/video calls (Socket.IO as signaling, public STUN) | private watch rooms |
| Jobs | in-process scheduler: delete movies unwatched for 30 days | subject III.3 |
| Dev/run | docker compose: `db`, `backend`, `frontend`, `mailpit` | one command to run for the defense |

All secrets live in `.env` (git-ignored). `.env.example` lists every key with no values.

## Layout

```
frontend/          Vite React app
backend/
  src/
    config/        env loading and validation
    db/            pool, migrations (plain SQL)
    auth/          local + OAuth providers, sessions, reset mail
    users/         profile, avatar upload (type + size checked)
    movies/        search across sources, metadata, watched state
    comments/
    torrent/       own BitTorrent client
    stream/        range streaming + ffmpeg conversion, subtitles
    rooms/         watch rooms, tickets, seats, chat, call signaling
    api/           public REST API (OAuth2 client credentials)
docs/
docker-compose.yml
```

## Phases (one PR each)

0. **Monorepo** — merge the repos, move to Vite + TS, backend skeleton, Postgres migrations, docker compose, CI (lint, type check, tests).
1. **Accounts** — register / login / logout, 42 + GitHub OAuth, reset password mail, preferred language, profile edit, avatar upload, public profiles.
2. **Library** — search across archive.org, Public Domain Torrents and the Blender films, popular list when no search, thumbnails (name, year, rating, cover, watched badge), infinite scroll, sort and filter, movie page with cast and comments.
3. **Streaming** — own torrent client, stream while downloading, ffmpeg for mkv, subtitles, 30-day cleanup.
4. **Public API** — OAuth2 token endpoint and every route in III.4 with correct status codes, plus docs that show it is RESTful.
5. **Cinema UI** — cinema-themed design (from the Figma draft), lobby → hall → screen flow, 2D/3D toggle.
   Streaming-site patterns as inspiration (in the spirit of sites like Cineby, without copying their brand or assets): full-width hero with backdrop and a watch button, horizontal poster rows, posters that expand with details on hover, slim translucent top bar, dark theme with one accent color.
6. **Watch rooms (bonus)** — host a private room, invite links that issue tickets, seat map with live seat picking, synced playback, text chat, voice/video calls.

The subject only grades bonus work if the mandatory part is perfect, so phases 1–4 come first and every phase must keep the browser console free of errors and warnings.
