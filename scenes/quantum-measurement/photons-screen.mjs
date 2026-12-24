// Photons screen (screen index 1): an optics bench seen from above, one per scene of the sim (single photon, many photons).
// Every device stands where PhET's 2D node is (the frame follows PhotonTestingArea; positions come from the model: laser,
// splitter, mirror and detector positions, aperture sizes, beam width). The photons are the model's own photon list copied out
// every frame with kit.read (one read path per list slot): each possible motion state with probability > 0 is drawn at its
// position with its probability as fill opacity, as PhotonSprites does. The counts on the detectors are the 2D readouts'
// strings (the model's detection count or rate). The polarization indicators stay the PhET 2D nodes.
import { Group, Mesh, CircleGeometry, PlaneGeometry, BoxGeometry, MeshPhysicalMaterial, MeshBasicMaterial, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { frame, leaning, shadowed, labelDecal } from './common.mjs';
import { nodeShown } from './bloch3d.mjs';
import { hiddenArea, growPlacement, MIN_EM_PX } from './label-place.mjs';
import { createCallouts } from './callout-draw.mjs';
import {
  MVT, PHOTON_R, BEAM_Z, TABLE_Z, LASER, DETECTOR, PBS_SIZE, MIRROR_OFFSET, holePlate, ACROSS_X, ACROSS_Y, tube, zCylinder, post,
  breadboard, splitterMaterials, mirrorMaterial, buildPhotons
} from './photon3d.mjs';

export const SLOTS = Object.freeze( { s: 60, m: 300 } ); // photon list slots read per scene (truth.json readPaths sPh0.., mPh0..)
const BLINK = 0.2;                                          // PhotonCountDisplay: the indicator stays lit 200 ms after a count
// The board area a device hides while turning: its top (z 0) is 80 above the board (TABLE_Z), seen from the start view of 「돌려 보기」
// (truth.json orbitView yaw -0.4, pitch 0.25: the camera looks from the left and from above), so the top lands on the board
// 80·(−dx/dz, −dy/dz) away from the camera = (+33.8, −22.1) stage units (used x 1.5, below).
const ORBIT_START = { yaw: -0.4, pitch: 0.25 };
const SHADOW = ( () => {
  const dx = Math.sin( ORBIT_START.yaw ) * Math.cos( ORBIT_START.pitch ), dy = Math.sin( ORBIT_START.pitch ), dz = Math.cos( ORBIT_START.yaw ) * Math.cos( ORBIT_START.pitch );
  // x 1.5: the camera has perspective, so a device away from the middle hides a longer stretch of board than the parallel estimate
  return { x: -1.5 * ( 0 - TABLE_Z ) * dx / dz, y: -1.5 * ( 0 - TABLE_Z ) * dy / dz };
} )();
const LABEL_H = 21, LABEL_PAD = { x: 8, y: 3 }; // caption decal height; the plain plate under it reaches this far past the decal

/** Plain text of a scenery Text/RichText (markup and line breaks folded into one line). */
const plain = n => { const s = n && n.string; return typeof s === 'string' ? s.replace( /<br\s*\/?>/gi, ' ' ).replace( /<[^>]+>/g, '' ).replace( /\s+/g, ' ' ).trim() : ''; };

/**
 * One bench. @param {any} kit @param {any} ctx @param {{ P: 's'|'m', K: string, single: boolean }} o
 */
function buildBench( kit, ctx, o ) {
  const { col, mats, own, T } = ctx;
  const { P, K, single } = o;
  const rd = n => kit.read( `${P}${n}` );
  const lay = frame( kit, `${P}Area` );
  lay.root.name = `bench${K}`;
  kit.register( lay.root.name, lay.root, { anchor: [ 0, 0, 0 ] } );
  const lean = leaning( lay.stage );
  const G = lean.group;
  const at = v => ( { x: v.x * MVT, y: v.y * MVT } );
  const L = at( rd( 'LaserPos' ) ), B = at( rd( 'PbsPos' ) ), M = at( rd( 'MirrorPos' ) ), V = at( rd( 'VPos' ) ), H = at( rd( 'HPos' ) );
  const apD = rd( 'ApD' ) * MVT, apH = rd( 'ApH' ) * MVT, beamW = rd( 'BeamW' ) * MVT;
  const bore = beamW / 2 + PHOTON_R + 1.2; // the spread of the beam (Laser.emittedBeamWidth) plus a photon radius fits every bore
  const add = ( parent, geo, m, x = 0, y = 0, z = 0, cast = true ) => { const mesh = shadowed( new Mesh( own( geo ), m ), cast, true ); mesh.position.set( x, y, z ); parent.add( mesh ); return mesh; };

  // ---- breadboard under the whole bench ----
  const x0 = L.x - LASER.body.w - 22, x1 = H.x + DETECTOR.w / 2 + 26;
  const y1 = V.y + apH + DETECTOR.h + 34, y0 = H.y - apH - DETECTOR.h - 44;
  breadboard( G, ctx, { x0, x1, y0, y1 } );

  // ---- laser: housing, front plate with the bore, nozzle tube; the model emits at L (the nozzle's back end) ----
  const laser = new Group(); laser.name = `laser${K}`; G.add( laser );
  const bodyX0 = L.x - LASER.body.w, bodyCx = L.x - LASER.body.w / 2, plateT = 6, HT = 50;
  laser.position.set( bodyCx, L.y, 0 );
  {
    const g = new Group(); g.position.set( -bodyCx, 0, 0 ); laser.add( g ); // stage-x inside
    add( g, new RoundedBoxGeometry( LASER.body.w - plateT, LASER.body.h, HT, 4, 6 ), mats.brushed, bodyX0 + ( LASER.body.w - plateT ) / 2, 0, -HT / 2 );
    add( g, holePlate( -LASER.body.h / 2, LASER.body.h / 2, -HT, 0, plateT, [ { a: 0, b: BEAM_Z, r: bore } ], ACROSS_X, 4 ), mats.steel, L.x - plateT, 0, 0 );
    const emitter = add( g, new CircleGeometry( bore, 40 ), mats.black, L.x - plateT + 0.3, 0, BEAM_Z, false ); emitter.rotation.y = Math.PI / 2;
    const noz = add( g, tube( bore, LASER.nozzle.h / 2, LASER.nozzle.w ), mats.steel, L.x, 0, BEAM_Z ); noz.rotation.z = -Math.PI / 2;
    post( g, mats, own, bodyCx, 0, -HT );
  }
  kit.register( laser.name, laser, { anchor: [ 0, 0, 0 ] } );
  let button = null;
  if ( single ) { // the red push button of the 2D sim, as a real cap on the housing (seen while turning; the 2D button covers it in 고정)
    const red = own( new MeshPhysicalMaterial( { color: col.positive, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 } ) );
    button = new Group(); laser.add( button );
    add( button, zCylinder( 17, 0, 2.5, 40 ), mats.dark );
    add( button, zCylinder( 13.5, 2.5, 7, 40 ), red );
  }

  // ---- polarizing beam splitter cube on a platform; the coating is the model's polarizingSurfaceLine (the "/" diagonal) ----
  const pbs = new Group(); pbs.name = `pbs${K}`; pbs.position.set( B.x, B.y, 0 ); G.add( pbs );
  {
    const s = PBS_SIZE * MVT, sm = splitterMaterials( ctx );
    const cube = add( pbs, new BoxGeometry( s, s, s ), sm.cube, 0, 0, BEAM_Z, false ); cube.renderOrder = 6; cube.userData.noPick = true;
    const coat = add( pbs, new PlaneGeometry( s * Math.SQRT2, s ), sm.coating, 0, 0, BEAM_Z, false );
    coat.rotation.set( Math.PI / 2, 0, Math.PI / 4, 'ZYX' ); coat.renderOrder = 7; coat.userData.noPick = true; // stood up, then turned onto the "/" diagonal
    for ( const [ x, y ] of [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ] ] ) { // vertical edges of the cube, a faint glass line
      const e = add( pbs, new BoxGeometry( 1.2, 1.2, s ), sm.edge, x * ( s / 2 - 0.6 ), y * ( s / 2 - 0.6 ), BEAM_Z, false ); e.userData.noPick = true;
    }
    const zb = BEAM_Z - s / 2;
    add( pbs, new RoundedBoxGeometry( s, s, 5, 2, 1.5 ), mats.plastic, 0, 0, zb - 2.5 ); // light platform: the black 2D caption sits over it
    post( pbs, mats, own, 0, 0, zb - 5, true );
  }
  kit.register( pbs.name, pbs, { anchor: [ 0, 0, 0 ] } );

  // ---- mirror: silvered face one photon radius behind the model's line, a light painted mount with two adjusters behind it (the black
  //      2D caption 「거울」 is drawn over the mount, so the mount is light to keep it readable) ----
  const mirror = new Group(); mirror.name = `mirror${K}`; mirror.position.set( M.x, M.y, 0 ); G.add( mirror );
  {
    const s0 = at( rd( 'MirrorA' ) ), s1 = at( rd( 'MirrorB' ) );
    const len = Math.hypot( s1.x - s0.x, s1.y - s0.y ), ang = Math.atan2( s1.y - s0.y, s1.x - s0.x );
    const turn = new Group(); turn.rotation.z = ang; mirror.add( turn );
    // local +y of `turn` is the side the beam comes from (a photon moving +x meets the line from the lower left)
    const back = new Group(); back.rotation.z = Math.PI; turn.add( back ); // local +y of `back` = away from the beam
    const tH = 46;
    add( back, new BoxGeometry( len, 5, tH ), mirrorMaterial( ctx ), 0, MIRROR_OFFSET + 2.5, BEAM_Z );
    add( back, new RoundedBoxGeometry( len + 6, 9, tH + 6, 2, 2 ), mats.plastic, 0, MIRROR_OFFSET + 5 + 4.5, BEAM_Z );
    for ( const sx of [ -1, 1 ] ) {
      const knob = add( back, zCylinder( 4.5, -6, 6, 20 ), mats.steel, sx * ( len / 2 - 6 ), MIRROR_OFFSET + 14 + 6, BEAM_Z + 12 ); knob.rotation.x = Math.PI / 2;
    }
    post( back, mats, own, 0, MIRROR_OFFSET + 9.5, BEAM_Z - tH / 2 - 3, true );
  }
  kit.register( mirror.name, mirror, { anchor: [ 0, 0, 0 ] } );

  // ---- detectors: aperture tube from the detection line to the absorption line, front plate with a bore, body, photocathode ----
  const lcdMat = own( new MeshPhysicalMaterial( { color: col.text, roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 } ) );
  const ledOff = own( new MeshPhysicalMaterial( { color: col.line, roughness: 0.3, clearcoat: 1 } ) );
  const ledOn = own( new MeshBasicMaterial( { color: col.forceA, toneMapped: false } ) );
  const detectors = [ [ 'V', V, 1 ], [ 'H', H, -1 ] ].map( ( [ tag, pos, dir ] ) => {
    const root = new Group(); root.name = `${tag === 'V' ? 'vDetector' : 'hDetector'}${K}`; root.position.set( pos.x, pos.y, 0 ); G.add( root );
    const optics = new Group(); optics.rotation.z = dir > 0 ? 0 : Math.PI; root.add( optics ); // local +y = into the detector
    add( optics, tube( bore, apD / 2, apH ), mats.steel, 0, 0, BEAM_Z );
    const plateT2 = 6, HT2 = 50;
    add( optics, holePlate( -DETECTOR.w / 2, DETECTOR.w / 2, -HT2, 0, plateT2, [ { a: 0, b: BEAM_Z, r: bore } ], ACROSS_Y, 6 ), mats.plastic, 0, apH + plateT2, 0 );
    add( optics, new RoundedBoxGeometry( DETECTOR.w, DETECTOR.h - plateT2, HT2, 4, 7 ), mats.plastic, 0, apH + plateT2 + ( DETECTOR.h - plateT2 ) / 2, -HT2 / 2 );
    const cath = add( optics, new CircleGeometry( bore, 40 ), mats.black, 0, apH + plateT2 - 0.1, BEAM_Z, false ); cath.rotation.x = Math.PI / 2;
    post( optics, mats, own, 0, apH + DETECTOR.h / 2, -HT2 );
    kit.register( root.name, root, { anchor: [ 0, dir * ( apH + DETECTOR.h / 2 ), 0 ] } );
    // top face: LCD window and LED where the 2D readout puts its number display and indicator (stage axes, not turned)
    const face = new Group(); G.add( face );
    const lcd = add( face, new BoxGeometry( 1, 1, 1.2 ), lcdMat, 0, 0, 0.6, false );
    const led = add( face, zCylinder( 7.5, 0, 2.4, 28 ), ledOff, 0, 0, 0, false ); led.visible = single;
    const digits = labelDecal( T, col.surface, '', 20, own ); digits.mesh.position.z = 1.3; face.add( digits.mesh );
    return { tag, root, face, lcd, led, digits, lastCount: null, lit: 0 };
  } );

  // ---- labels on the board (seen while turning, when the 2D captions are put away): dark text on a plain light plate (the pegboard
  //      holes never cross it), at the 2D caption's place unless a device stands on it or hides it from the start view, then just
  //      beside that device (label-place.mjs, tested) ----
  const labelIds = [ 'LaserLabel', 'PbsLabel', 'MirrorLabel', 'VLabel', 'HLabel' ];
  const labels = labelIds.map( id => {
    const d = labelDecal( T, col.text, '', LABEL_H, own ); G.add( d.mesh );
    const plate = add( G, new BoxGeometry( 1, 1, 1 ), mats.plastic, 0, 0, TABLE_Z + 0.6, false ); plate.userData.noPick = true; plate.visible = false;
    return { id, d, plate, str: null };
  } );
  const board = { x0, x1, y0, y1 };
  const pbsHalf = PBS_SIZE * MVT / 2 + 3;
  const mirrorHalf = Math.hypot( ( at( rd( 'MirrorB' ) ).x - at( rd( 'MirrorA' ) ).x ), ( at( rd( 'MirrorB' ) ).y - at( rd( 'MirrorA' ) ).y ) ) / 2 + 10;
  const footprints = [ // device footprints on the board (stage, y up): laser with nozzle, splitter platform, mirror mount, detector bodies
    { x0: L.x - LASER.body.w, x1: L.x + LASER.nozzle.w, y0: L.y - LASER.body.h / 2, y1: L.y + LASER.body.h / 2 },
    { x0: B.x - pbsHalf, x1: B.x + pbsHalf, y0: B.y - pbsHalf, y1: B.y + pbsHalf },
    { x0: M.x - mirrorHalf, x1: M.x + mirrorHalf, y0: M.y - mirrorHalf, y1: M.y + mirrorHalf },
    { x0: V.x - DETECTOR.w / 2, x1: V.x + DETECTOR.w / 2, y0: V.y + apH, y1: V.y + apH + DETECTOR.h },
    { x0: H.x - DETECTOR.w / 2, x1: H.x + DETECTOR.w / 2, y0: H.y - apH - DETECTOR.h, y1: H.y - apH },
    { x0: V.x - bore, x1: V.x + bore, y0: V.y, y1: V.y + apH }, { x0: H.x - bore, x1: H.x + bore, y0: H.y - apH, y1: H.y } // aperture tubes
  ];
  const blocked = footprints.map( r => hiddenArea( r, SHADOW, 6 ) );
  // callouts (tall display, 「돌려 보기」, when the board captions cannot reach MIN_EM_PX: QA rounds 5-6 measured ~8 px at 390 wide):
  // the captions beside the bench in screen space, each joined by a leader line to its device's middle (callouts.mjs, callout-draw.mjs)
  const callouts = createCallouts( kit, ctx );
  const deviceOf = { LaserLabel: 0, PbsLabel: 1, MirrorLabel: 2, VLabel: 3, HLabel: 4 }; // footprints[] index of each caption's device
  const devicePt = labelIds.map( id => { const f = footprints[ deviceOf[ id ] ]; return new Vector3( ( f.x0 + f.x1 ) / 2, ( f.y0 + f.y1 ) / 2, TABLE_Z / 2 ); } );
  const benchPts = [];
  for ( const x of [ x0, x1 ] ) { for ( const y of [ y0, y1 ] ) { for ( const z of [ TABLE_Z, 0 ] ) { benchPts.push( new Vector3( x, y, z ) ); } } }
  const wp = () => new Vector3();
  const devW = labelIds.map( wp ), benchW = benchPts.map( wp );

  const photons = buildPhotons( kit, ctx, G, SLOTS[ P ] * 2 );
  const area = kit.node( `${P}Area` );
  /** Stage rectangle (y up) of a 2D node, from its global bounds. */
  const stageRect = n => { const b = area.globalToLocalBounds( n.globalBounds ); return { cx: b.centerX, cy: -b.centerY, w: b.width, h: b.height }; };
  const list = [];
  let last = performance.now(), placed = false;
  let grow = 1, wantGrow = 1; // the captions' growth factor now, and the growth asked for when they were last laid out
  const GROW_MAX = 3;
  const e0 = new Vector3(), e1 = new Vector3(), vp = new Vector2();
  /** CSS px that one em of a caption decal (its height / 1.5, paintText) covers on screen now, foreshortening included. */
  const emPx = mesh => {
    const cam = kit.camera; if ( !cam ) { return 0; }
    kit.renderer.getSize( vp );
    mesh.updateMatrixWorld( true );
    e0.set( 0, 0, 0 ); mesh.localToWorld( e0 ).project( cam ); e1.set( 0, 1 / 1.5, 0 ); mesh.localToWorld( e1 ).project( cam );
    return Math.hypot( ( e1.x - e0.x ) * vp.x / 2, ( e1.y - e0.y ) * vp.y / 2 );
  };

  return {
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      const shown = nodeShown( kit.node( `${P}Scene` ) );
      lay.root.visible = shown;
      if ( !shown ) { callouts.hide(); return; }
      lean.ease( k.mode === 'fixed' ? 1 : 0, dt );
      const turning = k.mode !== 'fixed';
      if ( !placed ) { // readout and caption positions are the 2D layout's (static), taken once the screen is laid out
        placed = true;
        for ( const d of detectors ) {
          const ro = kit.node( `${P}${d.tag}Readout` );
          const num = stageRect( single ? ro.children[ 1 ] : ro );
          d.lcd.scale.set( Math.max( 1, num.w - 2 ), Math.max( 1, num.h - 2 ), 1 ); d.lcd.position.set( num.cx, num.cy, 0.6 );
          d.digits.mesh.position.set( num.cx, num.cy, 1.3 );
          if ( single ) { const ind = stageRect( ro.children[ 0 ] ); d.led.position.set( ind.cx, ind.cy, 0 ); }
        }
      }
      // captions: text from the 2D captions; in 「돌려 보기」 they grow (all by one factor) until the smallest one's em covers MIN_EM_PX
      // css px on screen, as far as the board leaves room for every caption beside the devices and each other (label-place.mjs)
      let dirty = false;
      for ( const l of labels ) {
        const n = kit.node( `${P}${l.id}` ), s = plain( n );
        if ( s !== l.str ) { l.str = s; l.d.set( s ); l.baseW = l.d.mesh.scale.x; l.at = stageRect( n ); dirty = true; }
      }
      let need = 1;
      if ( turning ) {
        let em = Infinity;
        for ( const l of labels ) { if ( l.str && l.placed ) { em = Math.min( em, emPx( l.d.mesh ) / grow ); } } // shown or not (callouts)
        if ( Number.isFinite( em ) && em > 0 ) { need = Math.min( GROW_MAX, Math.max( 1, Math.ceil( MIN_EM_PX / em * 10 ) / 10 ) ); }
      }
      if ( dirty || Math.abs( need - wantGrow ) > 0.05 ) {
        wantGrow = need;
        const live = labels.filter( l => l.str );
        const res = growPlacement( live.map( l => ( { cx: l.at.cx, cy: l.at.cy, w: l.baseW + 2 * LABEL_PAD.x, h: LABEL_H + 2 * LABEL_PAD.y } ) ), blocked, board, need );
        grow = res.g;
        for ( const l of labels ) { l.placed = false; }
        live.forEach( ( l, i ) => {
          const c = res.places[ i ]; l.placed = !!c; if ( !c ) { return; }
          l.d.mesh.scale.set( l.baseW * grow, LABEL_H * grow, 1 );
          l.d.mesh.position.set( c.cx, c.cy, TABLE_Z + 1.4 ); l.plate.position.set( c.cx, c.cy, TABLE_Z + 0.6 );
          l.plate.scale.set( ( l.baseW + 2 * LABEL_PAD.x ) * grow, ( LABEL_H + 2 * LABEL_PAD.y ) * grow, 1.2 );
        } );
      }
      // board captions too small for MIN_EM_PX even at the largest growth the board allows (or one has no place): callouts, if they fit
      let useCallouts = false;
      if ( turning ) {
        let em = Infinity;
        for ( const l of labels ) { if ( l.str ) { em = l.placed ? Math.min( em, emPx( l.d.mesh ) ) : 0; } }
        if ( em < MIN_EM_PX - 0.25 ) {
          G.updateMatrixWorld( true );
          const items = [];
          labels.forEach( ( l, i ) => { if ( l.str ) { items.push( { id: l.id, text: l.str, world: G.localToWorld( devW[ i ].copy( devicePt[ i ] ) ) } ); } } );
          useCallouts = callouts.update( items, benchPts.map( ( p, i ) => G.localToWorld( benchW[ i ].copy( p ) ) ) );
        }
      }
      if ( !useCallouts ) { callouts.hide(); }
      for ( const l of labels ) { l.d.mesh.visible = l.plate.visible = turning && !useCallouts && !!l.str && l.placed; }
      for ( const d of detectors ) {
        const count = rd( `${d.tag}Count` );
        if ( d.lastCount !== null && count !== d.lastCount ) { d.lit = single && count > 0 ? BLINK : 0; } // PhotonCountDisplay: lit on a new count, off on a reset
        d.lastCount = count; d.lit = Math.max( 0, d.lit - dt );
        d.led.material = d.lit > 0 ? ledOn : ledOff;
        d.digits.set( plain( kit.node( `${P}${d.tag}Num` ) ) );
        d.digits.mesh.visible = turning;
      }
      list.length = 0;
      for ( let i = 0; i < SLOTS[ P ]; i++ ) {
        const states = rd( `Ph${i}` );
        if ( states === null ) { break; }
        for ( const s of states ) { if ( s && s.position && s.probability > 0 ) { list.push( { x: s.position.x * MVT, y: s.position.y * MVT, p: s.probability } ); } }
      }
      photons.set( list, BEAM_Z );
    }
  };
}

export function createPhotonsScreen( kit, ctx ) {
  const benches = [ buildBench( kit, ctx, { P: 's', K: 'Single', single: true } ), buildBench( kit, ctx, { P: 'm', K: 'Many', single: false } ) ];
  return { update( k ) { for ( const b of benches ) { b.update( k ); } }, dispose() {} };
}
