// Circuit parts as real components. Every builder draws in the part's CONTENT frame, the frame PhET puts its lifelike picture
// in (FixedCircuitElementNode.contentNode: origin at the start vertex, x toward the end vertex), with y UP (the picture's -y)
// and z up from the pad top (0). The plan-view outline of each part is the outline of PhET's picture, which is where a press
// grabs it (an image is hit-tested on its rectangle, the bulb on its mouse area): the V15 hitbox compares the two.
import {
  Group, Mesh, Vector2, Vector3, CylinderGeometry, SphereGeometry, BoxGeometry, TorusGeometry, LatheGeometry, TubeGeometry,
  CatmullRomCurve3, ConeGeometry, Shape, ExtrudeGeometry, MeshStandardMaterial, Color
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** PhET picture sizes in the content frame (measured in the pinned build: contentNode bounds of each lifelike node). */
export const SIZE = Object.freeze( {
  battery: { len: 102, half: 16.1 }, hvBattery: { len: 102, half: 20.2 },
  resistor: { len: 110, half: 16.1 }, hrResistor: { len: 110, half: 20.4 },
  fuse: { len: 110, half: 17 }, switch: { len: 112, half: 10 }, ammeter: { len: 121, half: 20 },
  // light bulb mouse area (CustomLightBulbNode x 2.52): glass box |x| < 30.7, 39.7 < y < 99.2; screw base |x| < 15.4, 9.9 < y < 39.7
  bulb: { globeR: 30.7, globeLow: 39.7, globeTop: 99.2, baseR: 15.4, baseLow: 9.9, side: 36 / Math.SQRT2 },
  wireR: 8, padR: 16.6, padH: 4
} );

const X = new Vector3( 1, 0, 0 ), Y = new Vector3( 0, 1, 0 );
/** cylinder along +x from x0 to x1, axis at height zc */
const rod = ( st, r, x0, x1, zc, m, parent, seg = 32 ) => {
  const g = new CylinderGeometry( r, r, x1 - x0, seg ); g.rotateZ( -Math.PI / 2 );
  return st.mesh( st.own( g ), m, parent, ( x0 + x1 ) / 2, 0, zc );
};
/** lathe profile [[r, x]...] turned around the x axis, at height zc */
const latheX = ( st, prof, zc, m, parent, seg = 48 ) => {
  const g = new LatheGeometry( prof.map( ( [ r, a ] ) => new Vector2( r, a ) ), seg ); g.rotateZ( -Math.PI / 2 );
  return st.mesh( st.own( g ), m, parent, 0, 0, zc );
};
const latheY = ( st, prof, zc, m, parent, seg = 48 ) => {
  const g = new LatheGeometry( prof.map( ( [ r, a ] ) => new Vector2( r, a ) ), seg );
  return st.mesh( st.own( g ), m, parent, 0, 0, zc );
};

/** Battery (normal: dry cell; hv: the larger high-voltage cell). The positive end is at the END vertex, as in PhET's picture. The
 * high-voltage cell is painted with PhET's own picture of it (black jacket, yellow lightning sign, bare metal end: picture.mjs). */
export function buildBattery( st, hv ) {
  const s = hv ? SIZE.hvBattery : SIZE.battery, r = s.half, L = s.len;
  const g = new Group(), paint = [];
  const zc = r;
  const p = o => { if ( hv ) { paint.push( o ); } return o; };
  p( rod( st, r * 0.97, 0, 3, zc, hv ? st.mat.paintMetal : st.mat.tin, g ) );                  // negative end plate
  p( rod( st, r, 2.5, L * 0.62, zc, hv ? st.mat.paintLacquer : st.mat.jacketDark, g ) );       // wrapper
  p( rod( st, r, L * 0.62, L - 9, zc, hv ? st.mat.paintLacquer : st.mat.jacketCopper, g ) );   // coloured positive band
  p( latheX( st, [ [ 0, L - 9 ], [ r * 0.96, L - 9 ], [ r * 0.9, L - 6.5 ], [ r * 0.42, L - 5.5 ], [ r * 0.42, L - 1 ], [ r * 0.36, L ], [ 0, L ] ], zc, hv ? st.mat.paintMetal : st.mat.tin, g ) ); // shoulder and nub
  if ( !hv ) { for ( const x of [ 2.5, L - 9 ] ) { const t = st.mesh( st.own( new TorusGeometry( r - 0.6, 0.8, 8, 40 ) ), st.mat.tin, g, x, 0, zc ); t.rotation.y = Math.PI / 2; } }
  return { group: g, height: 2 * r, paint };
}

/** Resistor: lacquered dog-bone body with PhET's own colour bands (read from its picture), tinned leads bent down to the pads. The
 * extreme (high-resistance) resistor is PhET's rounded tube painted with PhET's own picture of it (its squiggle sign, picture.mjs). */
export function buildResistor( st, hr ) {
  const s = hr ? SIZE.hrResistor : SIZE.resistor, r = s.half - 1, L = s.len;
  const g = new Group(), paint = [];
  const zc = r;
  const a = hr ? 1.5 : 15, b = L - a;
  if ( hr ) { // the tube fills PhET's picture end to end, its rounded ends over the pads
    const body = latheX( st, [ [ 0, a ], [ r * 0.62, a ], [ r * 0.86, a + 1.6 ], [ r * 0.97, a + 4 ], [ r, a + 7 ], [ r, b - 7 ], [ r * 0.97, b - 4 ], [ r * 0.86, b - 1.6 ], [ r * 0.62, b ], [ 0, b ] ], zc, st.mat.paintLacquer, g, 56 );
    body.name = 'body'; paint.push( body );
  }
  else {
    latheX( st, [ [ 0, a ], [ r * 0.8, a ], [ r, a + 3 ], [ r, a + 13 ], [ r * 0.86, a + 19 ], [ r * 0.86, b - 19 ], [ r, b - 13 ], [ r, b - 3 ], [ r * 0.8, b ], [ 0, b ] ], zc, st.mat.resistorBody, g );
  }
  // leads: out of the body ends at mid height, down to the pad top at the vertex (the extreme resistor's tube ends sit on the pads)
  for ( const [ x0, x1 ] of hr ? [] : [ [ a + 1, 0 ], [ b - 1, L ] ] ) {
    const pts = [ new Vector3( x0, 0, zc ), new Vector3( x0 + ( x1 - x0 ) * 0.45, 0, zc ), new Vector3( x0 + ( x1 - x0 ) * 0.8, 0, zc * 0.4 ), new Vector3( x1, 0, 1.6 ) ];
    st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( pts ), 20, 1.6, 8 ) ), st.mat.tin, g );
  }
  const bands = new Group(); g.add( bands );
  return { group: g, height: 2 * r, bands, r, zc, paint };
}

/** Bands of a resistor, colours and places from PhET's own band rectangles (content x of their centres and widths). */
export function setBands( st, part, list ) {
  const key = list.map( b => `${b.x.toFixed( 1 )}:${b.w.toFixed( 1 )}:${b.color}` ).join( '|' );
  if ( part.bandKey === key ) { return; }
  part.bandKey = key;
  for ( const c of [ ...part.bands.children ] ) { part.bands.remove( c ); c.geometry.dispose(); c.material.dispose(); }
  for ( const b of list ) {
    const m = new MeshStandardMaterial( { color: new Color( b.color ), roughness: 0.4 } );
    const rr = part.r * ( b.x > 15 + 19 && b.x < 110 - 15 - 19 ? 0.86 : 1 ) + 0.35;
    const geo = new CylinderGeometry( rr, rr, b.w, 40 ); geo.rotateZ( -Math.PI / 2 );
    const o = new Mesh( geo, m ); o.position.set( b.x, 0, part.zc ); o.castShadow = true; part.bands.add( o );
  }
}

/** Cartridge fuse: glass tube (with its solid stand-in), plated end caps, the fuse wire (broken and smoked when tripped). */
export function buildFuse( st ) {
  const { len: L, half: R } = SIZE.fuse;
  const g = new Group();
  const zc = R, cap = 11, rg = 15;
  for ( const [ x0, x1 ] of [ [ 0, cap ], [ L - cap, L ] ] ) { rod( st, R, x0, x1, zc, st.mat.tin, g ); }
  const glassGeo = st.own( new CylinderGeometry( rg, rg, L - 2 * cap, 40, 1, true ) ); glassGeo.rotateZ( -Math.PI / 2 );
  const glass = st.mesh( glassGeo, st.mat.glass, g, L / 2, 0, zc ); glass.castShadow = false; glass.renderOrder = 2;
  const colGeo = st.own( new CylinderGeometry( rg, rg, L - 2 * cap, 24 ) ); colGeo.rotateZ( -Math.PI / 2 );
  const col = st.mesh( colGeo, st.mat.collider, g, L / 2, 0, zc ); col.castShadow = false; col.receiveShadow = false;
  const smoke = st.mesh( glassGeo, st.mat.smoked, g, L / 2, 0, zc ); smoke.castShadow = false; smoke.renderOrder = 3; smoke.visible = false;
  const whole = rod( st, 0.9, cap - 1, L - cap + 1, zc, st.mat.tin, g, 8 );
  const broken = new Group(); g.add( broken );
  for ( const [ x0, x1 ] of [ [ cap - 1, L / 2 - 8 ], [ L / 2 + 8, L - cap + 1 ] ] ) {
    const pts = [ new Vector3( x0, 0, zc ), new Vector3( ( x0 + x1 ) / 2, x0 < L / 2 ? 4 : -4, zc ), new Vector3( x1, x0 < L / 2 ? 10 : -10, zc ) ];
    st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( pts ), 12, 0.9, 6 ) ), st.mat.tin, broken );
  }
  broken.visible = false;
  return { group: g, height: 2 * R, setTripped( t ) { whole.visible = !t; broken.visible = t; smoke.visible = t; } };
}

/** Knife switch on a porcelain base: brass contact blocks, a copper blade that swings in the board plane about its pivot. */
export function buildSwitch( st ) {
  const { len: L, half: H } = SIZE.switch;
  const g = new Group();
  const baseH = 5;
  st.mesh( st.own( new RoundedBoxGeometry( L - 2, 2 * H, baseH, 3, 1.5 ) ), st.mat.porcelain, g, L / 2, 0, baseH / 2 );
  st.mesh( st.own( new RoundedBoxGeometry( 37, 17, 7, 2, 1 ) ), st.mat.brass, g, 18.5, 0, baseH + 3.5 );      // left block (blade hinge side)
  for ( const dy of [ -6.5, 6.5 ] ) { st.mesh( st.own( new RoundedBoxGeometry( 18, 3, 13, 2, 1 ) ), st.mat.brass, g, 78, dy, baseH + 6.5 ); } // jaw cheeks
  st.mesh( st.own( new RoundedBoxGeometry( 42, 17, 5, 2, 1 ) ), st.mat.brass, g, 91, 0, baseH + 2.5 );       // right block
  const pivot = new Group(); pivot.position.set( 37.3, 0, 0 ); g.add( pivot );
  const blade = new Group(); pivot.add( blade );
  st.mesh( st.own( new RoundedBoxGeometry( 46, 9, 3, 2, 1 ) ), st.mat.copper, blade, 21, 0, baseH + 8 );
  const knob = st.mesh( st.own( new CylinderGeometry( 5, 5.5, 10, 24 ) ), st.mat.bakelite, blade, 40, 0, baseH + 14.5 ); knob.rotation.x = Math.PI / 2;
  const hub = st.mesh( st.own( new CylinderGeometry( 11.6, 11.6, 6, 40 ) ), st.mat.bakelite, pivot, 0, 0, baseH + 12 ); hub.rotation.x = Math.PI / 2;
  st.mesh( st.own( new CylinderGeometry( 4, 4, 2, 20 ) ), st.mat.chrome, pivot, 0, 0, baseH + 15.5 ).rotation.x = Math.PI / 2;
  return { group: g, height: baseH + 19.5, setOpenAngle( a ) { blade.rotation.z = a; } };
}

/** Light bulb lying in its socket: glass globe (and its solid stand-in), tungsten coil, brass screw base, bakelite holder. */
export function buildBulb( st ) {
  const B = SIZE.bulb;
  const g = new Group();
  const zc = B.globeR; // the globe rests on the board, the base shares its axis
  // a round globe lamp: PhET grabs it on the box |x| < 30.7 above the base, so the glass fills that box out to its rounded corners
  const prof = [ [ 13.5, B.globeLow ], [ 18.5, B.globeLow + 2 ], [ 23.5, B.globeLow + 5 ], [ 27.2, B.globeLow + 9.5 ], [ 29.6, B.globeLow + 15 ], [ 30.6, B.globeLow + 22 ], [ 30.6, B.globeTop - 22 ], [ 29.5, B.globeTop - 14 ], [ 26.8, B.globeTop - 8 ], [ 21.5, B.globeTop - 3.5 ], [ 12, B.globeTop - 0.9 ], [ 0, B.globeTop ] ];
  const glass = latheY( st, prof, zc, st.mat.glass, g, 56 ); glass.castShadow = false; glass.renderOrder = 2;
  const col = latheY( st, [ [ 0, B.globeLow ], ...prof ], zc, st.mat.collider, g, 24 ); col.castShadow = false; col.receiveShadow = false;
  // filament: a coiled tungsten wire across the globe on two support wires from the stem
  const fil = [];
  for ( let i = 0; i <= 160; i++ ) { const t = i / 160, a = t * 10 * Math.PI * 2; fil.push( new Vector3( -11 + 22 * t, 70 + 2.2 * Math.cos( a ), zc + 2.2 * Math.sin( a ) ) ); }
  const tungsten = st.own( st.mat.tungsten.clone() );
  st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( fil ), 320, 0.75, 6 ) ), tungsten, g ).castShadow = false;
  for ( const sx of [ -11, 11 ] ) { st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( [ new Vector3( sx * 0.3, B.globeLow + 4, zc ), new Vector3( sx * 0.8, 58, zc ), new Vector3( sx, 70, zc ) ] ), 16, 0.7, 6 ) ), st.mat.chrome, g ).castShadow = false; }
  st.mesh( st.own( new CylinderGeometry( 3.5, 6, 14, 16 ) ), st.mat.glass, g, 0, B.globeLow + 7, zc ).castShadow = false;
  // screw base (threads as rings), bottom contact and holder: painted with PhET's own bulb picture (the base colour tells the bulb
  // kinds apart: the high-resistance bulb's red base, picture.mjs)
  const base = new Group(); g.add( base );
  latheY( st, [ [ 0, B.baseLow + 3 ], [ 6, B.baseLow + 3 ], [ 6, B.baseLow + 6 ], [ 12.5, B.baseLow + 8 ], [ 13.5, B.globeLow - 1 ], [ 13.5, B.globeLow + 1 ], [ 0, B.globeLow + 1 ] ], zc, st.mat.brass, base, 40 );
  for ( let k = 0; k < 5; k++ ) { const t = st.mesh( st.own( new TorusGeometry( 13.4, 1.4, 8, 36 ) ), st.mat.brass, base, 0, B.baseLow + 12 + k * 5, zc ); t.rotation.x = Math.PI / 2; }
  latheY( st, [ [ 0, B.baseLow - 1 ], [ 5, B.baseLow - 1 ], [ 6, B.baseLow + 3 ], [ 0, B.baseLow + 3 ] ], zc, st.mat.tin, base, 20 );
  // bakelite holder ring around the screw and a foot under it, down to the pad top
  latheY( st, [ [ 14.2, B.baseLow + 9 ], [ 15.3, B.baseLow + 10 ], [ 15.3, B.globeLow - 4 ], [ 14.2, B.globeLow - 3 ] ], zc, st.mat.bakelite, base, 40 );
  st.mesh( st.own( new RoundedBoxGeometry( 26, 18, zc - 13, 2, 1.5 ) ), st.mat.bakelite, base, 0, ( B.baseLow + 9 + B.globeLow - 4 ) / 2, ( zc - 13 ) / 2 );
  const paint = [];
  base.traverse( o => { if ( o.isMesh ) { o.userData.paintBase = o.material === st.mat.bakelite ? st.mat.paintLacquer : st.mat.paintMetal; paint.push( o ); } } );
  // leads: bottom contact down to the start vertex pad (0, 0), side strap to the end vertex pad (side, side)
  st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( [ new Vector3( 0, B.baseLow, zc ), new Vector3( 0, B.baseLow * 0.55, zc * 0.65 ), new Vector3( 0, 1.5, 3 ), new Vector3( 0, 0, 1.6 ) ] ), 16, 1.8, 8 ) ), st.mat.tin, base );
  st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( [ new Vector3( 13.8, 26, zc ), new Vector3( 19, 26, zc * 0.8 ), new Vector3( B.side - 1, B.side, 5 ), new Vector3( B.side, B.side, 1.6 ) ] ), 16, 1.8, 8 ) ), st.mat.tin, base );
  return { group: g, height: 2 * zc, glowAt: new Vector3( 0, 70, zc ), tungsten, paint };
}

/** Series ammeter: an instrument case lying in line with the circuit; its readout panel stays PhET's 2D panel on top. */
export function buildAmmeter( st ) {
  const { len: L, half: H } = SIZE.ammeter;
  const g = new Group();
  const h = 22;
  st.mesh( st.own( new RoundedBoxGeometry( L + 2, 2 * H + 2, h, 4, 3 ) ), st.mat.ammeterCase, g, L / 2, 0, h / 2 );
  st.mesh( st.own( new RoundedBoxGeometry( L - 4, H, 1.2, 2, 0.5 ) ), st.mat.ammeterBand, g, L / 2, 0, h + 0.4 );
  for ( const x of [ 0, L ] ) { st.mesh( st.own( new CylinderGeometry( 5, 5, 4, 20 ) ), st.mat.brass, g, x + ( x ? -6 : 6 ), 0, h + 1.5 ).rotation.x = Math.PI / 2; }
  return { group: g, height: h + 3.5 };
}

/** Household objects (CCK "household" resistors), each the object PhET pictures, lying on the board. The coin, pencils, eraser and
 * bill are painted with PhET's own picture of them (picture.mjs). PhET hit-tests these pictures on their whole rectangle; the scene
 * gives their pool the kit's pickArea, so a press grabs the object's own outline, as seen. */
export function buildHousehold( st, name, lb ) {
  const g = new Group(), paint = [];
  const L = lb.maxX - lb.minX, top = -lb.minY, bot = -lb.maxY, cy = ( top + bot ) / 2, Hh = top - bot; // y up
  let height = 4;
  if ( name === 'COIN' ) {
    // a minted disc with a raised, rounded rim, as large as PhET's coin picture
    const R = Math.min( L, Hh ) / 2 - 0.4, T = 5.2;
    const coin = latheY( st, [ [ 0, 0 ], [ R - 0.8, 0 ], [ R, 0.8 ], [ R, T - 1.2 ], [ R - 0.9, T ], [ R - 3.2, T ], [ R - 3.6, T - 0.7 ], [ 0, T - 0.7 ] ], 0, st.mat.paintMetal, g, 72 );
    coin.geometry.rotateX( Math.PI / 2 ); coin.position.set( L / 2, cy, 0 ); paint.push( coin );
    height = T;
  }
  else if ( name === 'PAPER_CLIP' ) {
    const c = 0, w = Hh * 0.36, pts = [];
    const loop = [ [ L * 0.1, -w * 0.55 ], [ L * 0.9, -w * 0.55 ], [ L * 0.95, 0 ], [ L * 0.9, w ], [ L * 0.18, w ], [ L * 0.12, 0 ], [ L * 0.18, -w * 0.15 ], [ L * 0.78, -w * 0.15 ], [ L * 0.82, w * 0.35 ], [ L * 0.32, w * 0.35 ] ];
    // the wire as thick as PhET draws it (its stroke with the outline): a press grabs the clip's own outline (pool pickArea)
    for ( const [ x, y ] of loop ) { pts.push( new Vector3( x, cy + y, c + 2.6 ) ); }
    st.mesh( st.own( new TubeGeometry( new CatmullRomCurve3( pts ), 160, 2.6, 10 ) ), st.mat.steel, g );
    height = c + 5.2;
  }
  else if ( name === 'PENCIL' || name === 'THIN_PENCIL' ) {
    // PhET's pencil is sharpened at both ends: hexagonal painted body, bare wood cones, graphite points at the vertices
    const r = Hh / 2 * 0.92, zc = r * Math.cos( Math.PI / 6 ), x0 = L * 0.2, x1 = L * 0.8, wood = L * 0.13, lead = L * 0.07;
    const hexBody = new CylinderGeometry( r, r, x1 - x0, 6 ); hexBody.rotateZ( -Math.PI / 2 ); hexBody.rotateX( Math.PI / 6 );
    paint.push( st.mesh( st.own( hexBody ), st.mat.paintLacquer, g, ( x0 + x1 ) / 2, cy, zc ) );
    for ( const side of [ -1, 1 ] ) {
      const cone = new CylinderGeometry( r * 0.3, r, wood, 6 ); cone.rotateZ( -side * Math.PI / 2 ); cone.rotateX( Math.PI / 6 );
      paint.push( st.mesh( st.own( cone ), st.mat.paintMatte, g, side < 0 ? x0 - wood / 2 : x1 + wood / 2, cy, zc ) );
      const tip = new CylinderGeometry( 0.2, r * 0.3, lead, 12 ); tip.rotateZ( -side * Math.PI / 2 );
      paint.push( st.mesh( st.own( tip ), st.mat.paintMetal, g, side < 0 ? x0 - wood - lead / 2 : x1 + wood + lead / 2, cy, zc ) );
    }
    height = 2 * r;
  }
  else if ( name === 'ERASER' ) {
    paint.push( st.mesh( st.own( new RoundedBoxGeometry( L - 1, Hh - 1, 16, 4, 4 ) ), st.mat.paintMatte, g, L / 2, cy, 8 ) );
    height = 16;
  }
  else if ( name === 'DOLLAR_BILL' ) {
    // a thin paper bill painted with PhET's own bill picture (the build embeds the retouched picture without lettering: only the
    // denomination 1, checked with tools/scan-art-text.swift on the picture sampled at run time)
    const bill = st.mesh( st.own( new RoundedBoxGeometry( L - 1, Hh - 1, 1.6, 1, 0.5 ) ), st.mat.paintMatte, g, L / 2, cy, 0.8 );
    paint.push( bill );
    height = 1.6;
  }
  else { // HAND: a smooth mannequin hand lying palm down on the board
    const c = 0, hand = new Group(); hand.position.set( L * 0.06, cy - Hh * 0.05, c ); g.add( hand );
    const s = Hh / 88;
    st.mesh( st.own( new RoundedBoxGeometry( 52 * s, 44 * s, 15 * s, 4, 6 * s ) ), st.mat.mannequin, hand, 44 * s, 0, 7.5 * s );            // palm
    st.mesh( st.own( new RoundedBoxGeometry( 30 * s, 30 * s, 12 * s, 4, 5 * s ) ), st.mat.mannequin, hand, 8 * s, -2 * s, 6 * s );          // wrist
    for ( const [ dy, len ] of [ [ 15, 34 ], [ 5, 40 ], [ -5, 38 ], [ -15, 30 ] ] ) {
      const f = new CylinderGeometry( 4.4 * s, 4.8 * s, len * s, 14 ); f.rotateZ( -Math.PI / 2 );
      st.mesh( st.own( f ), st.mat.mannequin, hand, ( 70 + len / 2 ) * s, dy * s, 5 * s );
      st.mesh( st.own( new SphereGeometry( 4.4 * s, 14, 10 ) ), st.mat.mannequin, hand, ( 70 + len ) * s, dy * s, 5 * s );
    }
    const th = new CylinderGeometry( 5 * s, 5.5 * s, 28 * s, 14 ); th.rotateZ( -Math.PI / 2 ); th.rotateZ( 0.6 );
    st.mesh( st.own( th ), st.mat.mannequin, hand, 58 * s, 30 * s, 5.5 * s );
    height = c + 15 * s;
  }
  return { group: g, height, paint };
}

/** Vertex pad: a tinned terminal pad flush under the parts, with a thin ring in PhET's vertex colour (free end / joint). */
export function buildPad( st, solderMat ) {
  const g = new Group();
  const geo = st.own( new CylinderGeometry( SIZE.padR, SIZE.padR, SIZE.padH, 40 ) );
  const pad = st.mesh( geo, st.mat.tin, g, 0, 0, -SIZE.padH / 2 );
  pad.rotation.x = Math.PI / 2;
  const ringMat = new MeshStandardMaterial( { roughness: 0.5 } );
  const ring = new Mesh( new TorusGeometry( SIZE.padR - 1.4, 0.8, 6, 40 ), ringMat ); ring.position.z = 0.1; ring.castShadow = false; g.add( ring );
  // a joint of two or more parts is soldered (PhET draws its solder disc there), a free end is the bare tinned pad
  return { group: g, ring, setSoldered( on ) { pad.material = on ? solderMat : st.mat.tin; }, dispose() { ring.geometry.dispose(); ringMat.dispose(); } };
}

/** Wire: bare copper wire of PhET's lifelike width (16 px), unit length along x (scaled), round ends. */
export function buildWire( st, geo ) {
  const g = new Group();
  const body = st.mesh( geo.wire, st.mat.copper, g, 0, 0, SIZE.wireR );
  const ends = [ st.mesh( geo.cap, st.mat.copper, g, 0, 0, SIZE.wireR ), st.mesh( geo.cap, st.mat.copper, g, 0, 0, SIZE.wireR ) ];
  return { group: g, height: 2 * SIZE.wireR, setLength( len ) { body.scale.x = Math.max( 0.01, len ); ends[ 0 ].position.x = -len / 2; ends[ 1 ].position.x = len / 2; } };
}
export function wireGeometry( st ) {
  const wire = new CylinderGeometry( SIZE.wireR, SIZE.wireR, 1, 20, 1, true ); wire.rotateZ( -Math.PI / 2 );
  return { wire: st.own( wire ), cap: st.own( new SphereGeometry( SIZE.wireR, 20, 12 ) ) };
}
export { X, Y, Shape, ExtrudeGeometry, BoxGeometry };
