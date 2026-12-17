-- TMDb gives every film a wide still, a trailer and a release date; its own lists
-- (in cinemas now, coming soon, popular) are kept in movie_lists.
ALTER TABLE movies ADD COLUMN backdrop_url text;
ALTER TABLE movies ADD COLUMN trailer_key text;
ALTER TABLE movies ADD COLUMN release_date date;
-- films matched before these columns existed are looked up again
UPDATE movies SET enriched_at = NULL WHERE tmdb_id IS NOT NULL;

CREATE TABLE movie_lists (
  list      text NOT NULL,
  movie_id  uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  rank      int NOT NULL,
  PRIMARY KEY (list, movie_id)
);
CREATE INDEX movie_lists_rank_idx ON movie_lists (list, rank);
