// Where a caption lying on the photons bench's breadboard goes (plain geometry, no three.js): at the 2D caption's place when that is
// clear, otherwise the nearest place beside the device that is clear. A device stands up from the board, so while the camera turns it
// hides the board behind it as seen from the camera: its footprint is widened by that "shadow" (`shadow` = how far, in stage units,
// the top of the tallest device lands on the board away from the camera at the start view of 「돌려 보기」).

/**
 * @typedef {{ x0: number, x1: number, y0: number, y1: number }} Rect stage rectangle, y up
 */

/** Does rectangle a overlap rectangle b (touching edges do not count)? @param {Rect} a @param {Rect} b */
export const overlaps = ( a, b ) => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;

/**
 * The footprint of a device widened by the board area it hides from the camera and by a margin.
 * @param {Rect} r footprint @param {{ x: number, y: number }} shadow board offset of the device's top, away from the camera
 * @param {number} margin
 * @returns {Rect}
 */
export function hiddenArea( r, shadow, margin ) {
  return {
    x0: Math.min( r.x0, r.x0 + shadow.x ) - margin, x1: Math.max( r.x1, r.x1 + shadow.x ) + margin,
    y0: Math.min( r.y0, r.y0 + shadow.y ) - margin, y1: Math.max( r.y1, r.y1 + shadow.y ) + margin
  };
}

/**
 * Centre for a w x h caption that wants to sit at (cx, cy) (slid along the board's edge when it would stick out): unchanged when it
 * overlaps no blocked area; otherwise the candidate place nearest to (cx, cy) just beside a blocked area it overlaps (left, right,
 * below, above; slid inside the board the same way) that overlaps no blocked area. Null when no candidate is clear (the caller hides the caption rather than showing it under a device).
 * @param {{ cx: number, cy: number, w: number, h: number }} label
 * @param {Rect[]} blocked
 * @param {Rect} board
 * @returns {{ cx: number, cy: number }|null}
 */
export function placeLabel( label, blocked, board ) {
  const { w, h } = label;
  const rect = ( cx, cy ) => ( { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 } );
  const inside = r => r.x0 >= board.x0 && r.x1 <= board.x1 && r.y0 >= board.y0 && r.y1 <= board.y1;
  const clear = ( cx, cy ) => { const r = rect( cx, cy ); return inside( r ) && !blocked.some( b => overlaps( r, b ) ); };
  // a caption a little wider than the board where it sits slides along the edge to fit (a candidate does too)
  const fit = ( cx, cy ) => ( {
    cx: w <= board.x1 - board.x0 ? Math.min( Math.max( cx, board.x0 + w / 2 ), board.x1 - w / 2 ) : cx,
    cy: h <= board.y1 - board.y0 ? Math.min( Math.max( cy, board.y0 + h / 2 ), board.y1 - h / 2 ) : cy
  } );
  const start = fit( label.cx, label.cy );
  if ( clear( start.cx, start.cy ) ) { return start; }
  const cands = [];
  const seen = new Set();
  const visit = ( cx, cy, depth ) => { // beside each blocked area the caption would touch there (two steps: beside one device may touch the next)
    const r = rect( cx, cy );
    for ( const b of blocked ) {
      if ( !overlaps( r, b ) ) { continue; }
      for ( const [ x, y ] of [ [ b.x0 - w / 2, cy ], [ b.x1 + w / 2, cy ], [ cx, b.y0 - h / 2 ], [ cx, b.y1 + h / 2 ] ] ) {
        const key = `${x.toFixed( 3 )},${y.toFixed( 3 )}`;
        if ( seen.has( key ) ) { continue; }
        seen.add( key ); cands.push( { cx: x, cy: y } );
        if ( depth > 0 ) { visit( x, y, depth - 1 ); }
      }
    }
  };
  visit( start.cx, start.cy, 1 );
  let best = null, bestD = Infinity;
  for ( const raw of cands ) {
    const c = fit( raw.cx, raw.cy );
    if ( !clear( c.cx, c.cy ) ) { continue; }
    const d = Math.hypot( c.cx - label.cx, c.cy - label.cy );
    if ( d < bestD - 1e-9 ) { best = c; bestD = d; }
  }
  return best;
}

/** Smallest on-screen em of a board caption in 「돌려 보기」 (CSS px; Hangul glyphs ~0.85 em, so >= 10 px tall), as bsshs-compton. */
export const MIN_EM_PX = 12;

/**
 * All captions placed at one growth factor g (QA round 5: on a phone the board captions came out about 5 px tall). At g = 1 every
 * caption is placed on its own exactly as placeLabel does (null = hidden), the layout the 2D captions give at full size. At g > 1 the
 * captions are g times larger and placed one after another, each also kept clear of the captions placed before it; null when any
 * caption finds no clear place (the caller then tries a smaller g).
 * @param {{ cx: number, cy: number, w: number, h: number }[]} items - captions at authored size
 * @param {Rect[]} blocked @param {Rect} board @param {number} g
 * @returns {({ cx: number, cy: number }|null)[]|null}
 */
export function placeAll( items, blocked, board, g ) {
  if ( !( g > 1 ) ) { return items.map( it => placeLabel( it, blocked, board ) ); }
  const taken = blocked.slice(), out = [];
  for ( const it of items ) {
    const w = it.w * g, h = it.h * g;
    const c = placeLabel( { cx: it.cx, cy: it.cy, w, h }, taken, board );
    if ( !c ) { return null; }
    out.push( c ); taken.push( { x0: c.cx - w / 2, x1: c.cx + w / 2, y0: c.cy - h / 2, y1: c.cy + h / 2 } );
  }
  return out;
}

/**
 * The largest growth factor, from `need` down to 1 in `step`s, at which every caption has a clear place (placeAll), and the places.
 * need <= 1 gives g = 1 and placeLabel's own places.
 * @param {{ cx: number, cy: number, w: number, h: number }[]} items @param {Rect[]} blocked @param {Rect} board
 * @param {number} need - the growth that would bring the smallest caption to MIN_EM_PX @param {number} [step]
 * @returns {{ g: number, places: ({ cx: number, cy: number }|null)[] }}
 */
export function growPlacement( items, blocked, board, need, step = 0.1 ) {
  const top = Number.isFinite( need ) ? need : 1;
  for ( let g = top; g > 1 + 1e-9; g = Math.round( ( g - step ) * 1000 ) / 1000 ) {
    const places = placeAll( items, blocked, board, g );
    if ( places ) { return { g, places }; }
  }
  return { g: 1, places: placeAll( items, blocked, board, 1 ) };
}
