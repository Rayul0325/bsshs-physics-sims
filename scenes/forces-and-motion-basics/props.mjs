// Objects of the forces-and-motion-basics scene: mine cart with its load, rope, crates, refrigerator, trash can, gift box,
// water bucket, skateboard, toolbox trays, mountains, clouds, icicles. Every builder works in the px of the PhET picture
// it replaces with y UP (y = -picture y) and z toward the viewer, so a group placed under a y-flip lands on the picture.
// Colours: sampled at run time from PhET's own pictures (colourOf) or kit tokens; no literal colours (tests read this).
import {
  Group, Mesh, Color, Vector2, Vector3, Shape, ExtrudeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, ConeGeometry, LatheGeometry,
  PlaneGeometry, BoxGeometry, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, RepeatWrapping, InstancedMesh, Matrix4,
  Quaternion, Euler, DoubleSide, MeshBasicMaterial, TubeGeometry, CatmullRomCurve3
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// ---- colour sampling from PhET pictures -------------------------------------------------------------------------------
const pixelCache = new WeakMap();
function pixelsOf( img ) {
  if ( !img ) { return null; }
  if ( pixelCache.has( img ) ) { return pixelCache.get( img ); }
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if ( !w || !h ) { return null; }
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  const g = c.getContext( '2d', { willReadFrequently: true } );
  try { g.drawImage( img, 0, 0, w, h ); } catch { return null; }
  const out = { w, h, data: g.getImageData( 0, 0, w, h ).data };
  pixelCache.set( img, out );
  return out;
}

/**
 * Mean colour of the opaque, not-outline pixels of a PhET picture in the box (fractions of the picture), or `fallback`.
 * @param {any} img - HTMLImageElement / canvas of a scenery Image
 * @param {[number, number, number, number]} box - x0, y0, x1, y1 in 0..1
 * @param {Color} fallback
 * @param {{ minL?: number, maxL?: number, minS?: number }} [o]
 */
export function colourOf( img, box, fallback, o = {} ) {
  const px = pixelsOf( img );
  if ( !px ) { return fallback.clone(); }
  const [ x0, y0, x1, y1 ] = box, minL = o.minL ?? 0.1, maxL = o.maxL ?? 0.97, minS = o.minS ?? 0;
  let r = 0, g = 0, b = 0, n = 0;
  for ( let y = Math.floor( y0 * px.h ); y < Math.ceil( y1 * px.h ); y++ ) {
    for ( let x = Math.floor( x0 * px.w ); x < Math.ceil( x1 * px.w ); x++ ) {
      const i = ( y * px.w + x ) * 4;
      if ( px.data[ i + 3 ] < 200 ) { continue; }
      const R = px.data[ i ] / 255, G = px.data[ i + 1 ] / 255, B = px.data[ i + 2 ] / 255;
      const mx = Math.max( R, G, B ), mn = Math.min( R, G, B ), L = ( mx + mn ) / 2, S = mx === mn ? 0 : ( mx - mn ) / ( 1 - Math.abs( 2 * L - 1 ) );
      if ( L < minL || L > maxL || S < minS ) { continue; }
      r += R; g += G; b += B; n++;
    }
  }
  return n ? new Color().setRGB( r / n, g / n, b / n, SRGBColorSpace ) : fallback.clone();
}

/** Up to `k` distinct saturated colours of a picture region (the candies of the cart). */
export function paletteOf( img, box, k, fallback ) {
  const px = pixelsOf( img );
  if ( !px ) { return [ fallback.clone() ]; }
  const bins = new Map();
  const [ x0, y0, x1, y1 ] = box;
  for ( let y = Math.floor( y0 * px.h ); y < Math.ceil( y1 * px.h ); y++ ) {
    for ( let x = Math.floor( x0 * px.w ); x < Math.ceil( x1 * px.w ); x++ ) {
      const i = ( y * px.w + x ) * 4;
      if ( px.data[ i + 3 ] < 220 ) { continue; }
      const c = new Color().setRGB( px.data[ i ] / 255, px.data[ i + 1 ] / 255, px.data[ i + 2 ] / 255, SRGBColorSpace );
      const hsl = {}; c.getHSL( hsl );
      if ( hsl.s < 0.35 || hsl.l < 0.3 || hsl.l > 0.9 ) { continue; }
      const key = Math.round( hsl.h * 12 ) % 12;
      const e = bins.get( key ) || { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += c.r; e.g += c.g; e.b += c.b; bins.set( key, e );
    }
  }
  const list = [ ...bins.values() ].sort( ( a, b ) => b.n - a.n ).slice( 0, k ).map( e => new Color( e.r / e.n, e.g / e.n, e.b / e.n ) );
  return list.length ? list : [ fallback.clone() ];
}

/** Seeded generator (the kit and scenes never use Math.random: V9 fixes the page's random stream). */
export function seeded( seed ) { let s = seed >>> 0; return () => { s = ( s * 1664525 + 1013904223 ) >>> 0; return s / 4294967296; }; }

export function canvasTexture( w, h, draw, repeat = false ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  if ( repeat ) { t.wrapS = t.wrapT = RepeatWrapping; }
  return t;
}
/** CSS string of a three Color (working space linear) for canvas drawing. */
export const cssOf = ( c, a = 1 ) => { const s = c.clone().convertLinearToSRGB(); return `rgba(${Math.round( s.r * 255 )}, ${Math.round( s.g * 255 )}, ${Math.round( s.b * 255 )}, ${a})`; };

// ---- small geometry helpers (picture px, y down in the arguments, y up in the result) ------------------------------
const yUp = y => -y;
/** Rounded box spanning picture x0..x1, y0..y1 (y down) and z0..z1. */
export function boxPx( x0, y0, x1, y1, z0, z1, mat, r = 2, seg = 3 ) {
  const w = Math.abs( x1 - x0 ), h = Math.abs( y1 - y0 ), d = Math.abs( z1 - z0 );
  const m = new Mesh( new RoundedBoxGeometry( w, h, d, seg, Math.min( r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01 ) ), mat );
  m.position.set( ( x0 + x1 ) / 2, yUp( ( y0 + y1 ) / 2 ), ( z0 + z1 ) / 2 );
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** Board from picture point a to b (y down), width across, thickness along z, front face at z. */
export function boardPx( a, b, width, z0, z1, mat ) {
  const dx = b[ 0 ] - a[ 0 ], dy = b[ 1 ] - a[ 1 ], len = Math.hypot( dx, dy );
  const m = new Mesh( new RoundedBoxGeometry( len, width, Math.abs( z1 - z0 ), 2, 1.2 ), mat );
  m.position.set( ( a[ 0 ] + b[ 0 ] ) / 2, yUp( ( a[ 1 ] + b[ 1 ] ) / 2 ), ( z0 + z1 ) / 2 );
  m.rotation.z = -Math.atan2( dy, dx );
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

// ---- mine cart (cart.svg 159 x 154: bin top 28..32, bin wall to y 118, chassis 118..138, wheels r 17 at x 37 / 122, y 140) -----
export const CART = Object.freeze( { binTop: 30, binBottom: 118, rimL: 2, rimR: 158, botL: 18, botR: 140, wheelR: 17, wheelY: 140, wheelX: [ 37, 122 ], depth: 96, ropeY: 63 } );
/** x of the bin wall at picture height y (left or right side). */
export const cartWallX = ( y, side ) => {
  const t = ( y - CART.binTop ) / ( CART.binBottom - CART.binTop );
  return side < 0 ? CART.rimL + ( CART.botL - CART.rimL ) * t : CART.rimR + ( CART.botR - CART.rimR ) * t;
};
export function buildCart( m, candyColours, detail ) {
  const g = new Group();
  const D = CART.depth;
  // the bin: a trapezoid extruded through the depth, with a rolled rim
  const sh = new Shape();
  sh.moveTo( CART.rimL + 1, yUp( CART.binTop ) ); sh.lineTo( CART.rimR - 1, yUp( CART.binTop ) ); sh.lineTo( CART.botR, yUp( CART.binBottom ) ); sh.lineTo( CART.botL, yUp( CART.binBottom ) ); sh.closePath();
  const binGeo = new ExtrudeGeometry( sh, { depth: D - 8, bevelEnabled: true, bevelThickness: 4, bevelSize: 2, bevelSegments: 3, curveSegments: 4 } );
  binGeo.translate( 0, 0, -( D - 8 ) / 2 );
  g.add( shadowed( new Mesh( binGeo, m.binPaint ) ) );
  // rim: four rounded bars round the opening
  g.add( boxPx( CART.rimL - 1, CART.binTop - 3, CART.rimR + 1, CART.binTop + 3, D / 2 - 2, D / 2 + 3, m.steel, 2.5 ) );
  g.add( boxPx( CART.rimL - 1, CART.binTop - 3, CART.rimR + 1, CART.binTop + 3, -D / 2 - 3, -D / 2 + 2, m.steel, 2.5 ) );
  g.add( boxPx( CART.rimL - 2, CART.binTop - 3, CART.rimL + 4, CART.binTop + 3, -D / 2 - 3, D / 2 + 3, m.steel, 2.5 ) );
  g.add( boxPx( CART.rimR - 4, CART.binTop - 3, CART.rimR + 2, CART.binTop + 3, -D / 2 - 3, D / 2 + 3, m.steel, 2.5 ) );
  // vertical straps on the front and back
  for ( const zf of [ D / 2 + 1, -D / 2 - 1 ] ) {
    for ( const x of [ 48, 111 ] ) { g.add( boxPx( x - 3, CART.binTop + 4, x + 3, CART.binBottom - 2, zf - 2, zf + 2, m.steel, 1.5 ) ); }
  }
  // load: a heap of candies above the rim (instanced, colours from PhET's picture)
  const rnd = seeded( 7 ), n = detail < 0.5 ? 160 : 320;
  const candy = new SphereGeometry( 1, 10, 7 );
  const heap = new InstancedMesh( candy, m.candy, n );
  const M = new Matrix4(), q = new Quaternion(), e = new Euler();
  for ( let i = 0; i < n; i++ ) {
    const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
    const x = 80 + u * 72, z = v * ( D / 2 - 6 );
    const hgt = 26 * Math.max( 0, 1 - u * u ) * Math.max( 0.2, 1 - 0.6 * v * v ) * ( 0.75 + 0.35 * rnd() );
    e.set( rnd() * 3, rnd() * 3, rnd() * 3 ); q.setFromEuler( e );
    const s = 3 + 2.5 * rnd();
    M.compose( new Vector3( x, yUp( CART.binTop - 1 - hgt * rnd() ), z ), q, new Vector3( s * 1.9, s, s ) );
    heap.setMatrixAt( i, M );
    heap.setColorAt( i, candyColours[ i % candyColours.length ] );
  }
  heap.castShadow = true; heap.receiveShadow = true;
  g.add( heap );
  // chassis plate and axles
  g.add( boxPx( 28, CART.binBottom - 2, 132, 130, -D / 2 + 6, D / 2 - 6, m.steelLight, 3 ) );
  const wheels = new Group(); wheels.name = 'cartWheels';
  for ( const wx of CART.wheelX ) {
    const axle = new Mesh( new CylinderGeometry( 3, 3, D + 14, 16 ), m.steel ); axle.rotation.x = Math.PI / 2; axle.position.set( wx, yUp( CART.wheelY ), 0 ); g.add( shadowed( axle ) );
    for ( const zs of [ -1, 1 ] ) {
      const w = buildWheel( CART.wheelR, 11, m );
      w.position.set( wx, yUp( CART.wheelY ), zs * ( D / 2 + 1 ) );
      wheels.add( w );
    }
  }
  g.add( wheels );
  return { group: g, wheels };
}

/** A wheel (rubber tyre, metal disc with holes) whose axis is z; spins about z. */
export function buildWheel( r, width, m ) {
  const w = new Group();
  const tyre = new Mesh( new TorusGeometry( r - width * 0.32, width * 0.45, 12, 32 ), m.rubber ); w.add( shadowed( tyre ) );
  tyre.scale.z = 1.25;
  const disc = new Mesh( new CylinderGeometry( r * 0.62, r * 0.62, width * 0.7, 28 ), m.steelLight ); disc.rotation.x = Math.PI / 2; w.add( shadowed( disc ) );
  const hub = new Mesh( new CylinderGeometry( r * 0.22, r * 0.22, width * 1.05, 16 ), m.steel ); hub.rotation.x = Math.PI / 2; w.add( shadowed( hub ) );
  for ( let k = 0; k < 5; k++ ) { // bolt heads mark the turning
    const b = new Mesh( new CylinderGeometry( r * 0.07, r * 0.07, width * 0.82, 8 ), m.steel ); b.rotation.x = Math.PI / 2;
    const a = k / 5 * Math.PI * 2; b.position.set( Math.cos( a ) * r * 0.4, Math.sin( a ) * r * 0.4, 0 ); w.add( b );
  }
  const spin = new Group(); spin.add( w );
  return spin;
}

// ---- rope with knots (in layout px along x, centre line at y = 0) -----------------------------------------------------
export function buildRope( segments, knotsX, radius, m ) {
  const g = new Group();
  for ( const [ a, b ] of segments ) {
    const rod = new Mesh( new CylinderGeometry( radius, radius, b - a, 14, 1, true ), m.rope );
    rod.rotation.z = Math.PI / 2; rod.position.set( ( a + b ) / 2, 0, 0 ); g.add( shadowed( rod ) );
    for ( const x of [ a, b ] ) { const c = new Mesh( new SphereGeometry( radius, 12, 8 ), m.rope ); c.position.x = x; g.add( shadowed( c ) ); }
  }
  for ( const x of knotsX ) {
    for ( const dx of [ -3.2, 3.2 ] ) {
      const t = new Mesh( new TorusGeometry( radius * 1.15, radius * 0.95, 10, 18 ), m.rope );
      t.rotation.y = Math.PI / 2; t.rotation.x = dx > 0 ? 0.5 : -0.5; t.position.set( x + dx, 0, 0 ); g.add( shadowed( t ) );
    }
  }
  return g;
}

// ---- items of the motion screens (picture px of each PhET image) ------------------------------------------------------
export function buildCrate( w, h, m ) {
  const g = new Group(), D = w * 0.78, b = w * 0.085;
  g.add( boxPx( b * 0.5, b * 0.5, w - b * 0.5, h - b * 0.5, -D / 2 + 3, D / 2 - 3, m.planks, 2 ) );
  for ( const zf of [ D / 2, -D / 2 ] ) {
    const z0 = zf > 0 ? zf - 4 : zf - 2, z1 = zf > 0 ? zf + 2 : zf + 4;
    g.add( boxPx( 0, 0, w, b, z0, z1, m.frame, 1.5 ), boxPx( 0, h - b, w, h, z0, z1, m.frame, 1.5 ), boxPx( 0, b, b, h - b, z0, z1, m.frame, 1.5 ), boxPx( w - b, b, w, h - b, z0, z1, m.frame, 1.5 ) );
    const zz0 = zf > 0 ? zf - 4 : zf - 1, zz1 = zf > 0 ? zf + 1 : zf + 4;
    g.add( boardPx( [ b * 1.3, b * 1.3 ], [ w - b * 1.3, h - b * 1.3 ], b * 0.95, zz0, zz1, m.frame ), boardPx( [ w - b * 1.3, b * 1.3 ], [ b * 1.3, h - b * 1.3 ], b * 0.95, zz0 + 0.5, zz1 + 0.5, m.frame ) );
  }
  for ( const xf of [ 0, w ] ) { // side battens
    const x0 = xf === 0 ? -2 : w - 1, x1 = xf === 0 ? 1 : w + 2;
    for ( const y of [ 0, h - b ] ) { g.add( boxPx( x0, y, x1, y + b, -D / 2, D / 2, m.frame, 1 ) ); }
  }
  return { group: g, depth: D };
}

export function buildFridge( w, h, m ) {
  const g = new Group(), D = 118, x0 = 3, x1 = w - 3;
  g.add( boxPx( x0, 0, x1, h - 6, -D / 2, D / 2 - 6, m.paint, 16, 5 ) );
  g.add( boxPx( x0 + 1, 2, x1 - 1, h * 0.36, D / 2 - 10, D / 2, m.paint, 12, 4 ) ); // freezer door
  g.add( boxPx( x0 + 1, h * 0.36 + 3, x1 - 1, h - 10, D / 2 - 10, D / 2, m.paint, 12, 4 ) ); // fridge door
  g.add( boxPx( x0 + 6, h - 7, x1 - 6, h, -D / 2 + 6, D / 2 - 8, m.dark, 2 ) ); // plinth
  for ( const y of [ h * 0.14, h * 0.5 ] ) { // chrome handles on standoffs
    g.add( boxPx( 12, y - 2.5, 44, y + 2.5, D / 2 + 4, D / 2 + 9, m.chrome, 2.4 ) );
    for ( const x of [ 15, 41 ] ) { g.add( boxPx( x - 2, y - 2, x + 2, y + 2, D / 2 - 1, D / 2 + 5, m.chrome, 1 ) ); }
  }
  return { group: g, depth: D };
}

export function buildTrash( w, h, m ) {
  const g = new Group(), cx = w / 2, top = 22, R1 = w * 0.47, R0 = w * 0.41;
  const prof = [ [ 0, h ], [ R0, h ], [ R0 + 1.5, h - 2 ], [ R1 - 1, top + 4 ], [ R1 + 1, top + 1 ], [ R1 + 1, top ], [ 0, top ] ].map( ( [ r, y ] ) => new Vector2( r, yUp( y ) ) );
  const body = new Mesh( new LatheGeometry( prof, 40 ), m.galv ); body.position.x = cx; g.add( shadowed( body ) );
  const ribs = 18;
  for ( let k = 0; k < ribs; k++ ) { // pressed ribs
    const a = ( k + 0.5 ) / ribs * Math.PI * 2;
    const rib = new Mesh( new CylinderGeometry( 1.6, 1.6, h - top - 14, 6 ), m.galv );
    const rMid = ( R0 + R1 ) / 2 + 0.6;
    rib.position.set( cx + Math.cos( a ) * rMid, yUp( ( h + top ) / 2 ), Math.sin( a ) * rMid );
    const tilt = Math.atan2( R1 - R0, h - top ); rib.rotation.set( Math.sin( a ) * tilt, 0, -Math.cos( a ) * tilt ); g.add( rib );
  }
  for ( const y of [ top + 12, h - 10 ] ) { const band = new Mesh( new TorusGeometry( R0 + ( R1 - R0 ) * ( h - y ) / ( h - top ) + 0.8, 1.6, 6, 40 ), m.galv ); band.rotation.x = Math.PI / 2; band.position.set( cx, yUp( y ), 0 ); g.add( band ); }
  const lidProf = [ [ 0, 8 ], [ R1 * 0.25, 8.5 ], [ R1 * 0.75, 13 ], [ R1 + 3, 20 ], [ R1 + 3, 24 ], [ 0, 24 ] ].map( ( [ r, y ] ) => new Vector2( r, yUp( y ) ) );
  const lid = new Mesh( new LatheGeometry( lidProf, 40 ), m.galv ); lid.position.x = cx; g.add( shadowed( lid ) );
  const knob = new Mesh( new SphereGeometry( 5, 16, 10 ), m.galv ); knob.scale.y = 0.7; knob.position.set( cx, yUp( 5 ), 0 ); g.add( shadowed( knob ) );
  return { group: g, depth: 2 * ( R1 + 3 ) };
}

export function buildGift( w, h, m ) {
  const g = new Group(), D = w * 0.85, top = h * 0.17, x0 = w * 0.03, x1 = w * 0.97, cx = w / 2;
  g.add( boxPx( x0, top, x1, h, -D / 2, D / 2, m.paper, 2.5 ) );
  const rw = w * 0.13;
  g.add( boxPx( cx - rw / 2, top - 0.6, cx + rw / 2, h + 0.6, -D / 2 - 0.8, D / 2 + 0.8, m.ribbon, 1 ) );
  g.add( boxPx( x0 - 0.8, top + ( h - top ) * 0.35, x1 + 0.8, top + ( h - top ) * 0.35 + rw * 0.9, -D / 2 - 0.6, D / 2 + 0.6, m.ribbon, 1 ) );
  g.add( boxPx( cx - rw / 2 - 0.4, top - 0.8, cx + rw / 2 + 0.4, top + rw * 0.5, -D / 2 - 0.8, D / 2 + 0.8, m.ribbon, 1 ) );
  for ( const s of [ -1, 1 ] ) { // bow loops
    const loop = new Mesh( new TorusGeometry( top * 0.62, top * 0.22, 10, 24 ), m.ribbon );
    loop.scale.set( 1.25, 0.9, 0.55 ); loop.rotation.z = s * 0.35; loop.position.set( cx + s * top * 0.85, yUp( top * 0.48 ), 0 ); g.add( shadowed( loop ) );
  }
  const knot = new Mesh( new SphereGeometry( top * 0.32, 14, 10 ), m.ribbon ); knot.position.set( cx, yUp( top * 0.6 ), 0 ); g.add( shadowed( knot ) );
  return { group: g, depth: D };
}

/** Bucket of PhET's waterBucket picture; the water walls follow PhET's water polygon lines (WaterBucketNode). */
export function bucketWalls( w ) {
  const s = w / 98, padX = 4.5, padY = 9;
  // PhET: left wall x from (1+padX)s (rim) to (10+padX)s (bottom), y from (9-padY)s to (102-padY)s; right wall mirrored
  return { cx: ( ( 1 + padX ) * s + ( 96 - padX ) * s ) / 2, rTop: ( ( 96 - padX ) - ( 1 + padX ) ) * s / 2, rBot: ( ( 87 - padX ) - ( 10 + padX ) ) * s / 2, yTop: ( 9 - padY ) * s, yBot: ( 102 - padY ) * s };
}
export function buildBucket( w, h, m ) {
  const g = new Group(), W = bucketWalls( w ), wall = 2.2;
  const prof = [ [ W.rBot + wall, W.yBot + wall ], [ W.rBot + wall, W.yBot + wall + 1 ], [ W.rTop + wall, W.yTop + 2 ] ].map( ( [ r, y ] ) => new Vector2( r, yUp( y ) ) );
  const shell = new Mesh( new LatheGeometry( prof, 48 ), m.shell ); shell.position.x = W.cx; shell.renderOrder = 3; g.add( shell );
  const bottom = new Mesh( new CylinderGeometry( W.rBot + wall, W.rBot + wall, 2, 48 ), m.shellRim ); bottom.position.set( W.cx, yUp( W.yBot + wall ), 0 ); g.add( shadowed( bottom ) );
  const rim = new Mesh( new TorusGeometry( W.rTop + wall, 2.4, 8, 48 ), m.shellRim ); rim.rotation.x = Math.PI / 2; rim.position.set( W.cx, yUp( W.yTop + 2 ), 0 ); g.add( shadowed( rim ) );
  // wire handle hanging down the front, ears on the sides
  const hr = W.rTop + wall + 2, pts = [];
  for ( let i = 0; i <= 24; i++ ) { const a = Math.PI * i / 24; pts.push( new Vector3( W.cx - Math.cos( a ) * hr, yUp( W.yTop + 10 + Math.sin( a ) * h * 0.35 ), Math.sin( a ) * hr * 0.35 + 2 ) ); }
  const handle = new Mesh( new TubeGeometry( new CatmullRomCurve3( pts ), 48, 1.3, 6 ), m.shellRim ); g.add( shadowed( handle ) );
  for ( const s of [ -1, 1 ] ) { const ear = new Mesh( new SphereGeometry( 3.2, 10, 8 ), m.shellRim ); ear.position.set( W.cx + s * hr, yUp( W.yTop + 10 ), 0 ); g.add( ear ); }
  const water = new Mesh( new BufferGeometry(), m.water ); water.renderOrder = 2; water.castShadow = false; g.add( water );
  return { group: g, depth: 2 * ( W.rTop + wall + 3 ), water, walls: W };
}

/**
 * Water body inside a frustum (radius rBot at picture y yBot, rTop at yTop, axis vertical at x = 0 of the result) below the
 * plane through the surface line (PhET's two surface corners, picture px relative to the axis). Picture y down -> y up.
 */
export function waterGeometry( W, left, right, n = 48 ) {
  const H = W.yBot - W.yTop, r = y => W.rBot + ( W.rTop - W.rBot ) * ( W.yBot - y ) / H; // y = picture y (down)
  const slope = ( right.y - left.y ) / ( right.x - left.x ), y0 = left.y - slope * left.x; // surface y = y0 + slope x
  const pos = [], top = [], idx = [];
  for ( let i = 0; i <= n; i++ ) {
    const a = i / n * Math.PI * 2, c = Math.cos( a ), s = Math.sin( a );
    // wall point at depth y: x = r(y) c; surface: y = y0 + slope r(y) c; r linear in y -> solve
    const k = ( W.rTop - W.rBot ) / H; // r(y) = rBot + k (yBot - y)
    let y = ( y0 + slope * c * ( W.rBot + k * W.yBot ) ) / ( 1 + slope * c * k );
    y = Math.min( W.yBot, Math.max( W.yTop, y ) );
    const rr = r( y ) - 0.4;
    top.push( [ rr * c, -y, rr * s ] );
    pos.push( rr * c, -y, rr * s, ( W.rBot - 0.4 ) * c, -W.yBot, ( W.rBot - 0.4 ) * s );
  }
  for ( let i = 0; i < n; i++ ) { const a = 2 * i, b = 2 * i + 1, c = 2 * i + 2, d = 2 * i + 3; idx.push( a, b, c, b, d, c ); }
  // surface cap (fan around the mean point) and bottom cap
  const base = pos.length / 3;
  const mid = top.reduce( ( p, q ) => [ p[ 0 ] + q[ 0 ] / top.length, p[ 1 ] + q[ 1 ] / top.length, p[ 2 ] + q[ 2 ] / top.length ], [ 0, 0, 0 ] );
  pos.push( ...mid ); top.forEach( t => pos.push( ...t ) );
  for ( let i = 0; i < n; i++ ) { idx.push( base, base + 2 + i, base + 1 + i ); }
  const g = new BufferGeometry();
  g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); g.setIndex( idx ); g.computeVertexNormals();
  return g;
}

/** Skateboard of skateboard.svg (214.6 x 46.7): deck, trucks, four wheels (returned for turning). Deck top at picture y deckTop. */
export function buildSkateboard( w, h, deckTop, m ) {
  const g = new Group(), deckT = 5, width = 52;
  const sh = new Shape(); // side profile of the deck with kicked tail and nose
  const L = w * 0.04, R = w * 0.96, yt = deckTop;
  sh.moveTo( L, yUp( yt - 7 ) ); sh.quadraticCurveTo( L + 14, yUp( yt ), L + 30, yUp( yt ) ); sh.lineTo( R - 30, yUp( yt ) ); sh.quadraticCurveTo( R - 14, yUp( yt ), R, yUp( yt - 7 ) );
  sh.lineTo( R + 1, yUp( yt - 7 + deckT ) ); sh.quadraticCurveTo( R - 14, yUp( yt + deckT ), R - 30, yUp( yt + deckT ) ); sh.lineTo( L + 30, yUp( yt + deckT ) ); sh.quadraticCurveTo( L + 14, yUp( yt + deckT ), L - 1, yUp( yt - 7 + deckT ) ); sh.closePath();
  const deck = new ExtrudeGeometry( sh, { depth: width - 4, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.2, bevelSegments: 2, curveSegments: 10 } );
  deck.translate( 0, 0, -( width - 4 ) / 2 );
  g.add( shadowed( new Mesh( deck, m.deck ) ) );
  const grip = boxPx( L + 22, yt - 0.8, R - 22, yt + 0.4, -width / 2 + 3, width / 2 - 3, m.grip, 0.3 ); g.add( grip );
  const wheelR = ( h - deckT - deckTop ) * 0.5 - 1.5, wy = h - wheelR;
  const wheels = [];
  for ( const tx of [ w * 0.2, w * 0.8 ] ) {
    g.add( boxPx( tx - 9, yt + deckT, tx + 9, yt + deckT + 4, -9, 9, m.truck, 1.5 ) );
    g.add( boxPx( tx - 4, yt + deckT + 3, tx + 4, wy, -6, 6, m.truck, 1.5 ) );
    const axle = new Mesh( new CylinderGeometry( 1.5, 1.5, width + 4, 10 ), m.truck ); axle.rotation.x = Math.PI / 2; axle.position.set( tx, yUp( wy ), 0 ); g.add( axle );
    for ( const zs of [ -1, 1 ] ) {
      const spin = new Group(); spin.position.set( tx, yUp( wy ), zs * ( width / 2 - 2 ) );
      const wh = new Mesh( new CylinderGeometry( wheelR, wheelR, 9, 24 ), m.wheel ); wh.rotation.x = Math.PI / 2; spin.add( shadowed( wh ) );
      const core = new Mesh( new CylinderGeometry( wheelR * 0.45, wheelR * 0.45, 9.6, 12 ), m.truck ); core.rotation.x = Math.PI / 2; spin.add( core );
      const mark = boxPx( -wheelR * 0.75, -1, wheelR * 0.75, 1, -5, 5, m.truck, 0.4 ); spin.add( mark ); // shows the turning
      g.add( spin ); wheels.push( spin );
    }
  }
  return { group: g, wheels, wheelR, depth: width };
}

/** Open tray standing in front of the soil face (PhET's toolbox rectangle): back plate, floor shelf, two cheeks. */
export function buildTray( x0, y0, x1, y1, shelfTop, zBack, zFront, mat ) {
  const g = new Group(), t = 5;
  g.add( boxPx( x0, y0, x1, y1, zBack, zBack + t, mat, 5 ) );
  g.add( boxPx( x0, shelfTop, x1, y1, zBack, zFront, mat, 3 ) );
  for ( const x of [ x0, x1 - t ] ) { g.add( boxPx( x, y0 + 6, x + t, y1, zBack, zFront, mat, 2 ) ); }
  return g;
}

/** Low snowy mountain range of mountains.svg (321.8 x 66.3 at its own scale), base at y = 0, picture px. */
export function buildMountains( w, h, m, seed ) {
  const g = new Group(), rnd = seeded( seed );
  const peaks = [ [ 0.33, 1.0, 0.36 ], [ 0.53, 0.55, 0.2 ], [ 0.75, 0.97, 0.33 ] ];
  for ( const [ px, ph, pr ] of peaks ) {
    const H = h * ph, R = w * pr;
    const geo = new ConeGeometry( R, H, 9, 4 );
    const p = geo.attributes.position;
    for ( let i = 0; i < p.count; i++ ) { const y = p.getY( i ); if ( y < H / 2 - 1e-3 ) { p.setX( i, p.getX( i ) * ( 0.85 + 0.3 * rnd() ) ); p.setZ( i, p.getZ( i ) * ( 0.45 + 0.2 * rnd() ) ); } }
    geo.computeVertexNormals();
    const rock = new Mesh( geo, m.rock ); rock.position.set( w * px, H / 2, 0 ); g.add( rock );
    const capH = H * 0.28, cap = new Mesh( new ConeGeometry( R * 0.28 * 1.03, capH, 9, 1 ), m.snow );
    cap.scale.z = 0.55; cap.position.set( w * px, H - capH / 2 + 0.3, 0 ); g.add( cap );
  }
  return g;
}

/** A cumulus cloud of cloud1.svg (460 x 211 at its own scale): clustered soft spheres, picture px, y down in the box. */
export function buildCloud( w, h, mat, seed ) {
  const g = new Group(), rnd = seeded( seed );
  const blobs = [ [ 0.22, 0.62, 0.2 ], [ 0.4, 0.42, 0.27 ], [ 0.62, 0.45, 0.24 ], [ 0.8, 0.62, 0.18 ], [ 0.5, 0.68, 0.22 ], [ 0.33, 0.7, 0.17 ], [ 0.68, 0.7, 0.18 ] ];
  for ( const [ x, y, r ] of blobs ) {
    const s = new Mesh( new SphereGeometry( 1, 20, 14 ), mat );
    const R = r * w * 0.55 * ( 0.9 + 0.2 * rnd() );
    s.scale.set( R * 1.2, R * 0.95, R * 0.7 ); s.position.set( x * w, yUp( y * h ), 0 ); g.add( s );
  }
  return g;
}

/** Icicles of icicle.png (158 x 129 at its own scale): a row of glassy cones hanging from y = 0, picture px. */
export function buildIcicles( w, h, mat, seed ) {
  const g = new Group(), rnd = seeded( seed ), n = 11;
  g.add( boxPx( 0, 0, w, h * 0.09, -5, 5, mat, 2 ) );
  for ( let i = 0; i < n; i++ ) {
    const x = ( i + 0.5 ) / n * w + ( rnd() - 0.5 ) * 6, L = h * ( 0.25 + 0.75 * rnd() * rnd() + ( i % 3 === 1 ? 0.3 : 0 ) ), r = 3 + 3 * rnd();
    const c = new Mesh( new ConeGeometry( r, Math.min( L, h ), 10 ), mat ); c.rotation.x = Math.PI; c.position.set( x, yUp( Math.min( L, h ) / 2 ), ( rnd() - 0.5 ) * 4 ); g.add( c );
  }
  return g;
}

/** Ground pieces: a box face textured by a canvas (soil / bricks) - helper for the stage. */
export function texturedPlane( w, h, tex, mat ) {
  const m = new Mesh( new PlaneGeometry( w, h ), mat.clone() ); m.material.map = tex; m.receiveShadow = true;
  return m;
}
export { DoubleSide, MeshBasicMaterial, BoxGeometry };
