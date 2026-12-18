<div align="center">

<img src="frontend/public/favicon.svg" width="64" alt="" />

# Gloam

**A private cinema for you and your friends.**
Browse new releases and free classics, stream full films straight from BitTorrent, and send a ticket so friends take their seats in the same hall, in sync.

[Open Gloam](https://gloam-cinema.vercel.app) · [API docs](https://gloam-cinema.vercel.app/developers) · [Architecture](docs/PLAN.md)

[![CI](https://github.com/ael-mouz/gloam/actions/workflows/ci.yml/badge.svg)](https://github.com/ael-mouz/gloam/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-20232a?logo=react)
![Node 22](https://img.shields.io/badge/Node-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)

<img src="docs/screenshots/film.jpg" alt="Dune: Part Three on Gloam, with its poster, rating, summary and a Watch trailer button over the film's backdrop" width="900" />

</div>

## What it does

| | |
|---|---|
| **Stream full films** | Public-domain and Creative Commons films from archive.org, Public Domain Torrents and the Blender studio play while they download, through a BitTorrent client written from scratch for this project. ffmpeg turns mkv and avi into a stream the browser can play. |
| **Watch together** | Host a room, share one invite link, and everyone picks a seat on a live seat map. Playback stays in sync, with chat, live reactions, and voice and video calls over WebRTC. |
| **A 3D hall** | Switch the player from the flat screen to a three.js cinema and watch from your own seat. |
| **Find a film fast** | Moods, a Top 10, rows of new releases, fuzzy search on <kbd>Ctrl</kbd> <kbd>K</kbd>, and trailers that play when you rest on a poster. |
| **Rich film pages** | Cast, stills, trailers and clips from TMDb, IMDb and Rotten Tomatoes ratings from OMDb, and subtitles from OpenSubtitles. |
| **Your cinema history** | A watchlist, release reminders, a ticket stub for every film you finish, and a year in review. |
| **Accounts** | Email and password, or one click with 42 or GitHub. Password reset by email. English and French. |
| **Public API** | OAuth2 client credentials, documented on its own [developers page](https://gloam-cinema.vercel.app/developers). |

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/hover.jpg" alt="Hover card on the Dune: Part Two poster, with its still, rating, genres and a More info button" /></td>
    <td width="50%"><img src="docs/screenshots/search.jpg" alt="Search palette with the three Dune films for the query dune" /></td>
  </tr>
  <tr>
    <td>Rest on a poster and a card opens with the trailer, muted.</td>
    <td><kbd>Ctrl</kbd> <kbd>K</kbd> finds a film by title, cast or director, typos included.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/cast.jpg" alt="Dune: Part Three details: release date, director, running time, rating and a scrollable cast row" /></td>
    <td><img src="docs/screenshots/landing.jpg" alt="Landing page: a private cinema for you and your friends, beside a cinema hall" /></td>
  </tr>
  <tr>
    <td>Every film page has its details, a rating and a scrollable cast.</td>
    <td>The landing page for people who are not signed in yet.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/developers.jpg" alt="Developers page with a quick start, copyable curl examples and a side navigation" /></td>
    <td><img src="docs/screenshots/not-found.jpg" alt="404 page drawn as a void cinema ticket" /></td>
  </tr>
  <tr>
    <td>The developers page: quick start, credentials and every endpoint.</td>
    <td>Errors are void cinema tickets, with a fix for stale deploys built in.</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  B[Browser<br/>React 19 + Vite] -->|/api via rewrite| V[Vercel<br/>static app]
  B -->|video, Socket.IO| A[Express 5 API<br/>Render]
  V --> A
  A --> P[(PostgreSQL<br/>Neon)]
  A --> T[Own BitTorrent client<br/>trackers + peer wire]
  T --> S[archive.org, Public Domain Torrents<br/>and Blender film swarms]
  A --> F[ffmpeg<br/>remux / transcode]
  A --> M[TMDb · OMDb · OpenSubtitles]
  B <-->|WebRTC calls| B2[Friends' browsers]
```

- **Streaming.** The backend speaks the BitTorrent protocol itself (bencode, HTTP and UDP trackers, peer wire, sequential piece picking), so playback starts before the download ends. Files the browser can play are served with HTTP range requests; others go through ffmpeg on the fly. Films nobody watched for 30 days are deleted.
- **Rooms.** Socket.IO carries seats, chat, reactions and the play clock. Calls are a WebRTC mesh that uses the same socket for signalling.
- **Security.** argon2id password hashes, an httpOnly session cookie, parameterised SQL only, zod validation on every input, rate limits, and checked uploads.

## Stack

| Layer | Tools |
|---|---|
| Web app | React 19, Vite, TypeScript, Tailwind CSS 4, React Router, TanStack Query, i18next, three.js with React Three Fiber |
| API | Node 22, Express 5, zod, Passport (42, GitHub), Socket.IO, nodemailer |
| Data | PostgreSQL 16 with `pg` and plain SQL migrations |
| Media | Own BitTorrent client, ffmpeg, WebVTT subtitles |
| Hosting | Vercel (web app), Render (API), Neon (database), Resend (mail), all on free plans |
| Quality | Vitest, ESLint, `tsc --strict`, GitHub Actions on every push |

## Run it locally

You need Node 22 and Docker.

```sh
git clone https://github.com/ael-mouz/gloam.git && cd gloam
cp .env.example .env          # fill in the values; never commit .env
docker compose up --build
```

The app opens on http://localhost:8080 and the dev mail inbox on http://localhost:8025.

To work on the code without Docker:

```sh
npm install
npm run migrate --workspace backend   # needs Postgres and DATABASE_URL in .env
npm run dev                           # API on :3000, Vite on :5173 (proxies /api)
npm run lint && npm run typecheck && npm test
```

### Environment

Every key is listed, without values, in [`.env.example`](.env.example).

| Key | What it is for |
|---|---|
| `DATABASE_URL` | Postgres connection |
| `SESSION_SECRET` | Signs the session cookie (`openssl rand -hex 32`) |
| `FORTYTWO_CLIENT_ID`, `FORTYTWO_CLIENT_SECRET` | Sign in with 42 |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Sign in with GitHub |
| `PUBLIC_URL`, `OAUTH_CALLBACK_URL` | Address of the web app; optional older address the sign-in apps still call back to |
| `SMTP_*`, `MAIL_FROM` | Password reset mail |
| `TMDB_API_KEY`, `OMDB_API_KEY`, `OPENSUBTITLES_API_KEY` | Film data, ratings and subtitles (free keys) |
| `VITE_API_URL` | API origin when the web app is hosted on another domain |
| `DIRECT_PLAYBACK` | `archive` lets the browser play archive.org files directly; set `off` to force the torrent stream |

## Project layout

```
frontend/   React app: pages, cinema components, 3D hall, i18n
backend/    Express API
  src/auth      local and OAuth sign-in, sessions, reset mail
  src/movies    catalogue, sources, metadata, extras
  src/torrent   own BitTorrent client
  src/stream    range streaming, ffmpeg, subtitles, cleanup
  src/rooms     rooms, tickets, seats, chat, call signalling
  src/api       public REST API (OAuth2 client credentials)
docs/       architecture plan, API reference, screenshots
```

## Legal sources only

Full films come only from sources that may share them: public-domain and Creative Commons films on archive.org, the public-domain catalog of [Public Domain Torrents](https://www.publicdomaintorrents.info), and the Blender studio's open films (Sintel, Big Buck Bunny, Tears of Steel, Cosmos Laundromat) through the torrents [WebTorrent hosts](https://webtorrent.io/free-torrents). Recent releases show their TMDb details and official trailers, never the film itself.

## Background

Gloam started as the 42 school *Hypertube* project and grew into a social cinema. This repository merges the earlier `Sparrow_movies`, `YTSwebsite` and `webtorrentTEST` repositories with their full history (`git log -- legacy/`). Their old code was removed because it relied on the YTS API and the `webtorrent` library, both forbidden by the subject.

Film data and images come from [TMDb](https://www.themoviedb.org/). Gloam uses the TMDb API but is not endorsed or certified by TMDb.
