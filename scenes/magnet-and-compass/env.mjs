// Studio of the magnet-and-compass scene (adapted from scenes/faradays-electromagnetic-lab/env.mjs, copied, not imported): colours and
// materials from the tokens, the followed layout frame (y up, layout px), the studio wall that catches shadows, the reflection
// environment and the light rig. Projection is orthographic, so depth never moves anything in the 「고정」 picture.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Depth lanes (z, layout px; the PhET model is planar, depth is a drawing choice). Back to front: wall, needle sheet, compass lane,
 * magnet lane. The magnet (50 px deep) owns |z| <= 25; the compass (half depth COMPASS_HD = 8) sits at -50, so its front (-42) stays
 * 17 px behind the magnet's back face in every pose the model allows (both are dragged anywhere in the plane). PhET draws the
 * compass under the magnet and the needles under both, the same order as these lanes.
 */
export const Z = Object.freeze( { wall: -122, needles: -105, compass: -50, magnetHalf: 25, compassHalf: 8 } );

export const hex = c => `#${c.getHexString()}`;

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
    north: C( T.physics.magnetN ), south: C( T.physics.magnetS ), positive: C( T.physics.positive ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glass: C( T.scene.material.glass.color ), text: C( T.text ), surface: C( T.surface ),
    top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
    brass: phys( col.metal, { metalness: 1, roughness: 0.35, envMapIntensity: 0.9 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
    paintN: phys( col.north, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.3 } ),
    paintS: phys( col.south, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.3 } ),
    glass: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.12, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    plasticLight: phys( col.plastic, { roughness: 0.5, clearcoat: 0.3 } ),
    needleWhite: own( new MeshStandardMaterial( { color: col.surface, roughness: 0.4, metalness: 0.1 } ) )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

  // ---- reflections and light rig (restored on dispose) -----------------------------------------------------------------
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
    key.position.set( -0.35, 0.6, 1 ).multiplyScalar( 600 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
  }

  // ---- the followed layout frame, y up ---------------------------------------------------------------------------------
  const root = new Group(); kit.follow( root, 'view' );
  const flat = new Group(); flat.scale.set( 1, -1, 1 ); root.add( flat );

  // ---- studio: gradient wall that catches the shadows (fixed view), gradient sphere behind everything (rotating view) ------
  const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
    const gr = g.createLinearGradient( 0, 0, 0, h );
    gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.7, hex( col.bottom ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false, depthWrite: true } ) ) );
  wall.position.set( 0, 0, Z.wall - 1 ); wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
  const catcher = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.13 } ) ) );
  catcher.position.set( 0, 0, Z.wall ); catcher.receiveShadow = true; catcher.userData.noPick = true; kit.add( catcher );
  const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
  {
    const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
    for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
    sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
  }
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

  return {
    kit, T, col, mat, own, mesh, shadowed, root, flat, phys, Z,
    /** call first in every update(): the wall lives in world units (centred on the display) but its depth follows the layout scale */
    update() {
      const s = Math.abs( root.matrix.elements[ 10 ] ) || 1;
      wall.position.z = ( Z.wall - 1 ) * s; catcher.position.z = Z.wall * s;
    },
    dispose() {
      if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
      if ( envTarget ) { envTarget.dispose(); }
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}
