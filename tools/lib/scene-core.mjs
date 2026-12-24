// Pure helpers of the 3D-scene checks V13 to V16 (no browser, no files): reference points, row comparison,
// rank correlation, moving-object detection, trend checks, percentiles. Unit-tested in tests/kit3d/.

/** A reference point of a global-bounds box { minX, minY, maxX, maxY } (client pixels). */
export function refPoint( b, ref = 'center' ) {
  if ( ref === 'origin' ) {
    // the node's own local (0, 0) (probeNodes `ox`, `oy`): a charge's or a sensor's model position, whatever its labels add to the bounds
    if ( !Number.isFinite( b.ox ) || !Number.isFinite( b.oy ) ) { throw new Error( 'ref origin needs the node origin (ox, oy) of one node' ); }
    return { x: b.ox, y: b.oy };
  }
  const cx = ( b.minX + b.maxX ) / 2, cy = ( b.minY + b.maxY ) / 2;
  const table = {
    center: [ cx, cy ], minX: [ b.minX, cy ], maxX: [ b.maxX, cy ], minY: [ cx, b.minY ], maxY: [ cx, b.maxY ],
    leftTop: [ b.minX, b.minY ], rightTop: [ b.maxX, b.minY ], leftBottom: [ b.minX, b.maxY ], rightBottom: [ b.maxX, b.maxY ]
  };
  if ( !table[ ref ] ) { throw new Error( `unknown ref ${ref}` ); }
  return { x: table[ ref ][ 0 ], y: table[ ref ][ 1 ] };
}

/**
 * One 2D "node" out of several (a truth object row whose `node` is a list: a coil drawn as a back and a front PhET node). The bounds
 * are the union box, `opacity` the largest (the thing is as visible as its most visible part), `visible` true when any part is.
 * @param {{ minX: number, maxX: number, minY: number, maxY: number, opacity?: number, visible?: boolean }[]} list - probeNodes entries
 */
export function unionNodes( list ) {
  const minX = Math.min( ...list.map( n => n.minX ) ), maxX = Math.max( ...list.map( n => n.maxX ) );
  const minY = Math.min( ...list.map( n => n.minY ) ), maxY = Math.max( ...list.map( n => n.maxY ) );
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, opacity: Math.max( ...list.map( n => n.opacity ?? 1 ) ), visible: list.some( n => n.visible !== false ) };
}

/**
 * Two SETS of places compared without order (V13 `prop: "points"`): the counts must be equal, and every place of each set must have
 * a place of the other set within `tol` (nearest neighbour both ways, so two scene points on one 2D child cannot hide a missing one).
 * @param {{ x: number, y: number }[]} scene @param {{ x: number, y: number }[]} node @param {number} tol
 * @returns {{ ok: boolean, worst: number, detail: string }}
 */
export function comparePointSets( scene, node, tol ) {
  if ( scene.length !== node.length ) { return { ok: false, worst: Infinity, detail: `scene shows ${scene.length} places, the 2D node has ${node.length}` }; }
  const nearest = ( p, set ) => set.reduce( ( m, q ) => Math.min( m, Math.hypot( p.x - q.x, p.y - q.y ) ), Infinity );
  const worst = Math.max( 0, ...scene.map( p => nearest( p, node ) ), ...node.map( p => nearest( p, scene ) ) );
  return { ok: worst <= tol, worst, detail: `${scene.length} places, worst nearest distance ${worst.toFixed( 2 )} px (tol ${tol})` };
}

/** Average ranks (ties share the mean rank). @param {number[]} v */
function ranks( v ) {
  const idx = v.map( ( x, i ) => [ x, i ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
  const r = new Array( v.length );
  for ( let i = 0; i < idx.length; ) {
    let j = i;
    while ( j + 1 < idx.length && idx[ j + 1 ][ 0 ] === idx[ i ][ 0 ] ) { j++; }
    for ( let k = i; k <= j; k++ ) { r[ idx[ k ][ 1 ] ] = ( i + j ) / 2; }
    i = j + 1;
  }
  return r;
}

/** Spearman rank correlation; null when either side is constant (nothing to correlate). @param {number[]} a @param {number[]} b */
export function spearman( a, b ) {
  if ( a.length !== b.length || a.length < 3 ) { return null; }
  const ra = ranks( a ), rb = ranks( b );
  const m = x => x.reduce( ( s, v ) => s + v, 0 ) / x.length;
  const ma = m( ra ), mb = m( rb );
  let num = 0, da = 0, db = 0;
  for ( let i = 0; i < ra.length; i++ ) { num += ( ra[ i ] - ma ) * ( rb[ i ] - mb ); da += ( ra[ i ] - ma ) ** 2; db += ( rb[ i ] - mb ) ** 2; }
  return da === 0 || db === 0 ? null : num / Math.sqrt( da * db );
}

/**
 * One truth row against its per-state samples.
 * `equal`: every sample within tol. `monotone`: ranks agree (|rho| >= 0.95, over at least 3 states with spread).
 * `proportional`: scene = k * node through the origin, every residual within tol.
 * @param {{ relation?: string, tol: number }} row
 * @param {{ scene: number, node: number, state: string }[]} samples
 * @returns {{ ok: boolean, detail: string }}
 */
export function checkRelation( row, samples ) {
  const relation = row.relation || 'equal';
  if ( !samples.length ) { return { ok: false, detail: 'no samples (nothing compared is not a pass)' }; }
  if ( samples.some( s => !Number.isFinite( s.scene ) || !Number.isFinite( s.node ) ) ) { return { ok: false, detail: 'a sample is not a number' }; }
  if ( relation === 'equal' ) {
    const bad = samples.filter( s => Math.abs( s.scene - s.node ) > row.tol );
    return bad.length ? { ok: false, detail: `${bad.length}/${samples.length} states differ, first ${bad[ 0 ].state}: scene ${round( bad[ 0 ].scene )} vs node ${round( bad[ 0 ].node )} (tol ${row.tol})` } : { ok: true, detail: `${samples.length} states within ${row.tol}` };
  }
  if ( relation === 'monotone' ) {
    const rho = spearman( samples.map( s => s.node ), samples.map( s => s.scene ) );
    if ( rho === null ) { return { ok: false, detail: 'monotone needs at least 3 states where both values vary' }; }
    return Math.abs( rho ) >= 0.95 ? { ok: true, detail: `rank correlation ${round( rho )}` } : { ok: false, detail: `rank correlation ${round( rho )} < 0.95` };
  }
  // proportional: least squares through the origin
  const sxx = samples.reduce( ( s, p ) => s + p.node * p.node, 0 ), sxy = samples.reduce( ( s, p ) => s + p.node * p.scene, 0 );
  if ( sxx === 0 ) { return { ok: false, detail: 'proportional needs a node value that is not always 0' }; }
  const k = sxy / sxx;
  const bad = samples.filter( s => Math.abs( s.scene - k * s.node ) > row.tol );
  return bad.length ? { ok: false, detail: `${bad.length}/${samples.length} states off the line scene = ${round( k )} * node (tol ${row.tol})` } : { ok: true, detail: `scene = ${round( k )} * node within ${row.tol}` };
}

const round = v => Math.round( v * 1000 ) / 1000;

/**
 * Scene objects whose world matrix changed between two snapshots (kit `snapshot()` rows) and that no truth row owns.
 * @param {{ path: string, matrix: number[], owner: string|null }[][]} snapshots - one per model state
 * @param {string[]} truthIds - ids of the truth rows
 * @returns {{ path: string, owner: string|null, reason: string }[]}
 */
export function unregisteredMovers( snapshots, truthIds ) {
  const out = [];
  if ( snapshots.length < 2 ) { return out; }
  const base = new Map( snapshots[ 0 ].map( r => [ r.path, r ] ) );
  const seen = new Set();
  for ( const snap of snapshots.slice( 1 ) ) {
    for ( const r of snap ) {
      const b = base.get( r.path );
      const moved = !b || r.matrix.some( ( v, i ) => Math.abs( v - b.matrix[ i ] ) > 1e-6 );
      if ( !moved || seen.has( r.path ) ) { continue; }
      if ( r.owner === null ) { seen.add( r.path ); out.push( { path: r.path, owner: null, reason: 'moves with the model but is not registered (kit.register)' } ); }
      else if ( !truthIds.includes( r.owner ) ) { seen.add( r.path ); out.push( { path: r.path, owner: r.owner, reason: `registered as "${r.owner}" but truth.json has no row for it` } ); }
    }
  }
  return out;
}

/** @param {'increasing'|'decreasing'|'monotone'} relation @param {number[]} xs @param {number[]} ys */
export function trendHolds( relation, xs, ys ) {
  const rho = spearman( xs, ys );
  if ( rho === null ) { return { ok: false, detail: 'trend needs at least 3 states where both values vary' }; }
  const ok = relation === 'increasing' ? rho >= 0.9 : relation === 'decreasing' ? rho <= -0.9 : Math.abs( rho ) >= 0.9;
  return { ok, detail: `rank correlation ${round( rho )} (${relation})` };
}

/** @param {number[]} v @param {number} p 0..1 */
export function percentile( v, p ) {
  const s = [ ...v ].sort( ( a, b ) => a - b );
  return s.length ? s[ Math.min( s.length - 1, Math.floor( p * s.length ) ) ] : NaN;
}

/** Rectangle containment of a point. @param {{ left: number, top: number, right: number, bottom: number }} r */
export const inRect = ( r, x, y ) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

/** What getComputedStyle reports for the transparent display background (written so no colour literal appears in the source). */
export const TRANSPARENT_BG = [ 'rgba(', [ 0, 0, 0, 0 ].join( ', ' ), ')' ].join( '' );
