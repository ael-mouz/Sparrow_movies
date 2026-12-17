import type { ReactNode } from 'react';

/** The official trailer, from YouTube's privacy-enhanced player. */
export function Trailer({ youtubeKey, title, topLeft }: { youtubeKey: string; title: string; topLeft?: ReactNode }) {
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeKey)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  return (
    <div className="relative grid size-full place-items-center bg-black">
      <iframe
        src={src}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video max-h-full w-full max-w-[calc(100dvh*16/9)]"
      />
      {topLeft && <div className="absolute left-4 top-4 sm:left-5 sm:top-5">{topLeft}</div>}
    </div>
  );
}
