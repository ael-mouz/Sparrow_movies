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
  trailerKey: string | null;
  /** on lists that carry it: calendar, watchlist, people */
  releaseDate?: string | null;
  progress?: { position: number; duration: number };
  remind?: boolean;
  role?: string | null;
}

export interface Personal {
  inWatchlist: boolean;
  remind: boolean;
  myRating: number | null;
  progress: { position: number; duration: number } | null;
  community: { average: number | null; count: number };
}

export interface Person {
  id: number;
  name: string;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  placeOfBirth: string | null;
  photoUrl: string | null;
  knownFor: string | null;
  films: MovieCard[];
}

export interface Stub {
  movie: MovieCard;
  watchedAt: string;
  seat: string | null;
  room: string | null;
  finished: boolean;
}

export interface YearInFilm {
  year: number;
  films: number;
  hours: number;
  together: number;
  topGenres: { genre: string; count: number }[];
  months: number[];
  favouriteSeat: string | null;
  ratings: { count: number; average: number | null };
}

export interface MovieDetails extends MovieCard {
  summary: string | null;
  runtimeMin: number | null;
  language: string | null;
  imdbId: string | null;
  releaseDate: string | null;
  source: string;
  personal?: Personal;
  cast: {
    directors: string[];
    directorIds: number[];
    producers: string[];
    actors: { name: string; character: string | null; photoUrl: string | null; personId?: number }[];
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
  /** The same file on its public host (archive.org), played from there to spare the server. */
  directUrl?: string;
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

export interface Provider {
  name: string;
  logoUrl: string | null;
}

/** What TMDb, OMDb and Wikipedia add to a film page; null when none of them knows the film. */
export interface MovieExtras {
  tagline: string | null;
  status: string | null;
  originalTitle: string | null;
  budget: number | null;
  revenue: number | null;
  homepage: string | null;
  votes: number | null;
  companies: { name: string; logoUrl: string | null }[];
  countries: string[];
  languages: string[];
  collection: { name: string; posterUrl: string | null } | null;
  certification: string | null;
  keywords: string[];
  gallery: string[];
  videos: { key: string; name: string; type: string }[];
  providers: { region: string; link: string | null; stream: Provider[]; free: Provider[]; rent: Provider[]; buy: Provider[] } | null;
  externalIds: { imdb: string | null; wikidata: string | null; facebook: string | null; instagram: string | null; twitter: string | null };
  reviews: { author: string; rating: number | null; excerpt: string; url: string | null }[];
  related: MovieCard[];
  omdb: {
    imdbRating: string | null;
    imdbVotes: string | null;
    rottenTomatoes: string | null;
    metacritic: string | null;
    awards: string | null;
    boxOffice: string | null;
    rated: string | null;
    writers: string | null;
  } | null;
  wiki: { lang: string; title: string; extract: string; url: string }[];
}
