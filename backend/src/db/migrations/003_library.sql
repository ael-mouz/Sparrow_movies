ALTER TABLE movies
  ADD COLUMN tmdb_id      int,
  ADD COLUMN imdb_id      text,
  ADD COLUMN language     text,
  ADD COLUMN enriched_at  timestamptz,
  ADD COLUMN updated_at   timestamptz NOT NULL DEFAULT now();

CREATE INDEX movies_title_idx ON movies (lower(title));
CREATE INDEX movies_popularity_idx ON movies (popularity DESC);
CREATE INDEX movies_genres_idx ON movies USING gin (genres);
CREATE INDEX movies_enrich_idx ON movies (enriched_at NULLS FIRST);
