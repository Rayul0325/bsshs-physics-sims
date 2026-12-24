// A colour read from a PhET picture (an Image node's bitmap): the scenes paint their 3D bodies in the colour PhET's own art has, so the
// sampler is shared. Pure counting (`pixelColour`, node-testable) and the browser part (`pictureColour`: draws the image small and reads it).
import { Color, SRGBColorSpace } from 'three';

/** Defaults: opaque pixels only (antialiased edges are below 200), no outline ink (luma < 40), no white cut, the median of each channel. */
export const PICTURE_DEFAULTS = Object.freeze( { minAlpha: 200, minLuma: 40, whiteCut: null, stat: 'median', minCount: 1, size: 64 } );
export const PICTURE_STATS = Object.freeze( [ 'median', 'mean', 'darkHalf' ] );

/** Luma of an sRGB byte triple (the samplers' 0.3 / 0.59 / 0.11 weights). */
export const lumaOf = ( r, g, b ) => 0.3 * r + 0.59 * g + 0.11 * b;

/**
 * The colour of the kept pixels of RGBA bytes, as sRGB { r, g, b } in 0..1, or null when fewer than `minCount` pixels are kept.
 * Kept: alpha >= minAlpha, luma >= minLuma, and (with `whiteCut`) not a near-white pixel (min channel > whiteCut: a sign bar, a glare).
 * stat: `median` (per channel), `mean`, or `darkHalf` (the mean of the darker half by luma: the body colour without shading highlights).
 * @param {ArrayLike<number>} data - RGBA bytes (ImageData.data)
 * @param {{ minAlpha?: number, minLuma?: number, whiteCut?: number|null, stat?: string, minCount?: number }} [o]
 * @returns {{ r: number, g: number, b: number, count: number }|null}
 */
export function pixelColour( data, o = {} ) {
  const { minAlpha, minLuma, whiteCut, stat, minCount } = { ...PICTURE_DEFAULTS, ...o };
  if ( !PICTURE_STATS.includes( stat ) ) { throw new Error( `pixelColour: stat must be one of ${PICTURE_STATS.join( ', ' )}` ); }
  const px = [];
  for ( let k = 0; k + 3 < data.length; k += 4 ) {
    const r = data[ k ], g = data[ k + 1 ], b = data[ k + 2 ];
    if ( data[ k + 3 ] < minAlpha ) { continue; }
    const y = lumaOf( r, g, b );
    if ( y < minLuma ) { continue; }
    if ( whiteCut !== null && whiteCut !== undefined && Math.min( r, g, b ) > whiteCut ) { continue; }
    px.push( [ r, g, b, y ] );
  }
  if ( !px.length || px.length < minCount ) { return null; }
  const mean = list => { const s = [ 0, 0, 0 ]; for ( const q of list ) { s[ 0 ] += q[ 0 ]; s[ 1 ] += q[ 1 ]; s[ 2 ] += q[ 2 ]; } return s.map( v => v / list.length / 255 ); };
  let out;
  if ( stat === 'mean' ) { out = mean( px ); }
  else if ( stat === 'darkHalf' ) { px.sort( ( u, v ) => u[ 3 ] - v[ 3 ] ); out = mean( px.slice( 0, Math.max( 1, Math.ceil( px.length / 2 ) ) ) ); }
  else { out = [ 0, 1, 2 ].map( c => { const a = px.map( q => q[ c ] ).sort( ( x, y ) => x - y ); return a[ a.length >> 1 ] / 255; } ); }
  return { r: out[ 0 ], g: out[ 1 ], b: out[ 2 ], count: px.length };
}

/** The first bitmap in a scenery node's subtree (an Image node's `image`), or the argument itself when it is an image / canvas. */
export function imageIn( n ) {
  if ( !n ) { return null; }
  if ( typeof HTMLImageElement !== 'undefined' && ( n instanceof HTMLImageElement || n instanceof HTMLCanvasElement ) ) { return n; }
  if ( typeof ImageBitmap !== 'undefined' && n instanceof ImageBitmap ) { return n; }
  if ( n.image ) { return n.image; }
  for ( const c of n.children || [] ) { const i = imageIn( c ); if ( i ) { return i; } }
  return null;
}

const cache = new WeakMap();
/**
 * kit.pictureColour( nodeOrImage, options ): the colour of a PhET picture as a three.js Color (sRGB in, the renderer's working space
 * out), or null (no bitmap yet, an empty or unreadable picture). The bitmap is drawn at `size` x `size` (default 64; 0 = its natural size)
 * and counted by `pixelColour` with the same options. Results are cached per bitmap and options.
 * @param {any} source - a scenery node (its first Image below) or an image / canvas element
 * @param {{ minAlpha?: number, minLuma?: number, whiteCut?: number|null, stat?: string, minCount?: number, size?: number }} [o]
 */
export function pictureColour( source, o = {} ) {
  if ( o.stat !== undefined && !PICTURE_STATS.includes( o.stat ) ) { throw new Error( `kit.pictureColour: stat must be one of ${PICTURE_STATS.join( ', ' )}` ); }
  const img = imageIn( source );
  const w = img && ( img.naturalWidth || img.width ), h = img && ( img.naturalHeight || img.height );
  if ( !img || !w || !h || img.complete === false ) { return null; }
  const key = JSON.stringify( { ...PICTURE_DEFAULTS, ...o } );
  const mine = cache.get( img ) || new Map();
  if ( mine.has( key ) ) { const c = mine.get( key ); return c ? c.clone() : null; }
  let out = null;
  try {
    const size = o.size ?? PICTURE_DEFAULTS.size, cw = size ? size : w, ch = size ? size : h;
    const cv = document.createElement( 'canvas' ); cv.width = cw; cv.height = ch;
    const g = cv.getContext( '2d', { willReadFrequently: true } ); g.drawImage( img, 0, 0, cw, ch );
    const p = pixelColour( g.getImageData( 0, 0, cw, ch ).data, o );
    out = p ? new Color().setRGB( p.r, p.g, p.b, SRGBColorSpace ) : null;
  }
  catch { out = null; } // a tainted canvas (never for the inlined PhET images): no colour
  mine.set( key, out ); cache.set( img, mine );
  return out ? out.clone() : null;
}
