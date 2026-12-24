// Shared look of the two bsshs-polarization screens: environment reflections and the light rig scaled for metal and glass
// (restored on dispose), the seamless studio backdrop with contact shadows, token colours and physical materials, and the
// small geometry helpers. No physics here (see derive.mjs).
import {
  Mesh, Color, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, SphereGeometry, PlaneGeometry, CanvasTexture, SRGBColorSpace,
  BackSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor,
  AdditiveBlending, Group
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
export const hex = c => `#${c.getHexString()}`;

/** A canvas-drawn texture. */
export function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A scenery Color (or CSS string) of a PhET node as a three.js Color (the sim's own physical colours, e.g. the 532 nm beam). */
export function colorOfPaint( paint, fallback ) {
  if ( !paint ) { return fallback.clone(); }
  if ( typeof paint === 'string' ) { return new Color( paint ); }
  if ( typeof paint.r === 'number' && typeof paint.g === 'number' ) { return new Color().setRGB( paint.r / 255, paint.g / 255, paint.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

/**
 * Sets up the studio for one screen. Returns { col, mat, own, mesh, blob, dispose, pane }.
 * @param {any} kit
 * @param {{ parent: any, floorY: number, centerX: number, poolSize: [number, number], poolZ?: number }} o - the stage (y up, layout px)
 *   and the layout height of the bench top / table where things stand
 */
export function createStudio( kit, o ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const col = {
    light: C( T.physics.light ), glassTint: C( T.physics.glass ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glass: C( T.scene.material.glass.color ), accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
    top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = x => { disposables.push( x ); return x; };

  // ---- environment and light rig (the kit's default rig is tuned for flat colours) -----------------------------------
  const renderer = kit.renderer, scene = kit.scene;
  const pm = new PMREMGenerator( renderer );
  const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
  pm.dispose();
  const prevEnv = scene.environment, prevEnvI = scene.environmentIntensity;
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.5;
  const prevShadowType = renderer.shadowMap.type;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.shadowMap.needsUpdate = true;
  const { ambient, key, fill } = kit.lights;
  const saved = [ [ ambient, ambient.intensity ], [ key, key.intensity, key.position.clone(), key.shadow.radius, key.shadow.blurSamples, key.shadow.bias ], [ fill, fill.intensity ] ];
  ambient.intensity *= 0.35;
  key.intensity *= 0.9; key.position.set( -0.35, 1, 0.55 ).multiplyScalar( 700 ); key.shadow.radius = 6; key.shadow.blurSamples = 8; key.shadow.bias = -0.0004;
  fill.intensity *= 0.5;

  // ---- materials ---------------------------------------------------------------------------------------------------
  const phys = ( color, x ) => own( new MeshPhysicalMaterial( { color, ...x } ) );
  const mat = {
    chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.1 } ),
    alu: phys( col.metal, { metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 } ),
    anodized: phys( col.rubber, { metalness: 0.55, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.8 } ),
    paint: phys( col.rubber, { metalness: 0.1, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 0.6 } ),
    plastic: phys( col.rubber, { metalness: 0, roughness: 0.55, envMapIntensity: 0.5 } ),
    marking: phys( col.text, { metalness: 0, roughness: 0.4 } )
  };
  /**
   * A see-through part of a solid object (a polarizing film, a glass window, a ghost of a removed part): painted in the
   * OPAQUE pass with normal alpha blending (transparent: false, CustomBlending), drawn after the opaque things behind it
   * (mesh.renderOrder >= 5) and writing depth, so the glow of a beam behind it stays behind it. The kit counts it as a solid
   * thing (it is one: you see it and you can grab it), unlike a decal or a halo.
   */
  const pane = ( color, x ) => phys( color, { transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: true, ...x } );
  const glow = ( color, opacity = 0.5 ) => own( new MeshBasicMaterial( { color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) );

  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const x = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { x.position.copy( pos ); } parent.add( x ); return x; };

  // ---- seamless studio: gradient sphere behind everything, contact shadows, a pool of light under the apparatus ------
  const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
  { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
    for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
    sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
  kit.add( sky );
  const ground = new Group(); o.parent.add( ground );
  const floor = new Mesh( own( new PlaneGeometry( 3200, 2000 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.15 } ) ) );
  floor.rotation.x = -Math.PI / 2; floor.position.set( o.centerX, -o.floorY, -200 ); floor.receiveShadow = true; floor.userData.noPick = true; ground.add( floor );
  const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
    const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const pool = new Mesh( own( new PlaneGeometry( o.poolSize[ 0 ], o.poolSize[ 1 ] ) ), own( new MeshBasicMaterial( { map: own( poolTexture ), transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
  pool.rotation.x = -Math.PI / 2; pool.position.set( o.centerX, -o.floorY + 0.5, o.poolZ || -40 ); pool.renderOrder = -8; pool.userData.noPick = true; ground.add( pool );
  const blobTexture = canvasTexture( 128, 128, ( g, w, h ) => {
    const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, withAlpha( col.text, 0.5 ) ); gr.addColorStop( 0.55, withAlpha( col.text, 0.18 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  own( blobTexture );
  /** A soft contact shadow on the table under something standing at (x, z). */
  const blob = ( x, z, rx, rz, a = 1, y = o.floorY ) => {
    const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
    m.rotation.x = -Math.PI / 2; m.position.set( x, -y + 0.6, z ); m.renderOrder = -5; m.userData.noPick = true; ground.add( m );
    return m;
  };

  return {
    col, mat, own, mesh, blob, pane, glow, shadowed,
    dispose() {
      scene.environment = prevEnv; scene.environmentIntensity = prevEnvI;
      renderer.shadowMap.type = prevShadowType === undefined ? PCFShadowMap : prevShadowType; renderer.shadowMap.needsUpdate = true;
      for ( const [ l, v, pos, rad, bs, bias ] of saved ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); l.shadow.radius = rad; l.shadow.blurSamples = bs; l.shadow.bias = bias; } }
      envTarget.dispose();
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}

/**
 * The oblique 「고정」 view: a group whose matrix flips layout y (down) to stage y (up) and adds a shear that shows depth as a
 * slight parallax; the plane z = 0 stays exactly on the 2D layout. `ease( k, dt )` relaxes the shear to 0 while the camera orbits.
 */
export function shearStage( parent, sh ) {
  const g = new Group(); g.matrixAutoUpdate = false; parent.add( g );
  let k = 1;
  const apply = () => { g.matrix.set( 1, 0, sh.x * k, 0, 0, -1, -sh.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); g.matrixWorldNeedsUpdate = true; };
  apply();
  return {
    group: g,
    get k() { return k; },
    /** @param {number} want 1 in 「고정」, 0 while orbiting */
    ease( want, dt ) { if ( Math.abs( want - k ) > 1e-3 ) { k += ( want - k ) * Math.min( 1, dt * 9 ); apply(); } else if ( k !== want ) { k = want; apply(); } }
  };
}
