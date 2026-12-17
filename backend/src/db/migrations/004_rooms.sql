-- Private watch rooms: a host picks a movie, shares an invite link, guests get a ticket and a seat.
CREATE TABLE rooms (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id      uuid NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  name          text NOT NULL,
  starts_at     timestamptz,
  invite_code   text NOT NULL UNIQUE,
  max_guests    integer NOT NULL DEFAULT 20,
  -- playback as last set by the host
  position_s    double precision NOT NULL DEFAULT 0,
  paused        boolean NOT NULL DEFAULT true,
  state_at      timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rooms_host_idx ON rooms (host_id);

CREATE TABLE room_tickets (
  room_id     uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code        text NOT NULL UNIQUE,
  seat_row    integer,
  seat_col    integer,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id),
  CHECK ((seat_row IS NULL) = (seat_col IS NULL))
);
CREATE UNIQUE INDEX room_tickets_seat_idx ON room_tickets (room_id, seat_row, seat_col) WHERE seat_row IS NOT NULL;
CREATE INDEX room_tickets_user_idx ON room_tickets (user_id);

CREATE TABLE room_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX room_messages_room_idx ON room_messages (room_id, created_at DESC);
