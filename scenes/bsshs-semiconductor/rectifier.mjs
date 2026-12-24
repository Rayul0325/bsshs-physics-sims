// 「정류 회로」 screen: the rectifier built on a phenolic circuit board (copper traces, axial diodes with a cathode band, an upright
// electrolytic capacitor, an axial load resistor, a round AC source module, a wire link where the bridge's return crosses a trace),
// and a bench oscilloscope around the sim's own scope screen. World units are the view units of the followed 2D nodes (y up in the
// stages). Read-only: the model through kit.read; the drifting electrons and the conducting diodes are the 2D drawing's own
// (FlowBranch dots, diode fill), so the 3D shows exactly the sim's picture. Physics drawn: the oscilloscope traces (derive.mjs, tested).
import {
  Group, Mesh, Object3D, Vector2, Vector3, BoxGeometry, SphereGeometry, CylinderGeometry, LatheGeometry, PlaneGeometry, TorusGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { scopeTraces } from './derive.mjs';
import { L, paintColor, canvasTexture, css } from './common.mjs';

// RectifierCircuitNode.ts geometry (view units)
const SRC = { x: 50, y: 120, r: 26 };
const TOP = 40, BOT = 200, CAP_X = 360, RES_X = 460;
const T = [ 200, 50 ], B = [ 200, 190 ], LFT = [ 140, 120 ], RGT = [ 260, 120 ];
const ZB = -7;                       // board top (the board is 5 thick below it)
const TRACE_W = 4, TRACE_T = 0.7, PAD_R = 3.2;
const E_R = 2.4, ZE = ZB + TRACE_T + E_R; // electrons lie on the copper
const DIODE = { half: 12, r: 5.5, pad: 17 };
const DIODE_Z = ZB + DIODE.r + 0.6;
const RES = { y0: 84, y1: 162, body: 22, r: 6.7 };
const RES_Z = ZB + RES.r + 0.6;
const CAP = { r: 8.5, h: 25 };
const SRC_PADS = [ SRC.y - SRC.r + 4, SRC.y + SRC.r - 4 ];
const JUMP = { x: 100, y0: 183, y1: 197, h: 9, r: 1 };
const SCREEN = { w: 520, h: 208 };
const STEPS = [ 0.1, 0.2, 0.5, 1, 2, 5, 10 ]; // OscilloscopeNode volts per division choices
const ORBIT_WIDE = { x: -90, y: 10 };  // 「돌려 보기」 turn centre on a wide display (world px): low enough that the tilted scope's bottom edge stays above
                                       // the play controls and their 「느린 화면」 caption (y 70 put the scope's lower left corner over that dark text)
const ORBIT_TALL = { x: 0, y: 26 };    // and on a tall (phone) display: scope above the play row, the diode below the kit notice (18 hid the diode, 30 met the pause button)

const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ] ];
const lerp = ( a, b, u ) => [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * u, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * u ];
const len = v => Math.hypot( v[ 0 ], v[ 1 ] );

export function createRectifier( kit, look ) {
  const { col, mat, own, mesh, frame, roundedTube, phys, basic } = look;
  const white = col.surface;
  const cElectron = paintColor( kit.node( 'flowDot' ).fill, col.electron );
  const m = {
    electron: phys( cElectron, { roughness: 0.25, clearcoat: 1, emissive: cElectron, emissiveIntensity: 0.25 } ),
    diodeOn: phys( col.rubber, { roughness: 0.35, clearcoat: 0.6, emissive: col.energy, emissiveIntensity: 0.9 } ),
    sleeve: phys( col.rubber.clone().lerp( cElectron, 0.12 ), { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
    stripe: phys( col.plastic, { roughness: 0.4, clearcoat: 0.5 } ),
    scopeBody: phys( col.plastic.clone().lerp( col.text, 0.12 ), { roughness: 0.55, clearcoat: 0.2 } ),
    bezel: phys( col.rubber, { roughness: 0.5, clearcoat: 0.3 } ),
    knob: phys( col.rubber.clone().multiplyScalar( 0.8 ), { roughness: 0.45, clearcoat: 0.4 } ),
    sourceFace: null
  };

  // ---- board -------------------------------------------------------------------------------------------------------------
  const cf = frame( 'circuit' ), S = cf.stage;
  const board = mesh( new RoundedBoxGeometry( 584, 232, 5, 3, 2 ), mat.board, S, L( 294, 111, ZB - 2.5 ) ); board.castShadow = false; board.name = 'board';
  const traceGroup = name => { const g = new Group(); g.name = name; S.add( g ); return g; };
  const halfG = traceGroup( 'halfWave' ), bridgeG = traceGroup( 'bridge' ), capG = traceGroup( 'capacitor' ), loadG = traceGroup( 'load' );
  const boxGeo = own( new BoxGeometry( 1, 1, 1 ) ), padGeo = own( new CylinderGeometry( 1, 1, 1, 24 ) ); padGeo.rotateX( Math.PI / 2 );
  /** Copper trace along a polyline (layout points), with round joints. */
  const trace = ( g, pts ) => {
    for ( let i = 0; i + 1 < pts.length; i++ ) {
      const a = pts[ i ], b = pts[ i + 1 ], d = sub( b, a ), l = len( d );
      const s = new Mesh( boxGeo, mat.copper ); s.receiveShadow = true;
      s.scale.set( l, TRACE_W, TRACE_T ); s.position.set( ( a[ 0 ] + b[ 0 ] ) / 2, -( a[ 1 ] + b[ 1 ] ) / 2, ZB + TRACE_T / 2 );
      s.rotation.z = Math.atan2( -d[ 1 ], d[ 0 ] ); g.add( s );
    }
    for ( const p of pts ) { joint( g, p, TRACE_W / 2 ); }
  };
  const joint = ( g, p, r, t = TRACE_T ) => { const j = new Mesh( padGeo, mat.copper ); j.receiveShadow = true; j.scale.set( r, r, t ); j.position.set( p[ 0 ], -p[ 1 ], ZB + t / 2 ); g.add( j ); };
  const pad = ( g, p ) => { const j = new Mesh( padGeo, mat.tin ); j.receiveShadow = true; j.scale.set( PAD_R, PAD_R, TRACE_T + 0.25 ); j.position.set( p[ 0 ], -p[ 1 ], ZB + ( TRACE_T + 0.25 ) / 2 ); g.add( j ); };

  // ---- parts ---------------------------------------------------------------------------------------------------------------
  /** Axial diode from anode a to cathode b (layout points, as the 2D DiodeSymbol): epoxy body, silver cathode band, bent leads to pads. */
  const footprints = [];   // capsules where a part sits on the board: electrons there are inside the part
  function diode( g, a, b ) {
    const c = lerp( a, b, 0.5 ), d = sub( b, a ), u = [ d[ 0 ] / len( d ), d[ 1 ] / len( d ) ];
    const root = new Group(); root.position.set( c[ 0 ], -c[ 1 ], DIODE_Z ); root.rotation.z = Math.atan2( -d[ 1 ], d[ 0 ] ); g.add( root );
    const bodyGeo = new LatheGeometry( [ [ 0, -DIODE.half ], [ 3.8, -DIODE.half ], [ DIODE.r, -DIODE.half + 2 ], [ DIODE.r, DIODE.half - 2 ], [ 3.8, DIODE.half ], [ 0, DIODE.half ] ].map( ( [ r, h ] ) => new Vector2( r, h ) ), 32 );
    bodyGeo.rotateZ( -Math.PI / 2 );
    const body = mesh( bodyGeo, mat.epoxy, root );
    const band = new CylinderGeometry( DIODE.r + 0.06, DIODE.r + 0.06, 3, 32, 1, true ); band.rotateZ( Math.PI / 2 );
    mesh( band, mat.tin, root, new Vector3( DIODE.half - 5, 0, 0 ) );
    for ( const s of [ -1, 1 ] ) {
      root.add( roundedTube( [ new Vector3( s * ( DIODE.half - 1 ), 0, 0 ), new Vector3( s * ( DIODE.pad - 1.5 ), 0, 0 ), new Vector3( s * DIODE.pad, 0, ZB - DIODE_Z + TRACE_T + 0.2 ) ], 2.2, 0.75, mat.tin, 8 ) );
      pad( g, [ c[ 0 ] + s * u[ 0 ] * DIODE.pad, c[ 1 ] + s * u[ 1 ] * DIODE.pad ] );
    }
    footprints.push( { a: [ c[ 0 ] - u[ 0 ] * DIODE.pad, c[ 1 ] - u[ 1 ] * DIODE.pad ], b: [ c[ 0 ] + u[ 0 ] * DIODE.pad, c[ 1 ] + u[ 1 ] * DIODE.pad ], r: DIODE.r + 1.5, g } );
    return { root, body, ends: [ [ c[ 0 ] - u[ 0 ] * DIODE.pad, c[ 1 ] - u[ 1 ] * DIODE.pad ], [ c[ 0 ] + u[ 0 ] * DIODE.pad, c[ 1 ] + u[ 1 ] * DIODE.pad ] ] };
  }

  // half-wave: source -> diode -> load, return along the bottom
  const halfDiode = diode( halfG, [ 160, TOP ], [ 196, TOP ] );
  trace( halfG, [ [ SRC.x, SRC_PADS[ 0 ] ], [ SRC.x, TOP ], halfDiode.ends[ 0 ] ] );
  trace( halfG, [ halfDiode.ends[ 1 ], [ CAP_X, TOP ] ] );
  trace( halfG, [ [ CAP_X, BOT ], [ SRC.x, BOT ], [ SRC.x, SRC_PADS[ 1 ] ] ] );
  kit.register( 'halfWave', halfG, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'halfDiode', halfDiode.root, { anchor: [ 0, 0, -DIODE_Z ] } );

  // bridge: four diodes on the diamond T-R, B-R (to +), L-T, L-B (from -); the return from - jumps the B trace with a wire link
  const bd = [ diode( bridgeG, ...[ T, RGT ].map( ( p, i, arr ) => lerp( arr[ 0 ], arr[ 1 ], i ? 0.7 : 0.3 ) ) ),
    diode( bridgeG, ...[ B, RGT ].map( ( p, i, arr ) => lerp( arr[ 0 ], arr[ 1 ], i ? 0.7 : 0.3 ) ) ),
    diode( bridgeG, ...[ LFT, T ].map( ( p, i, arr ) => lerp( arr[ 0 ], arr[ 1 ], i ? 0.7 : 0.3 ) ) ),
    diode( bridgeG, ...[ LFT, B ].map( ( p, i, arr ) => lerp( arr[ 0 ], arr[ 1 ], i ? 0.7 : 0.3 ) ) ) ];
  trace( bridgeG, [ [ SRC.x, SRC_PADS[ 0 ] ], [ SRC.x, T[ 1 ] ], T ] );
  trace( bridgeG, [ [ SRC.x, SRC_PADS[ 1 ] ], [ SRC.x, B[ 1 ] ], B ] );
  trace( bridgeG, [ T, bd[ 0 ].ends[ 0 ] ] ); trace( bridgeG, [ bd[ 0 ].ends[ 1 ], RGT ] );
  trace( bridgeG, [ B, bd[ 1 ].ends[ 0 ] ] ); trace( bridgeG, [ bd[ 1 ].ends[ 1 ], RGT ] );
  trace( bridgeG, [ LFT, bd[ 2 ].ends[ 0 ] ] ); trace( bridgeG, [ bd[ 2 ].ends[ 1 ], T ] );
  trace( bridgeG, [ LFT, bd[ 3 ].ends[ 0 ] ] ); trace( bridgeG, [ bd[ 3 ].ends[ 1 ], B ] );
  trace( bridgeG, [ RGT, [ 300, RGT[ 1 ] ], [ 300, TOP ], [ CAP_X, TOP ] ] );
  trace( bridgeG, [ LFT, [ JUMP.x, LFT[ 1 ] ], [ JUMP.x, JUMP.y0 ] ] );
  trace( bridgeG, [ [ JUMP.x, JUMP.y1 ], [ JUMP.x, BOT ], [ CAP_X, BOT ] ] );
  for ( const p of [ [ JUMP.x, JUMP.y0 ], [ JUMP.x, JUMP.y1 ] ] ) { pad( bridgeG, p ); }
  const jumpZ = y => ZB + TRACE_T + JUMP.r + ( JUMP.h - TRACE_T - JUMP.r ) * Math.sqrt( Math.max( 0, 1 - ( ( y - ( JUMP.y0 + JUMP.y1 ) / 2 ) / ( ( JUMP.y1 - JUMP.y0 ) / 2 ) ) ** 2 ) );
  {
    const pts = [];
    for ( let i = 0; i <= 16; i++ ) { const y = JUMP.y0 + ( JUMP.y1 - JUMP.y0 ) * i / 16; pts.push( L( JUMP.x, y, jumpZ( y ) ) ); }
    pts[ 0 ].z = pts[ 16 ].z = ZB + TRACE_T;
    bridgeG.add( roundedTube( pts, 1, JUMP.r, mat.tin, 8 ) );
  }
  const bridgeDiodes = new Group(); bridgeDiodes.name = 'bridgeDiodes'; bridgeG.add( bridgeDiodes ); bridgeDiodes.position.set( 200, -120, 0 );
  kit.register( 'bridge', bridgeG, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'bridgeDiodes', bridgeDiodes, { anchor: [ 0, 0, 0 ] } );

  // load: rails to the resistor, the axial resistor standing in for R (bands of 1 kΩ, the default R)
  trace( loadG, [ [ CAP_X, TOP ], [ RES_X, TOP ], [ RES_X, RES.y0 ] ] );
  trace( loadG, [ [ RES_X, RES.y1 ], [ RES_X, BOT ], [ CAP_X, BOT ] ] );
  for ( const y of [ RES.y0, RES.y1 ] ) { pad( loadG, [ RES_X, y ] ); }
  const resistor = new Group(); resistor.name = 'resistor'; resistor.position.set( RES_X, -( RES.y0 + RES.y1 ) / 2, RES_Z ); loadG.add( resistor );
  {
    const b = RES.body;
    const prof = [ [ 0, -b ], [ 3.6, -b ], [ 5.9, -b + 1.4 ], [ RES.r, -b + 4.5 ], [ 6.4, -b + 8.5 ], [ 5.6, -b + 11 ], [ 5.6, b - 11 ], [ 6.4, b - 8.5 ], [ RES.r, b - 4.5 ], [ 5.9, b - 1.4 ], [ 3.6, b ], [ 0, b ] ];
    mesh( new LatheGeometry( prof.map( ( [ r, a ] ) => new Vector2( r, a ) ), 40 ), mat.ceramic, resistor );
    const band = ( y, material, r = 5.75 ) => mesh( new CylinderGeometry( r, r, 2.3, 40, 1, true ), material, resistor, new Vector3( 0, y, 0 ) );
    band( b - 4.5, mat.paintCopper, RES.r + 0.12 ); band( 7, mat.paintBlack ); band( 2.5, mat.paintRed ); band( -7.5, mat.gold );
    const half = ( RES.y1 - RES.y0 ) / 2;
    for ( const s of [ -1, 1 ] ) {
      resistor.add( roundedTube( [ new Vector3( 0, s * ( b - 1 ), 0 ), new Vector3( 0, s * ( half - 1.5 ), 0 ), new Vector3( 0, s * half, ZB - RES_Z + TRACE_T + 0.2 ) ], 2.2, 0.75, mat.tin, 8 ) );
    }
  }
  footprints.push( { a: [ RES_X, RES.y0 ], b: [ RES_X, RES.y1 ], r: RES.r + 1.5 } );
  kit.register( 'resistor', resistor, { anchor: [ 0, 0, -RES_Z ] } );

  // capacitor: upright radial electrolytic over its two pads, minus stripe toward the bottom (−) rail
  trace( capG, [ [ CAP_X, TOP ], [ CAP_X, SRC.y - CAP.r + 1 ] ] );
  trace( capG, [ [ CAP_X, SRC.y + CAP.r - 1 ], [ CAP_X, BOT ] ] );
  for ( const y of [ TOP, BOT ] ) { joint( capG, [ CAP_X, y ], 4, TRACE_T + 0.3 ); }
  const capacitor = new Group(); capacitor.name = 'capacitor'; capacitor.position.set( CAP_X, -SRC.y, ZB ); capG.add( capacitor );
  {
    const can = new CylinderGeometry( CAP.r, CAP.r, CAP.h - 1.2, 40 ); can.rotateX( Math.PI / 2 );
    mesh( can, m.sleeve, capacitor, new Vector3( 0, 0, ( CAP.h - 1.2 ) / 2 + 0.6 ) );
    const stripe = new CylinderGeometry( CAP.r + 0.06, CAP.r + 0.06, CAP.h - 3, 40, 1, true, Math.PI - 0.5, 1.0 ); stripe.rotateX( Math.PI / 2 );
    mesh( stripe, m.stripe, capacitor, new Vector3( 0, 0, CAP.h / 2 ) );
    const lid = new CylinderGeometry( CAP.r - 0.8, CAP.r - 0.4, 1.2, 40 ); lid.rotateX( Math.PI / 2 );
    mesh( lid, mat.aluminium, capacitor, new Vector3( 0, 0, CAP.h - 0.6 ) );
    for ( const r of [ 0, Math.PI / 2 ] ) { const v = mesh( new BoxGeometry( 2 * CAP.r - 4, 0.9, 0.5 ), mat.epoxy, capacitor, new Vector3( 0, 0, CAP.h + 0.25 ) ); v.rotation.z = r; }
    const foot = new CylinderGeometry( CAP.r - 0.5, CAP.r - 0.5, 0.6, 40 ); foot.rotateX( Math.PI / 2 );
    mesh( foot, mat.epoxy, capacitor, new Vector3( 0, 0, 0.3 ) );
  }
  footprints.push( { a: [ CAP_X, SRC.y ], b: [ CAP_X, SRC.y ], r: CAP.r + 0.8, g: capG } );
  kit.register( 'capacitor', capacitor, { anchor: [ 0, 0, -ZB ] } );
  kit.register( 'capacitorShown', capG, { anchor: [ 0, 0, 0 ] } );

  // AC source module: a round case with the sine symbol on its face
  const source = new Group(); source.name = 'source'; source.position.set( SRC.x, -SRC.y, ZB ); S.add( source );
  {
    const faceTex = canvasTexture( 256, 256, ( g, w, h ) => {
      g.fillStyle = css( white ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = css( col.text ); g.lineWidth = 2 * w / 52; g.lineJoin = 'round'; g.beginPath();
      for ( let i = 0; i <= 56; i++ ) { const x = -14 + i / 2, y = -8 * Math.sin( Math.PI * ( i / 2 ) / 14 ); const px = w / 2 + x * w / 52, py = h / 2 + y * h / 52; if ( i ) { g.lineTo( px, py ); } else { g.moveTo( px, py ); } }
      g.stroke();
    } );
    own( faceTex.texture );
    const H = 14;
    const body = new CylinderGeometry( SRC.r, SRC.r + 0.5, H, 56 ); body.rotateX( Math.PI / 2 );
    mesh( body, m.scopeBody, source, new Vector3( 0, 0, H / 2 ) );
    const face = new Mesh( own( new CylinderGeometry( SRC.r - 2.5, SRC.r - 2.5, 0.4, 56 ) ), phys( white, { map: faceTex.texture, roughness: 0.35, clearcoat: 0.6 } ) );
    face.geometry.rotateX( Math.PI / 2 ); face.rotation.z = 0; face.position.set( 0, 0, H + 0.2 ); source.add( face );
    const ring = mesh( new TorusGeometry( SRC.r - 1.3, 1.3, 12, 56 ), mat.chrome, source, new Vector3( 0, 0, H ) );
    ring.castShadow = false;
  }
  footprints.push( { a: [ SRC.x, SRC.y ], b: [ SRC.x, SRC.y ], r: SRC.r + 1 } );
  kit.register( 'source', source, { anchor: [ 0, 0, -ZB ] } );

  // drifting electrons: the 2D FlowBranch dots, on the copper (hidden where they are inside a part), lifted over the wire link
  const flow = new Group(); flow.name = 'flowElectrons'; S.add( flow );
  const dots = kit.instances( own( new SphereGeometry( E_R, 12, 9 ) ), m.electron, 220 ); dots.castShadow = true; flow.add( dots );
  kit.register( 'flowElectrons', flow, { anchor: [ 0, 0, 0 ] } );
  const inside = ( x, y, foot ) => {
    for ( const f of foot ) {
      const ab = sub( f.b, f.a ), ap = [ x - f.a[ 0 ], y - f.a[ 1 ] ], l2 = ab[ 0 ] * ab[ 0 ] + ab[ 1 ] * ab[ 1 ];
      const u = l2 > 0 ? Math.max( 0, Math.min( 1, ( ap[ 0 ] * ab[ 0 ] + ap[ 1 ] * ab[ 1 ] ) / l2 ) ) : 0;
      if ( Math.hypot( x - f.a[ 0 ] - ab[ 0 ] * u, y - f.a[ 1 ] - ab[ 1 ] * u ) < f.r + E_R ) { return true; }
    }
    return false;
  };

  // ---- oscilloscope around the sim's screen (OscilloscopeNode's scope node coordinates: screen 0..520 x 0..208) ---------------
  const sf = frame( 'scopeNode' ), O = sf.stage;
  const scope = new Group(); scope.name = 'scope'; O.add( scope );
  {
    const x0 = -14, x1 = SCREEN.w + 44, y0 = -5, y1 = SCREEN.h + 9, depth = 30;
    mesh( new RoundedBoxGeometry( x1 - x0, y1 - y0, depth, 4, 4 ), m.scopeBody, scope, L( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, -2 - depth / 2 ) );
    const bz = 3.2, bw = 5;
    mesh( new BoxGeometry( SCREEN.w + 2 * bw, bw, bz ), m.bezel, scope, L( SCREEN.w / 2, -bw / 2, -2 + bz / 2 ) );
    mesh( new BoxGeometry( SCREEN.w + 2 * bw, bw, bz ), m.bezel, scope, L( SCREEN.w / 2, SCREEN.h + bw / 2, -2 + bz / 2 ) );
    mesh( new BoxGeometry( bw, SCREEN.h, bz ), m.bezel, scope, L( -bw / 2, SCREEN.h / 2, -2 + bz / 2 ) );
    mesh( new BoxGeometry( bw, SCREEN.h, bz ), m.bezel, scope, L( SCREEN.w + bw / 2, SCREEN.h / 2, -2 + bz / 2 ) );
    for ( const [ i, y ] of [ 40, 104, 168 ].entries() ) {
      const k = new Group(); k.position.copy( L( SCREEN.w + 26, y, -2 ) ); scope.add( k );
      const grip = new CylinderGeometry( 10, 11, 7, 36 ); grip.rotateX( Math.PI / 2 ); mesh( grip, m.knob, k, new Vector3( 0, 0, 3.5 ) );
      const cap = new CylinderGeometry( 6.5, 6.5, 1.2, 36 ); cap.rotateX( Math.PI / 2 ); mesh( cap, mat.aluminium, k, new Vector3( 0, 0, 7.6 ) );
      const mark = mesh( new BoxGeometry( 1.4, 5, 0.6 ), mat.epoxy, k, new Vector3( 0, 3.2, 8.4 ) ); k.rotation.z = -0.6 + 0.7 * i; mark.castShadow = false;
    }
  }
  const screenTex = canvasTexture( 1040, 416, () => {} ); own( screenTex.texture );
  const screenMesh = new Mesh( own( new PlaneGeometry( SCREEN.w, SCREEN.h ) ), basic( { map: screenTex.texture, toneMapped: false } ) );
  screenMesh.position.copy( L( SCREEN.w / 2, SCREEN.h / 2, -1.2 ) ); scope.add( screenMesh );
  const sweepGeo = own( new CylinderGeometry( 4.2, 4.2, 0.5, 20 ) ); sweepGeo.rotateX( Math.PI / 2 );
  const plot = kit.node( 'plotLayer' ).children; // grid, zero line, input trace, output trace, input dot, output dot, cursor
  const cIn = paintColor( plot[ 2 ].stroke, col.light ), cOut = paintColor( plot[ 3 ].stroke, col.electron );
  const sweepIn = new Mesh( sweepGeo, basic( { color: cIn, toneMapped: false } ) ), sweepOut = new Mesh( sweepGeo, basic( { color: cOut, toneMapped: false } ) );
  scope.add( sweepIn, sweepOut );
  const scopeTrace = new Object3D(); scopeTrace.position.copy( L( SCREEN.w / 2, SCREEN.h / 2, 0 ) ); scope.add( scopeTrace );
  let scopePeak = 0;
  kit.register( 'scope', scope, { anchor: [ SCREEN.w / 2, -SCREEN.h / 2, 0 ] } );
  kit.register( 'scopeTrace', scopeTrace, { anchor: [ 0, 0, 0 ], value: () => scopePeak } );

  let traceKey = '', vOut = null, vpd = 5, windowMs = 50;
  function redrawScreen( k ) {
    vOut = k.read( 'vOut' );
    const amplitude = k.read( 'amplitude' ) || 0, frequency = k.read( 'frequency' ) || 60;
    windowMs = k.read( 'windowMs' ) || 1000 * 3 / frequency;
    vpd = STEPS.find( s => s * 4 >= Math.max( amplitude, 0.2 ) * 1.05 ) ?? STEPS[ STEPS.length - 1 ];
    const tr = vOut && vOut.length > 2 ? scopeTraces( { vOut, amplitude, frequency, windowMs, points: 600 } ) : null;
    scopePeak = tr ? tr.peakOut : 0;
    const screenNode = kit.node( 'scopeRect' );
    screenTex.redraw( ( g, w, h ) => {
      const sx = w / SCREEN.w, sy = h / SCREEN.h;
      g.fillStyle = css( paintColor( screenNode.fill, col.text ) ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = css( paintColor( plot[ 0 ].stroke, col.text ) ); g.lineWidth = sx;
      g.beginPath();
      for ( let i = 1; i < 10; i++ ) { g.moveTo( i * w / 10, 0 ); g.lineTo( i * w / 10, h ); }
      for ( let j = 1; j < 8; j++ ) { g.moveTo( 0, j * h / 8 ); g.lineTo( w, j * h / 8 ); }
      g.stroke();
      g.strokeStyle = css( paintColor( plot[ 1 ].stroke, col.line ) ); g.lineWidth = 1.5 * sx; g.beginPath(); g.moveTo( 0, h / 2 ); g.lineTo( w, h / 2 ); g.stroke();
      if ( !tr ) { return; }
      const yOf = v => ( SCREEN.h / 2 - v / vpd * SCREEN.h / 8 ) * sy;
      for ( const [ arr, c, lw ] of [ [ tr.vin, cIn, 2 ], [ tr.vout, cOut, 2.5 ] ] ) {
        g.strokeStyle = css( c ); g.lineWidth = lw * sx; g.lineJoin = 'round'; g.beginPath();
        for ( let i = 0; i < arr.length; i++ ) { const x = i / ( arr.length - 1 ) * w, y = yOf( arr[ i ] ); if ( i ) { g.lineTo( x, y ); } else { g.moveTo( x, y ); } }
        g.stroke();
      }
    } );
  }

  // ---- per frame ---------------------------------------------------------------------------------------------------------
  const layers = { half: kit.node( 'halfLayer' ), bridge: kit.node( 'bridgeLayer' ), cap: kit.node( 'capLayer' ) };
  const branchNodes = { half: [ 'halfFlowA', 'halfFlowB' ], bridge: [ 'bridgeFlow0', 'bridgeFlow1', 'bridgeFlow2', 'bridgeFlow3', 'bridgeFlow4', 'bridgeFlow5', 'bridgeFlow6', 'bridgeFlow7' ], cap: [ 'capFlowA', 'capFlowB' ], load: [ 'loadFlow' ] };
  const diode2d = { half: kit.node( 'halfDiode' ), bridge: [ 'bridgeDiodeTR', 'bridgeDiodeBR', 'bridgeDiodeLT', 'bridgeDiodeLB' ].map( id => kit.node( id ) ) };
  const conducting = n => n.children[ 1 ].fill !== n.children[ 0 ].stroke; // the triangle leaves the idle (mask) colour while it conducts
  return {
    update( k ) {
      // 「돌려 보기」 turn centre of this screen (truth.orbitView.portrait is tuned for the junction screen)
      const tall = k.view.H > k.view.W * 1.15;
      k.setOrbitTarget( tall ? ORBIT_TALL.x : ORBIT_WIDE.x, tall ? ORBIT_TALL.y : ORBIT_WIDE.y );
      const circuit = k.read( 'circuit' ), hasC = !!k.read( 'capConnected' );
      halfG.visible = circuit === 'halfWave'; bridgeG.visible = circuit === 'bridge'; capG.visible = hasC;
      // diodes glow while the 2D symbol shows them conducting (in the 2D's own conducting colour)
      const pairs = halfG.visible ? [ [ halfDiode, diode2d.half ] ] : bd.map( ( d, i ) => [ d, diode2d.bridge[ i ] ] );
      for ( const [ d, n2 ] of pairs ) {
        const on = conducting( n2 );
        if ( on ) { m.diodeOn.emissive.copy( paintColor( n2.children[ 1 ].fill, col.energy ) ); }
        d.body.material = on ? m.diodeOn : mat.epoxy;
      }

      // electrons
      const active = [ ...( halfG.visible ? branchNodes.half : branchNodes.bridge ), ...( hasC ? branchNodes.cap : [] ), ...branchNodes.load ];
      const foot = footprints.filter( f => !f.g || f.g.visible );
      let n = 0;
      for ( const id of active ) {
        for ( const d of kit.node( id ).children ) {
          if ( !d.visible || n >= 220 ) { continue; }
          const x = d.translation.x, y = d.translation.y;
          if ( inside( x, y, foot ) ) { continue; }
          const onLink = bridgeG.visible && Math.abs( x - JUMP.x ) < 0.5 && y > JUMP.y0 && y < JUMP.y1;
          kit.setInstance( dots, n++, x, -y, onLink ? jumpZ( y ) : ZE );
        }
      }
      dots.count = n; dots.instanceMatrix.needsUpdate = true;

      // oscilloscope screen: traces from the model's period table, redrawn when the circuit changes; sweep dots at the model time
      const key = [ circuit, k.read( 'diodeModel' ), k.read( 'amplitude' ), k.read( 'frequency' ), k.read( 'resistance' ), hasC, k.read( 'capacitance' ) ].join( '|' );
      if ( key !== traceKey ) { traceKey = key; redrawScreen( k ); }
      const t = k.read( 'time' ) || 0, amplitude = k.read( 'amplitude' ) || 0, frequency = k.read( 'frequency' ) || 60;
      const ms = ( t * 1000 ) % windowMs, x = ms / windowMs * SCREEN.w;
      const at = vOut && vOut.length > 2 ? scopeTraces( { vOut, amplitude, frequency, windowMs: t * 1000 || 1e-9, points: 1 } ) : null;
      const yOf = v => SCREEN.h / 2 - v / vpd * SCREEN.h / 8;
      const clampY = y => Math.max( 4, Math.min( SCREEN.h - 4, y ) );
      sweepIn.position.copy( L( x, clampY( yOf( amplitude * Math.sin( 2 * Math.PI * frequency * t ) ) ), -0.7 ) );
      sweepOut.position.copy( L( x, clampY( yOf( at ? at.vout[ 1 ] : 0 ) ), -0.6 ) );
      sweepIn.visible = sweepOut.visible = x > 4 && x < SCREEN.w - 4;
    },
    dispose() {}
  };
}
