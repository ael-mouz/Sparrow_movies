-- Personal cinema: where you stopped, which seat you sat in, your watchlist and your ratings.
ALTER TABLE watched
  ADD COLUMN position_s  integer NOT NULL DEFAULT 0,
  ADD COLUMN duration_s  integer,
  ADD COLUMN finished    boolean NOT NULL DEFAULT false,
  ADD COLUMN seat        text,
  ADD COLUMN room_id     uuid REFERENCES rooms(id) ON DELETE SET NULL;
CREATE INDEX watched_user_idx ON watched (user_id, watched_at DESC);

CREATE TABLE watchlist (
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id  uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  remind    boolean NOT NULL DEFAULT false,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, movie_id)
);
CREATE INDEX watchlist_user_idx ON watchlist (user_id, added_at DESC);

CREATE TABLE ratings (
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id  uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  stars     smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  rated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, movie_id)
);
CREATE INDEX ratings_movie_idx ON ratings (movie_id);

-- credits now keep TMDb person ids, so people pages can link: fetch details again
UPDATE movies SET enriched_at = NULL WHERE tmdb_id IS NOT NULL;
