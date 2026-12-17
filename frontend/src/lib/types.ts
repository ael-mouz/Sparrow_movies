export interface MovieCard {
  id: string;
  title: string;
  year: number | null;
  rating: number | null;
  coverUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  watched: boolean;
  /** plays in full; otherwise only its trailer */
  playable: boolean;
  hasTrailer: boolean;
}

export interface MovieDetails extends MovieCard {
  summary: string | null;
  runtimeMin: number | null;
  language: string | null;
  imdbId: string | null;
  trailerKey: string | null;
  releaseDate: string | null;
  source: string;
  cast: {
    directors: string[];
    producers: string[];
    actors: { name: string; character: string | null; photoUrl: string | null }[];
  };
  commentCount: number;
  subtitles: string[];
}

export interface Comment {
  id: string;
  movieId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: { id: string; username: string; avatarUrl: string | null };
}

export interface StreamInfo {
  mode: 'direct' | 'transcode';
  duration: number | null;
  progress: number;
  peers: number;
  subtitles: { language: string; url: string }[];
  videoUrl: string;
}

export interface UserRef {
  id: string;
  username: string;
  avatarUrl: string | null;
}

export interface Ticket {
  code: string;
  seat: { row: number; col: number } | null;
  user: UserRef;
}

export interface Playback {
  position: number;
  paused: boolean;
}

export interface Room {
  id: string;
  name: string;
  startsAt: string | null;
  createdAt: string;
  maxGuests: number;
  movie: { id: string; title: string; coverUrl: string | null };
  host: { id: string; username: string };
  isHost: boolean;
  inviteCode: string | null;
  playback: Playback;
}

export interface RoomDetails extends Room {
  tickets: Ticket[];
  myTicket: Ticket;
}

export interface InvitePreview extends Omit<Room, 'inviteCode'> {
  guests: number;
  full: boolean;
  joined: boolean;
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  user: UserRef;
}

export interface CallPeer {
  socketId: string;
  userId: string;
  username: string;
}
