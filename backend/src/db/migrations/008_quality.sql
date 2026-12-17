-- Only films we may show in full: archive.org uploads after 1977 need an open licence on the item.
ALTER TABLE movies
  ADD COLUMN license_url text,
  ADD COLUMN hidden      boolean NOT NULL DEFAULT false;

UPDATE movies SET hidden = true
 WHERE source = 'archive' AND (year IS NULL OR year >= 1978);

-- titles are cleaned at the source now; let TMDb try again for the films it missed
UPDATE movies SET enriched_at = NULL WHERE source = 'archive' AND tmdb_id IS NULL AND NOT hidden;

-- what TMDb, OMDb and Wikipedia add to a film page, fetched when someone opens it
CREATE TABLE movie_extras (
  movie_id   uuid PRIMARY KEY REFERENCES movies (id) ON DELETE CASCADE,
  body       jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- typo-tolerant search on titles and on the people in them
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
ALTER TABLE movies ADD COLUMN search_text text
  GENERATED ALWAYS AS (lower(
    title || ' ' ||
    coalesce(jsonb_path_query_array(cast_json, '$.actors[*].name')::text, '') || ' ' ||
    coalesce((cast_json -> 'directors')::text, '')
  )) STORED;
CREATE INDEX movies_title_trgm ON movies USING gin (lower(title) public.gin_trgm_ops);
CREATE INDEX movies_search_trgm ON movies USING gin (search_text public.gin_trgm_ops);
CREATE INDEX movies_visible_idx ON movies (hidden, popularity DESC);
