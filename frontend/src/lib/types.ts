export interface MovieCard {
  id: string;
  title: string;
  year: number | null;
  rating: number | null;
  coverUrl: string | null;
  genres: string[];
  watched: boolean;
}

export interface MovieDetails extends MovieCard {
  summary: string | null;
  runtimeMin: number | null;
  language: string | null;
  imdbId: string | null;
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
}
