// bsshs-photoelectric as a real-time 3D lab bench: vacuum phototube (glass envelope, metal cathode, anode), monochromatic lamp with a
// filter, leads to a stopping-voltage supply and an ammeter, photons and photoelectrons. World units are layout pixels of the apparatus
// node (y up in the stage); the apparatus follows its 2D node (kit.follow). Read-only: the scene never writes the model.
// Physics: everything that carries a number comes from the model readout (kit.read) or derive.mjs (see its header).
import {
  Group, Mesh, Color, Vector3, Vector2, Quaternion, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PointLight,
  CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, TubeGeometry, CatmullRomCurve3, CurvePath, LineCurve3, QuadraticBezierCurve3,
  LatheGeometry, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap,
  BufferAttribute, MathUtils, Sprite, SpriteMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, BoxGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createReadoutCallout } from './readout-draw.mjs';
import { readoutText } from './readout-callout.mjs';
import { photonDrawRate, aimedFraction, emittedElectron, electronStep, anodeShare, gaugeAngle, COLLECTION, SPEED_PER_SQRT_EV, ENSEMBLE } from './derive.mjs';

// ---- apparatus geometry in the apparatus node's coordinates (layout px, y DOWN); mirrors ApparatusGeometry.ts of the sim -----------------
const TUBE = { x0: 140, x1: 520, cy: 200, R: 88 };            // capsule: cylinder of radius R between the two hemispherical ends
const GLASS_WALL = 2.4;
const CATHODE = { x0: 180, x1: 194, cy: 200, R: 60 };         // plate faces +x with its inner face at x1
const ANODE = { x0: 466, x1: 476, cy: 200, R: 50 };
const LAMP = { cx: 330, cy: 46, length: 96, radius: 22, aperture: 15 };
const FACE_TARGET = { x: CATHODE.x1, cy: CATHODE.cy, R: 46 };  // the lit patch on the cathode (aimed electrons start inside the anode's disc)
const POWER = { x0: 164, y0: 327, x1: 326, y1: 393 }, AMMETER = { x0: 349, y0: 327, x1: 501, y1: 393 };
const TABLE = 393;
const WIRE_R = 2.4, ELECTRON_R = 3.4, PHOTON_HALF = 8, PHOTON_R = 2.1;
const WALL_Y = 360, BODY_D = 56;                               // instrument bodies stand BEHIND their front face (z = 0 is the 2D plane); terminals at z = -BODY_D / 2
const STAND_Z = -150;
const SHEAR = { x: 0.12, y: -0.16 };                           // 「고정」: z = 0 stays on the 2D layout, depth shows as a slight oblique parallax
const MAX_PHOTONS = 72, MAX_ELECTRONS = 320;
const GAP = ( ANODE.x0 - ELECTRON_R ) - ( CATHODE.x1 + ELECTRON_R ); // distance the electron centre travels between the plates
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** inner radius of the glass at axis position x (px) */
function tubeRadiusAt( x, R ) {
  const left = TUBE.x0 + TUBE.R, right = TUBE.x1 - TUBE.R;
  if ( x < left ) { const d = left - x; return d >= TUBE.R ? 0 : Math.sqrt( R * R - d * d ); }
  if ( x > right ) { const d = x - right; return d >= TUBE.R ? 0 : Math.sqrt( R * R - d * d ); }
  return R;
}

/** Rounded polyline as a tube: corners replaced by quadratic arcs of radius r. */
function roundedTube( pts, r, tubeR, mat, segs = 1 ) {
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
  const mesh = new Mesh( new TubeGeometry( path, Math.max( 24, Math.round( pts.length * 20 * segs ) ), tubeR, 10, false ), mat );
  mesh.castShadow = true; mesh.receiveShadow = true;
  for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( new SphereGeometry( tubeR, 12, 8 ), mat ); cap.position.copy( p ); mesh.add( cap ); }
  return mesh;
}

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const hex = c => `#${c.getHexString()}`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Deterministic pseudo-random numbers for the picture's decoration only (no Math.random in the kit); nothing physical depends on it. */
function lcg( seed ) { let s = seed >>> 0; return () => { s = ( Math.imul( s, 1664525 ) + 1013904223 ) >>> 0; return s / 4294967296; }; }

/** the text of a 2D Text node without the bidi marks scenery wraps around translated strings */
const plainText = n => String( n.string ).replace( /[‪-‮⁦-⁩]/g, '' );
const textNodes = n => { const out = []; const walk = o => { if ( 'stringProperty' in o || '_string' in o ) { out.push( o ); } o.children.forEach( walk ); }; walk( n ); return out; };

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      copper: C( T.physics.copper ), electron: C( T.physics.electron ), light: C( T.physics.light ), energy: C( T.physics.energy ), positive: C( T.physics.positive ),
      negative: C( T.physics.negative ), conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const detail = kit.quality.detail;
    const seg = n => Math.max( 8, Math.round( n * ( 0.55 + 0.45 * detail ) ) );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment: reflections for metal and glass, and the kit's light rig scaled for them (restored on dispose) ------------------
    // kit.renderer / kit.scene / kit.lights are the kit's handles for exactly this (kit round 1): the scene sets them and dispose() restores them
    const { renderer, scene: kitScene } = kit;
    const envBefore = { environment: kitScene.environment, intensity: kitScene.environmentIntensity, shadowType: renderer.shadowMap.type };
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    kitScene.environment = envTarget.texture;
    kitScene.environmentIntensity = 0.45;
    pm.dispose();
    const rig = [];
    {
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
      for ( const l of Object.values( kit.lights ) ) {
        if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.3; }
        else if ( l.isDirectionalLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= l.castShadow ? 0.9 : 0.45; if ( l.castShadow ) { rig.push( [ l, l.intensity, l.position.clone() ] ); l.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); l.shadow.radius = 6; l.shadow.blurSamples = 8; l.shadow.bias = -0.0004; } }
      }
    }

    // ---- materials ---------------------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
      steel: phys( col.metal.clone().lerp( col.rubber, 0.35 ), { metalness: 1, roughness: 0.32, envMapIntensity: 1 } ),
      copper: phys( col.copper, { metalness: 1, roughness: 0.28, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
      dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      case: phys( col.plastic, { roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.25, envMapIntensity: 0.6 } ),
      bezel: phys( col.rubber, { roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 } ),
      cathode: phys( col.metal, { metalness: 1, roughness: 0.22, clearcoat: 0.3, clearcoatRoughness: 0.15, envMapIntensity: 1.3 } ),
      glassOuter: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.12, envMapIntensity: 1.7, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      glassInner: own( new MeshStandardMaterial( { color: col.glass, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.05, envMapIntensity: 1.2, side: DoubleSide, depthWrite: false } ) ),
      filter: own( new MeshPhysicalMaterial( { color: col.glass, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.85, clearcoat: 1, emissive: col.glass, emissiveIntensity: 0 } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };
    /** lathe about the +x axis: `profile` points are (radius, axial position) */
    const latheX = ( profile, segments = 64 ) => { const g = new LatheGeometry( profile.map( ( [ r, a ] ) => new Vector2( r, a ) ), seg( segments ) ); g.rotateZ( -Math.PI / 2 ); return g; };
    const LX = -Math.PI / 2; // userData.rotZ of such lathes (the QA tools' solid model of a lathe needs the turn applied to its geometry)
    const cylX = ( r, len, m, parent, pos, segments = 32 ) => { const o = mesh( new CylinderGeometry( r, r, len, seg( segments ) ), m, parent, pos ); o.rotation.z = Math.PI / 2; return o; };
    const cylZ = ( r, len, m, parent, pos, segments = 20 ) => { const o = mesh( new CylinderGeometry( r, r, len, seg( segments ) ), m, parent, pos ); o.rotation.x = Math.PI / 2; return o; };

    // ---- stage: the apparatus node's frame, y up, slight oblique 「고정」 view that eases out while the camera orbits ------------------------
    const root = new Group(); kit.follow( root, 'apparatus' );
    const S = new Group(); S.matrixAutoUpdate = false; root.add( S );
    let shear = 1;
    const applyShear = k => { S.matrix.set( 1, 0, SHEAR.x * k, 0,  0, -1, -SHEAR.y * k, 0,  0, 0, 1, 0,  0, 0, 0, 1 ); S.matrixWorldNeedsUpdate = true; };

    // ---- seamless studio: gradient sphere, contact shadows on an invisible floor, a pool of bench light -----------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3000, 1800 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 330, TABLE, -150 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 1500, 900 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 330, TABLE + 1, -60 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );
    const blobTexture = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.text, 0.55 ) ); gr.addColorStop( 0.55, withAlpha( col.text, 0.2 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blob = ( x, z, rx, rz, a = 1 ) => {
      const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
      m.rotation.x = -Math.PI / 2; m.position.copy( L( x, TABLE - 0.5, z ) ); m.renderOrder = -5; m.userData.noPick = true; S.add( m );
    };

    // ---- glass envelope: capsule with a wall, brass-like collars where the leads pass through --------------------------------------------
    const tube = new Group(); tube.name = 'tube'; tube.position.copy( L( ( TUBE.x0 + TUBE.x1 ) / 2, TUBE.cy ) ); S.add( tube );
    { // outer and inner shell as one lathe each: left end cap, cylinder, right end cap
      const half = ( TUBE.x1 - TUBE.x0 ) / 2, cyl = half - TUBE.R, n = seg( 28 );
      const shell = R => { const pts = [];
        for ( let i = 0; i <= n; i++ ) { const a = Math.PI * i / n / 2; pts.push( [ R * Math.sin( a ), -cyl - R * Math.cos( a ) ] ); }
        for ( let i = 0; i <= n; i++ ) { const a = Math.PI / 2 * ( 1 - i / n ); pts.push( [ R * Math.sin( a ), cyl + R * Math.cos( a ) ] ); }
        return pts; };
      const g1 = mesh( latheX( shell( TUBE.R ), 72 ), mat.glassOuter, tube ); g1.castShadow = false; g1.receiveShadow = false; g1.renderOrder = 6; g1.userData.rotZ = LX;
      const g2 = mesh( latheX( shell( TUBE.R - GLASS_WALL ), 72 ), mat.glassInner, tube ); g2.castShadow = false; g2.receiveShadow = false; g2.renderOrder = 6; g2.userData.rotZ = LX;
    }
    for ( const x of [ TUBE.x0, TUBE.x1 ] ) { // seal collars: metal sleeves on the poles of the envelope, the leads end inside them
      const c = cylX( 5.5, 16, mat.chrome, S, L( x, TUBE.cy ), 24 ); c.name = 'collar';
    }

    // ---- electrodes -------------------------------------------------------------------------------------------------------------------------
    const cathode = new Group(); cathode.name = 'cathode'; cathode.position.copy( L( ( CATHODE.x0 + CATHODE.x1 ) / 2, CATHODE.cy ) ); S.add( cathode );
    {
      const t = CATHODE.x1 - CATHODE.x0, r = CATHODE.R, h = t / 2;
      const plate = mesh( latheX( [ [ 0, -h ], [ r - 3, -h ], [ r - 0.8, -h + 0.8 ], [ r, -h + 3 ], [ r, h - 3 ], [ r - 0.8, h - 0.8 ], [ r - 3, h ], [ 0, h ] ], 72 ), mat.cathode, cathode ); plate.userData.rotZ = LX; plate.name = 'cathodePlate';
      mesh( new CylinderGeometry( 8, 8, 8.4, seg( 24 ) ), mat.steel, cathode, new Vector3( -h - 4.2 + 0.1, 0, 0 ) ).rotation.z = Math.PI / 2; // boss on the back, the lead is welded to it
    }
    const anode = new Group(); anode.name = 'anode'; anode.position.copy( L( ( ANODE.x0 + ANODE.x1 ) / 2, ANODE.cy ) ); S.add( anode );
    {
      const t = ANODE.x1 - ANODE.x0, r = ANODE.R, h = t / 2;
      const plate = mesh( latheX( [ [ 0, -h ], [ r - 2.5, -h ], [ r - 0.6, -h + 0.6 ], [ r, -h + 2.5 ], [ r, h - 2.5 ], [ r - 0.6, h - 0.6 ], [ r - 2.5, h ], [ 0, h ] ], 64 ), mat.steel, anode ); plate.userData.rotZ = LX; plate.name = 'anodePlate';
      mesh( new CylinderGeometry( 7, 7, 8.4, seg( 24 ) ), mat.steel, anode, new Vector3( h + 4.2 - 0.1, 0, 0 ) ).rotation.z = Math.PI / 2;
    }
    // inner leads from the electrodes to the collars
    const leadInnerL = mesh( new CylinderGeometry( WIRE_R * 0.9, WIRE_R * 0.9, 172 - ( TUBE.x0 + 7.7 ), 14 ), mat.copper, S, L( ( 172 + TUBE.x0 + 7.7 ) / 2, TUBE.cy ) ); leadInnerL.rotation.z = Math.PI / 2; leadInnerL.name = 'leadInner';
    const leadInnerR = mesh( new CylinderGeometry( WIRE_R * 0.9, WIRE_R * 0.9, ( TUBE.x1 - 7.7 ) - 484, 14 ), mat.copper, S, L( ( 484 + TUBE.x1 - 7.7 ) / 2, TUBE.cy ) ); leadInnerR.rotation.z = Math.PI / 2; leadInnerR.name = 'leadInner';

    // ---- lamp: dark housing with cooling ribs, filter holder and a coloured filter, held by a retort stand ---------------------------------
    const dir2 = new Vector2( FACE_TARGET.x - LAMP.cx, FACE_TARGET.cy - LAMP.cy ).normalize(); // apparatus coordinates (y down)
    const fwd = new Vector3( dir2.x, -dir2.y, 0 );                                               // stage coordinates (y up)
    const lamp = new Group(); lamp.name = 'lamp'; lamp.position.copy( L( LAMP.cx, LAMP.cy ) ); lamp.quaternion.setFromUnitVectors( new Vector3( 1, 0, 0 ), fwd ); S.add( lamp );
    const BODY_A0 = -LAMP.length / 2, BODY_A1 = LAMP.length / 2 - 3, FACE_A = LAMP.length / 2; // body ends 3 px short of the face: the filter fills the last 3
    {
      const r = LAMP.radius, ribs = [];
      for ( const a0 of [ -34, -24, -14 ] ) { ribs.push( [ r, a0 ], [ r + 1.4, a0 + 0.8 ], [ r + 1.4, a0 + 5.2 ], [ r, a0 + 6 ] ); }
      const body = mesh( latheX( [ [ 0, BODY_A0 ], [ r - 7, BODY_A0 ], [ r - 2, BODY_A0 + 2 ], [ r, BODY_A0 + 7 ], ...ribs, [ r, BODY_A1 - 7 ], [ r - 2, BODY_A1 - 2 ], [ r - 4, BODY_A1 ], [ 0, BODY_A1 ] ], 64 ), mat.dark, lamp ); body.userData.rotZ = LX; body.name = 'lampBody';
      const ring = mesh( new TorusGeometry( LAMP.aperture + 1.6, 1.5, 10, seg( 40 ) ), mat.chrome, lamp, new Vector3( BODY_A1 + 1.5, 0, 0 ) ); ring.rotation.y = Math.PI / 2; // holder ring, sitting on the housing's end face
      const filter = mesh( new CylinderGeometry( LAMP.aperture, LAMP.aperture, FACE_A - BODY_A1, seg( 40 ) ), mat.filter, lamp, new Vector3( ( FACE_A + BODY_A1 ) / 2, 0, 0 ) ); filter.rotation.z = Math.PI / 2; filter.castShadow = false; filter.name = 'filter';
      filter.renderOrder = 3;
      // retort stand behind: rod, boom to the back of the housing, foot
      const rx = 450, rz = STAND_Z, boomFrom = L( rx, LAMP.cy, rz ), boomTo = L( LAMP.cx, LAMP.cy, -LAMP.radius - 4.5 );
      const stand = new Group(); stand.name = 'lampStand'; S.add( stand );
      mesh( new CylinderGeometry( 3.4, 3.4, TABLE - LAMP.cy + 3, seg( 20 ) ), mat.chrome, stand, L( rx, ( TABLE + LAMP.cy - 3 ) / 2, rz ) );
      mesh( new CylinderGeometry( 30, 32, 5, seg( 48 ) ), mat.dark, stand, L( rx, TABLE - 2.5, rz ) );
      const boom = mesh( new CylinderGeometry( 2.6, 2.6, boomFrom.distanceTo( boomTo ), seg( 14 ) ), mat.chrome, stand, boomFrom.clone().add( boomTo ).multiplyScalar( 0.5 ) );
      boom.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), boomTo.clone().sub( boomFrom ).normalize() );
      mesh( new SphereGeometry( 4.6, seg( 18 ), seg( 12 ) ), mat.chrome, stand, boomFrom );
      mesh( new SphereGeometry( 4.5, seg( 18 ), seg( 12 ) ), mat.chrome, stand, boomTo );
      blob( rx, rz, 44, 38 );
    }
    const filterPoint = new PointLight( col.light, 0, 520, 1.5 ); filterPoint.position.set( FACE_A + 6, 0, 0 ); lamp.add( filterPoint );

    // ---- tube stand: a ring clamp around the straight part, arm and rod behind ---------------------------------------------------------------
    {
      const stand = new Group(); stand.name = 'tubeStand'; S.add( stand );
      const x = 385, ringR = TUBE.R + 2.4;
      const ring = mesh( new TorusGeometry( ringR, 2.4, 10, seg( 72 ) ), mat.chrome, stand, L( x, TUBE.cy ) ); ring.rotation.y = Math.PI / 2;
      const armLen = -STAND_Z - ringR - 2.4, arm = cylZ( 2.8, armLen, mat.chrome, stand, L( x, TUBE.cy, -ringR - 2.4 - armLen / 2 ) );
      void arm;
      mesh( new CylinderGeometry( 3.4, 3.4, TABLE - TUBE.cy + 3, seg( 20 ) ), mat.chrome, stand, L( x, ( TABLE + TUBE.cy - 3 ) / 2, STAND_Z ) );
      mesh( new CylinderGeometry( 30, 32, 5, seg( 48 ) ), mat.dark, stand, L( x, TABLE - 2.5, STAND_Z ) );
      mesh( new SphereGeometry( 4.6, seg( 18 ), seg( 12 ) ), mat.chrome, stand, L( x, TUBE.cy, STAND_Z ) );
      blob( x, STAND_Z, 44, 38 );
    }

    // ---- instruments: light cases whose front face is the 2D box (z = 0), binding posts on the sides ------------------------------------------------
    const posts = [];
    function instrument( box, name ) {
      const w = box.x1 - box.x0, h = box.y1 - box.y0;
      const rig = new Group(); rig.name = name; rig.position.copy( L( ( box.x0 + box.x1 ) / 2, ( box.y0 + box.y1 ) / 2 ) ); S.add( rig );
      mesh( new RoundedBoxGeometry( w, h, BODY_D, seg( 5 ), 6 ), mat.bezel, rig, new Vector3( 0, 0, -BODY_D / 2 ) );
      const face = new Mesh( own( new PlaneGeometry( w - 9, h - 9 ) ), mat.case ); face.position.set( 0, 0, 0.35 ); face.receiveShadow = true; rig.add( face );
      for ( const sx of [ -1, 1 ] ) { const p = cylX( 4.2, 8, mat.chrome, rig, new Vector3( sx * ( w / 2 + 4 - 0.2 ), L( 0, WALL_Y ).y - rig.position.y, -BODY_D / 2 ), 20 ); p.name = `${name}Post`; posts.push( p ); }
      blob( ( box.x0 + box.x1 ) / 2, -BODY_D / 2, w / 2 + 12, BODY_D / 2 + 14, 0.9 );
      return { rig, face };
    }
    const supply = instrument( POWER, 'supply' ), ammeter = instrument( AMMETER, 'ammeter' );
    // dials on the left of each face (the 2D readout text sits in the middle): the ammeter needle follows the model photocurrent (0..2 uA, the sim's own readout range), the knob the model voltage
    const SWEEP = Math.PI * 1.1, DIAL_R = 15.5;
    const dialTex = ( kind ) => canvasTexture( 160, 160, ( g, w, h ) => {
      const cx = w / 2, cy = h / 2, R = w * 0.46;
      g.fillStyle = hex( col.surface ); g.beginPath(); g.arc( cx, cy, R, 0, Math.PI * 2 ); g.fill();
      g.strokeStyle = hex( col.text ); g.lineWidth = 3.5; g.stroke();
      const n = kind === 'ammeter' ? 4 : 4;
      for ( let i = 0; i <= n * 2; i++ ) {
        const a = ( i / ( n * 2 ) - 0.5 ) * SWEEP - Math.PI / 2, major = i % 2 === 0, r0 = R * ( major ? 0.62 : 0.76 );
        g.lineWidth = major ? 4 : 2.4; g.beginPath(); g.moveTo( cx + Math.cos( a ) * r0, cy + Math.sin( a ) * r0 ); g.lineTo( cx + Math.cos( a ) * R * 0.9, cy + Math.sin( a ) * R * 0.9 ); g.stroke();
      }
    } );
    const needleMat = own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) );
    function dial( parent, x, kind ) {
      const f = new Mesh( own( new PlaneGeometry( DIAL_R * 2, DIAL_R * 2 ) ), own( new MeshBasicMaterial( { map: dialTex( kind ), transparent: true, toneMapped: false, depthWrite: false } ) ) );
      f.position.set( x, 0, 0.55 ); f.renderOrder = 4; f.userData.noPick = true; parent.add( f );
      const needle = new Group(); needle.position.set( x, 0, 0.9 ); parent.add( needle );
      const blade = mesh( new BoxGeometry( 1.4, DIAL_R * 0.82, 0.8 ), needleMat, needle, new Vector3( 0, DIAL_R * 0.41, 0 ) ); blade.castShadow = false;
      mesh( new CylinderGeometry( 2, 2, 1.2, 16 ), mat.chrome, needle ).rotation.x = Math.PI / 2;
      return needle;
    }
    const ammeterNeedle = dial( ammeter.rig, -( AMMETER.x1 - AMMETER.x0 ) / 2 + 20, 'ammeter' );
    const supplyKnobDial = dial( supply.rig, -( POWER.x1 - POWER.x0 ) / 2 + 20, 'supply' );
    // photocurrent range of the sim's ammeter readout (NumberDisplay range 0..2 uA)
    const AMMETER_FULL = 2;

    // ---- leads: insulated wires along the bench to the binding posts, copper at the ends ------------------------------------------------------------
    const leads = new Group(); leads.name = 'leads'; S.add( leads );
    {
      const P = ( x, y, z ) => L( x, y, z );
      const zb = -BODY_D / 2;
      const postL = box => box.x0 - 9.9, postR = box => box.x1 + 9.9; // the cap of the wire touches the outer face of the binding post
      leads.add( roundedTube( [ P( TUBE.x0 - 10.1, TUBE.cy, 0 ), P( 100, TUBE.cy, 0 ), P( 100, 316, 0 ), P( 100, 346, zb ), P( 100, WALL_Y, zb ), P( postL( POWER ), WALL_Y, zb ) ], 16, WIRE_R, mat.dark ) );
      leads.add( roundedTube( [ P( postR( POWER ), WALL_Y, zb ), P( postR( POWER ), WALL_Y - 14, zb ), P( postL( AMMETER ), WALL_Y - 14, zb ), P( postL( AMMETER ), WALL_Y, zb ) ], 5, WIRE_R, mat.jacketRed ) );
      leads.add( roundedTube( [ P( postR( AMMETER ), WALL_Y, zb ), P( 545, WALL_Y, zb ), P( 545, 336, zb ), P( 545, 214, 0 ), P( 545, TUBE.cy, 0 ), P( TUBE.x1 + 10.1, TUBE.cy, 0 ) ], 16, WIRE_R, mat.jacketRed ) );
    }

    // ---- light: lit patch on the cathode, translucent beam from the filter to the patch ------------------------------------------------------------
    const lampFace = L( LAMP.cx + dir2.x * FACE_A, LAMP.cy + dir2.y * FACE_A );               // stage coordinates of the filter's outer face
    const e2 = new Vector3( -fwd.y, fwd.x, 0 ).normalize(), ez = new Vector3( 0, 0, 1 );        // in-plane perpendicular and depth axis of the beam's start ring
    const patchTop = new Vector3( FACE_TARGET.x, -FACE_TARGET.cy + FACE_TARGET.R, 0 ), patchBottom = new Vector3( FACE_TARGET.x, -FACE_TARGET.cy - FACE_TARGET.R, 0 );
    const edgeA = lampFace.clone().addScaledVector( e2, LAMP.aperture ), edgeB = lampFace.clone().addScaledVector( e2, -LAMP.aperture );
    const pairTop = edgeA.distanceTo( patchTop ) + edgeB.distanceTo( patchBottom ) < edgeA.distanceTo( patchBottom ) + edgeB.distanceTo( patchTop ); // same pairing rule as the 2D beam: no crossed rays
    const targetFor = ( rho, th ) => new Vector3( FACE_TARGET.x, -FACE_TARGET.cy + ( pairTop ? 1 : -1 ) * FACE_TARGET.R * rho * Math.cos( th ), FACE_TARGET.R * rho * Math.sin( th ) );
    const startFor = ( rho, th ) => lampFace.clone().addScaledVector( e2, ( LAMP.aperture - 1 ) * rho * Math.cos( th ) ).addScaledVector( ez, ( LAMP.aperture - 1 ) * rho * Math.sin( th ) );
    const beamGroup = new Group(); beamGroup.name = 'beam'; S.add( beamGroup );
    const beamMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide, toneMapped: false } ) );
    {
      const N = seg( 48 ), pos = [], idx = [];
      for ( let i = 0; i < N; i++ ) { const th = i / N * Math.PI * 2; pos.push( ...startFor( 1, th ).toArray() ); }
      for ( let i = 0; i < N; i++ ) { const th = i / N * Math.PI * 2; pos.push( ...targetFor( 1, th ).toArray() ); }
      for ( let i = 0; i < N; i++ ) { const j = ( i + 1 ) % N; idx.push( i, j, N + i, j, N + j, N + i ); }
      const g = own( new BufferGeometry() ); g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); g.setIndex( idx );
      const cone = new Mesh( g, beamMat ); cone.renderOrder = 4; cone.userData.noPick = true; beamGroup.add( cone );
    }
    const patchMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false } ) );
    const patch = new Mesh( own( new PlaneGeometry( FACE_TARGET.R * 2, FACE_TARGET.R * 2 ) ), patchMat ); // textured to a soft disc below
    patch.material.map = canvasTexture( 128, 128, ( g, w, h ) => { const white = new Color( 1, 1, 1 ), gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 ); gr.addColorStop( 0, withAlpha( white, 1 ) ); gr.addColorStop( 0.7, withAlpha( white, 0.85 ) ); gr.addColorStop( 1, withAlpha( white, 0 ) ); g.fillStyle = gr; g.fillRect( 0, 0, w, h ); } );
    patch.rotation.y = Math.PI / 2; patch.position.set( FACE_TARGET.x + 0.4, -FACE_TARGET.cy, 0 ); patch.renderOrder = 5; patch.userData.noPick = true; beamGroup.add( patch );

    // ---- photons and photoelectrons: instanced, driven by the model readout and derive.mjs -----------------------------------------------------------
    const photonsGroup = new Group(); photonsGroup.name = 'photons'; S.add( photonsGroup );
    const electronsGroup = new Group(); electronsGroup.name = 'electrons'; S.add( electronsGroup );
    const photonCore = kit.instances( own( new SphereGeometry( 1, seg( 14 ), seg( 10 ) ) ), own( new MeshBasicMaterial( { toneMapped: false } ) ), MAX_PHOTONS );
    const photonHalo = kit.instances( own( new SphereGeometry( 1, seg( 12 ), seg( 8 ) ) ), own( new MeshBasicMaterial( { transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false } ) ), MAX_PHOTONS );
    for ( const m of [ photonCore, photonHalo ] ) { m.userData.noPick = true; m.renderOrder = m === photonHalo ? 5 : 3; photonsGroup.add( m ); m.setColorAt( 0, new Color() ); }
    const electronCore = kit.instances( own( new SphereGeometry( 1, seg( 16 ), seg( 12 ) ) ), own( new MeshStandardMaterial( { color: col.electron, emissive: col.electron, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0 } ) ), MAX_ELECTRONS );
    const electronHalo = kit.instances( own( new SphereGeometry( 1, seg( 12 ), seg( 8 ) ) ), own( new MeshBasicMaterial( { color: col.electron, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false } ) ), MAX_ELECTRONS );
    for ( const m of [ electronCore, electronHalo ] ) { m.userData.noPick = true; m.renderOrder = m === electronHalo ? 5 : 3; electronsGroup.add( m ); }
    // the photon meshes keep the neutral default base colour: the tint is the per-instance photon colour
    const mtx = new Matrix4(), quat = new Quaternion(), pos3 = new Vector3(), scl = new Vector3(), xAxis = new Vector3( 1, 0, 0 ), dirV = new Vector3();

    // ---- labels for 「돌려 보기」 (the 2D text stays where it is, the 3D labels turn with the apparatus view) ----------------------------------------------
    const labels = [];
    function label( getText, at, scale = 0.5, size = 22 ) {
      const c = document.createElement( 'canvas' ); c.width = 512; c.height = 128;
      const tex = new CanvasTexture( c ); tex.colorSpace = SRGBColorSpace;
      const sp = new Sprite( own( new SpriteMaterial( { map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
      sp.position.copy( at ); sp.renderOrder = 30; sp.userData.noPick = true; sp.visible = false; S.add( sp );
      const entry = { sp, tex, c, text: null, getText, scale, size, empty: false };
      labels.push( entry ); return entry;
    }
    const drawLabel = e => {
      const t = e.getText();
      if ( t === e.text ) { return; }
      e.text = t; e.empty = t === ''; const g = e.c.getContext( '2d' ); g.clearRect( 0, 0, 512, 128 );
      g.font = `600 ${e.size * 2}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = Math.min( 500, g.measureText( t ).width + 28 );
      g.fillStyle = withAlpha( col.surface, 0.9 ); g.beginPath(); g.roundRect( 256 - w / 2, 28, w, 72, 14 ); g.fill();
      g.strokeStyle = withAlpha( col.line, 1 ); g.lineWidth = 2; g.stroke();
      g.fillStyle = hex( col.text ); g.fillText( t, 256, 66 );
      e.tex.needsUpdate = true;
      e.sp.scale.set( 512 * e.scale * 0.5, 128 * e.scale * 0.5, 1 );
    };
    const nodeText = ( id, i = 0 ) => () => { const n = kit.node( id ); const list = textNodes( n ); return list[ i ] ? plainText( list[ i ] ) : ''; };
    label( nodeText( 'cathodeLabel' ), L( 186, TUBE.cy + TUBE.R + 20, 0 ), 0.5 );
    label( nodeText( 'anodeLabel' ), L( 471, TUBE.cy + TUBE.R + 20, 0 ), 0.5 );
    label( nodeText( 'cathodeSign' ), L( 187, CATHODE.cy - CATHODE.R - 12, 0 ), 0.42, 26 );
    label( nodeText( 'anodeSign' ), L( 471, ANODE.cy - ANODE.R - 12, 0 ), 0.42, 26 );
    label( nodeText( 'lampLabel' ), new Vector3( LAMP.cx, -LAMP.cy, LAMP.radius + 8 ), 0.45 );
    const supplyLabel = label( () => textNodes( kit.node( 'supplyContent' ) ).map( plainText ).join( '  ' ), new Vector3( ( POWER.x0 + POWER.x1 ) / 2 + 8, -WALL_Y, 8 ), 0.5 );
    label( () => textNodes( kit.node( 'ammeterContent' ) ).map( plainText ).join( '  ' ), new Vector3( ( AMMETER.x0 + AMMETER.x1 ) / 2 + 8, -WALL_Y, 8 ), 0.5 );

    // ---- per-frame state ---------------------------------------------------------------------------------------------------------------------------------
    const rnd = lcg( 20260725 );
    /** @type {{ x: number, y: number, z: number, ax: number, ay: number, az: number, tx: number, ty: number, tz: number, travelled: number, dist: number }[]} */
    let photons = [];
    /** electrons: aimed ones move on the axis (derive electronStep), the others drift in a straight line until they hit the glass */
    let electrons = [];
    let photonDebt = 0, electronCount = 0, lastTime = performance.now();
    const photonColor = new Color( col.light ); // follows the model's wavelength: read from the 2D beam's fill (PhET's VisibleColor), grey outside the visible band
    let colorKey = '';
    const readBeamColor = () => {
      const f = kit.node( 'beam2d' ).fill;
      if ( f && typeof f === 'object' && 'r' in f ) { return `${f.r},${f.g},${f.b}`; }
      return String( f );
    };
    const applyBeamColor = () => {
      const f = kit.node( 'beam2d' ).fill;
      if ( f && typeof f === 'object' && 'r' in f ) { photonColor.setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
    };
    let metalKey = '';
    const metalColor = sym => {
      const c = col.metal.clone();
      switch ( sym ) {
        case 'Cu': return col.copper.clone().lerp( col.metal, 0.12 );
        case 'Cs': return col.metal.clone().lerp( col.light, 0.62 );
        case 'Na': return col.metal.clone().lerp( col.plastic, 0.55 );
        case 'Zn': return col.metal.clone().lerp( col.negative, 0.1 ).lerp( col.rubber, 0.12 );
        case 'Pt': return col.metal.clone().lerp( col.plastic, 0.3 );
        default: return c;
      }
    };
    // values the checks read back (kit.register value)
    let vPhotons = 0, vAimed = 0, vEnergy = 0, vFlow = 0, vAmmeter = 0, vSupply = 0;
    let cacheEnergyKey = null, cacheFlowKey = null, vAnodeShare = 0;

    kit.register( 'tube', tube, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'cathode', cathode, { anchor: [ 0, 0, 0 ], value: () => vEnergy } );
    kit.register( 'anode', anode, { anchor: [ 0, 0, 0 ], value: () => vFlow } );
    kit.register( 'lamp', lamp, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'beam', beamGroup, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'photons', photonsGroup, { anchor: [ 0, 0, 0 ], value: () => vPhotons } );
    kit.register( 'electrons', electronsGroup, { anchor: [ 0, 0, 0 ], value: () => vAimed } );
    kit.register( 'supply', supply.rig, { anchor: [ 0, 0, 0 ], value: () => vSupply } );
    kit.register( 'ammeter', ammeter.rig, { anchor: [ 0, 0, 0 ], value: () => vAmmeter } );

    // the supply's readout on a phone in 「돌려 보기」: the printed 3D digits are ~4 px there, so the same PhET text also goes on a
    // screen-space plate beside the bench with a leader line (readout-callout.mjs decides when and where)
    const readout = createReadoutCallout( kit, { T, col, own, css: hex, withAlpha }, {
      label: supplyLabel, apparatus: kit.node( 'apparatus' ), bench: [ tube, lamp, supply.rig, ammeter.rig ],
      case: { obj: supply.rig, w: POWER.x1 - POWER.x0, h: POWER.y1 - POWER.y0 },
      text: () => readoutText( textNodes( kit.node( 'supplyContent' ) ).map( plainText ) )
    } );

    applyShear( 1 );
    // compile every shader now, with the light-dependent parts shown once: the first frame with the light on must not stall on compiling (software GL takes seconds per program)
    { beamGroup.visible = true; try { renderer.compile( kitScene, kit.camera ); } catch ( e ) { /* the first frame compiles instead */ } beamGroup.visible = false; }
    const x0e = CATHODE.x1 + ELECTRON_R;
    const spawnPhoton = () => {
      const rho = Math.sqrt( rnd() ), th = rnd() * Math.PI * 2;
      const a = startFor( rho, th ), b = targetFor( rho, th ), d = b.clone().sub( a ), dist = d.length();
      photons.push( { x: a.x, y: a.y, z: a.z, ax: d.x / dist, ay: d.y / dist, az: d.z / dist, tx: b.x, ty: b.y, tz: b.z, travelled: 0, dist } );
    };

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.05, ( now - lastTime ) / 1000 ); lastTime = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }

        const on = !!k.read( 'lightOn' ), intensity = k.read( 'intensity' ) || 0, volts = k.read( 'voltage' ) || 0, kMax = k.read( 'kMax' );
        const photonRate = k.read( 'photonRate' ) || 0, current = k.read( 'photocurrent' ) || 0, sym = k.read( 'metal' );
        const drawRate = photonDrawRate( photonRate );
        const emits = kMax !== null && kMax > 0;

        // colours follow the model: photon colour from the wavelength (PhET's), cathode metal from the selected metal
        const ck = readBeamColor(); if ( ck !== colorKey ) { colorKey = ck; applyBeamColor(); }
        if ( sym !== metalKey ) { metalKey = sym; mat.cathode.color.copy( metalColor( sym ) ); }
        const lit = on && intensity > 0;
        beamGroup.visible = lit;
        const flux = intensity / 100;
        beamMat.color.copy( photonColor ); beamMat.opacity = 0.05 + 0.16 * flux;
        patchMat.color.copy( photonColor ); patchMat.opacity = 0.18 + 0.5 * flux;
        mat.filter.color.copy( on ? photonColor : col.glass ); mat.filter.emissive.copy( photonColor ); mat.filter.emissiveIntensity = on ? 0.9 : 0;
        filterPoint.color.copy( photonColor ); filterPoint.intensity = on ? 1500 * ( 0.25 + 0.75 * flux ) : 0;

        // photons: a stream whose rate is proportional to the model's photon rate (scaled down), flying from the filter to a point of the lit patch
        photonDebt += drawRate * dt;
        while ( photonDebt >= 1 ) { photonDebt -= 1; if ( photons.length < MAX_PHOTONS ) { spawnPhoton(); } }
        const aimedP = aimedFraction( volts );
        const alive = [];
        for ( const p of photons ) {
          p.travelled += 240 * dt;
          if ( p.travelled >= p.dist ) { // lands: with hf > W (kMax defined) it frees one electron
            if ( emits && electrons.length < MAX_ELECTRONS ) {
              const e = emittedElectron( electronCount++, kMax, aimedP );
              if ( e.aimed ) { electrons.push( { aimed: true, x: 0, v: SPEED_PER_SQRT_EV * Math.sqrt( e.energy ), y: p.ty, z: p.tz, age: 0 } ); }
              else {
                const ang = 0.5 + 0.5 * rnd(), az = rnd() * Math.PI * 2, v = SPEED_PER_SQRT_EV * Math.sqrt( e.energy );
                electrons.push( { aimed: false, px: x0e, py: p.ty, pz: p.tz, vx: v * Math.cos( ang ), vy: v * Math.sin( ang ) * Math.cos( az ), vz: v * Math.sin( ang ) * Math.sin( az ), age: 0 } );
              }
            }
            continue;
          }
          alive.push( p );
        }
        photons = alive;
        photonCore.count = photonHalo.count = photons.length;
        photons.forEach( ( p, i ) => {
          const t = p.travelled;
          pos3.set( p.x + p.ax * t, p.y + p.ay * t, p.z + p.az * t );
          quat.setFromUnitVectors( xAxis, dirV.set( p.ax, p.ay, p.az ) );
          mtx.compose( pos3, quat, scl.set( PHOTON_HALF, PHOTON_R, PHOTON_R ) ); photonCore.setMatrixAt( i, mtx );
          mtx.compose( pos3, quat, scl.set( PHOTON_HALF + 3, PHOTON_R * 2.4, PHOTON_R * 2.4 ) ); photonHalo.setMatrixAt( i, mtx );
          photonCore.setColorAt( i, photonColor ); photonHalo.setColorAt( i, photonColor );
        } );
        photonCore.instanceMatrix.needsUpdate = photonHalo.instanceMatrix.needsUpdate = true;
        if ( photonCore.instanceColor ) { photonCore.instanceColor.needsUpdate = photonHalo.instanceColor.needsUpdate = true; }

        // electrons: aimed ones follow derive.electronStep on the axis (they decelerate and turn back exactly when the model's stopping voltage says so)
        const keep = [];
        for ( const e of electrons ) {
          e.age += dt;
          if ( e.aimed ) {
            const r = electronStep( e, volts, dt, GAP );
            e.x = r.x; e.v = r.v;
            if ( r.fate !== null || e.age > 30 ) { continue; }
          } else {
            e.px += e.vx * dt; e.py += e.vy * dt; e.pz += e.vz * dt;
            const rad = Math.hypot( e.py + TUBE.cy, e.pz ), wall = tubeRadiusAt( e.px, TUBE.R - GLASS_WALL ) - ELECTRON_R;
            if ( rad >= wall || e.px >= ANODE.x0 - ELECTRON_R || e.age > 30 ) { continue; }
          }
          keep.push( e );
        }
        electrons = keep;
        electronCore.count = electronHalo.count = electrons.length;
        electrons.forEach( ( e, i ) => {
          if ( e.aimed ) { pos3.set( x0e + e.x, e.y, e.z ); } else { pos3.set( e.px, e.py, e.pz ); }
          mtx.compose( pos3, quat.identity(), scl.setScalar( ELECTRON_R ) ); electronCore.setMatrixAt( i, mtx );
          mtx.compose( pos3, quat.identity(), scl.setScalar( ELECTRON_R * 2.3 ) ); electronHalo.setMatrixAt( i, mtx );
        } );
        electronCore.instanceMatrix.needsUpdate = electronHalo.instanceMatrix.needsUpdate = true;

        // dials: needle = model photocurrent, knob = model voltage (0..2 uA and -10..10 V like the sim's own readouts)
        vAmmeter = gaugeAngle( current, 0, AMMETER_FULL, SWEEP );
        vSupply = gaugeAngle( volts, -10, 10, SWEEP );
        ammeterNeedle.rotation.z = -vAmmeter; supplyKnobDial.rotation.z = -vSupply;

        // checked values: drawn photon rate, aimed share, mean energy of the electron batch, electrons per second that the batch brings to the anode
        vPhotons = drawRate; vAimed = aimedP;
        const ek = emits ? kMax : null;
        if ( ek !== cacheEnergyKey ) { cacheEnergyKey = ek; let s = 0; if ( emits ) { for ( let n = 0; n < ENSEMBLE; n++ ) { s += emittedElectron( n, kMax, 1 ).energy; } } vEnergy = s / ENSEMBLE; }
        const fk = `${ek}|${volts}`;
        if ( fk !== cacheFlowKey ) { cacheFlowKey = fk; vAnodeShare = anodeShare( ek, volts, GAP ); }
        vFlow = drawRate * ( emits ? COLLECTION.quantumYield : 0 ) * vAnodeShare;

        // labels in 「돌려 보기」 only (in 「고정」 the 2D text is on screen)
        for ( const l of labels ) { const show = k.mode === 'orbit'; if ( show ) { drawLabel( l ); } l.sp.visible = show && !l.empty; }
        readout.update( k.mode );
      },
      dispose() {
        renderer.shadowMap.type = envBefore.shadowType; renderer.shadowMap.needsUpdate = true; kitScene.environment = envBefore.environment; kitScene.environmentIntensity = envBefore.intensity;
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        envTarget.dispose();
        for ( const l of labels ) { l.tex.dispose(); }
        readout.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
