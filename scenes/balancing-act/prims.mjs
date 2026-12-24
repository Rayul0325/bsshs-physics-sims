// Solid primitives of the balancing-act masses. Every mass is a list of primitives in its own frame (layout px, y up, origin at
// the model position = bottom centre under the centre of mass, z toward the viewer). The SAME list makes the meshes and the
// front outline (the silhouette in 「고정」, an orthographic front view): a primitive's outline is the exact orthographic
// projection of its mesh (box -> rectangle, vertical cylinder -> rectangle, lathe -> its mirrored profile, capsule -> hull of its
// two end circles, ellipsoid turned only about z -> ellipse, sphere -> circle). The scene turns the outlines into the grab area
// of the hidden 2D node, so what can be grabbed is what is drawn (V15 hitbox).
import { BoxGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, Vector2, Vector3, Matrix4, Quaternion } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const UP = new Vector3( 0, 1, 0 );

/** @typedef {{ t: 'box', x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r?: number, rot?: number, cx?: number, cy?: number, mat: string }} BoxPrim */
/** @typedef {{ t: 'cyl', cx: number, cz: number, r: number, y0: number, y1: number, mat: string, seg?: number }} CylPrim */
/** @typedef {{ t: 'lathe', cx: number, cz: number, profile: number[][], mat: string, seg?: number }} LathePrim */
/** @typedef {{ t: 'cap', a: number[], b: number[], ra: number, rb: number, mat: string, joint?: string }} CapPrim */
/** @typedef {{ t: 'ell', c: number[], rx: number, ry: number, rz: number, rot?: number, mat: string }} EllPrim */
/** @typedef {{ t: 'sph', c: number[], r: number, mat: string }} SphPrim */
/** @typedef {BoxPrim|CylPrim|LathePrim|CapPrim|EllPrim|SphPrim} Prim */

/** Geometry of one primitive (non-indexed, so all of one material can be merged). @param {Prim} p @param {number} detail 0..1 */
export function primGeometry( p, detail = 1 ) {
  const seg = Math.max( 10, Math.round( ( p.seg || 28 ) * ( 0.5 + 0.5 * detail ) ) );
  let g;
  if ( p.t === 'box' ) {
    const w = p.x1 - p.x0, h = p.y1 - p.y0, d = p.z1 - p.z0;
    const r = Math.min( p.r || 0, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01 );
    g = r > 0.05 ? new RoundedBoxGeometry( w, h, d, 2, r ) : new BoxGeometry( w, h, d );
    g.translate( ( p.x0 + p.x1 ) / 2, ( p.y0 + p.y1 ) / 2, ( p.z0 + p.z1 ) / 2 );
    if ( p.rot ) { g.translate( -( p.cx || 0 ), -( p.cy || 0 ), 0 ); g.rotateZ( p.rot ); g.translate( p.cx || 0, p.cy || 0, 0 ); }
  }
  else if ( p.t === 'cyl' ) {
    g = new CylinderGeometry( p.r, p.r, p.y1 - p.y0, seg );
    g.translate( p.cx, ( p.y0 + p.y1 ) / 2, p.cz );
  }
  else if ( p.t === 'lathe' ) {
    g = new LatheGeometry( p.profile.map( ( [ r, y ] ) => new Vector2( Math.max( r, 0.0001 ), y ) ), seg );
    g.translate( p.cx, 0, p.cz );
  }
  else if ( p.t === 'cap' ) {
    const a = new Vector3( ...p.a ), b = new Vector3( ...p.b ), d = b.clone().sub( a ), len = d.length();
    const parts = [];
    if ( len > 1e-6 ) {
      const c = new CylinderGeometry( p.rb, p.ra, len, Math.max( 8, Math.round( seg * 0.6 ) ), 1, true );
      c.applyMatrix4( new Matrix4().compose( a.clone().add( b ).multiplyScalar( 0.5 ), new Quaternion().setFromUnitVectors( UP, d.divideScalar( len ) ), new Vector3( 1, 1, 1 ) ) );
      parts.push( c );
    }
    if ( !p.joint ) { // end spheres in the same material (a joint material makes them separate balls, see primsByMaterial)
      for ( const [ q, r ] of [ [ a, p.ra ], [ b, p.rb ] ] ) { const s = new SphereGeometry( r, Math.max( 8, Math.round( seg * 0.6 ) ), Math.max( 6, Math.round( seg * 0.4 ) ) ); s.translate( q.x, q.y, q.z ); parts.push( s ); }
    }
    g = mergeGeometries( parts.map( x => ( x.index ? x.toNonIndexed() : x ) ) );
  }
  else if ( p.t === 'ell' ) {
    g = new SphereGeometry( 1, seg, Math.round( seg * 0.7 ) );
    g.scale( p.rx, p.ry, p.rz );
    if ( p.rot ) { g.rotateZ( p.rot ); }
    g.translate( p.c[ 0 ], p.c[ 1 ], p.c[ 2 ] );
  }
  else if ( p.t === 'sph' ) {
    g = new SphereGeometry( p.r, seg, Math.round( seg * 0.7 ) );
    g.translate( p.c[ 0 ], p.c[ 1 ], p.c[ 2 ] );
  }
  else { throw new Error( `unknown primitive ${p.t}` ); }
  return g.index ? g.toNonIndexed() : g;
}

/** Joint balls of capsules that name a `joint` material: separate spheres at both ends. @param {Prim[]} prims */
export function expandJoints( prims ) {
  const out = [];
  for ( const p of prims ) {
    out.push( p );
    if ( p.t === 'cap' && p.joint ) { out.push( { t: 'sph', c: p.a, r: p.ra, mat: p.joint }, { t: 'sph', c: p.b, r: p.rb, mat: p.joint } ); }
  }
  return out;
}

/** One merged geometry per material name. @param {Prim[]} prims @param {number} detail @returns {Map<string, import('three').BufferGeometry>} */
export function geometriesByMaterial( prims, detail = 1 ) {
  const lists = new Map();
  for ( const p of expandJoints( prims ) ) {
    if ( !lists.has( p.mat ) ) { lists.set( p.mat, [] ); }
    lists.get( p.mat ).push( primGeometry( p, detail ) );
  }
  const out = new Map();
  for ( const [ m, gs ] of lists ) {
    const merged = gs.length === 1 ? gs[ 0 ] : mergeGeometries( gs );
    for ( const g of gs ) { if ( g !== merged ) { g.dispose(); } }
    out.set( m, merged );
  }
  return out;
}

// ---- outlines (front projection), as polygons [ [x, y], ... ] counter-clockwise in the y-up frame -----------------------------

const ccw = poly => { let a = 0; for ( let i = 0; i < poly.length; i++ ) { const [ x0, y0 ] = poly[ i ], [ x1, y1 ] = poly[ ( i + 1 ) % poly.length ]; a += x0 * y1 - x1 * y0; } return a < 0 ? poly.slice().reverse() : poly; };
const circlePts = ( cx, cy, r, n = 20 ) => Array.from( { length: n }, ( _, i ) => { const t = i / n * Math.PI * 2; return [ cx + r * Math.cos( t ), cy + r * Math.sin( t ) ]; } );

/** Convex hull (monotone chain) of points. @param {number[][]} pts */
export function hull( pts ) {
  const p = pts.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] );
  if ( p.length < 3 ) { return p; }
  const cross = ( o, a, b ) => ( a[ 0 ] - o[ 0 ] ) * ( b[ 1 ] - o[ 1 ] ) - ( a[ 1 ] - o[ 1 ] ) * ( b[ 0 ] - o[ 0 ] );
  const lower = [], upper = [];
  for ( const q of p ) { while ( lower.length >= 2 && cross( lower[ lower.length - 2 ], lower[ lower.length - 1 ], q ) <= 0 ) { lower.pop(); } lower.push( q ); }
  for ( let i = p.length - 1; i >= 0; i-- ) { const q = p[ i ]; while ( upper.length >= 2 && cross( upper[ upper.length - 2 ], upper[ upper.length - 1 ], q ) <= 0 ) { upper.pop(); } upper.push( q ); }
  upper.pop(); lower.pop();
  return lower.concat( upper );
}

/** Front outline of one primitive. @param {Prim} p @returns {number[][]} */
export function primOutline( p ) {
  if ( p.t === 'box' ) {
    let pts = [ [ p.x0, p.y0 ], [ p.x1, p.y0 ], [ p.x1, p.y1 ], [ p.x0, p.y1 ] ];
    if ( p.rot ) { const c = Math.cos( p.rot ), s = Math.sin( p.rot ), cx = p.cx || 0, cy = p.cy || 0; pts = pts.map( ( [ x, y ] ) => [ cx + c * ( x - cx ) - s * ( y - cy ), cy + s * ( x - cx ) + c * ( y - cy ) ] ); }
    return ccw( pts );
  }
  if ( p.t === 'cyl' ) { return ccw( [ [ p.cx - p.r, p.y0 ], [ p.cx + p.r, p.y0 ], [ p.cx + p.r, p.y1 ], [ p.cx - p.r, p.y1 ] ] ); }
  if ( p.t === 'lathe' ) {
    const right = p.profile.map( ( [ r, y ] ) => [ p.cx + r, y ] ), left = p.profile.map( ( [ r, y ] ) => [ p.cx - r, y ] ).reverse();
    return ccw( right.concat( left ) );
  }
  if ( p.t === 'cap' ) { return ccw( hull( circlePts( p.a[ 0 ], p.a[ 1 ], p.ra ).concat( circlePts( p.b[ 0 ], p.b[ 1 ], p.rb ) ) ) ); }
  if ( p.t === 'ell' ) {
    const c = Math.cos( p.rot || 0 ), s = Math.sin( p.rot || 0 ), n = 28;
    return ccw( Array.from( { length: n }, ( _, i ) => { const t = i / n * Math.PI * 2, x = p.rx * Math.cos( t ), y = p.ry * Math.sin( t ); return [ p.c[ 0 ] + c * x - s * y, p.c[ 1 ] + s * x + c * y ]; } ) );
  }
  if ( p.t === 'sph' ) { return ccw( circlePts( p.c[ 0 ], p.c[ 1 ], p.r ) ); }
  return [];
}

/** All outlines of a primitive list (their union is the silhouette). @param {Prim[]} prims */
export const outlines = prims => expandJoints( prims ).map( primOutline ).filter( q => q.length >= 3 );

/** Axis-aligned bounds of a primitive list's front outline and its depth range. @param {Prim[]} prims */
export function primBounds( prims ) {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for ( const q of outlines( prims ) ) { for ( const [ x, y ] of q ) { b.minX = Math.min( b.minX, x ); b.maxX = Math.max( b.maxX, x ); b.minY = Math.min( b.minY, y ); b.maxY = Math.max( b.maxY, y ); } }
  for ( const p of expandJoints( prims ) ) {
    const zs = p.t === 'box' ? [ p.z0, p.z1 ] : p.t === 'cyl' ? [ p.cz - p.r, p.cz + p.r ] : p.t === 'lathe' ? [ p.cz - Math.max( ...p.profile.map( q => q[ 0 ] ) ), p.cz + Math.max( ...p.profile.map( q => q[ 0 ] ) ) ]
      : p.t === 'cap' ? [ Math.min( p.a[ 2 ] - p.ra, p.b[ 2 ] - p.rb ), Math.max( p.a[ 2 ] + p.ra, p.b[ 2 ] + p.rb ) ] : p.t === 'ell' ? [ p.c[ 2 ] - p.rz, p.c[ 2 ] + p.rz ] : [ p.c[ 2 ] - p.r, p.c[ 2 ] + p.r ];
    b.minZ = Math.min( b.minZ, zs[ 0 ] ); b.maxZ = Math.max( b.maxZ, zs[ 1 ] );
  }
  return b;
}
