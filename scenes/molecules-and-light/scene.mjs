// molecules-and-light as a real-time 3D sample cell. World units are layout pixels of the PhET screen; the observation
// window becomes the opening of a dark instrument housing, the light source a 3D lamp that follows the 2D emitter node, the
// molecule a ball-and-stick model whose atoms, bonds, vibration, rotation, excitation and break-up are read from the model
// every frame (kit.read), and every photon a glowing wave drawing at the model photon's position. Read-only: the scene never
// writes the model. Physics: derive.mjs (photon energy E = hc/λ; the photon drawing and methane's depth are diagrams).
import {
  Group, Mesh, Color, Vector3, Vector2, Quaternion, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  SphereGeometry, CylinderGeometry, TorusGeometry, PlaneGeometry, BoxGeometry, TubeGeometry, LatheGeometry, ExtrudeGeometry, Shape, Path,
  CatmullRomCurve3, CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute,
  MathUtils, Sprite, SpriteMaterial, AdditiveBlending, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, Plane
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { photonEnergyEV, packetLook, methaneDepth } from './derive.mjs';

// PhET MoleculesAndLightScreenView: model (0, 0) pm -> observation window (275, 150), 0.1 window units per pm, y inverted.
// The window is 500 x 300 units; AtomNode draws an atom as a sphere of radius 0.1 * atom.radius (pm).
const MVT = { x0: 275, y0: 150, s: 0.1 };
const WIN = { w: 500, h: 300 };
// Housing around the opening (window units). Molecule fragments leave the window until their centre is 20 units past its
// edge (ObservationWindow particleRemovalBounds, checked in the same step as every centre change, so a fragment is never drawn
// past it even after a long 0.2 s step); the housing walls stand beyond everything that can get there: fragments
// that rise (NO, O2) need ~36 above the top, the lone O that falls ~28 below, and no fragment leaves sideways (they fly off
// at 45 to 135 degrees from the horizontal and reach the top or bottom first). Photons are cut at the window edge, as the
// 2D clip frame does, so they never reach a wall. The right rim ends before the molecule panel (layout x 530).
const RIM = { top: 46, bottom: 35, left: 38, right: 14 };
const WALL = 4, PLATE = 6, FRONT = 46, BACK = -74; // front face of the front plate, back wall (z, toward the viewer is +)
const TABLE = WIN.h + RIM.bottom + 5; // window y of the bench top (the housing stands on 5-unit rubber feet)
const CH_BOND = 155; // CH4.js INITIAL_CARBON_HYDROGEN_DISTANCE (pm): the model's resting C-H distance
const MAX_ATOMS = 15, MAX_BONDS = 12, MAX_PHOTONS = 24;
const W = ( x, y, z = 0 ) => new Vector3( x, -y, z ); // window coordinates (y down) -> stage (y up)

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Lathe around the +x axis from a profile of [x, r] pairs. */
const latheX = ( prof, segs = 48 ) => { const g = new LatheGeometry( prof.map( ( [ x, r ] ) => new Vector2( r, x ) ), segs ); g.rotateZ( -Math.PI / 2 ); return g; };
/** Rounded rectangle path (x0, y0) .. (x1, y1), corner radius r. */
function roundRect( p, x0, y0, x1, y1, r ) {
  p.moveTo( x0 + r, y0 ); p.lineTo( x1 - r, y0 ); p.quadraticCurveTo( x1, y0, x1, y0 + r ); p.lineTo( x1, y1 - r ); p.quadraticCurveTo( x1, y1, x1 - r, y1 );
  p.lineTo( x0 + r, y1 ); p.quadraticCurveTo( x0, y1, x0, y1 - r ); p.lineTo( x0, y0 + r ); p.quadraticCurveTo( x0, y0, x0 + r, y0 );
  return p;
}
const near = ( a, b ) => Math.abs( a - b ) <= Math.abs( b ) * 1e-6;
const bandOf = wl => ( near( wl, 0.2 ) ? 'micro' : near( wl, 850e-9 ) ? 'ir' : near( wl, 580e-9 ) ? 'visible' : near( wl, 100e-9 ) ? 'uv' : wl > 1e-4 ? 'micro' : wl > 700e-9 ? 'ir' : wl > 380e-9 ? 'visible' : 'uv' );
const BAND_WL = { micro: 0.2, ir: 850e-9, visible: 580e-9, uv: 100e-9 };

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), light: C( T.physics.light ), accent: C( T.controlActive ), text: C( T.text ), dark: C( T.canvasDark ),
      surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ----------------------------------------------------------
    const renderer = kit.renderer, scene = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const prevEnv = scene.environment, prevEnvI = scene.environmentIntensity, prevShadowType = renderer.shadowMap.type, prevClip = renderer.localClippingEnabled;
    renderer.localClippingEnabled = true; // photons are cut at the window edge (the 2D clip frame)
    scene.environment = envTarget.texture; scene.environmentIntensity = 0.5;
    renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity, kit.lights.key.position.clone() ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.35; kit.lights.key.intensity *= 0.85; kit.lights.fill.intensity *= 0.5;
    kit.lights.key.position.set( -0.35, 1, 0.6 ).multiplyScalar( 600 );
    kit.lights.key.shadow.radius = 7; kit.lights.key.shadow.blurSamples = 16; kit.lights.key.shadow.bias = -0.0004;

    // ---- materials -----------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      paint: phys( col.plastic, { roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 0.8 } ),
      trim: phys( col.accent, { roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9 } ),
      inside: own( new MeshStandardMaterial( { color: col.dark, roughness: 0.92, metalness: 0, envMapIntensity: 0.25 } ) ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
      brushed: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 1 } ),
      rubber: phys( col.rubber, { roughness: 0.7, clearcoat: 0.2 } ),
      bond: phys( col.plastic, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.7 } )
    };
    const mesh = ( geo, m, parent, pos, shadow = false ) => { const o = new Mesh( own( geo ), m ); o.castShadow = shadow; o.receiveShadow = false; if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- frames: a group that follows a 2D node, with a y-up stage inside --------------------------------------------
    const frame = nodeId => {
      const root = new Group(); kit.follow( root, nodeId );
      const stage = new Group(); stage.matrixAutoUpdate = false; stage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( stage );
      return { root, stage };
    };
    const win = frame( 'window' );
    const S = win.stage;

    // ---- studio: gradient sphere, contact shadow on an invisible bench, a lit pool under the housing ---------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 2400, 1400 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.18 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( W( 250, TABLE, -100 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 1500, 900 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( W( 250, TABLE + 0.5, -40 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );

    // ---- housing: painted front plate with the window opening, walls and back, dark inside ------------------------
    const housing = new Group(); housing.name = 'housing'; S.add( housing );
    const x0 = -RIM.left, x1 = WIN.w + RIM.right, y0 = -RIM.top, y1 = WIN.h + RIM.bottom; // window coordinates of the outer box
    {
      const sh = roundRect( new Shape(), x0, -y1, x1, -y0, 2.5 );
      sh.holes.push( roundRect( new Path(), -1, -WIN.h - 1, WIN.w + 1, 1, 8 ) ); // the bevel (1) closes the hole back to the window edge
      const plate = new ExtrudeGeometry( sh, { depth: PLATE - 2, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 2, curveSegments: 10 } );
      plate.translate( 0, 0, FRONT - PLATE + 1 );
      mesh( plate, mat.paint, housing, null, true );
      // a blue lip around the opening (the PhET window frame, 5 units wide)
      const lip = roundRect( new Shape(), -5, -WIN.h - 5, WIN.w + 5, 5, 11 );
      lip.holes.push( roundRect( new Path(), 0, -WIN.h, WIN.w, 0, 7 ) );
      const lipGeo = new ExtrudeGeometry( lip, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 2, curveSegments: 10 } );
      lipGeo.translate( 0, 0, FRONT + 0.2 );
      mesh( lipGeo, mat.trim, housing );
      // walls: painted outside, dark inside (BoxGeometry face groups: +x, -x, +y, -y, +z, -z)
      const wall = ( cx, cy, cz, sx, sy, sz, inner ) => {
        const mats = [ 0, 1, 2, 3, 4, 5 ].map( i => ( inner.includes( i ) ? mat.inside : mat.paint ) );
        const o = new Mesh( own( new BoxGeometry( sx, sy, sz ) ), mats ); o.position.copy( W( cx, cy, cz ) ); o.castShadow = true; housing.add( o ); return o;
      };
      const zMid = ( BACK + FRONT - PLATE ) / 2, zLen = FRONT - PLATE - BACK;
      wall( ( x0 + x1 ) / 2, y0 + WALL / 2, zMid, x1 - x0, WALL, zLen, [ 3 ] );            // top (inner face looks down)
      wall( ( x0 + x1 ) / 2, y1 - WALL / 2, zMid, x1 - x0, WALL, zLen, [ 2 ] );            // bottom
      wall( x0 + WALL / 2, ( y0 + y1 ) / 2, zMid, WALL, y1 - y0 - 2 * WALL, zLen, [ 0 ] ); // left
      wall( x1 - WALL / 2, ( y0 + y1 ) / 2, zMid, WALL, y1 - y0 - 2 * WALL, zLen, [ 1 ] ); // right
      wall( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, BACK - WALL / 2, x1 - x0, y1 - y0, WALL, [ 4 ] ); // back
      for ( const fx of [ x0 + 30, x1 - 30 ] ) { for ( const fz of [ BACK + 14, -24 ] ) { mesh( new CylinderGeometry( 7, 8, 5, 24 ), mat.rubber, housing, W( fx, y1 + 2.5, fz ), true ); } }
    }
    kit.register( 'chamber', housing, { anchor: [ WIN.w / 2, -WIN.h / 2, 0 ] } );

    // ---- light source: four lamps (microwave horn, infrared heat lamp, flashlight, ultraviolet lamp) ----------------
    // PhotonEmitterNode draws its picture 125 units wide centred on the node, the beam leaving at the right end (+x).
    const em = frame( 'emitter' );
    const lamps = {};
    const lensMats = {};
    const glowTexture = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.surface, 1 ) ); gr.addColorStop( 0.25, withAlpha( col.surface, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.surface, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const lampGlow = new Sprite( own( new SpriteMaterial( { map: glowTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false } ) ) );
    lampGlow.renderOrder = 8; em.stage.add( lampGlow );
    const bandColor = band => { const rgb = packetLook( BAND_WL[ band ] ).rgb; return rgb ? new Color().setRGB( rgb[ 0 ], rgb[ 1 ], rgb[ 2 ], SRGBColorSpace ) : col.metal.clone(); };
    const lens = ( band, r, x ) => {
      const c = bandColor( band );
      const m = lensMats[ band ] = phys( c.clone().multiplyScalar( 0.35 ), { roughness: 0.08, clearcoat: 1, transmission: 0, emissive: c, emissiveIntensity: 0, envMapIntensity: 1.2 } );
      const g = new CylinderGeometry( r, r, 1.2, 48 ); g.rotateZ( Math.PI / 2 );
      return mesh( g, m, lamps[ band ], new Vector3( x, 0, 0 ) );
    };
    const arm = ( band, xAt, rBody ) => { // a chrome arm from the lamp's back to the housing back wall (behind the beam plane)
      const len = rBody - 1 - BACK, g = new CylinderGeometry( 3.2, 3.2, len, 20 ); g.rotateX( Math.PI / 2 );
      mesh( g, mat.chrome, lamps[ band ], new Vector3( xAt, 0, ( BACK - rBody + 1 ) / 2 ), true );
      const flange = new CylinderGeometry( 9, 10, 2.5, 32 ); flange.rotateX( Math.PI / 2 );
      mesh( flange, mat.chrome, lamps[ band ], new Vector3( xAt, 0, BACK + 1.25 ) );
      const clamp = new TorusGeometry( rBody + 0.6, 1.6, 10, 48 ); clamp.rotateY( Math.PI / 2 );
      mesh( clamp, mat.chrome, lamps[ band ], new Vector3( xAt, 0, 0 ) );
    };
    for ( const band of [ 'micro', 'ir', 'visible', 'uv' ] ) { lamps[ band ] = new Group(); lamps[ band ].name = `lamp-${band}`; em.stage.add( lamps[ band ] ); }
    { // infrared heat lamp: tapered body, flared reflector, red window
      mesh( latheX( [ [ -62.5, 0 ], [ -62.5, 11 ], [ -61.5, 14.5 ], [ -58, 16.5 ], [ 8, 20 ], [ 13, 21 ], [ 28, 25 ], [ 44, 31 ], [ 53, 35 ], [ 58, 35.5 ], [ 60, 34.5 ], [ 60, 0 ] ], 56 ), mat.brushed, lamps.ir, null, true );
      for ( const x of [ -50, -42, -34 ] ) { const t = new TorusGeometry( 16.9 + ( x + 58 ) * 0.053, 1.1, 8, 40 ); t.rotateY( Math.PI / 2 ); mesh( t, mat.rubber, lamps.ir, new Vector3( x, 0, 0 ) ); }
      lens( 'ir', 31.5, 60.4 );
      arm( 'ir', -20, 18.6 );
    }
    { // flashlight: slim body with a rubber grip, wide head, yellow lens
      mesh( latheX( [ [ -62.5, 0 ], [ -62.5, 10.5 ], [ -61.5, 13.5 ], [ 16, 14.5 ], [ 21, 15.5 ], [ 38, 26 ], [ 43, 28.5 ], [ 61.5, 29 ], [ 62.5, 28 ], [ 62.5, 0 ] ], 56 ), mat.brushed, lamps.visible, null, true );
      for ( let x = -54; x <= -6; x += 6 ) { const t = new TorusGeometry( 14.4, 1.3, 8, 40 ); t.rotateY( Math.PI / 2 ); mesh( t, mat.rubber, lamps.visible, new Vector3( x, 0, 0 ) ); }
      lens( 'visible', 25.5, 62.9 );
      arm( 'visible', -20, 14.4 );
    }
    { // ultraviolet lamp: wide finned tube, violet window
      mesh( latheX( [ [ -62.5, 0 ], [ -62.5, 33 ], [ -61, 36.5 ], [ 48, 37 ], [ 50, 41 ], [ 61.5, 41 ], [ 62.5, 40 ], [ 62.5, 0 ] ], 64 ), mat.brushed, lamps.uv, null, true );
      for ( let x = -52; x <= 40; x += 8 ) { const t = new TorusGeometry( 37.4, 1.5, 8, 56 ); t.rotateY( Math.PI / 2 ); mesh( t, mat.chrome, lamps.uv, new Vector3( x, 0, 0 ) ); }
      lens( 'uv', 35, 62.9 );
      arm( 'uv', -20, 37 );
    }
    { // microwave transmitter: box with a waveguide and a pyramidal horn
      mesh( new RoundedBoxGeometry( 62, 40, 40, 4, 4 ), mat.brushed, lamps.micro, new Vector3( -31, 0, 0 ), true );
      const guide = new BoxGeometry( 8, 20, 15 ); mesh( guide, mat.chrome, lamps.micro, new Vector3( 4, 0, 0 ) );
      const horn = new CylinderGeometry( 54, 14.5, 54, 4, 1, true ); // square frustum: radius = half-diagonal
      horn.rotateY( Math.PI / 4 ); horn.rotateZ( -Math.PI / 2 ); horn.scale( 1, 1, 0.75 );
      const hm = mesh( horn, phys( col.metal, { metalness: 1, roughness: 0.3, side: DoubleSide, envMapIntensity: 1 } ), lamps.micro, new Vector3( 35.5, 0, 0 ), true );
      hm.name = 'horn';
      arm( 'micro', -20, 20 );
    }
    let photonEnergy = photonEnergyEV( kit.read( 'wavelength' ) ), drawnWavelength = packetLook( kit.read( 'wavelength' ) ).drawnWavelength;
    kit.register( 'emitter', em.root, { anchor: [ 0, 0, 0 ], value: () => photonEnergy } ); // value: energy of one photon of this source (eV)

    // ---- molecule: atoms (sphere pool), bonds (cylinder pool), excitation halos ----------------------------------
    const molecule = new Group(); molecule.name = 'molecule'; S.add( molecule );
    const sphereGeo = own( new SphereGeometry( 1, 36, 26 ) );
    const bondGeo = own( new CylinderGeometry( 1, 1, 1, 18, 1, false ) );
    const atomMats = new Map();
    const atomMat = css => {
      if ( !atomMats.has( css ) ) {
        const c = new Color(); try { c.set( css ); } catch { c.copy( col.metal ); }
        atomMats.set( css, phys( c, { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.75 } ) );
      }
      return atomMats.get( css );
    };
    const atomPool = [], bondPool = [], haloPool = [];
    const haloMat = own( new SpriteMaterial( { map: glowTexture, color: col.light, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0.9 } ) );
    for ( let i = 0; i < MAX_ATOMS; i++ ) {
      const a = new Mesh( sphereGeo, mat.bond ); a.visible = false; molecule.add( a ); atomPool.push( a );
      const h = new Sprite( haloMat ); h.visible = false; h.renderOrder = 5; molecule.add( h ); haloPool.push( h );
    }
    for ( let i = 0; i < MAX_BONDS * 3; i++ ) { const b = new Mesh( bondGeo, mat.bond ); b.visible = false; molecule.add( b ); bondPool.push( b ); }
    const everHigh = new Set(); // atoms whose 2D halo has been added (AtomNode keeps it, so its bounds stay 2r)
    kit.register( 'molecule', molecule, { anchor: [ 0, 0, 0 ] } );

    // ---- photons: a pool of glowing wave drawings, one per model photon -------------------------------------------
    const photons = new Group(); photons.name = 'photons'; S.add( photons );
    const packetGeo = {}, packetMat = {};
    for ( const band of [ 'micro', 'ir', 'visible', 'uv' ] ) {
      const look = packetLook( BAND_WL[ band ] ), pts = [], n = 90, sig = look.length / 3.2;
      for ( let i = 0; i <= n; i++ ) {
        const x = -look.length / 2 + look.length * i / n, env = Math.exp( -( x / sig ) * ( x / sig ) );
        pts.push( new Vector3( x, look.amplitude * env * Math.sin( 2 * Math.PI * x / look.drawnWavelength ), 0 ) );
      }
      packetGeo[ band ] = own( new TubeGeometry( new CatmullRomCurve3( pts ), 140, 1.05, 8, false ) );
      packetMat[ band ] = own( new MeshBasicMaterial( { color: bandColor( band ), transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) );
    }
    // the window edges as clipping planes (stage coordinates, kept side positive), moved to world space every frame
    const clipLocal = [ new Plane( new Vector3( 1, 0, 0 ), 0 ), new Plane( new Vector3( -1, 0, 0 ), WIN.w ), new Plane( new Vector3( 0, -1, 0 ), 0 ), new Plane( new Vector3( 0, 1, 0 ), WIN.h ) ];
    const clipWorld = clipLocal.map( p => p.clone() );
    for ( const m of Object.values( packetMat ) ) { m.clippingPlanes = clipWorld; }
    const coreMats = {};
    for ( const band of Object.keys( packetMat ) ) { coreMats[ band ] = own( new SpriteMaterial( { map: glowTexture, color: bandColor( band ), transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0.8, clippingPlanes: clipWorld } ) ); }
    const photonPool = [];
    for ( let i = 0; i < MAX_PHOTONS; i++ ) {
      const g = new Group(); g.visible = false;
      const wave = new Mesh( packetGeo.ir, packetMat.ir ); wave.renderOrder = 7; g.add( wave );
      const core = new Sprite( coreMats.ir ); core.scale.setScalar( 16 ); core.renderOrder = 7; g.add( core );
      g.userData = { wave, core }; photons.add( g ); photonPool.push( g );
    }
    kit.register( 'photons', photons, { anchor: [ WIN.w / 2, -WIN.h / 2, 0 ], value: () => drawnWavelength } ); // value: drawn wavelength of the photon picture

    // ---- 2D paint the hide list cannot reach (KIT REQUEST): the window's own black fill (its children hold the light
    // switch and the return button, so it cannot go to opacity 0) and the emitter pictures, which PhET re-creates whenever
    // the wavelength changes. Hidden only while the scene is shown, restored when the display turns opaque (2D) or on dispose.
    const winNode = kit.node( 'window' ), emitterNode = kit.node( 'emitter' );
    const saved = new Map();
    const hideOwn = () => {
      if ( !saved.has( winNode ) ) { saved.set( winNode, { fill: winNode.fill } ); }
      if ( winNode.fill !== null ) { winNode.fill = null; }
      for ( const c of emitterNode.children ) {
        if ( !c._image ) { continue; }
        if ( !saved.has( c ) ) { saved.set( c, { opacity: c.opacity } ); }
        if ( c.opacity !== 0 ) { c.opacity = 0; }
      }
    };
    const restoreOwn = () => { for ( const [ n, s ] of saved ) { if ( 'fill' in s ) { n.fill = s.fill; } if ( 'opacity' in s ) { n.opacity = s.opacity; } } saved.clear(); };
    const host = renderer.domElement.nextElementSibling;
    const observer = host ? new MutationObserver( () => { if ( !host.hasAttribute( 'data-bsshs3d' ) ) { restoreOwn(); } } ) : null;
    if ( observer ) { observer.observe( host, { attributes: true, attributeFilter: [ 'data-bsshs3d' ] } ); }

    // ---- per frame ----------------------------------------------------------------------------------------------
    const tmpA = new Vector3(), tmpB = new Vector3(), up = new Vector3( 0, 1, 0 ), q = new Quaternion();
    const toWin = p => ( { x: MVT.x0 + MVT.s * p.x, y: MVT.y0 - MVT.s * p.y } );
    const placeBond = ( m, a, b, radius ) => {
      tmpA.subVectors( b, a ); const len = tmpA.length();
      if ( len < 1e-6 ) { m.visible = false; return; }
      m.position.addVectors( a, b ).multiplyScalar( 0.5 );
      m.quaternion.copy( q.setFromUnitVectors( up, tmpA.divideScalar( len ) ) );
      m.scale.set( radius, len, radius ); m.visible = true;
    };

    return {
      update( k ) {
        hideOwn();
        // ---- light source
        const wl = k.read( 'wavelength' ), band = bandOf( wl ), on = !!k.read( 'emitterOn' );
        for ( const b of Object.keys( lamps ) ) { lamps[ b ].visible = b === band; }
        for ( const [ b, m ] of Object.entries( lensMats ) ) { m.emissiveIntensity = b === band && on ? 2.6 : 0.05; }
        const mouth = band === 'micro' ? 63 : band === 'ir' ? 61 : 63.5;
        lampGlow.visible = on && band !== 'micro';
        lampGlow.position.set( mouth + 2, 0, 0 ); lampGlow.scale.setScalar( band === 'uv' ? 92 : band === 'ir' ? 84 : 70 );
        lampGlow.material.color.copy( bandColor( band ) ); lampGlow.material.opacity = 0.75;
        photonEnergy = photonEnergyEV( wl ); drawnWavelength = packetLook( wl ).drawnWavelength;

        // ---- molecules (up to three after a break-up), atoms placed at the model positions
        const atoms = [], bonds = [];
        for ( let mi = 0; mi < 3; mi++ ) {
          const list = k.read( `m${mi}Atoms` );
          if ( !list || !list.length ) { continue; }
          const high = !!k.read( `m${mi}High` );
          const pts = list.map( a => { const w = toWin( a.positionProperty ); return { id: a.uniqueID, x: w.x, y: w.y, z: 0, r: MVT.s * a.radius, color: a.representationColor, top: !!a.topLayer, high, pos: a.positionProperty }; } );
          // methane: the planar model gives 2D offsets only; derive.mjs gives each hydrogen a front/back depth (diagram)
          const carbon = pts.find( p => Math.abs( p.r - 7.7 ) < 1e-6 ), hyd = pts.filter( p => Math.abs( p.r - 3.7 ) < 1e-6 );
          if ( pts.length === 5 && carbon && hyd.length === 4 ) {
            const z = methaneDepth( hyd.map( h => ( { x: h.pos.x - carbon.pos.x, y: h.pos.y - carbon.pos.y, top: h.top } ) ), CH_BOND );
            hyd.forEach( ( h, i ) => { h.z = MVT.s * z[ i ]; } );
          }
          atoms.push( ...pts );
          for ( const b of k.read( `m${mi}Bonds` ) || [] ) {
            const a1 = pts.find( p => b.atom1 && p.id === b.atom1.uniqueID ), a2 = pts.find( p => b.atom2 && p.id === b.atom2.uniqueID );
            if ( a1 && a2 ) { bonds.push( { a1, a2, n: b.bondCount || 1 } ); }
          }
        }
        // the 2D bounds of the molecule layer (each AtomNode a circle of radius r, 2r once its halo was added): the group's anchor
        let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
        for ( const a of atoms ) {
          if ( a.high ) { everHigh.add( a.id ); }
          const rr = everHigh.has( a.id ) ? 2 * a.r : a.r;
          bx0 = Math.min( bx0, a.x - rr ); bx1 = Math.max( bx1, a.x + rr ); by0 = Math.min( by0, a.y - rr ); by1 = Math.max( by1, a.y + rr );
        }
        molecule.visible = atoms.length > 0;
        const cx = atoms.length ? ( bx0 + bx1 ) / 2 : WIN.w / 2, cy = atoms.length ? ( by0 + by1 ) / 2 : WIN.h / 2;
        molecule.position.copy( W( cx, cy, 0 ) );
        atomPool.forEach( ( m, i ) => {
          const a = atoms[ i ], h = haloPool[ i ];
          if ( !a ) { m.visible = false; h.visible = false; return; }
          m.visible = true; m.material = atomMat( a.color );
          m.position.set( a.x - cx, -( a.y - cy ), a.z ); m.scale.setScalar( a.r );
          h.visible = a.high; h.position.copy( m.position ); h.position.z += 0.5; h.scale.setScalar( 4 * a.r * 1.6 );
        } );
        let bi = 0;
        for ( const { a1, a2, n } of bonds ) {
          tmpA.set( a1.x - cx, -( a1.y - cy ), a1.z ); tmpB.set( a2.x - cx, -( a2.y - cy ), a2.z );
          const avgR = ( a1.r + a2.r ) / 2, minR = Math.min( a1.r, a2.r );
          // PhET AtomicBondNode proportions: width 0.45 / 0.28 / 0.24 of the mean atom radius, offsets r/3 (double) and 0.6 r (triple)
          const radius = ( n === 1 ? 0.45 : n === 2 ? 0.28 : 0.24 ) * avgR / 2;
          const offs = n === 1 ? [ 0 ] : n === 2 ? [ -minR / 3, minR / 3 ] : [ -0.6 * minR, 0, 0.6 * minR ];
          const px = -( tmpB.y - tmpA.y ), py = tmpB.x - tmpA.x, pl = Math.hypot( px, py ) || 1;
          for ( const o of offs ) {
            const m = bondPool[ bi++ ]; if ( !m ) { break; }
            const dx = px / pl * o, dy = py / pl * o;
            placeBond( m, tmpA.clone().add( new Vector3( dx, dy, 0 ) ), tmpB.clone().add( new Vector3( dx, dy, 0 ) ), radius );
          }
        }
        for ( ; bi < bondPool.length; bi++ ) { bondPool[ bi ].visible = false; }

        // ---- photons at the model positions, the wave along the direction of travel, cut at the window edge
        S.updateWorldMatrix( true, false );
        clipLocal.forEach( ( p, i ) => clipWorld[ i ].copy( p ).applyMatrix4( S.matrixWorld ) );
        const list = k.read( 'photons' ) || [];
        photonPool.forEach( ( g, i ) => {
          const p = list[ i ];
          if ( !p || !p.positionProperty ) { g.visible = false; return; }
          const w = toWin( p.positionProperty ), b = bandOf( p.wavelength );
          g.visible = true; g.position.copy( W( w.x, w.y, 0 ) );
          g.rotation.z = Math.atan2( p.vy || 0, p.vx || 1 );
          const { wave, core } = g.userData;
          if ( wave.geometry !== packetGeo[ b ] ) { wave.geometry = packetGeo[ b ]; wave.material = packetMat[ b ]; core.material = coreMats[ b ]; }
        } );
      },
      dispose() {
        if ( observer ) { observer.disconnect(); }
        restoreOwn();
        renderer.localClippingEnabled = prevClip;
        scene.environment = prevEnv; scene.environmentIntensity = prevEnvI; renderer.shadowMap.type = prevShadowType === undefined ? PCFShadowMap : prevShadowType;
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
