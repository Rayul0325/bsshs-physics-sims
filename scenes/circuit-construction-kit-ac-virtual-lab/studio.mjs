// Studio of the one (Lab) screen: colours and materials from the tokens, the reflection environment and light rig (restored on dispose),
// the gradient sky seen while the camera turns, and the lab board under the circuit. The board follows the circuit layer, so it
// zooms and pans with PhET's own zoom exactly like every circuit part.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, RepeatWrapping
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Depths in circuit units (the circuit layer's own px, toward the viewer). Every part rests on the vertex pads' top (BASE). */
export const Z = Object.freeze( { board: -28, base: -24 } );

export const hex = c => `#${c.getHexString()}`;
export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

export function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createStudio( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const col = {
    copper: C( T.physics.copper ), light: C( T.physics.light ), energy: C( T.physics.energy ), positive: C( T.physics.positive ), negative: C( T.physics.negative ),
    conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ), glass: C( T.physics.glass ), forceA: C( T.physics.forceA ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glassTint: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), text: C( T.text ),
    surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    copper: phys( col.copper, { metalness: 1, roughness: 0.3, clearcoat: 0.45, clearcoatRoughness: 0.22, envMapIntensity: 1.2 } ),
    brass: phys( col.copper.clone().lerp( col.light, 0.5 ), { metalness: 1, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.25, envMapIntensity: 1.1 } ),
    tin: phys( col.metal.clone().lerp( col.surface, 0.25 ), { metalness: 1, roughness: 0.38, envMapIntensity: 1.05 } ),
    chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
    steel: phys( col.metal, { metalness: 0.9, roughness: 0.45 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    bakelite: phys( col.rubber, { roughness: 0.3, clearcoat: 0.8 } ),
    jacketDark: phys( col.rubber, { roughness: 0.38, clearcoat: 0.9, clearcoatRoughness: 0.15 } ),
    jacketCopper: phys( col.copper, { metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 } ),
    jacketEnergy: phys( col.energy, { roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 } ),
    ceramic: phys( col.plastic, { roughness: 0.5, clearcoat: 0.25 } ),
    porcelain: phys( col.surface, { roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.1 } ),
    resistorBody: phys( col.insulator, { roughness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.25 } ),
    ammeterCase: phys( col.energy, { roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 } ),
    ammeterBand: phys( col.metal, { metalness: 0.2, roughness: 0.4 } ),
    card: phys( col.insulator.clone().lerp( col.surface, 0.45 ), { roughness: 0.85 } ),
    paper: phys( col.forceA.clone().lerp( col.surface, 0.72 ), { roughness: 0.9 } ),
    wood: phys( col.insulator.clone().lerp( col.energy, 0.25 ), { roughness: 0.7 } ),
    pencilPaint: phys( col.energy.clone().lerp( col.light, 0.4 ), { roughness: 0.35, clearcoat: 0.8 } ),
    graphite: phys( col.rubber.clone().lerp( col.metal, 0.2 ), { metalness: 0.5, roughness: 0.5 } ),
    eraser: phys( col.positive.clone().lerp( col.surface, 0.55 ), { roughness: 0.9 } ),
    instrument: phys( col.rubber.clone().lerp( col.line, 0.25 ), { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    plate: phys( col.metal.clone().lerp( col.surface, 0.2 ), { metalness: 1, roughness: 0.26, envMapIntensity: 1.15 } ),
    capBase: phys( col.rubber.clone().lerp( col.surface, 0.12 ), { roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
    former: phys( col.plastic, { roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25 } ),
    formerCap: phys( col.metal.clone().lerp( col.plastic, 0.45 ), { metalness: 0.2, roughness: 0.45 } ),
    mannequin: phys( col.plastic.clone().lerp( col.insulator, 0.35 ), { roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 } ),
    glass: phys( col.glassTint, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.18, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    smoked: phys( col.rubber, { metalness: 0, roughness: 0.1, transparent: true, opacity: 0.75, clearcoat: 1, depthWrite: false } ),
    // the glass is seen, so it is what a press grabs: a solid stand-in of the same shape that only the id buffer and the orbit raycast use
    collider: own( new MeshBasicMaterial( { visible: false } ) ),
    tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) ),
    // bases for parts painted with PhET's own picture (picture.mjs): white, the picture is their colour
    paintLacquer: own( new MeshPhysicalMaterial( { roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.18 } ) ),
    paintMetal: own( new MeshPhysicalMaterial( { metalness: 0.5, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.2, envMapIntensity: 1.1 } ) ),
    paintMatte: own( new MeshPhysicalMaterial( { roughness: 0.85 } ) )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( geo, m ) ); o.position.set( x, y, z ); if ( parent ) { parent.add( o ); } return o; };

  // ---- reflections and light rig (restored on dispose) -----------------------------------------------------------------
  const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
  let envTarget = null;
  const rig = [];
  if ( renderer && scene3 && lights ) {
    const pm = new PMREMGenerator( renderer );
    envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    scene3.environment = envTarget.texture;
    scene3.environmentIntensity = 0.5;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
    const { ambient, key, fill } = lights;
    for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
    ambient.intensity *= 0.35; fill.intensity *= 0.5; key.intensity *= 0.85;
    key.position.set( -0.35, 0.5, 1 ).multiplyScalar( 700 ); key.shadow.radius = 6; key.shadow.blurSamples = 12; key.shadow.bias = -0.0004;
  }

  // ---- sky: gradient sphere behind everything (seen while the camera turns) ----------------------------------------------
  const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
  {
    const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
    for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
    sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
  }
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

  // ---- lab board: a matte bench mat with a faint 50 px grid, fading out far away (no hard edge while the camera turns) ------
  const gridTexture = canvasTexture( 256, 256, ( g, w, h ) => {
    g.fillStyle = hex( col.floor ); g.fillRect( 0, 0, w, h );
    g.strokeStyle = withAlpha( col.line, 0.55 ); g.lineWidth = 2;
    g.beginPath(); g.moveTo( 0, 0.5 ); g.lineTo( w, 0.5 ); g.moveTo( 0.5, 0 ); g.lineTo( 0.5, h ); g.stroke();
    g.strokeStyle = withAlpha( col.line, 0.25 ); g.lineWidth = 1;
    g.beginPath(); for ( let k = 1; k < 5; k++ ) { const q = k * w / 5 + 0.5; g.moveTo( 0, q ); g.lineTo( w, q ); g.moveTo( q, 0 ); g.lineTo( q, h ); } g.stroke();
  } );
  gridTexture.wrapS = gridTexture.wrapT = RepeatWrapping;
  const BOARD_W = 9000, BOARD_H = 6000, CELL = 250; // texture tile = 250 circuit px (5 cells of 50)
  gridTexture.repeat.set( BOARD_W / CELL, BOARD_H / CELL );
  const fadeTexture = canvasTexture( 256, 256, ( g, w, h ) => {
    const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, 'white' ); gr.addColorStop( 0.62, 'white' ); gr.addColorStop( 1, 'black' );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const boardMat = own( new MeshStandardMaterial( { map: gridTexture, alphaMap: fadeTexture, transparent: true, roughness: 0.85, metalness: 0, depthWrite: true } ) );
  // three.js keeps a transform per texture: the grid repeats, the alpha map (one fade over the whole board) does not
  own( gridTexture ); own( fadeTexture );
  const board = new Mesh( own( new PlaneGeometry( BOARD_W, BOARD_H ) ), boardMat );
  board.receiveShadow = true; board.userData.noPick = true; board.renderOrder = -5;

  return {
    kit, T, col, mat, own, mesh, shadowed, board,
    dispose() {
      if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
      if ( envTarget ) { envTarget.dispose(); }
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}

/** A group whose children are drawn in circuit units with y UP (the followed circuit layer has y down). */
export function flipGroup() { const g = new Group(); g.scale.y = -1; return g; }
