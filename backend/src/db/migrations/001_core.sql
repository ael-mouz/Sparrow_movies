CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  username      citext NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z0-9_.-]{3,30}$'),
  first_name    text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 50),
  last_name     text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 50),
  password_hash text,                       -- argon2id; NULL for OAuth-only accounts
  avatar_path   text,
  language      text NOT NULL DEFAULT 'en' CHECK (language ~ '^[a-z]{2}$'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE oauth_identities (
  provider     text NOT NULL,              -- '42', 'github', ...
  provider_uid text NOT NULL,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_uid)
);

CREATE TABLE password_resets (
  token_hash text PRIMARY KEY,             -- sha256 of the token sent by mail
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);

CREATE TABLE movies (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL,             -- 'archive', 'legittorrents'
  source_id     text NOT NULL,
  title         text NOT NULL,
  year          int,
  rating        numeric(3,1),
  runtime_min   int,
  summary       text,
  cover_url     text,
  genres        text[] NOT NULL DEFAULT '{}',
  cast_json     jsonb NOT NULL DEFAULT '{}',
  torrent_url   text,
  info_hash     text,
  popularity    bigint NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_id)
);

CREATE TABLE downloads (
  movie_id      uuid PRIMARY KEY REFERENCES movies(id) ON DELETE CASCADE,
  status        text NOT NULL CHECK (status IN ('pending', 'downloading', 'complete', 'error')),
  file_path     text,
  size_bytes    bigint,
  last_watched  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subtitles (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movie_id  uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  language  text NOT NULL,
  file_path text NOT NULL,
  UNIQUE (movie_id, language)
);

CREATE TABLE watched (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id   uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  watched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, movie_id)
);

CREATE TABLE comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movie_id   uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comments_movie_idx ON comments (movie_id, created_at DESC);

-- OAuth2 client_credentials for the public API
CREATE TABLE api_clients (
  client_id     text PRIMARY KEY,
  secret_hash   text NOT NULL,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now()
);
