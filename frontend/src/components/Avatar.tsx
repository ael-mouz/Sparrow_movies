export function Avatar({ url, name, size = 40 }: { url: string | null; name: string; size?: number }) {
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  // a stable warm hue per name, so people are easy to tell apart
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full font-display font-bold uppercase text-night"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `oklch(0.8 0.1 ${hue})` }}
    >
      {name.slice(0, 1)}
    </span>
  );
}
