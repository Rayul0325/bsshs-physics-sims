// Shared studio of every screen: colours and materials from the tokens, the followed layout frame (y up, layout px), the oblique
// 「고정」 shear of the coils, the studio wall that catches shadows, the reflection environment and the light rig.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, Vector3
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Depth lanes (z, layout px). Back to front: wall, needle sheet, compass, turbine wheel, magnets / coil axis plane (the coils reach out to
 * +-(R + wire), R <= 150 = Coil.loopRadiusRange.max). The needle sheet and the wall lie behind the largest coil, so no wire passes through them.
 */
export const Z = Object.freeze( { wall: -195, needles: -180, compass: -56, wheel: -36 } );
/** Shadow strength on the studio wall in 「돌려 보기」 (fades to 0 in 「고정」 with the coil shear). */
const CATCHER_OPACITY = 0.13;

export const hex = c => `#${c.getHexString()}`;
export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
/** layout point (x right, y DOWN) -> stage point (y up) */
export const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

export function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createEnv( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const col = {
    copper: C( T.physics.copper ), north: C( T.physics.magnetN ), south: C( T.physics.magnetS ), light: C( T.physics.light ), energy: C( T.physics.energy ),
    positive: C( T.physics.positive ), negative: C( T.physics.negative ), electron: C( T.physics.electron ), proton: C( T.physics.proton ),
    conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ), water: C( T.physics.water ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ),
    surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    copper: phys( col.copper, { metalness: 1, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.25 } ),
    chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
    jacketBlue: phys( col.negative, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
    acrylic: phys( col.glass, { roughness: 0.08, transparent: true, opacity: 0.3, clearcoat: 1, envMapIntensity: 1.3, depthWrite: false } ),
    paintN: phys( col.north, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.3 } ),
    paintS: phys( col.south, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.3 } ),
    glass: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) ),
    bakelite: phys( col.rubber, { roughness: 0.3, clearcoat: 0.8 } ),
    plasticLight: phys( col.plastic, { roughness: 0.5, clearcoat: 0.3 } ),
    wood: phys( col.insulator, { roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5 } ),
    bead: own( new MeshStandardMaterial( { color: col.electron, roughness: 0.35, metalness: 0.1, emissive: col.electron, emissiveIntensity: 0.35 } ) ),
    beadPlus: own( new MeshStandardMaterial( { color: col.proton, roughness: 0.35, metalness: 0.1, emissive: col.proton, emissiveIntensity: 0.35 } ) )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

  // ---- reflections and light rig ------------------------------------------------------------------------------------
  const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
  let envTarget = null;
  const rig = [];
  if ( renderer && scene3 && lights ) {
    const pm = new PMREMGenerator( renderer );
    envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    scene3.environment = envTarget.texture;
    scene3.environmentIntensity = 0.45;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
    const { ambient, key, fill } = lights;
    for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
    ambient.intensity *= 0.3; fill.intensity *= 0.45; key.intensity *= 0.9;
    // shadows on the wall (195 px behind the axis plane) fall about as far as they did at 150 px with the light at (-0.35, 0.6, 1)
    key.position.set( -0.27, 0.46, 1 ).multiplyScalar( 600 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
  }

  // ---- stages: the followed layout frame, y up, with the coils' oblique 「고정」 shear -----------------------------------
  const root = new Group(); kit.follow( root, 'view' );
  const stages = [];
  /** `sh.x`: shift of a point at depth z in x (layout px per px of depth), kept 0 at the plane z = 0. */
  const makeStage = ( sh = { x: 0, y: 0 } ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; root.add( g ); stages.push( g ); return g; };
  const counters = [];
  /** A child of a sheared stage that cancels the shear (parts that are flat in the 2D art: bulb, meter, battery): same picture in 「고정」, true depth when turned. */
  const counterStage = ( parent, sh ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); counters.push( g ); applyShear( shear ); return g; };
  let shear = 1;
  const applyShear = k => {
    for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, 0, 0, -1, -sh.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; }
    for ( const s of counters ) { const sh = s.userData.shear; s.matrix.set( 1, 0, -sh.x * k, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; }
  };
  const flat = makeStage(), coilStage = makeStage( { x: -0.25, y: 0 } );
  applyShear( 1 );

  // ---- studio: gradient wall that catches the shadows (fixed view), gradient sphere behind everything (rotating view) --------
  const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
    const gr = g.createLinearGradient( 0, 0, 0, h );
    gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.7, hex( col.bottom ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false, depthWrite: true } ) ) );
  wall.position.set( 0, 0, Z.wall - 1 ); wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
  const catcher = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0 } ) ) );
  catcher.position.set( 0, 0, Z.wall ); catcher.receiveShadow = true; catcher.userData.noPick = true; kit.add( catcher );
  const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
  {
    const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
    for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
    sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
  }
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

  let last = performance.now();
  return {
    kit, T, col, mat, own, mesh, shadowed, root, flat, coilStage, counterStage, phys, Z,
    /** current shear factor of the coil stage (1 in 「고정」, eases to 0 while turning) */
    get shear() { return shear; },
    /** call first in every update(): eases the coils' shear while the camera turns (the kit sizes the key light's shadow frustum for both cameras) */
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      const want = k.mode === 'fixed' ? 1 : 0;
      if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
      // the wall lives in world units (centred on the display) but its depth follows the layout scale, so it stays behind the largest coil
      const s = Math.abs( root.matrix.elements[ 10 ] ) || 1;
      wall.position.z = ( Z.wall - 1 ) * s; catcher.position.z = Z.wall * s;
      // 「고정」 is a straight-on orthographic view, so the wall's 195 px depth cannot be seen: a shadow there lands ~100 layout px below and
      // right of its object as a detached grey smudge (QA rq-9, 390 and 1280 at full quality). The wall catches shadows only as the view turns.
      catcher.material.opacity = CATCHER_OPACITY * ( 1 - shear ); catcher.visible = shear < 0.999;
      return dt;
    },
    dispose() {
      if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
      if ( envTarget ) { envTarget.dispose(); }
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}
