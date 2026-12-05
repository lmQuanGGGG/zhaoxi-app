import { getImageProps } from "next/image";

// Partner uploads live on Vercel Blob as full-size originals (often 100–500 KB); local
// /public images can be several MB. Keep this list in sync with images.remotePatterns.
const REMOTE_OPTIMIZABLE = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\//i;
const LOCAL_OPTIMIZABLE = /^\/(?!\/|_next\/|api\/)[^?#]+\.(png|jpe?g|webp|avif|gif)$/i;

/**
 * URL of a resized, re-encoded (WebP/AVIF) copy of an image rendered at `cssWidth` CSS
 * pixels, for use in <img src> or CSS background-image. Unknown hosts, SVG and data URLs
 * are returned unchanged.
 */
export function thumbnailSrc<T extends string | null | undefined>(src: T, cssWidth: number): T | string {
  if (!src || !(REMOTE_OPTIMIZABLE.test(src) || LOCAL_OPTIMIZABLE.test(src))) return src;
  try {
    return getImageProps({ src, alt: "", width: cssWidth, height: cssWidth, quality: 75 }).props.src;
  } catch {
    return src;
  }
}
