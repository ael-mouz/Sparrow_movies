import { useEffect, useState } from 'react';

/** The average colour of an image (our own proxy, so the canvas can read it), for tinting a page. */
export function useImageTone(url: string | null | undefined) {
  const [tone, setTone] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 8;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, 8, 8);
        const d = g.getImageData(0, 0, 8, 8).data;
        let r = 0, gr = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]!;
          gr += d[i + 1]!;
          b += d[i + 2]!;
        }
        const n = d.length / 4;
        if (alive) setTone(`rgb(${Math.round(r / n)} ${Math.round(gr / n)} ${Math.round(b / n)})`);
      } catch {
        // an image we can't read leaves the page untinted
      }
    };
    img.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return tone;
}
