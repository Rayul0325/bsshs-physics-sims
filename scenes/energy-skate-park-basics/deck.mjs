// Track geometry of the energy-skate-park-basics scene, in stage px (layout x right, y UP = -layout y, z toward the viewer).
// The riding surface of every deck IS the model's track curve: the samples come from the model's own spline arrays (Track.xSpline,
// Track.ySpline evaluated with derive.splineAt, over the parametric range PhET's TrackNode draws, 0 .. (n-1)/n), so the skater's model
// point (where its wheels touch) lies on the deck's top surface at the deck's centre plane z = 0.
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { splineAt } from './derive.mjs';

/** EnergySkateParkScreenView: modelViewTransform = single point (0, 0) -> (layout width / 2, layout height - 86), 61.40 view px per m. */
export const MVT = Object.freeze( { scale: 61.4, earth: 86 } );

/**
 * Samples of a track along its parameter: [{ x, y }] in stage px (y up), PhET's drawn range u = 0 .. (n - 1) / n.
 * @param {{ xSpline: any, ySpline: any }} rec - the model track's spline arrays (a detached copy)
 * @param {{ x0: number, y0: number }} o - layout px of the model origin
 */
export function trackSamples( rec, o, perSegment = 28, maxStep = 4 ) {
  const n = rec.xSpline.x.length, last = ( n - 1 ) / n;
  let len = 0; // rough length (control polygon) so that no chord is longer than about maxStep px
  for ( let i = 1; i < rec.x.length; i++ ) { len += MVT.scale * Math.hypot( rec.x[ i ] - rec.x[ i - 1 ], rec.y[ i ] - rec.y[ i - 1 ] ); }
  const m = Math.max( perSegment * ( n - 1 ), Math.ceil( 1.6 * len / maxStep ) );
  const pts = [];
  for ( let i = 0; i <= m; i++ ) {
    const u = last * i / m;
    pts.push( { x: o.x0 + MVT.scale * splineAt( rec.xSpline, u ), y: -( o.y0 - MVT.scale * splineAt( rec.ySpline, u ) ), u } );
  }
  return pts;
}

/**
 * Unit normals of the sample polyline pointing to the side that is "up" for the track as a whole (the deck body lies on the other
 * side, so a skater riding on top never meets it). Returns { normals, sign } where sign = +1 when the left normal is up.
 */
export function upNormals( pts ) {
  const left = pts.map( ( p, i ) => {
    const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( pts.length - 1, i + 1 ) ];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot( tx, ty ) || 1;
    return { x: -ty / l, y: tx / l };
  } );
  const sign = left.reduce( ( s, n ) => s + n.y, 0 ) >= 0 ? 1 : -1;
  return { normals: left.map( n => ( { x: n.x * sign, y: n.y * sign } ) ), sign };
}

/**
 * The deck as one closed solid: top surface on the samples (z from -w to +w), body `thick` px on the side away from `normals`.
 * Every face has its own vertices (hard edges), counter-clockwise from outside.
 */
export function deckGeometry( pts, normals, w, thick ) {
  const pos = [], nor = [];
  const top = pts.map( p => [ p.x, p.y ] );
  const bot = pts.map( ( p, i ) => [ p.x - normals[ i ].x * thick, p.y - normals[ i ].y * thick ] );
  const quad = ( a, b, c, d, n ) => { for ( const v of [ a, b, c, a, c, d ] ) { pos.push( ...v ); nor.push( ...n ); } };
  const quadN = ( a, b, c, d ) => { // normal from the geometry (a, b, c, d counter-clockwise from outside)
    const ux = b[ 0 ] - a[ 0 ], uy = b[ 1 ] - a[ 1 ], uz = b[ 2 ] - a[ 2 ], vx = d[ 0 ] - a[ 0 ], vy = d[ 1 ] - a[ 1 ], vz = d[ 2 ] - a[ 2 ];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot( nx, ny, nz ) || 1; nx /= l; ny /= l; nz /= l;
    quad( a, b, c, d, [ nx, ny, nz ] );
  };
  const side = normals[ 0 ].x * ( pts[ 1 ].y - pts[ 0 ].y ) - normals[ 0 ].y * ( pts[ 1 ].x - pts[ 0 ].x ) > 0 ? 1 : -1; // winding of the strip
  for ( let i = 0; i < pts.length - 1; i++ ) {
    const t0 = top[ i ], t1 = top[ i + 1 ], b0 = bot[ i ], b1 = bot[ i + 1 ];
    const T = ( p, z ) => [ p[ 0 ], p[ 1 ], z ];
    if ( side > 0 ) {
      quadN( T( t0, w ), T( t1, w ), T( t1, -w ), T( t0, -w ) );   // riding surface
      quadN( T( b0, -w ), T( b1, -w ), T( b1, w ), T( b0, w ) );   // underside
      quadN( T( t0, w ), T( b0, w ), T( b1, w ), T( t1, w ) );     // front face
      quadN( T( t1, -w ), T( b1, -w ), T( b0, -w ), T( t0, -w ) ); // back face
    }
    else {
      quadN( T( t0, -w ), T( t1, -w ), T( t1, w ), T( t0, w ) );
      quadN( T( b0, w ), T( b1, w ), T( b1, -w ), T( b0, -w ) );
      quadN( T( t1, w ), T( b1, w ), T( b0, w ), T( t0, w ) );
      quadN( T( t0, -w ), T( b0, -w ), T( b1, -w ), T( t1, -w ) );
    }
  }
  // end caps
  const cap = ( t, b, out ) => { const a = [ t[ 0 ], t[ 1 ], w ], c = [ b[ 0 ], b[ 1 ], -w ]; if ( out ) { quadN( a, [ b[ 0 ], b[ 1 ], w ], c, [ t[ 0 ], t[ 1 ], -w ] ); } else { quadN( a, [ t[ 0 ], t[ 1 ], -w ], c, [ b[ 0 ], b[ 1 ], w ] ); } };
  cap( top[ 0 ], bot[ 0 ], side < 0 ); cap( top[ top.length - 1 ], bot[ bot.length - 1 ], side > 0 );
  const g = new BufferGeometry();
  g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
  g.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
  return g;
}

/**
 * A flat strip lying on the riding surface along the samples (PhET's centre line: 1.2 px wide, dashed 11 on / 8 off when the skater
 * sticks to the track, solid otherwise), lifted `lift` px off the surface.
 */
export function centreLineGeometry( pts, normals, halfWidth, lift, dashed ) {
  const pos = [], nor = [];
  let s = 0;
  const on = d => !dashed || ( d % 19 ) < 11;
  for ( let i = 0; i < pts.length - 1; i++ ) {
    const a = pts[ i ], b = pts[ i + 1 ], seg = Math.hypot( b.x - a.x, b.y - a.y );
    const steps = Math.max( 1, Math.ceil( seg / 2 ) );
    for ( let k = 0; k < steps; k++ ) {
      const f0 = k / steps, f1 = ( k + 1 ) / steps, d = s + seg * ( f0 + f1 ) / 2;
      if ( !on( d ) ) { continue; }
      const n0 = normals[ i ], n1 = normals[ i + 1 ];
      const p0 = [ a.x + ( b.x - a.x ) * f0 + n0.x * lift, a.y + ( b.y - a.y ) * f0 + n0.y * lift ];
      const p1 = [ a.x + ( b.x - a.x ) * f1 + n1.x * lift, a.y + ( b.y - a.y ) * f1 + n1.y * lift ];
      const n = [ ( n0.x + n1.x ) / 2, ( n0.y + n1.y ) / 2, 0 ];
      const v = [ [ p0[ 0 ], p0[ 1 ], halfWidth ], [ p1[ 0 ], p1[ 1 ], halfWidth ], [ p1[ 0 ], p1[ 1 ], -halfWidth ], [ p0[ 0 ], p0[ 1 ], -halfWidth ] ];
      const tri = ( n[ 0 ] * ( p1[ 1 ] - p0[ 1 ] ) - n[ 1 ] * ( p1[ 0 ] - p0[ 0 ] ) ) > 0 ? [ 0, 1, 2, 0, 2, 3 ] : [ 0, 2, 1, 0, 3, 2 ];
      for ( const j of tri ) { pos.push( ...v[ j ] ); nor.push( ...n ); }
    }
    s += seg;
  }
  const g = new BufferGeometry();
  g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
  g.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
  return g;
}

/**
 * Where support posts stand: every `spacing` px of arc length, under the deck's bottom edge, where that edge is at least `minH`
 * above the ground and no other part of the same deck lies below it (a loop's top is not propped through its own bottom).
 * Returns [{ x, top }] (stage px, top = y of the deck underside there).
 */
export function postSpots( pts, normals, thick, groundY, spacing = 46, minH = 14 ) {
  const bot = pts.map( ( p, i ) => ( { x: p.x - normals[ i ].x * thick, y: p.y - normals[ i ].y * thick, down: normals[ i ].y > 0.05 } ) );
  const spots = [];
  let s = spacing / 2, acc = 0;
  for ( let i = 1; i < pts.length; i++ ) {
    acc += Math.hypot( pts[ i ].x - pts[ i - 1 ].x, pts[ i ].y - pts[ i - 1 ].y );
    if ( acc < s ) { continue; }
    s += spacing;
    const b = bot[ i ];
    if ( !b.down || b.y - groundY < minH ) { continue; } // only where the deck body faces the ground (not a loop's ceiling)
    const blocked = pts.some( ( q, j ) => Math.abs( j - i ) > 3 && Math.abs( q.x - b.x ) < 9 && q.y < b.y - 2 );
    if ( !blocked ) { spots.push( { x: b.x, top: b.y } ); }
  }
  return spots;
}

/** Axis-aligned box of PhET's road (the samples widened by its 12 px stroke) in stage px. */
export function roadBox( pts, normals ) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach( ( p, i ) => { for ( const k of [ -6, 6 ] ) { const x = p.x + normals[ i ].x * k, y = p.y + normals[ i ].y * k; minX = Math.min( minX, x ); maxX = Math.max( maxX, x ); minY = Math.min( minY, y ); maxY = Math.max( maxY, y ); } } );
  return { minX, maxX, minY, maxY, cx: ( minX + maxX ) / 2, cy: ( minY + maxY ) / 2 };
}

/**
 * 「돌려 보기」 turn centre on a tall phone display (shared with scenes/energy-skate-park): there the PhET layout is a band at the bottom
 * of the display, so the camera turns about the middle of the tracks shown instead of the display centre. `boxes` are the tracks'
 * boxes in layout px (y DOWN), `groundY` the ground line (layout y), `fallbackX` the middle when no track is shown; the height runs
 * from the highest track top (at least `minRise` above the ground) down to the ground. `toGlobal( x, y )` maps a layout point to
 * display px; W, H: the display size. Returns the world point [ x, y ] (display centre origin, y up) for kit.setOrbitTarget.
 * @param {{ minX: number, maxX: number, minY: number }[]} boxes @param {number} groundY @param {number} fallbackX
 * @param {( x: number, y: number ) => { x: number, y: number }} toGlobal @param {number} W @param {number} H @param {number} [minRise]
 */
export function portraitOrbitTarget( boxes, groundY, fallbackX, toGlobal, W, H, minRise = 120 ) {
  let x0 = Infinity, x1 = -Infinity, top = groundY - minRise;
  for ( const b of boxes ) { x0 = Math.min( x0, b.minX ); x1 = Math.max( x1, b.maxX ); top = Math.min( top, b.minY ); }
  const g = toGlobal( boxes.length ? ( x0 + x1 ) / 2 : fallbackX, ( top + groundY ) / 2 );
  return [ g.x - W / 2, -( g.y - H / 2 ) ];
}

/** True on a display at least 1.15 times as tall as wide (the kit's portrait rule, truth.mjs isPortrait). @param {{ W: number, H: number }} view */
export const isTallView = view => view.H > view.W * 1.15;
