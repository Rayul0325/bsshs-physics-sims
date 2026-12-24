// The 「돌려 보기」 labels of a phone held upright, as screen-space callouts (plain geometry, no three.js). Screen CSS px, y DOWN.
// QA rounds 6-8: labels placed beside their objects frame by frame ran into each other, landed on the wrong object (the detector covers
// the X-ray tube's box centre at θ 171-180) and, while the student turned the view, jumped up to 83 px and swapped every ~150 ms.
// Now a plate sits in a fixed screen slot (chosen when the view settles in 「돌려 보기」, kept while it stays valid) and a thin grey
// leader line runs from the plate to an anchor point ON its object's visible pixels; the anchor is a 3D point of the object, so the
// leader follows the object while the camera turns, and the plate stays still.
// Every judgement uses an id render of the objects (`Mask`: the class of each pixel, drawn with depth from the real camera): an anchor
// is valid when the pixels around it show its own object; a slot is valid when the plate covers no object pixel (tube, detector,
// electron, stand, arm, recoil arrow and electron, photon waves); no two leaders cross, no leader crosses another plate or anything the
// kit / drawer / PhET draws over the canvas (`blocked`). Choosing asks for more room than keeping (PAD_PICK / PAD_KEEP, R_PICK /
// R_KEEP, PLATE_GAP, LEAD_SEP): a plate moves only when its slot is no longer valid, never back and forth.

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */
/** @typedef {{ x: number, y: number }} Pt */
/** @typedef {{ x0: number, y0: number, w: number, h: number, sx?: number, sy?: number, cls: Uint8Array }} Mask - class codes of the
 * drawing-buffer pixels x0..x0+w-1, y0..y0+h-1 (rows from the top; 0 outside); sx, sy: buffer px per css px (the kit may draw below
 * 1 px per css px: a judgement is made on the pixels the student sees) */

/** id-render classes (code = index + 1); 'other' (the bench plate, rail, cable) hides what is behind it but is no obstacle */
export const CLASSES = [ 'tube', 'detector', 'electron', 'stand', 'arm', 'arrow', 'wave', 'other' ];
export const CODE = Object.fromEntries( CLASSES.map( ( c, i ) => [ c, i + 1 ] ) );
/** classes that move while the sim runs (the recoil electron along its arrow, the waves' crests): kept further from new plates */
const MOVING = new Set( [ CODE.arrow, CODE.wave ] );
const isObstacle = c => c > 0 && c !== CODE.other;

/** px a plate keeps inside the view */
export const EDGE = 3;
/** slot grid step (px) */
export const GRID = { x: 4, y: 3 };
/** px a chosen plate keeps from every object pixel / a kept plate (hysteresis; the id render may be up to TURN_MS old) */
export const PAD_PICK = 4, PAD_KEEP = 2;
/** px a chosen plate keeps from the waves and the recoil arrow / electron (they move while the sim runs) */
export const PAD_MOVING = 6;
/** px from a box drawn over the canvas */
export const BLOCK_PAD = 2;
/** px between two plates: chosen / kept */
export const PLATE_GAP = 4, PLATE_GAP_KEEP = 1;
/** px between two leader lines (crossing never): chosen / kept */
export const LEAD_SEP = 3, LEAD_SEP_KEEP = 1;
/** px between a leader line and another plate: chosen / kept */
export const LEAD_PLATE = 3, LEAD_PLATE_KEEP = 1;
/** anchor: radius (px) of the square of own pixels around it: chosen / kept (an object thinner than that takes the best it has) */
export const R_PICK = 2, R_KEEP = 1;
/** soft clearance of a chosen plate from every object: [px, cost] tiers (a plate with room around it survives the view turning) */
export const CLEAR = [ [ 8, 30 ], [ 14, 15 ], [ 22, 8 ] ];
/** costs: per px of leader, per px of another object under a leader, per anchor tier below R_PICK, keeping a plate that may stay */
export const LEN_W = 1, HIT_W = 10, TIER_W = 25, SWITCH = 200, MOVE_W = 0.5, ANCHOR_SWITCH = 10;
/** a chosen leader that passes within LEAD_BLOCK px of a box drawn over the canvas costs LEAD_BLOCK_W per px short (the turning view
 * would soon push it under the box) */
export const LEAD_BLOCK = 12, LEAD_BLOCK_W = 6;
/** px a kept leader keeps from those boxes at an id render (between two id renders it may come to 1 px: no blinking at the edge) */
export const LEAD_BLOCK_KEEP = 3;
/** a new slot that lies ahead of its object's screen motion (the view turning) costs up to AHEAD_W: the object would run into it;
 * full weight from V_FULL px of motion per id render (the motion is smoothed over id renders, MOTION_KEEP of the old one kept) */
export const AHEAD_W = 120, V_FULL = 3, MOTION_KEEP = 0.5;
/** id renders in a row with a visible anchor before a plate that had to go comes back */
export const REAPPEAR = 3;
/** px a newly chosen anchor keeps from every box drawn over the canvas (an object sliding under the kit's caption) */
export const ANCHOR_BLOCK = 5;
/** px around the objects' screen region that the slot grid covers */
export const REACH = 160;
/** search size: slots kept per plate, anchors tried per slot (the nearest), options kept per slot and per plate, anchors used to rank
 * the slot grid, branch-and-bound nodes per layout (a phone must not stall when a plate has to move) */
export const TOP_SLOTS = 30, NEAR_ANCHORS = 12, ANCHORS_PER_SLOT = 2, MAX_OPTIONS = 60, RANK_ANCHORS = 16, NODE_CAP = 30000;
/** px at the anchor end of a leader not counted as crossing another object (the dot sits there) */
const END_SKIP = 2;

// ---- mask -------------------------------------------------------------------------------------------------------------------------
/** class of buffer pixel (i, j) */
const px = ( m, i, j ) => { i -= m.x0; j -= m.y0; return i >= 0 && j >= 0 && i < m.w && j < m.h ? m.cls[ j * m.w + i ] : 0; };
/** the buffer pixel that contains css point (x, y) */
const bufX = ( m, x ) => Math.floor( x * ( m.sx || 1 ) ), bufY = ( m, y ) => Math.floor( y * ( m.sy || 1 ) );
/** class at css point (x, y) */
export const clsAt = ( m, x, y ) => px( m, bufX( m, x ), bufY( m, y ) );

/** Largest r <= rmax such that the (2r+1)² buffer pixels around the one at (x, y) all have class `code`; -1 when that one does not. */
export function interior( m, x, y, code, rmax ) {
  const cx = bufX( m, x ), cy = bufY( m, y );
  if ( px( m, cx, cy ) !== code ) { return -1; }
  for ( let r = 1; r <= rmax; r++ ) {
    for ( let d = -r; d <= r; d++ ) {
      if ( px( m, cx + d, cy - r ) !== code || px( m, cx + d, cy + r ) !== code || px( m, cx - r, cy + d ) !== code || px( m, cx + r, cy + d ) !== code ) { return r - 1; }
    }
  }
  return rmax;
}

/** Summed-area table of the mask pixels whose class passes `pred`. */
export function integral( m, pred ) {
  const W = m.w + 1, I = new Int32Array( W * ( m.h + 1 ) );
  for ( let j = 0; j < m.h; j++ ) {
    let row = 0;
    for ( let i = 0; i < m.w; i++ ) { row += pred( m.cls[ j * m.w + i ] ) ? 1 : 0; I[ ( j + 1 ) * W + i + 1 ] = I[ j * W + i + 1 ] + row; }
  }
  return I;
}
const clamp = ( v, a, b ) => Math.max( a, Math.min( b, v ) );
/** pixels of the table inside css box b (every buffer pixel the box touches) */
export function countIn( I, m, b ) {
  const sx = m.sx || 1, sy = m.sy || 1;
  const a0 = clamp( Math.floor( b.x0 * sx ) - m.x0, 0, m.w ), a1 = clamp( Math.ceil( b.x1 * sx ) - m.x0, 0, m.w );
  const c0 = clamp( Math.floor( b.y0 * sy ) - m.y0, 0, m.h ), c1 = clamp( Math.ceil( b.y1 * sy ) - m.y0, 0, m.h );
  if ( a1 <= a0 || c1 <= c0 ) { return 0; }
  const W = m.w + 1;
  return I[ c1 * W + a1 ] - I[ c0 * W + a1 ] - I[ c1 * W + a0 ] + I[ c0 * W + a0 ];
}

// ---- geometry ---------------------------------------------------------------------------------------------------------------------
export const grow = ( b, p ) => ( { x0: b.x0 - p, y0: b.y0 - p, x1: b.x1 + p, y1: b.y1 + p } );
export const plateBox = ( c, w, h ) => ( { x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 } );
/** do the boxes overlap, with `pad` px of clearance asked for? */
export const overlaps = ( a, b, pad = 0 ) => a.x1 + pad > b.x0 && a.x0 - pad < b.x1 && a.y1 + pad > b.y0 && a.y0 - pad < b.y1;
const inside = ( b, v ) => b.x0 >= v.x0 && b.y0 >= v.y0 && b.x1 <= v.x1 && b.y1 <= v.y1;
/** the point of box b nearest to p (where a leader leaves its plate) */
export const nearestOnBox = ( b, p ) => ( { x: clamp( p.x, b.x0, b.x1 ), y: clamp( p.y, b.y0, b.y1 ) } );
const ptBox = ( p, b ) => Math.hypot( Math.max( 0, b.x0 - p.x, p.x - b.x1 ), Math.max( 0, b.y0 - p.y, p.y - b.y1 ) );
const ptSeg = ( p, a, b ) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 > 0 ? clamp( ( ( p.x - a.x ) * dx + ( p.y - a.y ) * dy ) / l2, 0, 1 ) : 0;
  return Math.hypot( p.x - a.x - t * dx, p.y - a.y - t * dy );
};
/** do segments a-b and c-d cross (touching counts)? */
export function segsCross( a, b, c, d ) {
  const o = ( p, q, r ) => ( q.x - p.x ) * ( r.y - p.y ) - ( q.y - p.y ) * ( r.x - p.x );
  const d1 = o( a, b, c ), d2 = o( a, b, d ), d3 = o( c, d, a ), d4 = o( c, d, b );
  if ( ( ( d1 > 0 && d2 < 0 ) || ( d1 < 0 && d2 > 0 ) ) && ( ( d3 > 0 && d4 < 0 ) || ( d3 < 0 && d4 > 0 ) ) ) { return true; }
  return ( d1 === 0 && ptSeg( c, a, b ) < 1e-9 ) || ( d2 === 0 && ptSeg( d, a, b ) < 1e-9 ) || ( d3 === 0 && ptSeg( a, c, d ) < 1e-9 ) || ( d4 === 0 && ptSeg( b, c, d ) < 1e-9 );
}
/** distance between segments a-b and c-d (0 when they cross) */
export const segDist = ( a, b, c, d ) => ( segsCross( a, b, c, d ) ? 0 : Math.min( ptSeg( a, c, d ), ptSeg( b, c, d ), ptSeg( c, a, b ), ptSeg( d, a, b ) ) );
/** distance between segment p-q and box b (0 when it enters the box) */
export function segBox( b, p, q ) {
  if ( ptBox( p, b ) === 0 || ptBox( q, b ) === 0 ) { return 0; }
  const c = [ { x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 } ];
  let m = Infinity;
  for ( let i = 0; i < 4; i++ ) { m = Math.min( m, segDist( p, q, c[ i ], c[ ( i + 1 ) % 4 ] ) ); }
  return m;
}

/** px of other objects under a leader from s to the anchor a (sampled each px, the last END_SKIP px left out) */
export function leaderHits( m, s, a, own ) {
  const L = Math.hypot( a.x - s.x, a.y - s.y ), n = Math.floor( L - END_SKIP );
  let hits = 0;
  for ( let t = 0; t <= n; t++ ) {
    const c = clsAt( m, s.x + ( a.x - s.x ) * t / ( L || 1 ), s.y + ( a.y - s.y ) * t / ( L || 1 ) );
    if ( isObstacle( c ) && c !== own ) { hits++; }
  }
  return hits;
}

// ---- layout -----------------------------------------------------------------------------------------------------------------------
/**
 * @typedef {{ view: Box, blocked: Box[], mask: Mask|null, items: { id: string, obj: string, w: number, h: number }[],
 *   cands: Record<string, (Pt|null)[]> }} Frame
 *   items: the plates to show (size in px), in priority order (the last is dropped first when they cannot all fit);
 *   cands: per object, its anchor candidates on screen this frame (projected 3D points of the object; the index is the point's id).
 * @typedef {{ slots: Record<string, Pt>, anchors: Record<string, number>, tiers: Record<string, number>, view: string }} State
 * @typedef {{ x: number, y: number, w: number, h: number, box: Box, ai: number, a: Pt, s: Pt, tier: number, why: string }} Place
 */

/** the context of one masked frame: integral tables and helpers */
function context( f ) {
  const m = f.mask;
  const Istatic = integral( m, c => isObstacle( c ) && !MOVING.has( c ) ), Imoving = integral( m, c => MOVING.has( c ) );
  const view = { x0: f.view.x0 + EDGE, y0: f.view.y0 + EDGE, x1: f.view.x1 - EDGE, y1: f.view.y1 - EDGE };
  const plateFree = ( b, pad, padMoving ) => inside( b, view ) && !f.blocked.some( k => overlaps( b, k, Math.min( pad, BLOCK_PAD ) ) ) &&
    countIn( Istatic, m, grow( b, pad ) ) === 0 && countIn( Imoving, m, grow( b, padMoving ) ) === 0;
  const clearCost = b => CLEAR.reduce( ( s, [ px, cost ] ) => s + ( countIn( Istatic, m, grow( b, px ) ) + countIn( Imoving, m, grow( b, px ) ) > 0 ? cost : 0 ), 0 );
  return { m, view, plateFree, clearCost };
}

/** own pixels among the 3x3 buffer pixels around the one at (x, y) */
export const own3 = ( m, x, y, code ) => { const cx = bufX( m, x ), cy = bufY( m, y ); let n = 0; for ( let j = -1; j <= 1; j++ ) { for ( let i = -1; i <= 1; i++ ) { n += px( m, cx + i, cy + j ) === code ? 1 : 0; } } return n; };
/** an anchor of tier 0 (the object thinner than 3 px there) is chosen where at least THIN_MIN of the 3x3 around it are its own
 * pixels, or (an object that small everywhere: the recoil arrow at small θ, partly under the electron) THIN_LAST */
export const THIN_MIN = 5, THIN_LAST = 2;
/** a kept anchor of tier 0 keeps at least THIN_KEEP own pixels of its 3x3 (the id render may be a little older than the frame) */
export const THIN_KEEP = 4;
/** px of other objects a kept leader may run over before its anchor moves to one with a clearer leader (the plate stays) */
export const HIT_KEEP = 4;

/** valid anchors of an item this frame: [{ i, a, tier }] of the best tier the object has (at most R_PICK) */
function anchorsOf( f, it ) {
  const code = CODE[ it.obj ], pts = f.cands[ it.obj ] || [], out = [];
  for ( let i = 0; i < pts.length; i++ ) {
    const p = pts[ i ];
    if ( !p || p.x < f.view.x0 || p.y < f.view.y0 || p.x >= f.view.x1 || p.y >= f.view.y1 || f.blocked.some( k => ptBox( p, k ) < ANCHOR_BLOCK ) ) { continue; }
    const r = interior( f.mask, p.x, p.y, code, R_PICK );
    if ( r >= 0 ) { out.push( { i, a: p, tier: r, fill: r > 0 ? 9 : own3( f.mask, p.x, p.y, code ) } ); }
  }
  const best = out.reduce( ( t, q ) => Math.max( t, q.tier ), -1 );
  if ( best > 0 ) { return out.filter( q => q.tier === best ); }
  for ( const min of [ THIN_MIN, THIN_LAST ] ) { const thin = out.filter( q => q.fill >= min ); if ( thin.length ) { return thin; } }
  return [];
}

/** a plate in slot c with anchor q: leader, hits, cost (null when the leader runs into a blocked box) */
function option( ctx, f, it, c, q, extra ) {
  const box = plateBox( c, it.w, it.h ), s = nearestOnBox( box, q.a );
  let near = Infinity;
  for ( const k of f.blocked ) { near = Math.min( near, segBox( k, s, q.a ) ); }
  if ( near < 1 ) { return null; }
  const L = Math.hypot( q.a.x - s.x, q.a.y - s.y ), hits = leaderHits( ctx.m, s, q.a, CODE[ it.obj ] );
  const m = Math.max( PLATE_GAP, LEAD_SEP, LEAD_PLATE ) / 2 + 1; // the hull: plate and leader, half the widest clearance around them
  const hull = { x0: Math.min( box.x0, q.a.x ) - m, y0: Math.min( box.y0, q.a.y ) - m, x1: Math.max( box.x1, q.a.x ) + m, y1: Math.max( box.y1, q.a.y ) + m };
  return { id: it.id, x: c.x, y: c.y, w: it.w, h: it.h, box, hull, ai: q.i, a: q.a, s, tier: q.tier, hits, blockGap: near,
    cost: LEN_W * L + HIT_W * hits + TIER_W * ( R_PICK - q.tier ) + LEAD_BLOCK_W * Math.max( 0, LEAD_BLOCK - near ) + extra };
}

/** every option of an item: the best slots of the grid (with their best anchors), and `keep` (its previous slot, when still valid) */
function optionsOf( ctx, f, it, anchors, prev, keepSlot ) {
  const out = [];
  const was = prev && prev.slots[ it.id ], wasAi = prev ? prev.anchors[ it.id ] : undefined;
  const mo = ctx.motion[ it.obj ], vl = mo ? Math.hypot( mo.v.x, mo.v.y ) : 0;
  // ahead of the object's motion: the cosine between (slot - object centre) and the motion, weighted by the speed
  const ahead = c => { if ( !( vl > 0 ) ) { return 0; } const dx = c.x - mo.c.x, dy = c.y - mo.c.y, d = Math.hypot( dx, dy ) || 1; return AHEAD_W * Math.min( 1, vl / V_FULL ) * Math.max( 0, ( dx * mo.v.x + dy * mo.v.y ) / ( d * vl ) ); };
  const moveCost = c => ( was ? ( keepSlot ? SWITCH : 0 ) + MOVE_W * Math.hypot( c.x - was.x, c.y - was.y ) : 0 ) + ahead( c );
  const anchorCost = q => ( wasAi !== undefined && q.i !== wasAi ? ANCHOR_SWITCH : 0 );
  if ( keepSlot ) { for ( const q of anchors ) { const o = option( ctx, f, it, was, q, anchorCost( q ) ); if ( o ) { o.keep = true; out.push( o ); } } }
  // the grid: valid slots, cheapest first by a lower bound (nearest anchor, clearance, move)
  const rough = [];
  // the grid covers the view within REACH px of the objects' region (a slot further off would need a longer leader than any)
  const sx = ctx.m.sx || 1, sy = ctx.m.sy || 1;
  const reg = { x0: ctx.m.x0 / sx - REACH, y0: ctx.m.y0 / sy - REACH, x1: ( ctx.m.x0 + ctx.m.w ) / sx + REACH, y1: ( ctx.m.y0 + ctx.m.h ) / sy + REACH };
  const v = { x0: Math.max( ctx.view.x0, reg.x0 ), y0: Math.max( ctx.view.y0, reg.y0 ), x1: Math.min( ctx.view.x1, reg.x1 ), y1: Math.min( ctx.view.y1, reg.y1 ) }, hw = it.w / 2, hh = it.h / 2;
  const rank = anchors.length <= RANK_ANCHORS ? anchors : anchors.filter( ( _, i ) => i % Math.ceil( anchors.length / RANK_ANCHORS ) === 0 );
  for ( let y = v.y0 + hh; y <= v.y1 - hh + 1e-9; y += GRID.y ) {
    for ( let x = v.x0 + hw; x <= v.x1 - hw + 1e-9; x += GRID.x ) {
      const b = plateBox( { x, y }, it.w, it.h );
      if ( !ctx.plateFree( b, PAD_PICK, PAD_MOVING ) ) { continue; }
      let near = Infinity;
      for ( const q of rank ) { near = Math.min( near, ptBox( q.a, b ) ); }
      rough.push( { x, y, lb: LEN_W * near + ctx.clearCost( b ) + moveCost( { x, y } ) } );
    }
  }
  rough.sort( ( p, q ) => p.lb - q.lb );
  const slots = [];
  for ( const r of rough ) {
    if ( slots.length >= TOP_SLOTS ) { break; }
    if ( slots.some( s => Math.abs( s.x - r.x ) < 6 && Math.abs( s.y - r.y ) < 6 ) ) { continue; } // spread the choices
    slots.push( r );
  }
  for ( const r of slots ) {
    const b = plateBox( r, it.w, it.h ), extra = ctx.clearCost( b ) + moveCost( r );
    const nearest = anchors.length <= NEAR_ANCHORS ? anchors : anchors.map( q => [ ptBox( q.a, b ), q ] ).sort( ( p, q ) => p[ 0 ] - q[ 0 ] ).slice( 0, NEAR_ANCHORS ).map( p => p[ 1 ] );
    const opts = nearest.map( q => option( ctx, f, it, r, q, extra + anchorCost( q ) ) ).filter( Boolean ).sort( ( a, b ) => a.cost - b.cost );
    out.push( ...opts.slice( 0, ANCHORS_PER_SLOT ) );
  }
  out.sort( ( a, b ) => a.cost - b.cost );
  return out.slice( 0, MAX_OPTIONS );
}

/** can two placed plates (with their leaders) stand together? `keep`: the looser limits of a kept layout */
export function compatible( p, q, keep = false ) {
  if ( p.hull && q.hull && !overlaps( p.hull, q.hull ) ) { return true; } // far apart
  if ( overlaps( p.box, q.box, keep ? PLATE_GAP_KEEP : PLATE_GAP ) ) { return false; }
  if ( segDist( p.s, p.a, q.s, q.a ) < ( keep ? LEAD_SEP_KEEP : LEAD_SEP ) ) { return false; }
  const lp = keep ? LEAD_PLATE_KEEP : LEAD_PLATE;
  return segBox( q.box, p.s, p.a ) >= lp && segBox( p.box, q.s, q.a ) >= lp;
}

/** branch and bound over the items' options: the cheapest set that stands together (null when none does); `budget.nodes` is shared
 * by every call of one layout */
function solve( list, budget ) {
  const order = list.slice().sort( ( a, b ) => a.opts.length - b.opts.length );
  const mins = order.map( it => ( it.opts.length ? it.opts[ 0 ].cost : Infinity ) );
  const rest = mins.map( ( _, i ) => mins.slice( i ).reduce( ( s, v ) => s + v, 0 ) );
  let best = null, bestCost = Infinity;
  const pick = [];
  const go = ( i, cost ) => {
    if ( budget.nodes-- <= 0 || cost + ( i < order.length ? rest[ i ] : 0 ) >= bestCost ) { return; }
    if ( i === order.length ) { bestCost = cost; best = pick.slice(); return; }
    for ( const o of order[ i ].opts ) {
      if ( cost + o.cost + ( i + 1 < order.length ? rest[ i + 1 ] : 0 ) >= bestCost ) { break; }
      if ( pick.every( p => compatible( p, o ) ) ) { pick.push( o ); go( i + 1, cost + o.cost ); pick.pop(); }
    }
  };
  go( 0, 0 );
  return best;
}

const viewKey = v => `${v.x0},${v.y0},${v.x1},${v.y1}`;

/**
 * Lays out one frame with its id render (`f.mask`). `prev`: the state the last call returned (null on entering the view).
 * Kept: every plate whose slot is still valid stays (its anchor too, or the best valid one for that slot); the others are placed
 * around them. Forced: when the kept plates no longer stand together, everything is placed again, each plate preferring to stay
 * (SWITCH) and, when it moves, to move little (MOVE_W per px). An item without a visible anchor, or without room, is left out.
 * `keepOnly` (a frame between two id renders, judged on the last one): only what can be kept is placed (re-anchored if need be),
 * nothing moves; the plates left out stay in the state for the next id render. `trusted`: places that hold this frame as they are.
 * @param {Frame} f @param {State|null} [prev] @param {{ keepOnly?: boolean, trusted?: Record<string, Place> }} [opts]
 * @returns {{ places: Record<string, Place>, state: State }}
 */
export function layoutCallouts( f, prev = null, opts = {} ) {
  const ctx = context( f );
  if ( prev && prev.view !== viewKey( f.view ) ) { prev = null; }
  ctx.motion = motionOf( f, prev );
  // a plate that had to go (its object hidden, or no room) comes back only after REAPPEAR id renders in a row with a visible anchor
  // (no blinking while the view turns across the limit); on entering the view every plate shows at once
  const wait = {};
  const items = f.items.map( it => ( { ...it, anchors: anchorsOf( f, it ) } ) ).filter( it => {
    if ( !it.anchors.length ) { return false; }
    if ( !prev || prev.slots[ it.id ] ) { return true; }
    wait[ it.id ] = ( ( prev.wait && prev.wait[ it.id ] ) || 0 ) + 1;
    return wait[ it.id ] >= REAPPEAR;
  } );
  // keep what is still valid (looser limits than when choosing)
  const kept = new Map();
  if ( prev ) {
    for ( const it of items ) {
      const was = prev.slots[ it.id ]; if ( !was ) { continue; }
      if ( !ctx.plateFree( plateBox( was, it.w, it.h ), PAD_KEEP, PAD_KEEP ) ) { continue; }
      const ai = prev.anchors[ it.id ], tier = prev.tiers[ it.id ], p = ( f.cands[ it.obj ] || [] )[ ai ];
      const r = p ? interior( f.mask, p.x, p.y, CODE[ it.obj ], R_PICK ) : -1;
      const q = r >= Math.min( R_KEEP, tier ) && ( r > 0 || own3( f.mask, p.x, p.y, CODE[ it.obj ] ) >= THIN_KEEP ) ? { i: ai, a: p, tier: r } : null;
      if ( opts.trusted && opts.trusted[ it.id ] ) { kept.set( it.id, { ...opts.trusted[ it.id ] } ); continue; }
      const o = q && option( ctx, f, it, was, q, 0 ), clear = x => x.blockGap >= LEAD_BLOCK_KEEP;
      if ( o && o.hits <= HIT_KEEP && clear( o ) ) { o.why = 'kept'; kept.set( it.id, o ); continue; }
      // the slot holds but the anchor is hidden, or its leader now runs over another object or close to a box over the canvas: the
      // best visible anchor for the same slot (the plate stays; only the leader's end moves)
      const others = [ ...kept.values() ];
      const alt = it.anchors.map( a => option( ctx, f, it, was, a, 0 ) ).filter( a => a && clear( a ) && ( !o || !clear( o ) || a.hits < o.hits ) ).sort( ( a, b ) => a.cost - b.cost );
      const ok = alt.find( a => others.every( k => compatible( k, a, true ) ) );
      if ( ok ) { ok.why = 'anchor'; kept.set( it.id, ok ); }
      else if ( o && clear( o ) ) { o.why = 'kept'; kept.set( it.id, o ); }
    }
  }
  const keptList = [ ...kept.values() ];
  if ( opts.keepOnly && prev ) {
    const places = {}, state = { ...prev, slots: { ...prev.slots }, anchors: { ...prev.anchors }, tiers: { ...prev.tiers }, wait: { ...prev.wait } }, list = [];
    for ( const o of keptList ) {
      if ( !list.every( q => compatible( q, o, true ) ) ) { continue; }
      list.push( o ); places[ o.id ] = { x: o.x, y: o.y, w: o.w, h: o.h, box: o.box, ai: o.ai, a: o.a, s: o.s, tier: o.tier, why: o.why };
      state.anchors[ o.id ] = o.ai; state.tiers[ o.id ] = o.tier;
    }
    // a plate left out has gone: it comes back after REAPPEAR id renders like any other (no blinking at a limit)
    for ( const id of Object.keys( prev.slots ) ) { if ( !places[ id ] ) { delete state.slots[ id ]; delete state.anchors[ id ]; delete state.tiers[ id ]; state.wait[ id ] = 0; } }
    return { places, state };
  }
  const together = keptList.every( ( p, i ) => keptList.slice( 0, i ).every( q => compatible( q, p, true ) ) );
  let chosen = null;
  if ( together ) {
    // the kept plates stay; the rest are placed around them
    const fresh = items.filter( it => !kept.has( it.id ) );
    chosen = keptList.slice();
    if ( fresh.length ) {
      const list = fresh.map( it => ( { it, opts: optionsOf( ctx, f, it, it.anchors, prev, false ).filter( o => keptList.every( k => compatible( k, o ) ) ) } ) );
      const sol = solveDropping( list );
      if ( sol.length < fresh.length ) { chosen = null; } // they do not all fit around the kept plates: place everything again
      else { for ( const o of sol ) { o.why = prev && prev.slots[ o.id ] ? 'forced' : 'new'; chosen.push( o ); } }
    }
  }
  if ( !chosen ) {
    const list = items.map( it => ( { it, opts: optionsOf( ctx, f, it, it.anchors, prev, kept.has( it.id ) ) } ) );
    chosen = solveDropping( list );
    for ( const o of chosen ) { o.why = !prev || !prev.slots[ o.id ] ? 'new' : o.keep ? 'kept' : 'forced'; }
  }
  const places = {}, state = { slots: {}, anchors: {}, tiers: {}, view: viewKey( f.view ), motion: ctx.motion, wait };
  for ( const o of chosen ) {
    places[ o.id ] = { x: o.x, y: o.y, w: o.w, h: o.h, box: o.box, ai: o.ai, a: o.a, s: o.s, tier: o.tier, why: o.why };
    state.slots[ o.id ] = { x: o.x, y: o.y }; state.anchors[ o.id ] = o.ai; state.tiers[ o.id ] = o.tier;
  }
  return { places, state };
}

/** each object's screen motion since the last id render: its candidates' centre (all of them, seen or hidden, so that occlusion does
 * not move it), the step since the last one, smoothed. { obj: { c, n, v } } */
function motionOf( f, prev ) {
  const out = {};
  for ( const [ obj, pts ] of Object.entries( f.cands ) ) {
    let x = 0, y = 0, n = 0;
    for ( const p of pts ) { if ( p ) { x += p.x; y += p.y; n++; } }
    if ( !n ) { continue; }
    const c = { x: x / n, y: y / n }, was = prev && prev.motion && prev.motion[ obj ];
    const v = was && was.n === n ? { x: MOTION_KEEP * was.v.x + ( 1 - MOTION_KEEP ) * ( c.x - was.c.x ), y: MOTION_KEEP * was.v.y + ( 1 - MOTION_KEEP ) * ( c.y - was.c.y ) } : { x: 0, y: 0 };
    out[ obj ] = { c, n, v };
  }
  return out;
}

/** the cheapest set of all the items (branch and bound, NODE_CAP nodes); when there is none (or the search ran out), greedily in
 * priority order: each item takes its cheapest option that stands with those already placed, an item without one is left out */
function solveDropping( list ) {
  const sol = solve( list, { nodes: NODE_CAP } );
  if ( sol ) { return sol; }
  const out = [];
  for ( const it of list ) { const o = it.opts.find( q => out.every( p => compatible( p, q ) ) ); if ( o ) { out.push( o ); } }
  return out;
}

/**
 * The frame between two id renders: the plates stay in their slots, the anchors are where their 3D points project now. A plate whose
 * anchor left the screen, whose leader went under a box drawn over the canvas, or that no longer stands with the plates before it
 * (kept limits) is left out of this frame (never moved here: the caller asks for a fresh id render, which places it again).
 * @param {{ view: Box, blocked: Box[], items: { id: string, obj: string, w: number, h: number }[], cands: Record<string, (Pt|null)[]> }} f
 * @param {State} state
 * @returns {{ ok: boolean, places: Record<string, Place>, why: string }} ok: nothing left out
 */
export function trackCallouts( f, state ) {
  const places = {}, list = [], why = [];
  if ( !state || state.view !== viewKey( f.view ) ) { return { ok: false, places, why: 'no state' }; }
  for ( const it of f.items ) {
    const was = state.slots[ it.id ]; if ( !was ) { continue; }
    const ai = state.anchors[ it.id ], a = ( f.cands[ it.obj ] || [] )[ ai ];
    if ( !a || a.x < f.view.x0 || a.y < f.view.y0 || a.x > f.view.x1 || a.y > f.view.y1 ) { why.push( `${it.id}: anchor off screen` ); continue; }
    const box = plateBox( was, it.w, it.h ), s = nearestOnBox( box, a );
    if ( f.blocked.some( k => segBox( k, s, a ) < 1 ) ) { why.push( `${it.id}: leader under a blocked box` ); continue; }
    const p = { id: it.id, x: was.x, y: was.y, w: it.w, h: it.h, box, ai, a, s, tier: state.tiers[ it.id ], why: 'kept' };
    if ( !list.every( q => compatible( q, p, true ) ) ) { why.push( `${it.id}: meets another plate or leader` ); continue; }
    list.push( p ); places[ it.id ] = p;
  }
  return { ok: !why.length, places, why: why.join( '; ' ) };
}

/** Run-length code of a mask's classes (for recorded test frames): [x0, y0, w, h, [code, run, code, run, ...], sx, sy]. */
export function encodeMask( m ) {
  const runs = [];
  for ( let k = 0; k < m.cls.length; ) { const c = m.cls[ k ]; let n = 1; while ( k + n < m.cls.length && m.cls[ k + n ] === c ) { n++; } runs.push( c, n ); k += n; }
  return [ m.x0, m.y0, m.w, m.h, runs, m.sx || 1, m.sy || 1 ];
}
/** @param {[number, number, number, number, number[], number?, number?]} e @returns {Mask} */
export function decodeMask( e ) {
  const [ x0, y0, w, h, runs, sx = 1, sy = 1 ] = e, cls = new Uint8Array( w * h );
  let k = 0;
  for ( let r = 0; r < runs.length; r += 2 ) { cls.fill( runs[ r ], k, k + runs[ r + 1 ] ); k += runs[ r + 1 ]; }
  return { x0, y0, w, h, sx, sy, cls };
}
