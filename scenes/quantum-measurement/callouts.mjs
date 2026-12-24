// Board captions as screen-space callouts beside the bench (plain geometry, no three.js). QA rounds 5-6: on a phone (390 px wide,
// 「돌려 보기」) the bench fills only x 105-260 and the captions lying on the board came out about 8 px tall however they were grown,
// while about 100 px stayed free on each side. In a tall display, when the board captions cannot reach MIN_EM_PX, the captions move
// off the board into a column on each side of it (the free height there, clear of PhET's panels and the kit's buttons), each at a
// readable size and joined to its device by a thin leader line. Screen CSS px, y DOWN.

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

/**
 * The free vertical stretch at x0..x1 that contains y (or, when y itself is blocked, the tallest free stretch), between the view's
 * top and bottom and the blocked boxes that cross that x range. Null when nothing is free.
 * @param {number} x0 @param {number} x1 @param {number} y @param {Box} view @param {Box[]} blocked
 * @returns {{ y0: number, y1: number }|null}
 */
export function freeSpan( x0, x1, y, view, blocked ) {
  const cuts = blocked.filter( b => b.x1 > x0 && b.x0 < x1 ).map( b => [ Math.max( view.y0, b.y0 ), Math.min( view.y1, b.y1 ) ] ).filter( ( [ a, c ] ) => c > a ).sort( ( p, q ) => p[ 0 ] - q[ 0 ] );
  const spans = [];
  let top = view.y0;
  for ( const [ a, c ] of cuts ) { if ( a > top ) { spans.push( { y0: top, y1: a } ); } top = Math.max( top, c ); }
  if ( view.y1 > top ) { spans.push( { y0: top, y1: view.y1 } ); }
  if ( !spans.length ) { return null; }
  return spans.find( s => y >= s.y0 && y <= s.y1 ) || spans.reduce( ( p, q ) => ( q.y1 - q.y0 > p.y1 - p.y0 ? q : p ) );
}

/**
 * The two columns beside the bench: from the view's edge (margin in) to `gap` px off the bench's screen box, over the free stretch
 * at the bench's middle height.
 * @param {Box} view @param {Box[]} blocked @param {Box} bench - the bench's screen box @param {{ margin?: number, gap?: number }} [o]
 * @returns {{ left: Box|null, right: Box|null }}
 */
export function sideColumns( view, blocked, bench, o = {} ) {
  const margin = o.margin ?? 4, gap = o.gap ?? 6, cy = ( bench.y0 + bench.y1 ) / 2;
  const col = ( x0, x1 ) => {
    if ( !( x1 - x0 > 0 ) ) { return null; }
    const s = freeSpan( x0, x1, cy, view, blocked );
    return s ? { x0, x1, y0: s.y0 + margin, y1: s.y1 - margin } : null;
  };
  return { left: col( view.x0 + margin, bench.x0 - gap ), right: col( bench.x1 + gap, view.x1 - margin ) };
}

/**
 * Plates stacked in one column: each wants its centre at its anchor's height, none overlaps the next (`gap` px apart), the order
 * follows the anchors' heights (so leader lines do not cross), all inside the column; pushed down then back up when they crowd.
 * Null when they do not fit. Plates hug the column's edge next to the bench (`side` = which column).
 * @param {{ id: string, anchorY: number, w: number, h: number }[]} items @param {Box} col @param {'left'|'right'} side @param {number} [gap]
 * @returns {Record<string, { x: number, y: number }>|null}
 */
export function stackColumn( items, col, side, gap = 6 ) {
  const list = items.slice().sort( ( a, b ) => a.anchorY - b.anchorY );
  const total = list.reduce( ( s, it ) => s + it.h, 0 ) + gap * Math.max( 0, list.length - 1 );
  if ( total > col.y1 - col.y0 + 1e-9 || list.some( it => it.w > col.x1 - col.x0 + 1e-9 ) ) { return null; }
  const top = list.map( it => it.anchorY - it.h / 2 );
  for ( let i = 0; i < list.length; i++ ) { top[ i ] = Math.max( top[ i ], i ? top[ i - 1 ] + list[ i - 1 ].h + gap : col.y0 ); }
  for ( let i = list.length - 1; i >= 0; i-- ) { top[ i ] = Math.min( top[ i ], i < list.length - 1 ? top[ i + 1 ] - gap - list[ i ].h : col.y1 - list[ i ].h ); }
  const out = {};
  list.forEach( ( it, i ) => { out[ it.id ] = { x: side === 'left' ? col.x1 - it.w / 2 : col.x0 + it.w / 2, y: top[ i ] + it.h / 2 }; } );
  return out;
}

/**
 * All callouts of one frame. Each caption goes to the column on its device's side of the bench's middle; when a column cannot hold
 * its captions, the one nearest the middle moves across (repeated while that helps). `size( id, maxW )` gives a plate's size when its
 * text is wrapped to at most maxW px. Null when no assignment fits (the caller keeps the board captions).
 * @param {{ view: Box, blocked: Box[], bench: Box, items: { id: string, anchor: { x: number, y: number } }[],
 *   size: ( id: string, maxW: number ) => { w: number, h: number } }} f
 * @returns {Record<string, { x: number, y: number, w: number, h: number, side: 'left'|'right' }>|null}
 */
export function layoutCallouts( f ) {
  const cols = sideColumns( f.view, f.blocked, f.bench );
  const mid = ( f.bench.x0 + f.bench.x1 ) / 2;
  const place = ( ids, side ) => {
    const col = cols[ side ];
    if ( !ids.length ) { return {}; }
    if ( !col ) { return null; }
    const items = ids.map( id => { const it = f.items.find( x => x.id === id ); return { id, anchorY: it.anchor.y, ...f.size( id, col.x1 - col.x0 ) }; } );
    const at = stackColumn( items, col, side );
    if ( !at ) { return null; }
    const out = {};
    for ( const it of items ) { out[ it.id ] = { ...at[ it.id ], w: it.w, h: it.h, side }; }
    return out;
  };
  const byMid = ( a, b ) => Math.abs( a.anchor.x - mid ) - Math.abs( b.anchor.x - mid );
  let left = f.items.filter( it => it.anchor.x < mid ), right = f.items.filter( it => it.anchor.x >= mid );
  for ( let tries = 0; tries <= f.items.length; tries++ ) {
    const L = place( left.map( it => it.id ), 'left' ), R = place( right.map( it => it.id ), 'right' );
    if ( L && R ) { return { ...L, ...R }; } // the columns are free stretches: no plate there meets a blocked box
    // move the caption nearest the middle out of the column that does not fit
    if ( !L && left.length && cols.right ) { const m = left.slice().sort( byMid )[ 0 ]; left = left.filter( x => x !== m ); right = right.concat( [ m ] ); }
    else if ( !R && right.length && cols.left ) { const m = right.slice().sort( byMid )[ 0 ]; right = right.filter( x => x !== m ); left = left.concat( [ m ] ); }
    else { return null; }
  }
  return null;
}

/**
 * Words of a caption broken into lines no wider than maxW (by `width( s )`); a single word wider than maxW keeps its own line.
 * @param {string} text @param {number} maxW @param {( s: string ) => number} width
 * @returns {string[]}
 */
export function wrapWords( text, maxW, width ) {
  const words = String( text ).split( /\s+/ ).filter( Boolean ), lines = [];
  let cur = '';
  for ( const w of words ) {
    const next = cur ? `${cur} ${w}` : w;
    if ( cur && width( next ) > maxW ) { lines.push( cur ); cur = w; } else { cur = next; }
  }
  if ( cur ) { lines.push( cur ); }
  return lines;
}
