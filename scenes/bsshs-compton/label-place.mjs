// Where the 「돌려 보기」 label plates go on a wide display (plain geometry, no three.js). Screen CSS px, y DOWN, centres and half sizes.
// QA round 6 placed the plates near their authored places, clear of each other and of everything drawn over the canvas; rounds 7-8
// found that layout right at 1280 and it is kept unchanged here. A phone held upright uses callouts.mjs instead (QA rounds 6-8:
// plates placed beside their objects frame by frame landed on the wrong object and jumped while the view turned).

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */
/** @typedef {{ x: number, y: number }} Pt */

/** px between the recoil arrow (tip or line) and its plate */
export const ARROW_GAP = 4;
/** time constant (s) of the eased move between two places */
export const EASE_TAU = 0.09;

/** Do two boxes overlap by more than touching, with `pad` px of clearance asked for? @param {Box} a @param {Box} b @param {number} [pad] */
export const overlaps = ( a, b, pad = 0 ) => a.x1 + pad > b.x0 && a.x0 - pad < b.x1 && a.y1 + pad > b.y0 && a.y0 - pad < b.y1;

/** @param {Pt} c @param {number} hw @param {number} hh @returns {Box} */
export const plateBox = ( c, hw, hh ) => ( { x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh } );

const overlapArea = ( a, b ) => Math.max( 0, Math.min( a.x1, b.x1 ) - Math.max( a.x0, b.x0 ) ) * Math.max( 0, Math.min( a.y1, b.y1 ) - Math.max( a.y0, b.y0 ) );
const inside = ( b, v ) => b.x0 >= v.x0 && b.y0 >= v.y0 && b.x1 <= v.x1 && b.y1 <= v.y1;

/**
 * Candidate centres for the plate of an arrow (the recoil electron's momentum) that never cover the arrow: first beyond its tip
 * (the near edge `gap` px past the tip along the arrow, then further out), then beside the tip on either side (the near edge `side`
 * px from the arrow's line, which keeps the head clear when `side` exceeds the head's half width), slid back along the arrow.
 * Every candidate's box lies entirely beyond the tip along the arrow, or entirely `side` px off its line.
 * @param {Pt} tip @param {Pt} dir - tail -> tip (any length; zero falls back to +x) @param {number} hw @param {number} hh
 * @param {number} gap @param {number} side
 * @returns {Pt[]}
 */
export function besideArrow( tip, dir, hw, hh, gap, side ) {
  const n = Math.hypot( dir.x, dir.y );
  const ux = n > 1e-9 ? dir.x / n : 1, uy = n > 1e-9 ? dir.y / n : 0, px = -uy, py = ux;
  const along = Math.abs( ux ) * hw + Math.abs( uy ) * hh, across = Math.abs( px ) * hw + Math.abs( py ) * hh;
  const out = [];
  for ( let k = 0; k <= 4; k++ ) { const r = gap + along + k * hh; out.push( { x: tip.x + ux * r, y: tip.y + uy * r } ); }
  const sideAt = ( r, t ) => { for ( const s of [ 1, -1 ] ) { out.push( { x: tip.x + px * s * r + ux * t, y: tip.y + py * s * r + uy * t } ); } };
  for ( let k = 0; k <= 3; k++ ) { sideAt( side + across, -k * hh ); }         // beside the tip, then slid back along the arrow
  for ( let k = 1; k <= 2; k++ ) { sideAt( side + across + k * hh, 0 ); }      // further off the arrow's line
  return out;
}

/**
 * Lays out one frame: the authored layout (layoutAuthored) with no leader lines; the slot is the candidate's index, `why` says whether a
 * plate kept the candidate it had in `prev` (the state the previous frame returned, or null).
 * @param {{ view: Box, blocked: Box[], labels: { id: string, obj?: string, hw: number, hh: number, pref: Pt }[],
 *   arrow?: { id: string, tip: Pt, dir: Pt, hw: number, hh: number, headPx: number }|null }} f
 * @param {Record<string, { k: 'authored', i: number }>|null} [prev]
 * @returns {{ places: Record<string, { x: number, y: number, hw: number, hh: number, clear: boolean, leader: null, slot: string, ref: Pt,
 *   why: 'new'|'kept'|'forced' }>, state: Record<string, { k: 'authored', i: number }> }}
 */
export function layoutLabels( f, prev = null ) {
  const labels = f.labels.map( l => ( { id: l.id, anchor: l.pref, hw: l.hw, hh: l.hh } ) );
  const placed = layoutAuthored( { view: f.view, blocked: f.blocked, labels, arrow: f.arrow || null } );
  const places = {}, state = {};
  for ( const [ id, p ] of Object.entries( placed ) ) {
    const l = f.labels.find( x => x.id === id ), slot = { k: 'authored', i: p.at }, key = `authored:${p.at}`;
    const ref = l ? l.pref : f.arrow.tip, was = prev && prev[ id ];
    places[ id ] = { x: p.x, y: p.y, hw: l ? l.hw : f.arrow.hw, hh: l ? l.hh : f.arrow.hh, clear: p.clear, leader: null, slot: key, ref, why: !was ? 'new' : was.k === 'authored' && `authored:${was.i}` === key ? 'kept' : 'forced' };
    state[ id ] = slot;
  }
  return { places, state };
}

/** px a moved plate may be nearer another anchor than its own (authored layout) */
export const AUTHORED_OWN_SLACK = 4;
/** px of clearance between plates and blocked boxes (authored layout) */
export const AUTHORED_PAD = 2;

// ---- the authored layout of a wide display (QA round 6, kept as it was) -----------------------------------------------------------
/**
 * Candidate centres around an object's label anchor, nearest first: the anchor itself, then a grid of steps (half the plate's
 * height up and down, half its width sideways) out to `reach` plate heights; at equal distance a place above comes first.
 * @param {Pt} a - preferred centre @param {number} hw @param {number} hh @param {number} [reach] - plate heights
 * @returns {Pt[]}
 */
export function aroundAnchor( a, hw, hh, reach = 4 ) {
  const sy = Math.max( 1, hh ), sx = Math.max( 1, hw / 2 ), maxD = reach * 2 * hh + hw;
  const out = [];
  const ny = Math.ceil( maxD / sy ), nx = Math.ceil( maxD / sx );
  for ( let j = -ny; j <= ny; j++ ) {
    for ( let i = -nx; i <= nx; i++ ) {
      const dx = i * sx, dy = j * sy, d = Math.hypot( dx, dy );
      if ( d <= maxD + 1e-9 ) { out.push( { x: a.x + dx, y: a.y + dy, d, up: dy } ); }
    }
  }
  out.sort( ( p, q ) => p.d - q.d || p.up - q.up );
  return out.map( p => ( { x: p.x, y: p.y } ) );
}

/**
 * Places the plates one after another (the order is the priority). A plate takes the first candidate whose box lies inside `view`
 * and is at least `pad` px clear of every blocked box and every plate placed before it. When no candidate is clear it takes the one
 * inside the view (any, if none is) with the least overlap, and is reported `clear: false`.
 * @param {{ id: string, hw: number, hh: number, cands: Pt[] }[]} items
 * @param {Box[]} blocked @param {Box} view @param {number} [pad]
 * @returns {Record<string, { x: number, y: number, clear: boolean, at: number }>}
 */
export function placePlates( items, blocked, view, pad = 2 ) {
  const taken = blocked.slice(), out = {};
  for ( const it of items ) {
    let pick = -1, best = -1, bestCost = Infinity;
    for ( let i = 0; i < it.cands.length; i++ ) {
      const b = plateBox( it.cands[ i ], it.hw, it.hh );
      const inView = inside( b, view );
      if ( inView && !taken.some( t => overlaps( b, t, pad ) ) ) { pick = i; break; }
      const cost = ( inView ? 0 : 1e9 ) + taken.reduce( ( s, t ) => s + overlapArea( b, t ), 0 );
      if ( cost < bestCost ) { bestCost = cost; best = i; }
    }
    const at = pick >= 0 ? pick : best;
    if ( at < 0 ) { continue; }
    const c = it.cands[ at ];
    out[ it.id ] = { x: c.x, y: c.y, clear: pick >= 0, at };
    taken.push( plateBox( c, it.hw, it.hh ) );
  }
  return out;
}

/**
 * The authored layout of a wide display, unchanged from QA round 6 (round 7 found it right at 1280). The plates are placed
 * (placePlates) in every priority order and the best layout kept: fewest plates that found no clear place, then the least total
 * distance from the preferred places (each plate's first candidate); ties keep the given order. A moved plate must still read as its
 * own object's (r7 look at 390x740, θ 150°: 「X선 관」, pushed down, landed on the detector), so each plate tries first the places
 * nearer its own anchor than any other plate's anchor (OWN_SLACK px of slack), the others only after them.
 * @param {{ view: Box, blocked: Box[], labels: { id: string, anchor: Pt, hw: number, hh: number }[],
 *   arrow?: { id: string, tip: Pt, dir: Pt, hw: number, hh: number, headPx: number }|null }} f
 * @returns {Record<string, { x: number, y: number, clear: boolean, at: number }>}
 */
export function layoutAuthored( f ) {
  const items = [], blocked = f.blocked.slice(), home = {};
  if ( f.arrow ) {
    const a = f.arrow;
    items.push( { id: a.id, hw: a.hw, hh: a.hh, cands: besideArrow( a.tip, a.dir, a.hw, a.hh, ARROW_GAP, a.headPx + ARROW_GAP ) } );
    home[ a.id ] = a.tip;
    // the other plates keep off the arrow itself (its screen box, tail to tip, widened by the head)
    const t = { x: a.tip.x - a.dir.x, y: a.tip.y - a.dir.y }, h = a.headPx;
    blocked.push( { x0: Math.min( t.x, a.tip.x ) - h, y0: Math.min( t.y, a.tip.y ) - h, x1: Math.max( t.x, a.tip.x ) + h, y1: Math.max( t.y, a.tip.y ) + h } );
  }
  for ( const l of f.labels ) { home[ l.id ] = l.anchor; }
  const anchors = Object.values( home );
  const isOwn = ( id, c ) => anchors.every( a => a === home[ id ] || Math.hypot( c.x - home[ id ].x, c.y - home[ id ].y ) <= Math.hypot( c.x - a.x, c.y - a.y ) + AUTHORED_OWN_SLACK );
  for ( const l of f.labels ) {
    const all = aroundAnchor( l.anchor, l.hw, l.hh ), own = all.filter( c => isOwn( l.id, c ) );
    items.push( { id: l.id, hw: l.hw, hh: l.hh, cands: own.concat( all.filter( c => !own.includes( c ) ) ) } );
  }
  let best = null, bestCost = Infinity;
  for ( const ord of orders( items ) ) {
    const out = placePlates( ord, blocked, f.view, AUTHORED_PAD );
    let cost = 0;
    for ( const it of items ) {
      const p = out[ it.id ]; if ( !p ) { cost += 1e9; continue; }
      cost += ( p.clear ? 0 : 1e6 ) + Math.hypot( p.x - it.cands[ 0 ].x, p.y - it.cands[ 0 ].y );
    }
    if ( cost < bestCost - 1e-9 ) { bestCost = cost; best = out; }
  }
  return best || {};
}
/** Every order of a list (a handful of plates: 4! = 24). @template T @param {T[]} a @returns {T[][]} */
const orders = a => ( a.length <= 1 ? [ a.slice() ] : a.flatMap( ( x, i ) => orders( a.slice( 0, i ).concat( a.slice( i + 1 ) ) ).map( r => [ x, ...r ] ) ) );

/**
 * Eased move of a plate's offset from its object towards the layout's offset: exponential with time constant `tau` (s), so a change
 * of place glides over a few frames instead of snapping, while the plate still moves rigidly with its object (the offset is relative).
 * @param {Pt} cur @param {Pt} target @param {number} dt - s since the last frame @param {number} [tau]
 * @returns {Pt}
 */
export function ease( cur, target, dt, tau = EASE_TAU ) {
  const k = dt > 0 ? 1 - Math.exp( -dt / tau ) : 0;
  return { x: cur.x + ( target.x - cur.x ) * k, y: cur.y + ( target.y - cur.y ) * k };
}
