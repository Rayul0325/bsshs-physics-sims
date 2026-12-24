// Builders of the static apparatus: battery, knife switches, light bulb, voltmeter. Units: layout px (the battery: its 2D
// graphic's own units, 0.3 layout px each). Every size that has a 2D counterpart is the PhET size (BatteryGraphicNode,
// SwitchNode / HingePointNode / CLBConstants, BulbNode, VoltmeterBodyNode / VoltmeterProbeNode).
import {
  Group, Mesh, Vector2, Vector3, CylinderGeometry, SphereGeometry, TorusGeometry, LatheGeometry, TubeGeometry, CatmullRomCurve3,
  CubicBezierCurve3, ConeGeometry, PointLight, Sprite, SpriteMaterial
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, withAlpha } from './studio.mjs';

/** BatteryGraphicNode (graphic units): radius 158, height 511, + terminal 55 x 26, positive half 152, flat - terminal 81. */
export const BATTERY = Object.freeze( { r: 158, h: 511, nubR: 55, nubH: 26, posH: 152, negR: 81, perspective: 0.304 } );

/**
 * Battery standing upright, centred on its middle; `body` turns over (rotation.z = pi) when the polarity flips, as the
 * 2D graphic swaps to the positive-down picture.
 */
export function buildBattery( st, parent ) {
  const { mat, mesh } = st;
  const B = BATTERY, half = B.h / 2;
  const body = new Group(); body.name = 'battery'; body.position.set( 0, -half, 0 ); parent.add( body );
  const cyl = ( r, h, y, m, seg = 72 ) => mesh( new CylinderGeometry( r, r, h, seg ), m, body, new Vector3( 0, y, 0 ) );
  cyl( B.r, B.posH, half - B.posH / 2, mat.paintOrange );                         // positive half of the wrapper
  cyl( B.r, B.h - B.posH, half - B.posH - ( B.h - B.posH ) / 2, mat.paintDark );  // negative half
  cyl( B.r - 6, 3, half + 1.5, mat.chrome );                                     // top end cap
  cyl( B.nubR, B.nubH - 3, half + 3 + ( B.nubH - 3 ) / 2, mat.chrome, 48 );        // + terminal
  mesh( new TorusGeometry( B.nubR - 2.5, 2.5, 10, 48 ), mat.chrome, body, new Vector3( 0, half + B.nubH - 2.5, 0 ) ).rotation.x = Math.PI / 2;
  cyl( B.nubR - 2.5, 0.01, half + B.nubH, mat.chrome, 48 );
  cyl( B.r - 6, 3, -half - 1.5, mat.chrome );                                    // bottom (- terminal) cap
  mesh( new TorusGeometry( B.r - 0.5, 1.6, 8, 96 ), mat.dark, body, new Vector3( 0, half - B.posH, 0 ) ).rotation.x = Math.PI / 2; // wrapper seam
  return body;
}

/**
 * Knife switch at `hinge` (layout px): bakelite base, hub and pin, one contact post per connection, and the blade (a group
 * turning about the hinge: bar to 0.9 L, ball of radius 8 at L, as SwitchNode draws it). Contacts sit behind the blade plane,
 * so the ball rests ON a post, never in it. Returns { blade, contacts }.
 * @param {{ x: number, y: number }} hinge @param {{ type: string, x: number, y: number }[]} connections
 * @param {number} length - layout px (SWITCH_WIRE_LENGTH * scale)
 */
export function buildSwitch( st, parent, hinge, connections, length, L ) {
  const { mat, mesh } = st;
  const g = new Group(); g.name = 'switch'; parent.add( g );
  // base board behind hub and posts
  const xs = [ hinge.x, ...connections.map( c => c.x ) ], ys = [ hinge.y, ...connections.map( c => c.y ) ];
  const minX = Math.min( ...xs ) - 13, maxX = Math.max( ...xs ) + 13, minY = Math.min( ...ys ) - 13, maxY = Math.max( ...ys ) + 13;
  mesh( new RoundedBoxGeometry( maxX - minX, maxY - minY, 6, 3, 2.5 ), mat.board, g, L( ( minX + maxX ) / 2, ( minY + maxY ) / 2, -19 ) );
  // hub (HingePointNode: radius 8 + 1.5 stroke) and pin (radius 5)
  const hub = mesh( new CylinderGeometry( 9.5, 9.5, 13, 36 ), mat.bakelite, g, L( hinge.x, hinge.y, -9.5 ) ); hub.rotation.x = Math.PI / 2;
  const pin = mesh( new CylinderGeometry( 4.6, 4.6, 9, 28 ), mat.chrome, g, L( hinge.x, hinge.y, 0.5 ) ); pin.rotation.x = Math.PI / 2;
  const pinCap = mesh( new SphereGeometry( 4.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.chrome, g, L( hinge.x, hinge.y, 5 ) ); pinCap.rotation.x = Math.PI / 2; pinCap.scale.y = 0.35;
  const contacts = [];
  for ( const c of connections ) {
    const live = c.type !== 'OPEN_CIRCUIT';
    const post = mesh( new CylinderGeometry( 7, 7, 7.5, 32 ), live ? mat.brass : mat.bakelite, g, L( c.x, c.y, -12.25 ) ); post.rotation.x = Math.PI / 2;
    const cup = mesh( new TorusGeometry( 6, 1, 8, 32 ), live ? mat.brass : mat.bakelite, g, L( c.x, c.y, -8.5 ) );
    contacts.push( { ...c, post, cup } );
  }
  // blade: turns about the hinge, local +x along the blade
  const blade = new Group(); blade.name = 'blade'; blade.position.copy( L( hinge.x, hinge.y, 0 ) ); g.add( blade );
  const barLen = 0.9 * length;
  mesh( new RoundedBoxGeometry( barLen + 6, 6, 4, 2, 1.8 ), mat.copper, blade, new Vector3( barLen / 2, 0, 0 ) );
  mesh( new SphereGeometry( 8, 32, 20 ), mat.chrome, blade, new Vector3( length, 0, 0 ) );
  return { group: g, blade, contacts };
}

/** BulbNode geometry (icon units = layout px, before the node's half turn): glass to -x, base to +x. */
export const BULB = Object.freeze( { height: 130, width: 65, baseWidth: 42, baseLength: 52.65, zigzags: 8, zigzagSpan: 8 } );

/** Light bulb in its icon frame (stage y up): lathe glass from the BulbNode outline, tungsten zigzag, screw base, glow. */
export function buildBulb( st, parent ) {
  const { mat, mesh, own, col } = st;
  const B = BULB, bodyH = B.height - B.baseLength, neck = B.baseWidth * 0.85, cpY = B.width * 0.7;
  const g = new Group(); g.name = 'bulb'; parent.add( g );
  // glass: the outline's upper cubic (0, -neck/2) -> (-bodyH, 0) turned about the axis
  const curve = new CubicBezierCurve3( new Vector3( 0, neck / 2, 0 ), new Vector3( -bodyH * 0.33, cpY, 0 ), new Vector3( -bodyH * 0.95, cpY, 0 ), new Vector3( -bodyH, 0, 0 ) );
  const prof = curve.getPoints( 48 ).map( p => new Vector2( Math.max( 0, p.y ), -p.x ) );
  const globeGeo = new LatheGeometry( prof, 72 ); globeGeo.rotateZ( Math.PI / 2 ); // lathe +y (height) -> -x
  const globe = mesh( globeGeo, mat.glass, g ); globe.castShadow = false; globe.renderOrder = 2;
  // stem and filament (zigzag of BulbNode in the z = 0 plane)
  const fh = bodyH * 0.6, top = new Vector3( -fh, B.width * 0.3, 0 ), bottom = new Vector3( -fh, -B.width * 0.3, 0 );
  const zig = [ top.clone() ];
  for ( let i = 0; i < B.zigzags - 1; i++ ) { const y = top.y + ( bottom.y - top.y ) / B.zigzags * ( i + 1 ); zig.push( new Vector3( i % 2 === 0 ? top.x + B.zigzagSpan : top.x, y, 0 ) ); }
  zig.push( bottom.clone() );
  for ( let i = 0; i < zig.length - 1; i++ ) {
    const a = zig[ i ], b = zig[ i + 1 ], seg = mesh( new CylinderGeometry( 0.9, 0.9, a.distanceTo( b ), 8 ), mat.tungsten, g, a.clone().add( b ).multiplyScalar( 0.5 ) );
    seg.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() ); seg.castShadow = false;
    mesh( new SphereGeometry( 0.9, 8, 6 ), mat.tungsten, g, b ).castShadow = false;
  }
  for ( const [ end, sy ] of [ [ top, 1 ], [ bottom, -1 ] ] ) {
    const w = new CubicBezierCurve3( new Vector3( 2, sy * B.baseWidth * 0.3, 0 ), new Vector3( -fh * 0.3, sy * B.baseWidth * 0.3, 0 ), new Vector3( -fh * 0.4, end.y, 0 ), end.clone() );
    mesh( new TubeGeometry( w, 32, 0.7, 6 ), mat.chrome, g ).castShadow = false;
  }
  mesh( new CylinderGeometry( 3.2, 6, 16, 20 ), mat.glass, g, new Vector3( -6, 0, 0 ) ).rotation.z = Math.PI / 2;
  // screw base along +x: threaded shell, black glass insulator, brass foot contact
  const thread = [];
  for ( let i = 0; i <= 120; i++ ) { const x = i / 120 * 40; thread.push( new Vector2( 19.6 + 1.4 * Math.abs( Math.sin( Math.PI * x / 5.5 ) ), x ) ); }
  thread.unshift( new Vector2( 17.4, 0 ) ); thread.push( new Vector2( 16, 40 ) );
  const shellGeo = new LatheGeometry( thread, 56 ); shellGeo.rotateZ( -Math.PI / 2 );
  mesh( shellGeo, mat.aluminium, g );
  const ins = mesh( new CylinderGeometry( 14, 16, 6, 40 ), mat.bakelite, g, new Vector3( 43, 0, 0 ) ); ins.rotation.z = Math.PI / 2;
  const footGeo = new LatheGeometry( [ [ 0, 0 ], [ 9, 0 ], [ 9, 3 ], [ 7, 5.6 ], [ 0, 6.65 ] ].map( ( [ r, a ] ) => new Vector2( r, a ) ), 32 ); footGeo.rotateZ( -Math.PI / 2 );
  mesh( footGeo, mat.brass, g, new Vector3( 46, 0, 0 ) );
  // glow: halo sprite of PhET's halo diameter, filament emission and a point light (driven by update)
  const haloTexture = canvasTexture( 256, 256, ( c, w, h ) => {
    const c0 = col.light.clone().lerp( col.surface, 0.8 ), c1 = col.light;
    const gr = c.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, withAlpha( c0, 0.9 ) ); gr.addColorStop( 0.2, withAlpha( c1, 0.5 ) ); gr.addColorStop( 0.55, withAlpha( c1, 0.16 ) ); gr.addColorStop( 1, withAlpha( c1, 0 ) );
    c.fillStyle = gr; c.fillRect( 0, 0, w, h );
  } );
  own( haloTexture );
  const glow = new Group(); glow.name = 'glow'; glow.position.set( -fh + B.zigzagSpan / 2, 0, 0 ); g.add( glow );
  const halo = new Sprite( own( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) ) );
  halo.renderOrder = 20; glow.add( halo );
  const light = new PointLight( col.light, 0, 900, 1.4 ); light.position.set( 0, 0, 30 ); glow.add( light );
  return { group: g, glow, halo, light };
}

/** VoltmeterBodyNode image 405 x 502 px at scale 0.336; jacks at 0.5 -+ 0.056 of the width, 0.875 of the height. */
export const METER = Object.freeze( { w: 405 * 0.336, h: 502 * 0.336, jackX: 0.056, jackY: 0.875, z: 125, depth: 6 } );
/** Depth lanes (layout px) of the measuring tools, in front of every plate (max 120 px deep): 2D order body < + probe < + lead < - probe < - lead. */
export const PROBE_Z = Object.freeze( { body: 125, pos: 137, posLead: 146, neg: 155, negLead: 165 } );

/** Multimeter body in its node frame (stage y up, origin at the image's top-left corner). */
export function buildMeter( st, parent ) {
  const { mat, mesh } = st;
  const M = METER, g = new Group(); g.name = 'meter'; g.position.set( M.w / 2, -M.h / 2, 0 ); parent.add( g );
  mesh( new RoundedBoxGeometry( M.w, M.h, M.depth, 3, 2.8 ), mat.dark, g, new Vector3( 0, 0, M.z ) );
  mesh( new RoundedBoxGeometry( M.w - 14, M.h - 30, 1.4, 2, 0.6 ), mat.paintOrange, g, new Vector3( 0, 6, M.z + M.depth / 2 + 0.5 ) );
  mesh( new RoundedBoxGeometry( 78, 38, 1, 2, 0.4 ), mat.dark, g, new Vector3( 0, M.h / 2 - 99.3, M.z + M.depth / 2 + 1.4 ) );
  const jackY = M.h / 2 - M.jackY * M.h;
  for ( const [ sx, m ] of [ [ -1, mat.jacketRed ], [ 1, mat.jacketBlack ] ] ) {
    const x = sx * M.jackX * M.w;
    const ring = mesh( new CylinderGeometry( 4.8, 4.8, 2.4, 28 ), m, g, new Vector3( x, jackY, M.z + M.depth / 2 + 1.2 ) ); ring.rotation.x = Math.PI / 2;
    const hole = mesh( new CylinderGeometry( 2, 2, 0.4, 20 ), mat.chrome, g, new Vector3( x, jackY, M.z + M.depth / 2 + 2.5 ) ); hole.rotation.x = Math.PI / 2;
  }
  return g;
}

/** VoltmeterProbeNode image 62 x 501 at scale 0.25, shifted by -1.94 px: axis at x = 5.81, tip at y = 0, lead at y = 125.25. */
export const PROBE = Object.freeze( { axisX: 5.8125, length: 125.25 } );

/** Probe along -y of its frame (tip at the origin's level): steel needle, finger guard, gripped handle, strain relief.
 * `axisX`, `length`: the probe image's centre line and length in its node (red 125.25 px, black 127.5 px long). */
export function buildProbe( st, parent, handleMat, z, axisX = PROBE.axisX, length = PROBE.length ) {
  const { mat, mesh } = st;
  const k = length / PROBE.length;
  const g = new Group(); g.name = 'probe'; g.position.set( axisX, 0, z ); parent.add( g );
  const along = ( geo, m, y0, y1 ) => mesh( geo, m, g, new Vector3( 0, -( y0 + y1 ) / 2 * k, 0 ) );
  along( new ConeGeometry( 1.25, 2 * k, 16 ), mat.chrome, 0, 2 );
  along( new CylinderGeometry( 1.25, 1.25, 3 * k, 16 ), mat.chrome, 2, 5 );
  along( new CylinderGeometry( 2.8, 5.2, 17 * k, 24 ), handleMat, 5, 22 ); // insulating tip shroud (CAT-rated probes): only 5 px of steel shows
  along( new CylinderGeometry( 5.2, 7.4, 6 * k, 32 ), handleMat, 22, 28 );
  along( new CylinderGeometry( 7.4, 6.2, 3 * k, 32 ), handleMat, 28, 31 );
  along( new CylinderGeometry( 6.2, 6.2, 74 * k, 32 ), handleMat, 31, 105 );
  for ( let y = 40; y <= 96; y += 8 ) { mesh( new TorusGeometry( 6.2, 0.7, 6, 32 ), handleMat, g, new Vector3( 0, -y * k, 0 ) ).rotation.x = Math.PI / 2; }
  along( new CylinderGeometry( 6.2, 4.2, 16 * k, 28 ), handleMat, 105, 121 );
  along( new CylinderGeometry( 4.2, 3.6, 4.25 * k, 20 ), mat.jacketBlack, 121, PROBE.length );
  return g;
}

/** A lead from the meter jack to the probe end, along PhET's cubic, rising from the jack plane to its own lane and down to the probe. */
export function leadCurve( cubic, zJack, zLane, zProbe ) {
  const c = new CubicBezierCurve3( ...[ cubic.start, cubic.control1, cubic.control2, cubic.end ].map( p => new Vector3( p.x, -p.y, 0 ) ) );
  const pts = [];
  const n = 72;
  for ( let i = 0; i <= n; i++ ) {
    const t = i / n, p = c.getPoint( t );
    const zr = t < 0.06 ? zJack + ( zLane - zJack ) * Math.sin( t / 0.06 * Math.PI / 2 ) : t > 0.94 ? zProbe + ( zLane - zProbe ) * Math.sin( ( 1 - t ) / 0.06 * Math.PI / 2 ) : zLane;
    pts.push( new Vector3( p.x, p.y, zr ) );
  }
  return new CatmullRomCurve3( pts );
}
