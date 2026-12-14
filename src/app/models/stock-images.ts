/**
 * Stock photo URL helpers for the preset galleries.
 *
 * Every id below was checked by hand (HTTP 200 + visually matches its
 * category). Both CDNs send `Access-Control-Allow-Origin: *`, so the
 * images can be fetched as blobs and uploaded to the API.
 *
 *  - Unsplash: free under the Unsplash License
 *  - Pexels:   free under the Pexels License
 */

/** Unsplash photo by its `photo-…` id. */
export const unsplash = (id: string, w = 800): string =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

/** Pexels photo by its numeric id. */
export const pexels = (id: number, w = 800): string =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;

/** Thumbnail + full-size pair from either CDN. */
export function stock(src: string | number, thumbW = 600, fullW = 1600): { thumbnailUrl: string; fullUrl: string } {
  return typeof src === 'number'
    ? { thumbnailUrl: pexels(src, thumbW), fullUrl: pexels(src, fullW) }
    : { thumbnailUrl: unsplash(src, thumbW), fullUrl: unsplash(src, fullW) };
}
