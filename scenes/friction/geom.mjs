// Layout helpers of the friction 3D scene (no physics, not hashed): PhET's magnifier window shape, the regions of the
// magnified book slabs clipped to that window, and the lattice sites of the model's atoms (FrictionModel's row tables).
// All coordinates are the MagnifierNode's own px (x right, y DOWN), the space the model's atom positions live in.

/** Magnifier window of the sim (FrictionConstants MAGNIFIER_WINDOW_WIDTH/HEIGHT, MagnifierNode ROUND). */
export const WINDOW = Object.freeze( { w: 690, h: 300, r: 30 } );

/**
 * Top and bottom edge (y) of the window grown by `g` px at column x, or null outside it.
 * @param {number} x @param {number} g
 */
export function windowEdges( x, g = 0 ) {
  const x0 = -g, x1 = WINDOW.w + g, y0 = -g, y1 = WINDOW.h + g, R = WINDOW.r + g;
  if ( x < x0 || x > x1 ) { return null; }
  let d = 0;
  if ( x < x0 + R ) { d = x0 + R - x; }
  else if ( x > x1 - R ) { d = x - ( x1 - R ); }
  const k = R - Math.sqrt( Math.max( 0, R * R - d * d ) );
  return { top: y0 + k, bottom: y1 - k };
}

/**
 * Signed distance (px) from a point to the window outline: negative inside.
 * @param {number} x @param {number} y
 */
export function windowDistance( x, y ) {
  const hw = WINDOW.w / 2, hh = WINDOW.h / 2, R = WINDOW.r;
  const qx = Math.abs( x - hw ) - ( hw - R ), qy = Math.abs( y - hh ) - ( hh - R );
  const ox = Math.max( qx, 0 ), oy = Math.max( qy, 0 );
  return Math.hypot( ox, oy ) + Math.min( Math.max( qx, qy ), 0 ) - R;
}

/**
 * Closed polygons (y down) of { window grown by g } ∩ { y between lo( x ) and hi( x ) }, sampled every `step` px: one polygon per
 * contiguous run of columns (a slab pushed into a rounded corner can leave single bumps standing apart), empty list when nothing is left.
 * The slab of the top book is hi = its bottom edge (with the half-circle bumps PhET draws there), lo = -Infinity; the bottom book the reverse.
 * @param {{ g?: number, lo?: (x:number)=>number, hi?: (x:number)=>number, step?: number }} o
 * @returns {{ x: number, y: number }[][]}
 */
export function windowRegion( { g = 0, lo = () => -Infinity, hi = () => Infinity, step = 1.5 } ) {
  const x0 = -g, x1 = WINDOW.w + g, n = Math.ceil( ( x1 - x0 ) / step );
  const out = [];
  let upper = [], lower = [];
  const flush = () => { if ( upper.length >= 2 ) { out.push( upper.concat( lower.reverse() ) ); } upper = []; lower = []; };
  for ( let i = 0; i <= n; i++ ) {
    const x = Math.min( x1, x0 + i * step );
    const e = windowEdges( x, g );
    if ( !e ) { continue; }
    const a = Math.max( e.top, lo( x ) ), b = Math.min( e.bottom, hi( x ) );
    if ( b - a > 1e-3 ) { upper.push( { x, y: a } ); lower.push( { x, y: b } ); }
    else { flush(); }
  }
  flush();
  return out;
}

/**
 * Edge of a magnified book slab with PhET's row of half-circle bumps (circles of radius r every `pitch` px whose centres
 * sit ON the edge, MagnifierNode addRowCircles): the extra reach (px) beyond the straight edge at column x.
 * @param {number} x @param {number} firstX - x of one bump centre @param {number} pitch @param {number} r
 */
export function bumpReach( x, firstX, pitch, r ) {
  const u = ( ( ( x - firstX ) % pitch ) + pitch ) % pitch;
  const d = Math.min( u, pitch - u );
  return d < r ? Math.sqrt( r * r - d * d ) : 0;
}

/**
 * Lattice sites of the model's atoms in model order (FrictionModel TOP_BOOK_ATOM_STRUCTURE then BOTTOM_BOOK_ATOM_STRUCTURE, rows from
 * x = 50, spacing 20; top rows from y = 300 / 3 - 25, bottom rows from 2 * 300 / 3, both 20 apart). The scene checks a few of them
 * against the model's own initialPosition when it starts.
 * @returns {{ x: number, y: number, top: boolean, row: number }[]}
 */
export function latticeSites() {
  const TOP = [
    [ [ 0, 30 ] ],
    [ [ 0.5, 29 ] ],
    [ [ 0, 29 ] ],
    [ [ 0.5, 5 ], [ 6.5, 8 ], [ 15.5, 5 ], [ 21.5, 5 ], [ 27.5, 1 ] ],
    [ [ 3, 2 ], [ 8, 1 ], [ 12, 2 ], [ 17, 2 ], [ 24, 2 ] ]
  ];
  const BOTTOM = [ [ [ 0, 29 ] ], [ [ 0.5, 28 ] ], [ [ 0, 29 ] ] ];
  const out = [];
  const add = ( rows, y0, top ) => rows.forEach( ( row, r ) => { for ( const [ off, num ] of row ) { for ( let n = 0; n < num; n++ ) { out.push( { x: 50 + ( off + n ) * 20, y: y0 + 20 * r, top, row: r } ); } } } );
  add( TOP, 300 / 3 - 25, true );
  add( BOTTOM, 2 * 300 / 3, false );
  return out;
}
