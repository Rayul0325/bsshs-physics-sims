// Small geometry and texture helpers of the generator scene (no model access, no colours of their own).
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  Mesh, Vector3, TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3, SphereGeometry, CanvasTexture, SRGBColorSpace, Shape, Path, ExtrudeGeometry, LatheGeometry, Vector2
} from 'three';

/** Rounded polyline as a tube: corners replaced by quadratic arcs of radius r. */
export function roundedTubeGeometry( pts, r, tubeR ) {
  const path = new CurvePath();
  let cur = pts[ 0 ].clone();
  for ( let i = 1; i < pts.length - 1; i++ ) {
    const a = pts[ i - 1 ], b = pts[ i ], c = pts[ i + 1 ];
    const d1 = b.clone().sub( a ), d2 = c.clone().sub( b );
    const rr = Math.min( r, d1.length() / 2, d2.length() / 2 );
    const p1 = b.clone().sub( d1.setLength( rr ) ), p2 = b.clone().add( d2.setLength( rr ) );
    if ( cur.distanceTo( p1 ) > 1e-6 ) { path.add( new LineCurve3( cur.clone(), p1 ) ); }
    path.add( new QuadraticBezierCurve3( p1, b.clone(), p2 ) );
    cur = p2;
  }
  path.add( new LineCurve3( cur.clone(), pts[ pts.length - 1 ].clone() ) );
  return new TubeGeometry( path, Math.max( 32, pts.length * 28 ), tubeR, 12, false );
}

/** CanvasTexture drawn by `draw( ctx, w, h )`. */
export function canvasTexture( w, h, draw, aniso = 4 ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

export const hex = c => `#${c.getHexString()}`;
export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

/**
 * A block lying along x whose underside follows a surface below it (the top of a pipe and its elbow), with a round bore along x. It is built
 * from slices along x: each slice is an extrusion of the (z, y) outline whose underside is the surface at the slice's LEFT edge (the surface
 * only falls to the right), so the block touches the pipe without entering it. Layout y (down) is used for the arguments; the geometry is
 * in stage units (y up) at absolute x.
 * @param {{ x0: number, x1: number, halfDepth: number, topY: number, surface: ( x: number, z: number ) => number, breaks?: number[], gap?: number, bore?: { y: number, r: number } }} o
 *   surface: layout y of the pipe's top at (x, z); breaks: x where the surface changes character (slices start there)
 */
export function saddleBlockGeometry( o ) {
  const gap = o.gap ?? 0.25, n = 14;
  const xs = [ o.x0 ];
  for ( const x of o.breaks || [] ) { if ( x > o.x0 + 0.5 && x < o.x1 - 0.5 ) { xs.push( x ); } }
  xs.push( o.x1 );
  const parts = [];
  for ( let i = 0; i + 1 < xs.length; i++ ) {
    const a = xs[ i ], b = xs[ i + 1 ];
    const yAt = z => -o.surface( a, z ) + gap;                     // stage y of the underside at depth z
    const sh = new Shape();
    sh.moveTo( -o.halfDepth, -o.topY );
    sh.lineTo( o.halfDepth, -o.topY );
    sh.lineTo( o.halfDepth, yAt( o.halfDepth ) );
    for ( let k = 1; k <= n; k++ ) { const z = o.halfDepth - ( 2 * o.halfDepth * k ) / n; sh.lineTo( z, yAt( z ) ); }
    sh.lineTo( -o.halfDepth, -o.topY );
    if ( o.bore ) { const h = new Path(); h.absarc( 0, -o.bore.y, o.bore.r, 0, Math.PI * 2, false ); sh.holes.push( h ); }
    const g = new ExtrudeGeometry( sh, { depth: b - a, bevelEnabled: false, curveSegments: 24 } );
    g.rotateY( Math.PI / 2 ); // extrusion axis z -> x, shape x -> -z
    g.translate( a, 0, 0 );
    parts.push( g );
  }
  const merged = mergeGeometries( parts.map( g => ( g.index ? g.toNonIndexed() : g ) ) );
  for ( const g of parts ) { g.dispose(); }
  return merged;
}

/** Lathe about the vertical axis from a list of [ radius, height ] pairs (bottom first). */
export function latheOf( pairs, seg = 64 ) { return new LatheGeometry( pairs.map( ( [ r, h ] ) => new Vector2( r, h ) ), seg ); }

/** A small sphere cap at the end of a tube (keeps the end round). */
export function capMesh( p, r, mat ) { const c = new Mesh( new SphereGeometry( r, 14, 10 ), mat ); c.position.copy( p ); c.castShadow = true; return c; }

export const V = ( x, y, z ) => new Vector3( x, y, z );
