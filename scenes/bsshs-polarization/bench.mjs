// 「편광판」 screen as a 3D optical bench: an aluminium rail with a lamp housing, three polarizers in rotation mounts and a
// detector. World units are layout px of the sim's bench node (kit.follow); the stage flips y up. Read-only: the model is only
// read (kit.read), never written.
//
// Views. 「고정」 keeps the 2D sim's convention: every polarizer is shown face-on, as the light sees it (the angle of its
// transmission axis is readable, the hidden 2D disc under it takes the drag), standing a little in front of the beam. In
// 「돌려 보기」 (observation only) each mount turns a quarter turn about its post into its physical place, across the beam, and the
// electric field of every beam stretch is drawn as a transverse wave: direction and amplitude (E ∝ √I) from the model's beam
// stretches (segmentsProperty) through derive.mjs fieldVector; wavelength and speed are not to scale (「개념도」 row in truth.json).
import {
  Group, Mesh, Vector3, Vector2, Quaternion, Matrix4, CylinderGeometry, SphereGeometry, PlaneGeometry, LatheGeometry,
  InstancedMesh, MeshBasicMaterial, MeshStandardMaterial
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStudio, shearStage, canvasTexture, colorOfPaint, hex, withAlpha } from './studio.mjs';
import { fieldVector, FIELD_MAX_PX, DARK_INTENSITY } from './derive.mjs';

// ---- bench geometry in the bench node's coordinates (layout px, y DOWN); mirrors BenchNode.ts / PolarizerDiscNode.ts of the sim ----
const BEAM_Y = 66, SOURCE_X = 44, POL_X = [ 196, 336, 476 ], DET_X = 600, DISC_R = 54;
const XS = [ SOURCE_X + 41, ...POL_X, DET_X - 22 ];                 // beam stretch ends: lamp lens, the three polarizers, detector window
const MAX_INTENSITY = 100;                                         // W/m², PolarizerModel.SOURCE_INTENSITY_RANGE.max (beam shade and field scale)
const RAIL = { x0: -8, x1: 654, top: 128, bottom: 160, z: 26 };    // the PhET labels (y 114..154) sit on its front face
const ZM = 12;                                                     // 「고정」: mount centre this far in front of the beam (beam glow r 8 stays behind its back face)
const HOUSING = { r0: 41, r1: DISC_R, t: 10 }, FILM_R = 41.5, KNOB_R = 48;
const SHEAR = { x: 0.12, y: -0.16 };
const WAVE = { lambda: 56, speed: 70, step: 7 };                   // 「개념도」: drawn wavelength and phase speed (px, px/s), not to scale
const DEG = Math.PI / 180;
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** 2D beam shade of BenchNode (opacity 0.12 … 1 with the intensity, 0 when blocked). */
const shadeOf = I => ( I < DARK_INTENSITY ? 0 : 0.12 + 0.88 * Math.min( 1, I / MAX_INTENSITY ) );
/** Deterministic direction (degrees) of the n-th half wave of unpolarized light (picture only, no Math.random in the kit). */
const randomDirection = n => { let s = ( Math.imul( n + 7919, 2654435761 ) >>> 0 ) ^ 0x5bd1e995; s = Math.imul( s ^ ( s >>> 15 ), 2246822507 ) >>> 0; return ( s % 18000 ) / 100; };

export function createBench( kit ) {
  const root = new Group(); kit.follow( root, 'bench' );
  const stage = shearStage( root, SHEAR );
  const S = stage.group;
  const st = createStudio( kit, { parent: S, floorY: RAIL.bottom, centerX: 320, poolSize: [ 1500, 760 ], poolZ: -60 } );
  const { col, mat, own, mesh, blob, pane, glow } = st;
  const beamColor = colorOfPaint( kit.node( 'beam0' ).fill, col.light );
  const fieldColor = beamColor.clone().lerp( col.text, 0.45 );

  // ---- rail: anodized aluminium extrusion on the table; the 2D labels are printed over its front face ----------------------------
  const railLen = RAIL.x1 - RAIL.x0, railH = RAIL.bottom - RAIL.top;
  const rail = mesh( new RoundedBoxGeometry( railLen, railH, 2 * RAIL.z, 3, 2.5 ), mat.alu, S, L( ( RAIL.x0 + RAIL.x1 ) / 2, ( RAIL.top + RAIL.bottom ) / 2 ) );
  rail.name = 'rail';
  // dovetail strip: dark, so it stops short of the 2D 「광원」 (x 24..64, y 114..138) and 「검출기」 (x 576..636, y 118..142) labels, which sit
  // over the rail's top edge; between the clamps it shows as before
  { const sx0 = SOURCE_X + 24, sx1 = DET_X - 26;
    mesh( new RoundedBoxGeometry( sx1 - sx0, 3, 2 * RAIL.z - 10, 1, 1 ), mat.anodized, S, L( ( sx0 + sx1 ) / 2, RAIL.top - 0.6 ) ).name = 'railTop'; }
  for ( const x of [ RAIL.x0 - 2.5, RAIL.x1 + 2.5 ] ) { mesh( new RoundedBoxGeometry( 5, railH + 2, 2 * RAIL.z + 2, 2, 1.5 ), mat.plastic, S, L( x, ( RAIL.top + RAIL.bottom ) / 2 - 1 ) ).name = 'railCap'; }
  mesh( new RoundedBoxGeometry( railLen - 10, 1.6, 1, 1, 0.4 ), mat.anodized, S, L( ( RAIL.x0 + RAIL.x1 ) / 2, RAIL.bottom - 4, RAIL.z + 0.2 ) ).name = 'railGroove';
  blob( ( RAIL.x0 + RAIL.x1 ) / 2, 0, railLen / 2 + 40, RAIL.z + 30, 0.9 );

  // ---- lamp housing: painted body, chrome lens barrel along the beam, emitting face; riser block on the rail -------------------
  const lamp = new Group(); lamp.name = 'lamp'; S.add( lamp );
  mesh( new RoundedBoxGeometry( 62, 80, 60, 4, 10 ), mat.paint, lamp, L( SOURCE_X - 3, BEAM_Y ) );
  for ( let k = 0; k < 5; k++ ) { mesh( new RoundedBoxGeometry( 4, 46, 1.2, 1, 0.5 ), mat.anodized, lamp, L( SOURCE_X - 22 + k * 8, BEAM_Y, 30.2 ) ); } // vent slots
  const barrel = mesh( new CylinderGeometry( 13, 13, 22, 40 ), mat.chrome, lamp, L( 72, BEAM_Y ) ); barrel.rotation.z = Math.PI / 2;
  const bezel = mesh( new CylinderGeometry( 13, 13, 3, 40 ), mat.anodized, lamp, L( 83.5, BEAM_Y ) ); bezel.rotation.z = Math.PI / 2;
  const lensMat = own( new MeshStandardMaterial( { color: beamColor, emissive: beamColor, emissiveIntensity: 1, roughness: 0.1 } ) );
  const lens = mesh( new CylinderGeometry( 10, 10, 1, 40 ), lensMat, lamp, L( 85.1, BEAM_Y ) ); lens.rotation.z = Math.PI / 2; lens.castShadow = false;
  // riser in bright aluminium, not dark anodized: the 2D 「광원」 label (y 114..138) is printed over it and must stay readable
  mesh( new RoundedBoxGeometry( 28, RAIL.top - 106 + 2, 32, 2, 2 ), mat.alu, lamp, L( SOURCE_X, ( 106 + RAIL.top ) / 2 ) );
  mesh( new RoundedBoxGeometry( 44, 5, 46, 2, 2 ), mat.alu, lamp, L( SOURCE_X, RAIL.top - 2.5 ) ); // clamp on the rail
  // ---- detector: painted body, round photodiode window facing the lamp, riser ------------------------------------------------------
  const det = new Group(); det.name = 'detector'; S.add( det );
  mesh( new RoundedBoxGeometry( 56, 88, 56, 4, 8 ), mat.paint, det, L( DET_X + 6, BEAM_Y ) );
  const ring = mesh( new CylinderGeometry( 20, 20, 3, 40 ), mat.chrome, det, L( DET_X - 23, BEAM_Y ) ); ring.rotation.z = Math.PI / 2;
  const windowMat = own( new MeshStandardMaterial( { color: col.rubber, emissive: beamColor, emissiveIntensity: 0, roughness: 0.15, metalness: 0.2 } ) );
  const win = mesh( new CylinderGeometry( 16, 16, 1.2, 40 ), windowMat, det, L( DET_X - 24.8, BEAM_Y ) ); win.rotation.z = Math.PI / 2; win.castShadow = false;
  mesh( new RoundedBoxGeometry( 28, RAIL.top - 110 + 2, 32, 2, 2 ), mat.alu, det, L( DET_X + 6, ( 110 + RAIL.top ) / 2 ) ); // aluminium riser: 「검출기」 is printed over it
  mesh( new RoundedBoxGeometry( 44, 5, 46, 2, 2 ), mat.alu, det, L( DET_X + 6, RAIL.top - 2.5 ) );
  let detShade = 0;
  kit.register( 'detectorGlow', win, { anchor: [ 0, 0, 0 ], value: () => detShade } );

  // ---- beam: a core in the opaque pass (seen dimly through a film) and an additive glow; the stretch shades are the model's -------
  const beams = [];
  for ( let i = 0; i < 4; i++ ) {
    const len = XS[ i + 1 ] - XS[ i ], g = new Group(); g.position.copy( L( ( XS[ i ] + XS[ i + 1 ] ) / 2, BEAM_Y ) ); S.add( g );
    const coreMat = pane( beamColor, { emissive: beamColor, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0, opacity: 1 } );
    const core = new Mesh( own( new CylinderGeometry( 3, 3, len, 16, 1, true ) ), coreMat ); core.rotation.z = Math.PI / 2; core.renderOrder = 1; core.userData.noPick = true; g.add( core );
    const halo = new Mesh( own( new CylinderGeometry( 8, 8, len, 24, 1, true ) ), glow( beamColor, 0.3 ) ); halo.rotation.z = Math.PI / 2; halo.renderOrder = 8; halo.userData.noPick = true; g.add( halo );
    const b = { g, core, halo, shade: 0 };
    beams.push( b );
    kit.register( `beam${i}`, core, { anchor: [ 0, 0, 0 ], value: () => b.shade } );
  }

  // ---- polarizers: rotation mounts (black anodized housing with a degree scale, a turning cell with the film, its axis line and
  //      two knobs at the axis ends), each on a foot that clamps to a carrier on the rail -----------------------------------------
  const scaleTexture = own( canvasTexture( 512, 512, ( g, w ) => {
    const c = w / 2, k = w / ( 2 * DISC_R );
    g.strokeStyle = hex( col.surface ); g.lineCap = 'butt';
    for ( let d = 0; d < 360; d += 5 ) {
      const major = d % 90 === 0, mid = d % 30 === 0, len = ( major ? 3 : mid ? 2.2 : 1.4 ) * k, a = d * DEG;
      g.lineWidth = ( major ? 1.6 : 0.9 ) * k;
      if ( d === 0 ) { g.strokeStyle = hex( col.accent.clone().lerp( col.surface, 0.25 ) ); } else { g.strokeStyle = hex( col.surface ); }
      const r1 = ( DISC_R - 0.4 ) * k, r0 = r1 - len;
      g.beginPath(); g.moveTo( c + r0 * Math.sin( a ), c - r0 * Math.cos( a ) ); g.lineTo( c + r1 * Math.sin( a ), c - r1 * Math.cos( a ) ); g.stroke();
    }
  } ) );
  const gratingTexture = own( canvasTexture( 256, 256, ( g, w ) => {
    const c = w / 2, k = w / ( 2 * FILM_R );
    g.save(); g.beginPath(); g.arc( c, c, FILM_R * k, 0, Math.PI * 2 ); g.clip();
    g.strokeStyle = withAlpha( col.surface, 0.22 ); g.lineWidth = 0.9 * k;
    for ( let x = -FILM_R + 4; x < FILM_R; x += 8 ) { g.beginPath(); g.moveTo( c + x * k, 0 ); g.lineTo( c + x * k, w ); g.stroke(); }
    g.restore();
  } ) );
  const lathe = ( pts, segs = 72 ) => { const geo = new LatheGeometry( pts.map( ( [ r, a ] ) => new Vector2( r, a ) ), segs ); geo.rotateX( Math.PI / 2 ); return geo; }; // axis along z
  const mounts = [];
  for ( let i = 0; i < 3; i++ ) {
    const m = {};
    const ghost = x => pane( x.color, { metalness: x.metalness, roughness: x.roughness, clearcoat: x.clearcoat || 0, envMapIntensity: x.envMapIntensity, opacity: 1 } );
    m.mats = { housing: ghost( mat.anodized ), chrome: ghost( mat.chrome ), alu: ghost( mat.alu ), axis: ghost( mat.marking ) };
    m.mats.axis.color.copy( col.surface ); m.mats.axis.emissive.copy( col.surface ); m.mats.axis.emissiveIntensity = 0.25;
    m.film = pane( col.rubber.clone().lerp( col.text, 0.5 ), { metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.7, opacity: 0.74 } );
    m.decals = [ own( new MeshBasicMaterial( { map: scaleTexture, transparent: true, depthWrite: false } ) ), own( new MeshBasicMaterial( { map: gratingTexture, transparent: true, depthWrite: false } ) ) ];
    const rootM = new Group(); rootM.name = `polarizer${i + 1}`; rootM.position.copy( L( POL_X[ i ], BEAM_Y, ZM ) ); S.add( rootM );
    const add = ( geo, mt, parent, pos, ro = 5 ) => { const o = mesh( geo, mt, parent, pos ); o.renderOrder = ro; return o; };
    const h = HOUSING.t / 2;
    add( lathe( [ [ HOUSING.r0, -h ], [ HOUSING.r1 - 1.2, -h ], [ HOUSING.r1, -h + 1.2 ], [ HOUSING.r1, h - 1.2 ], [ HOUSING.r1 - 1.2, h ], [ HOUSING.r0 + 0.8, h ], [ HOUSING.r0, h - 0.8 ], [ HOUSING.r0, -h ] ], 96 ), m.mats.housing, rootM ).name = 'housing';
    const scale = new Mesh( own( new PlaneGeometry( 2 * DISC_R, 2 * DISC_R ) ), m.decals[ 0 ] ); scale.position.z = h + 0.08; scale.renderOrder = 6; rootM.add( scale );
    add( new RoundedBoxGeometry( 28, 6, 14, 2, 1.5 ), m.mats.alu, rootM, new Vector3( 0, -( RAIL.top - 5 - BEAM_Y ) + 3, 0 ) ).name = 'foot'; // y 117..123 (layout), on the carrier
    const cell = new Group(); cell.name = 'cell'; rootM.add( cell );
    add( new CylinderGeometry( FILM_R, FILM_R, 2.4, 72 ), m.film, cell ).rotation.x = Math.PI / 2;
    const grating = new Mesh( own( new PlaneGeometry( 2 * FILM_R, 2 * FILM_R ) ), m.decals[ 1 ] ); grating.position.z = 1.25; grating.renderOrder = 6; cell.add( grating );
    add( new RoundedBoxGeometry( 2.6, 2 * ( FILM_R - 3 ), 0.8, 1, 0.3 ), m.mats.axis, cell, new Vector3( 0, 0, 1.6 ) ).name = 'axisLine';
    add( lathe( [ [ 37.5, h ], [ 49.5, h ], [ 50.5, h + 0.8 ], [ 50.5, h + 1.8 ], [ 37.5, h + 1.8 ], [ 37.5, h ] ], 96 ), m.mats.housing, cell ).name = 'retainer';
    for ( const sy of [ 1, -1 ] ) {
      const knob = add( new CylinderGeometry( 4.6, 4.6, 7, 14 ), m.mats.chrome, cell, new Vector3( 0, sy * KNOB_R, h + 1.8 + 3.5 ) ); knob.rotation.x = Math.PI / 2; knob.name = 'knob';
      add( new SphereGeometry( 4.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2 ), m.mats.chrome, cell, new Vector3( 0, sy * KNOB_R, h + 1.8 + 7 ) ).rotation.x = Math.PI / 2;
    }
    // carrier on the rail (does not turn)
    const carrier = mesh( new RoundedBoxGeometry( 44, 5, 2 * RAIL.z - 4, 2, 1.5 ), mat.alu, S, L( POL_X[ i ], RAIL.top - 2.5 ) ); carrier.name = 'carrier';
    m.root = rootM; m.cell = cell; m.inserted = true; m.filmShade = 1;
    kit.register( `polarizer${i + 1}`, rootM, { anchor: [ 0, 0, -ZM ], draggable: true, node: `rim${i + 1}` } );
    kit.register( `axis${i + 1}`, cell, { anchor: [ 0, 52, -ZM ] } ); // the 2D axis knob (R - 2 from the centre), V13 compares the turn
    kit.register( `film${i + 1}`, cell.children[ 0 ], { anchor: [ 0, 0, -ZM ], value: () => m.filmShade } );
    mounts.push( m );
  }

  // ---- electric field (「돌려 보기」): spokes from the beam axis to E(x, t) and a dotted envelope, per stretch ---------------------
  const wave = new Group(); wave.name = 'wave'; S.add( wave );
  const waveInner = new Group(); wave.add( waveInner );
  const spokeMat = own( new MeshStandardMaterial( { color: fieldColor, roughness: 0.5, metalness: 0, emissive: fieldColor, emissiveIntensity: 0.25 } ) );
  const spokeGeo = own( new CylinderGeometry( 1.1, 1.1, 1, 6 ) ); spokeGeo.translate( 0, 0.5, 0 );
  const tipGeo = own( new SphereGeometry( 2.3, 10, 6 ) );
  const waves = [];
  for ( let i = 0; i < 4; i++ ) {
    const x0 = XS[ i ] + ( i === 0 ? 4 : 4 ), x1 = XS[ i + 1 ] - 4, n = Math.max( 1, Math.floor( ( x1 - x0 ) / WAVE.step ) + 1 );
    const spokes = new InstancedMesh( spokeGeo, spokeMat, n ), tips = new InstancedMesh( tipGeo, spokeMat, n );
    spokes.frustumCulled = false; tips.frustumCulled = false; spokes.userData.noPick = true; tips.userData.noPick = true;
    waveInner.add( spokes, tips );
    const w = { x0, x1, n, spokes, tips, amp: 0 };
    waves.push( w );
  }
  kit.register( 'wave', wave, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'fieldLast', waves[ 3 ].spokes, { anchor: [ 0, 0, 0 ], value: () => waves[ 3 ].amp } );

  // ---- per frame ---------------------------------------------------------------------------------------------------------------------
  const up = new Vector3( 0, 1, 0 ), tmpV = new Vector3(), tmpQ = new Quaternion(), tmpM = new Matrix4(), tmpS = new Vector3();
  let turn = 0, last = performance.now(), clock = 0;
  const placeSpoke = ( w, k, x, e, dir ) => {
    // e: signed field (px) along dir (unit vector in the y-z plane of the stage)
    const lenAbs = Math.max( 0.001, Math.abs( e ) );
    const sg = e >= 0 ? 1 : -1;
    tmpV.set( 0, sg * dir.y, sg * dir.z );
    tmpQ.setFromUnitVectors( up, tmpV.normalize() );
    tmpM.compose( tmpS.set( x, -BEAM_Y, 0 ), tmpQ, new Vector3( 1, lenAbs, 1 ) ); w.spokes.setMatrixAt( k, tmpM );
    tmpM.compose( tmpS.set( x, -BEAM_Y + dir.y * e, dir.z * e ), tmpQ.identity(), new Vector3( 1, 1, 1 ) ); w.tips.setMatrixAt( k, tmpM );
  };

  return {
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now; clock += dt;
      const fixed = k.mode === 'fixed';
      stage.ease( fixed ? 1 : 0, dt );
      const want = fixed ? 0 : 1;
      turn += ( want - turn ) * Math.min( 1, dt * 5 ); if ( Math.abs( want - turn ) < 1e-3 ) { turn = want; }
      const segs = k.read( 'segments' ) || [];
      // beam stretches and detector: shade of the model intensity, as the 2D bench
      beams.forEach( ( b, i ) => {
        const s = segs[ i ]; b.shade = s ? shadeOf( s.intensity ) : 0;
        b.core.material.opacity = b.shade; b.core.visible = b.shade > 0;
        b.halo.material.opacity = 0.32 * b.shade; b.halo.visible = b.shade > 0;
      } );
      const lastSeg = segs[ 3 ];
      detShade = lastSeg ? shadeOf( lastSeg.intensity ) : 0;
      windowMat.emissiveIntensity = 1.6 * detShade; windowMat.color.copy( col.rubber ).lerp( beamColor, 0.6 * detShade );
      lensMat.emissiveIntensity = 0.4 + 1.4 * ( ( k.read( 'sourceIntensity' ) || 0 ) / MAX_INTENSITY );
      // polarizers: axis angle and in/out of the beam from the model; the quarter turn of the 「돌려 보기」
      mounts.forEach( ( m, i ) => {
        const angle = k.read( `p${i + 1}Angle` ) || 0, inserted = !!k.read( `p${i + 1}In` );
        m.cell.rotation.z = -angle * DEG;                        // clockwise from the vertical, as the light (and the 「고정」 viewer) sees it
        m.root.position.z = ZM * ( 1 - turn ); m.root.rotation.y = -Math.PI / 2 * turn; // turned: the front faces the lamp (local +z -> -x)
        m.filmShade = inserted ? 1 : 0.3;                        // the 2D disc draws a removed polarizer faint (film 0.3, rim 0.45)
        const metal = inserted ? 1 : 0.45;
        for ( const mt of Object.values( m.mats ) ) { mt.opacity = metal; }
        m.film.opacity = 0.74 * m.filmShade;
        m.decals[ 0 ].opacity = metal; m.decals[ 1 ].opacity = m.filmShade;
      } );
      // field wave: only while orbiting (fades in with the turn) and while the sim's field check box is on
      wave.visible = !!k.read( 'fieldOn' );
      waveInner.visible = turn > 0.02;
      if ( waveInner.visible ) {
        const kx = 2 * Math.PI / WAVE.lambda, phase = clock * WAVE.speed * kx;
        waves.forEach( ( w, i ) => {
          const s = segs[ i ];
          const f = s ? fieldVector( s.direction, s.intensity, MAX_INTENSITY ) : { dir: null, amp: 0 };
          w.amp = f.amp;
          const A = FIELD_MAX_PX * Math.min( 1, f.amp ) * turn;
          for ( let j = 0; j < w.n; j++ ) {
            const x = Math.min( w.x1, w.x0 + j * WAVE.step );
            let dir = f.dir;
            if ( !dir ) { const half = Math.floor( ( x * kx - phase ) / Math.PI ); const d = randomDirection( half ) * DEG; dir = { y: Math.cos( d ), z: Math.sin( d ) }; }
            const e = A * Math.sin( x * kx - phase );
            placeSpoke( w, j, x, A < 0.05 ? 0.001 : e, dir );
          }
          w.spokes.instanceMatrix.needsUpdate = true; w.tips.instanceMatrix.needsUpdate = true;
          w.spokes.visible = A >= 0.05; w.tips.visible = A >= 0.05;
        } );
      }
      else { waves.forEach( ( w, i ) => { const s = segs[ i ]; w.amp = s ? fieldVector( s.direction, s.intensity, MAX_INTENSITY ).amp : 0; } ); }
    },
    dispose() { st.dispose(); }
  };
}
