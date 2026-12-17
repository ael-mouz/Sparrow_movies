-- Subtitles live in the database so they survive hosts without a persistent disk,
-- and OpenSubtitles (a few free downloads a day) is asked at most once a week per film and language.
ALTER TABLE subtitles ADD COLUMN vtt text;
ALTER TABLE subtitles ALTER COLUMN file_path DROP NOT NULL;

CREATE TABLE subtitle_lookups (
  movie_id    uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  language    text NOT NULL,
  checked_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (movie_id, language)
);
