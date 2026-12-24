// faradays-law as a real-time 3D lab bench. World units are layout pixels of the PhET screen (y up); everything that
// has a 2D counterpart follows that node (kit.follow) or is read from the model (kit.read). Read-only: the scene
// never writes the model. Physics: derive.mjs (field lines, flux through the coil, PhET's halo and needle constants).
import {
  Group, Mesh, Color, Vector3, Vector2, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PointLight,
  CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, TubeGeometry, CatmullRomCurve3, CurvePath, LineCurve3, QuadraticBezierCurve3,
  LatheGeometry, ConeGeometry, CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, Sprite, SpriteMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, Shape, ExtrudeGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fieldLineMeridians, fluxThroughCoil, GLOW, NEEDLE } from './derive.mjs';

const TABLE = 394;           // layout y of the bench top where things stand (above the PhET control strip, which starts near 420)
const SHEAR = { x: 0.2, y: -0.34 }; // 「고정」 view: z = 0 stays on the 2D layout, depth shows as oblique parallax
// The model keeps the magnet out of a coil only where its top and bottom strips are (bottom coil x 417..480, top coil x 415..447, see
// FaradaysLawModel restricted bounds); beside them the magnet may overlap the coil's picture. A 3D coil as long as the picture (4 x 22 px)
// would be cut by the magnet there, so the winding is tight enough (pitch 14 px, wire diameter 11 px) that every top and bottom
// crossing of the wire, and both ends, lie inside those strips, and it is centred on them (COIL_SHIFT: layout px from the model's x).
const WIRE_R = 5.5, COIL_PITCH = 14, TUBE_R = 2.4, COIL_SHIFT = { bottom: 4.5, top: 12.5 };
// Depth lanes (z, layout px). The PhET model lets the magnet go anywhere on the screen, so the magnet owns the lane
// |z| < MAG_LANE and everything else stands BEHIND it: bulb, voltmeter, stands and the table runs of the leads. Only the
// coils reach into the lane (the magnet goes through them on their axis). The leads reach the coil ends from behind.
const MAG_LANE = 16;          // half depth of the magnet (it is as deep as it is tall) plus its rounding
const BZ = -60;               // bulb assembly: globe radius 34 + base radius 32 keep it 10 px behind the magnet's back face
const MZ = -42;               // voltmeter body centre: its front (face z = -23, needle hub -17.5 - 3.4) stays behind the magnet's back face
const LANE_RED = -28, LANE_BLACK = -98, LANE_LINK = -70; // table runs of the red, black and coil-to-coil leads
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** Rounded polyline as a tube: corners replaced by quadratic arcs of radius r. */
function roundedTube( pts, r, tubeR, mat ) {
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
  const mesh = new Mesh( new TubeGeometry( path, Math.max( 32, pts.length * 28 ), tubeR, 10, false ), mat );
  mesh.castShadow = true; mesh.receiveShadow = true;
  for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( new SphereGeometry( tubeR, 12, 8 ), mat ); cap.position.copy( p ); cap.castShadow = true; mesh.add( cap ); }
  return mesh;
}

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      copper: C( T.physics.copper ), north: C( T.physics.magnetN ), south: C( T.physics.magnetS ), light: C( T.physics.light ), energy: C( T.physics.energy ),
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ),
      surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment (reflections for copper, chrome, glass and paint) -------------------------------------------------
    const kitWorld = window.__bsshsKit && window.__bsshsKit.world;
    let envTarget = null;
    if ( kitWorld ) {
      const pm = new PMREMGenerator( kitWorld.renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      kitWorld.scene.environment = envTarget.texture;
      kitWorld.scene.environmentIntensity = 0.45;
      pm.dispose();
    }
    // the kit's default light rig is tuned for flat colours: scale it for painted metal and glass (restored on dispose)
    const rig = [];
    if ( kitWorld ) {
      kitWorld.renderer.shadowMap.type = VSMShadowMap; // soft contact shadows
      kitWorld.renderer.shadowMap.needsUpdate = true;
      for ( const l of kitWorld.scene.children ) {
        if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.3; }
        else if ( l.isDirectionalLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= l.castShadow ? 0.9 : 0.45; if ( l.castShadow ) { rig.push( [ l, l.intensity, l.position.clone() ] ); l.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); l.shadow.radius = 7; l.shadow.blurSamples = 16; l.shadow.bias = -0.0004; } }
      }
    }

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      copper: phys( col.copper, { metalness: 1, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.2, envMapIntensity: 1.25 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
      dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      jacketBlue: phys( col.negative, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      acrylic: phys( col.glass, { roughness: 0.08, transparent: true, opacity: 0.3, clearcoat: 1, envMapIntensity: 1.3, depthWrite: false } ),
      paintN: phys( col.north, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
      paintS: phys( col.south, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
      glass: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) ),
      bakelite: phys( col.rubber, { roughness: 0.3, clearcoat: 0.8 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- stages: followed frames with y up and the oblique 「고정」 shear ---------------------------------------------
    const stages = [];
    // `sh.zf` is the plane that stays where the 2D art is (z = 0 for the scene, the magnet's FRONT face for the magnet, see MAGNET_SHEAR)
    const makeStage = ( parent, sh = { ...SHEAR, zf: 0 } ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); stages.push( g ); return g; };
    let shear = 1;
    const applyShear = k => { for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, -sh.x * k * sh.zf,  0, -1, -sh.y * k, sh.y * k * sh.zf,  0, 0, 1, 0,  0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; } };
    const frame = ( nodeId, sh ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, sh ) }; };
    const lay = frame( 'view' ); // layout coordinates
    const S = lay.stage;

    // ---- seamless studio: gradient sphere behind everything, contact shadows on an invisible floor -----------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { // vertex colours: top -> bottom of the sphere; the visible band (|y| < 0.15 r) carries the whole gradient
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000 / 0.5 * 1.0, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3000, 1800 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 420, TABLE, -150 ) ); floor.receiveShadow = true; S.add( floor );
    // a lit pool of bench top under the apparatus, fading out in every direction (no edge, no horizon line)
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    // painted like the backdrop (opaque pass, no depth test, normal alpha blending): something that sinks below the bench top, as the
    // magnet can (the model lets it reach y = 489 while the bench is at 394), is never veiled by the pool
    const pool = new Mesh( own( new PlaneGeometry( 1900, 1100 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 430, TABLE + 1, -80 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );
    const blobTexture = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.text, 0.55 ) ); gr.addColorStop( 0.55, withAlpha( col.text, 0.2 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blob = ( x, z, rx, rz, a = 1, parent = S ) => {
      const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
      m.rotation.x = -Math.PI / 2; m.position.copy( L( x, TABLE - 0.5, z ) ); m.renderOrder = -5; parent.add( m );
    };

    // ---- bulb: glass globe, tungsten filament, lamp holder, post -----------------------------------------------------
    const bulbBase = new Vector2( 185, 200 ); // holder centre (layout): globe to the left, holder to the right, as in the 2D art
    const bulb = new Group(); bulb.name = 'bulb'; bulb.position.z = BZ; S.add( bulb );
    const profile = [ [ 14, 0 ], [ 15, 5 ], [ 19, 14 ], [ 27, 28 ], [ 32.5, 43 ], [ 34, 57 ], [ 30, 69 ], [ 21, 77 ], [ 10, 82 ], [ 0, 84 ] ].map( ( [ r, a ] ) => new Vector2( r, a ) );
    const globeGeo = new LatheGeometry( profile, 64 ); globeGeo.rotateZ( Math.PI / 2 );
    const globe = mesh( globeGeo, mat.glass, bulb, L( 162, 200 ) ); globe.castShadow = false; globe.renderOrder = 2; globe.userData.rotZ = Math.PI / 2;
    const fil = [];
    for ( let i = 0; i <= 200; i++ ) { const t = i / 200, a = t * 12 * Math.PI * 2; fil.push( L( 116 + 3.2 * Math.cos( a ), 180 + 40 * t, 3.2 * Math.sin( a ) ) ); }
    mesh( new TubeGeometry( new CatmullRomCurve3( fil ), 400, 0.9, 6 ), mat.tungsten, bulb );
    for ( const sy of [ 180, 220 ] ) { // support wires from the stem to the filament ends
      mesh( new TubeGeometry( new CatmullRomCurve3( [ L( 162, 200 + ( sy - 200 ) * 0.25 ), L( 140, 200 + ( sy - 200 ) * 0.7 ), L( 116, sy ) ] ), 24, 0.9, 6 ), mat.chrome, bulb );
    }
    const holderGeo = new LatheGeometry( [ [ 0, 0 ], [ 17.5, 0 ], [ 17.5, 7 ], [ 15.5, 8 ], [ 17.5, 9 ], [ 17.5, 20 ], [ 15.5, 21 ], [ 17.5, 22 ], [ 17.5, 27 ], [ 0, 27 ] ].map( ( [ r, a ] ) => new Vector2( r, a ) ), 48 );
    holderGeo.rotateZ( -Math.PI / 2 );
    mesh( holderGeo, mat.chrome, bulb, L( 162, 200 ) ).userData.rotZ = -Math.PI / 2;
    const capGeo = new LatheGeometry( [ [ 0, 0 ], [ 15, 0 ], [ 15, 8 ], [ 12, 17 ], [ 6, 21 ], [ 0, 22 ] ].map( ( [ r, a ] ) => new Vector2( r, a ) ), 48 );
    capGeo.rotateZ( -Math.PI / 2 );
    mesh( capGeo, mat.bakelite, bulb, L( 185, 200 ) ).userData.rotZ = -Math.PI / 2;
    const postTop = 216;
    mesh( new CylinderGeometry( 4, 4, TABLE - postTop, 24 ), mat.chrome, bulb, L( bulbBase.x, ( TABLE + postTop ) / 2 ) );
    mesh( new TorusGeometry( 5, 1.4, 8, 24 ), mat.chrome, bulb, L( bulbBase.x, postTop - 1 ) ).rotation.x = Math.PI / 2;
    const base = mesh( new CylinderGeometry( 30, 32, 4, 56 ), mat.dark, bulb, L( bulbBase.x, TABLE - 2 ) );
    mesh( new TorusGeometry( 29, 1, 8, 56 ), mat.chrome, bulb, L( bulbBase.x, TABLE - 3.5 ) ).rotation.x = Math.PI / 2;
    blob( bulbBase.x, BZ, 46, 38 );

    // glow: a warm halo whose radius is PhET's (5 * 20 |V|, hidden below scale 0.1), a filament emission and a light
    const haloTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const c0 = col.light.clone().lerp( col.surface, 0.8 ), c1 = col.light;
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c0, 0.9 ) ); gr.addColorStop( 0.16, withAlpha( c1, 0.5 ) ); gr.addColorStop( 0.5, withAlpha( c1, 0.14 ) ); gr.addColorStop( 1, withAlpha( c1, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const glow = new Group(); glow.position.copy( L( 116, 200, BZ + 4 ) ); S.add( glow );
    const halo = new Sprite( own( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) ) );
    halo.renderOrder = 20; glow.add( halo );
    const bulbLight = new PointLight( col.light, 0, 700, 1.4 ); bulbLight.position.set( 0, 0, 22 ); glow.add( bulbLight );
    let lastScale = 1; // PhET keeps the halo's previous scale while it is hidden
    let glowDiameter = 0;
    kit.register( 'bulbGlow', glow, { anchor: [ 0, 0, 0 ], value: () => glowDiameter } );
    kit.register( 'bulbGlowOn', glow, { anchor: [ 0, 0, 0 ] } );
    // ---- coils: enamelled copper wire wound on nothing, resting in acrylic cradles -----------------------------------
    const coilNodeB = kit.node( 'coilBack' ).localBounds;
    const R = coilNodeB.height / 2 - WIRE_R;
    function makeCoil( turns, cx, cy ) {
      const g = new Group(); g.name = 'coil'; g.position.copy( L( cx, cy ) );
      const n = turns * 72, len = COIL_PITCH * turns, pts = [];
      for ( let i = 0; i <= n; i++ ) { const t = i / n, a = Math.PI + t * turns * Math.PI * 2; pts.push( new Vector3( -len / 2 + len * t, R * Math.cos( a ), R * Math.sin( a ) ) ); }
      mesh( new TubeGeometry( new CatmullRomCurve3( pts ), n * 2, WIRE_R, 16 ), mat.copper, g );
      g.userData.ends = [ L( cx - len / 2, cy + R ), L( cx + len / 2, cy + R ) ]; // layout points where the wire leaves the last/first ring (bottom of the ring)
      g.userData.len = len;
      return g;
    }
    const bPos = kit.read( 'bottomCoilPos' ), tPos = kit.read( 'topCoilPos' );
    const bcx = bPos.x + COIL_SHIFT.bottom, bcy = bPos.y;
    const tcx = tPos.x + COIL_SHIFT.top, tcy = tPos.y;
    const coilB = makeCoil( kit.read( 'bottomLoops' ), bcx, bcy ); S.add( coilB );
    const coilT = makeCoil( kit.read( 'topLoops' ), tcx, tcy );
    const topGroup = new Group(); topGroup.name = 'topStand'; topGroup.add( coilT ); S.add( topGroup );
    for ( const dx of [ -18, 18 ] ) { // acrylic cradles under the bottom coil (the lead risers at the coil ends, x = +-28, stay clear of them)
      const h = TABLE - ( bcy + R + WIRE_R );
      const cradle = mesh( new RoundedBoxGeometry( 12, h + 2, 40, 3, 2.5 ), mat.acrylic, S, L( bcx + dx, TABLE - ( h + 2 ) / 2 ) ); cradle.castShadow = true; cradle.name = 'cradle';
      blob( bcx + dx, 0, 16, 28, 0.8 );
    }
    { // retort stand behind the top coil: rod, boom and foot
      const rx = tcx, rz = -120, h = TABLE - tcy;
      mesh( new CylinderGeometry( 3, 3, h, 20 ), mat.chrome, topGroup, L( rx, ( TABLE + tcy ) / 2, rz ) );
      mesh( new CylinderGeometry( 28, 30, 5, 48 ), mat.dark, topGroup, L( rx, TABLE - 2.5, rz ) );
      const boom = mesh( new CylinderGeometry( 2.6, 2.6, -rz - R, 16 ), mat.chrome, topGroup, L( rx, tcy, rz / 2 - R / 2 ) ); boom.rotation.x = Math.PI / 2;
      mesh( new SphereGeometry( 4.5, 20, 14 ), mat.chrome, topGroup, L( rx, tcy, rz ) );
      blob( rx, rz, 42, 36 );
    }
    kit.register( 'topCoil', topGroup, { anchor: [ tcx, -tcy, 0 ] } );

    // ---- leads: insulated wire along the bench to the coil ends ------------------------------------------------------
    const leadsOne = new Group(), leadsTwo = new Group(); leadsOne.name = 'leadsOne'; leadsTwo.name = 'leadsTwo'; S.add( leadsOne, leadsTwo );
    const [ bStart, bEnd ] = coilB.userData.ends, [ tStart, tEnd ] = coilT.userData.ends;
    const yb = TABLE - TUBE_R - 0.5;
    const holderRed = L( 171, 213, BZ + 8.5 ), holderDark = L( 199, 213, BZ - 8.5 ); // terminals on the underside of the lamp holder (radius 17.5, the wire ends 2 px inside)
    const redLead = () => roundedTube( [ holderRed, L( 171, 240, BZ + 8.5 ), L( 171, 262, LANE_RED ), L( 171, yb, LANE_RED ), L( bEnd.x, yb, LANE_RED ), L( bEnd.x, -bEnd.y - 3, -4 ), bEnd ], 14, TUBE_R, mat.jacketRed );
    leadsOne.add( redLead() );
    leadsOne.add( roundedTube( [ holderDark, L( 199, 236, BZ - 8.5 ), L( 199, 258, LANE_BLACK ), L( 199, yb, LANE_BLACK ), L( bStart.x, yb, LANE_BLACK ), L( bStart.x, -bStart.y - 3, -8 ), bStart ], 14, TUBE_R, mat.dark ) );
    leadsTwo.add( redLead() );
    leadsTwo.add( roundedTube( [ holderDark, L( 199, 236, BZ - 8.5 ), L( 215, 196, LANE_LINK - 6 ), L( tStart.x - 6, -tStart.y + 10, LANE_LINK ), tStart ], 14, TUBE_R, mat.dark ) );
    leadsTwo.add( roundedTube( [ tEnd, L( tEnd.x + 8, -tEnd.y + 22, -20 ), L( tEnd.x + 20, 280, LANE_LINK ), L( tEnd.x + 20, yb, LANE_LINK ), L( bStart.x, yb, LANE_LINK ), L( bStart.x, -bStart.y - 3, -8 ), bStart ], 16, TUBE_R, mat.dark ) );
    kit.register( 'twoCoilLeads', leadsTwo, { anchor: [ 0, 0, 0 ] } );

    // ---- voltmeter -----------------------------------------------------------------------------------------------------
    const mf = frame( 'meter' ), vm = mf.stage;
    const meterB = kit.node( 'meterBody' ).bounds; // parent (meter) coordinates
    const MW = meterB.width, MH = meterB.height, MD = 38;
    const meterGroup = new Group(); meterGroup.name = 'meter'; meterGroup.position.z = MZ; vm.add( meterGroup );
    mesh( new RoundedBoxGeometry( MW, MH, MD, 5, 9 ), mat.dark, meterGroup, new Vector3( meterB.centerX, -meterB.centerY, 0 ) );
    const dial = canvasTexture( 528, 288, ( g, w, h ) => { // 132 x 72 px readout, 4 texels per px
      const k = 4, px = 66 * k, py = 61.5 * k, rad = 55 * k;
      g.fillStyle = hex( col.surface ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hex( col.text ); g.lineCap = 'round';
      for ( let d = -90; d <= 90; d += 7.5 ) {
        const a = d * Math.PI / 180, major = d % 45 === 0, mid = d % 15 === 0;
        const r0 = rad - ( major ? 12 : mid ? 8 : 5 ) * k;
        g.lineWidth = ( major ? 2.6 : 1.4 ) * k / 2;
        g.beginPath(); g.moveTo( px + Math.sin( a ) * r0, py - Math.cos( a ) * r0 ); g.lineTo( px + Math.sin( a ) * rad, py - Math.cos( a ) * rad ); g.stroke();
      }
      g.lineWidth = 1.6 * k / 2; g.beginPath(); g.arc( px, py, rad, Math.PI, 0 ); g.stroke();
      g.fillStyle = hex( col.positive ); g.font = `700 ${14 * k}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( '+', px + 28 * k, py - 30 * k );
      g.fillStyle = hex( col.negative ); g.fillText( '−', px - 28 * k, py - 30 * k );
      g.fillStyle = hex( col.text ); g.font = `700 ${11 * k}px ${T.fontStack}`; g.fillText( 'V', px, py - 22 * k );
    } );
    const face = new Mesh( own( new PlaneGeometry( 132, 72 ) ), own( new MeshBasicMaterial( { map: dial, toneMapped: false } ) ) );
    face.position.set( 0, 5, MD / 2 + 0.2 ); meterGroup.add( face );
    const pane = mesh( new PlaneGeometry( 132, 72 ), mat.glass, meterGroup, new Vector3( 0, 5, MD / 2 + 4 ) ); pane.castShadow = false; pane.renderOrder = 3;
    for ( const [ id, m ] of [ [ 'meterPlus', mat.jacketRed ], [ 'meterMinus', mat.jacketBlue ] ] ) {
      const t = kit.node( id ).translation;
      const post = mesh( new CylinderGeometry( 7, 8, 14, 28 ), mat.chrome, meterGroup, new Vector3( t.x, -t.y, 0 ) );
      mesh( new CylinderGeometry( 4.6, 4.6, 5, 24 ), m, meterGroup, new Vector3( t.x, -t.y - 6, 0 ) );
      post.castShadow = true;
    }
    { // blue leads from the binding posts to the lamp holder
      const mp = kit.node( 'meterPlus' ).translation, mm = kit.node( 'meterMinus' ).translation;
      const mc = kit.node( 'meter' ), g = mc.getLocalToGlobalMatrix(), vg = view.getLocalToGlobalMatrix().inverted();
      const toLay = p => { const gp = g.timesVector2( p ); return vg.timesVector2( gp ); };
      const a = toLay( mp ), b = toLay( mm );
      meterGroup.userData.postsLayout = [ a, b ];
      for ( const [ p, tx, m ] of [ [ a, 182, mat.jacketRed ], [ b, 169, mat.jacketBlue ] ] ) {
        S.add( ( meterGroup.userData.lead = roundedTube( [ L( p.x, p.y + 6, MZ + 4 ), L( p.x, p.y + 20, MZ ), L( tx, 178, BZ + 10 ), L( tx, 186, BZ + 4 ) ], 8, 1.7, m ) ) ); meterGroup.userData.lead.name = 'meterLead';
        meterGroup.userData.leads = ( meterGroup.userData.leads || [] ).concat( [ meterGroup.userData.lead ] );
      }
    }
    const gf = frame( 'gauge' ), needleRoot = new Group(); needleRoot.name = 'meter'; needleRoot.position.z = MZ; gf.stage.add( needleRoot );
    mesh( new CylinderGeometry( 4.8, 5.2, 3, 28 ), mat.chrome, needleRoot, new Vector3( 0, 0, 20 ) ).rotation.x = Math.PI / 2;
    const needleBody = new Group(); needleRoot.add( needleBody );
    const needleShape = mesh( new ConeGeometry( 1.7, NEEDLE.length + 8, 12 ), own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) ), needleBody, new Vector3( 0, ( NEEDLE.length - 8 ) / 2, 20.5 ) );
    needleShape.castShadow = false;
    mesh( new SphereGeometry( 3.4, 16, 12 ), mat.dark, needleBody, new Vector3( 0, -8, 20.5 ) ).castShadow = false;
    const meterStand = new Group(); meterStand.name = 'meterStand'; S.add( meterStand ); // retort stand holding the meter by its back
    {
      const mx0 = kit.node( 'meter' ).getLocalToGlobalMatrix(), vinv = view.getLocalToGlobalMatrix().inverted();
      const mc = vinv.timesVector2( mx0.timesVector2( new Vector2( 0, 0 ) ) ); // meter centre in layout px
      const rx = mc.x - 62, rz = -110, from = L( rx, mc.y, rz ), to = L( mc.x, mc.y, MZ - MD / 2 ), h = TABLE - mc.y;
      mesh( new CylinderGeometry( 3, 3, h, 20 ), mat.chrome, meterStand, L( rx, ( TABLE + mc.y ) / 2, rz ) );
      mesh( new CylinderGeometry( 26, 28, 5, 44 ), mat.dark, meterStand, L( rx, TABLE - 2.5, rz ) );
      const boom = mesh( new CylinderGeometry( 2.6, 2.6, from.distanceTo( to ), 14 ), mat.chrome, meterStand, from.clone().add( to ).multiplyScalar( 0.5 ) );
      boom.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), to.clone().sub( from ).normalize() );
      mesh( new SphereGeometry( 4.2, 18, 12 ), mat.chrome, meterStand, from );
      blob( rx, rz, 38, 32, 1, meterStand );
    }
    const meterAll = [ meterGroup, meterStand, ...meterGroup.userData.leads, needleRoot ];
    kit.register( 'voltmeter', meterGroup, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'needle', needleBody, { anchor: [ 0, NEEDLE.length / 2, -MZ ] } ); // the anchor is the 2D node's z = 0 point (V13 compares screen positions)

    // ---- magnet: painted steel bar, N and S in the pole colours --------------------------------------------------------
    const magB = kit.node( 'magnetBody' ).localBounds;
    const MAG_W = magB.width - 3, MAG_H = magB.height - 2, MAG_D = MAG_H; // the 2D body adds a 3 px bevel on the right/bottom
    // The magnet is what the user grabs, and the press goes to the hidden 2D node. So in 「고정」 its picture must be that node's shape: the front face
    // stays exactly on the 2D front (zf = front face) and the back face is shifted by PhET's own bevel (width / 35 right, height / 15 up)
    // instead of the scene's deeper oblique view; the silhouette is then the 2D art's within about a pixel (the V15 hitbox check measures it).
    const MAGNET_SHEAR = { x: -( magB.width / 35 ) / MAG_D, y: -( magB.height / 15 ) / MAG_D, zf: MAG_D / 2 };
    const mgf = frame( 'magnetGroup', MAGNET_SHEAR );
    const magnetFlip = new Group(); mgf.stage.add( magnetFlip );
    const magnetPos = new Vector3( magB.centerX - 1.5, -magB.centerY + 1, 0 );
    const magnetBox = new Group(); magnetBox.name = 'magnet'; magnetBox.position.copy( magnetPos ); magnetFlip.add( magnetBox );
    const halfGeo = () => new RoundedBoxGeometry( MAG_W / 2 - 0.2, MAG_H, MAG_D, 5, 3.2 );
    const poleN = mesh( halfGeo(), mat.paintN, magnetBox, new Vector3( MAG_W / 4, 0, 0 ) ), poleS = mesh( halfGeo(), mat.paintS, magnetBox, new Vector3( -MAG_W / 4, 0, 0 ) );
    const letter = ch => canvasTexture( 128, 128, ( g, w, h ) => {
      g.fillStyle = hex( col.surface ); g.font = `700 100px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( ch, w / 2, h / 2 + 4 );
    } );
    for ( const [ ch, sx ] of [ [ 'N', 1 ], [ 'S', -1 ] ] ) {
      const dm = own( new MeshBasicMaterial( { map: letter( ch ), transparent: true, depthWrite: false, toneMapped: false } ) );
      for ( const [ rot, pos ] of [ [ [ 0, 0, 0 ], [ sx * MAG_W / 4, 0, MAG_D / 2 + 0.15 ] ], [ [ 0, Math.PI, 0 ], [ sx * MAG_W / 4, 0, -MAG_D / 2 - 0.15 ] ], [ [ -Math.PI / 2, 0, 0 ], [ sx * MAG_W / 4, MAG_H / 2 + 0.15, 0 ] ] ] ) {
        const d = new Mesh( own( new PlaneGeometry( 22, 22 ) ), dm ); d.rotation.set( ...rot ); d.position.set( ...pos ); d.renderOrder = 4; magnetBox.add( d );
      }
    }
    // movement hint: PhET's four arrows (ArrowShape 30 x 10 tail, 22 x 18 head, 12 px from the magnet) redrawn as flat 3D arrows that
    // follow the magnet's node and stay in its z = 0 plane; shown while the model's magnetArrowsVisible is true (it turns off at the first drag)
    const arrowsGroup = new Group(); mgf.stage.add( arrowsGroup );
    {
      const sh = new Shape(); // pointing +x, tail from 0 to 12, head from 12 to 30
      sh.moveTo( 0, -5 ); sh.lineTo( 12, -5 ); sh.lineTo( 12, -11 ); sh.lineTo( 30, 0 ); sh.lineTo( 12, 11 ); sh.lineTo( 12, 5 ); sh.lineTo( 0, 5 ); sh.closePath();
      const geo = own( new ExtrudeGeometry( sh, { depth: 4, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.8, bevelSegments: 2 } ) );
      geo.translate( 0, 0, -2 );
      const am = own( new MeshStandardMaterial( { color: col.accent, roughness: 0.4, metalness: 0.1, emissive: col.accent, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 } ) );
      const w = magB.width / 2 + 12, hh = magB.height / 2 + 12; // the tail end of each arrow sits on this ring (stage y is up)
      for ( const [ x, y, rot ] of [ [ w, 0, 0 ], [ -w, 0, Math.PI ], [ 0, hh, Math.PI / 2 ], [ 0, -hh, -Math.PI / 2 ] ] ) {
        const a = new Mesh( geo, am ); a.rotation.z = rot; a.position.set( x, y, MAGNET_SHEAR.zf );
        arrowsGroup.add( a );
      }
    }
    kit.register( 'magnetArrows', arrowsGroup, { anchor: [ 0, 0, 0 ] } );
    // field lines: the meridian curves of derive.mjs (north pole at +x), turned around the axis; arrows run north to south
    const fieldGroup = new Group(); magnetBox.add( fieldGroup );
    {
      const geos = [], MER = 6;
      for ( const line of fieldLineMeridians() ) {
        for ( let k = 0; k < MER; k++ ) {
          const phi = ( k + 0.5 ) / MER * Math.PI * 2;
          const pts = line.points.filter( ( p, i ) => i % 2 === 0 || i === line.points.length - 1 ).map( p => new Vector3( p.x, p.rho * Math.cos( phi ), p.rho * Math.sin( phi ) ) );
          if ( pts.length < 4 ) { continue; }
          const curve = new CatmullRomCurve3( pts );
          geos.push( new TubeGeometry( curve, pts.length * 2, 0.8, 4, false ) );
          for ( const at of [ 0.25, 0.75 ] ) {
            const cone = new ConeGeometry( 2.6, 8, 8 ), tg = curve.getTangentAt( at ), p = curve.getPointAt( at );
            cone.applyQuaternion( new Mesh().quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), tg ) ); cone.translate( p.x, p.y, p.z );
            geos.push( cone );
          }
        }
      }
      const fm = own( new MeshBasicMaterial( { color: col.accent, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false } ) );
      const fl = new Mesh( own( mergeGeometries( geos.map( g => g.index ? g.toNonIndexed() : g ) ) ), fm ); fl.renderOrder = 6; fl.userData.noPick = true; fieldGroup.add( fl );
    }
    let fluxValue = 0;
    kit.register( 'magnet', mgf.root, { anchor: [ magB.centerX, magB.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetPos' ).x } );
    kit.register( 'fieldLines', fieldGroup, { anchor: [ 0, 0, 0 ], value: () => fluxValue } );

    applyShear( 1 );
    let flipAngle = kit.read( 'magnetOrientation' ) === 'NS' ? Math.PI : 0;
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        // oblique 「고정」 shear eases out while the camera orbits
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        const two = !!k.read( 'twoCoils' ), volts = k.read( 'voltage' ) || 0, meterOn = !!k.read( 'voltmeterOn' );
        topGroup.visible = two; leadsTwo.visible = two; leadsOne.visible = !two;
        fieldGroup.visible = !!k.read( 'fieldLinesOn' );
        arrowsGroup.visible = !!k.read( 'arrowsOn' );
        for ( const o of meterAll ) { o.visible = meterOn; }
        // bulb: halo radius follows PhET (scale 20 |V|), shown above scale 0.1, filament and light follow |V| too
        const scale = GLOW.scalePerVolt * Math.abs( volts ), lit = scale >= GLOW.hideBelowScale;
        if ( lit ) { lastScale = scale; }
        glowDiameter = 2 * GLOW.baseRadius * lastScale * viewScale();
        const rad = GLOW.baseRadius * lastScale;
        glow.visible = lit;
        halo.scale.setScalar( rad * 2 );
        const drive = 1 - Math.exp( -Math.abs( volts ) / 0.35 );
        mat.tungsten.emissiveIntensity = 0.1 + 3.2 * drive; mat.tungsten.color.copy( col.rubber ).lerp( col.light, drive * 0.6 );
        bulbLight.intensity = 3000 * drive;
        halo.material.opacity = ( 0.35 + 0.65 * drive ) * Math.min( 1, 120 / Math.max( rad, 1 ) + 0.35 ); // a big halo thins out instead of smearing the page
        // needle: PhET clamps the model voltage to +-90 degrees, clockwise positive
        needleBody.rotation.z = -Math.max( -NEEDLE.maxAngle, Math.min( NEEDLE.maxAngle, volts ) );
        // magnet turns around when it is flipped
        const target = k.read( 'magnetOrientation' ) === 'NS' ? Math.PI : 0;
        flipAngle += ( target - flipAngle ) * Math.min( 1, dt * 10 );
        magnetFlip.rotation.y = flipAngle;
        magnetFlip.updateMatrix();
        // the physical flux through the bottom coil (what the field lines mean) for the trend check against the model
        const mp = k.read( 'magnetPos' );
        fluxValue = fluxThroughCoil( mp, { x: bPos.x, y: bPos.y }, k.read( 'magnetOrientation' ) );
      },
      dispose() {
        if ( kitWorld ) { kitWorld.renderer.shadowMap.type = PCFShadowMap; kitWorld.scene.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
