import { useState, type CSSProperties } from 'react';
import { resolveImageUrl } from '../core/api';

const FALLBACK_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none"><rect width="120" height="120" rx="12" fill="#f8fafc"/><path d="M36 44h48l-6 40H42l-6-40Z" stroke="#94a3b8" stroke-width="3" stroke-linejoin="round"/><path d="M48 44v-6a12 12 0 0 1 24 0v6" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/></svg>`,
  );

export function ProductImage({
  src,
  alt,
  className,
  style,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [broken, setBroken] = useState(false);
  const resolved = resolveImageUrl(src);
  const url = !broken && resolved.length > 0 ? resolved : FALLBACK_SVG;
  return <img src={url} alt={alt} className={className} style={style} onError={() => setBroken(true)} />;
}
