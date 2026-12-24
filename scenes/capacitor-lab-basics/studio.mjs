// Studio of both screens: colours and materials from the tokens, followed frames (y up, layout px) with PhET's own oblique
// projection as the 「고정」 shear, the gradient wall that catches the shadows, the reflection environment and the light rig.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, Vector3,
  TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Depth of the studio wall behind the circuit (layout px): the largest plate reaches 120 px behind the circuit plane. */
export const WALL_Z = -210;

export const hex = c => `#${c.getHexString()}`;
export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
/** layout point (x right, y DOWN, z toward the viewer) -> stage point (y up) */
export const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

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
    conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ), glass: C( T.physics.glass ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glassTint: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ),
    surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    aluminium: phys( col.metal, { metalness: 1, roughness: 0.32, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 1.15 } ),
    chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
    brass: phys( col.copper.clone().lerp( col.light, 0.45 ), { metalness: 1, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.25, envMapIntensity: 1.1 } ),
    copper: phys( col.copper, { metalness: 1, roughness: 0.28, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    bakelite: phys( col.rubber, { roughness: 0.3, clearcoat: 0.8 } ),
    jacket: phys( col.conductor, { roughness: 0.45, clearcoat: 0.45, clearcoatRoughness: 0.35 } ),
    jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
    jacketBlack: phys( col.rubber, { roughness: 0.45, clearcoat: 0.45, clearcoatRoughness: 0.3 } ),
    paintOrange: phys( col.energy, { roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.5 } ),
    paintDark: phys( col.rubber, { roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.14, envMapIntensity: 0.5 } ),
    rubberGrip: phys( col.rubber, { roughness: 0.75 } ),
    probeRed: phys( col.positive, { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.25 } ),
    glass: phys( col.glassTint, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) ),
    plus: own( new MeshStandardMaterial( { color: col.positive, roughness: 0.45, metalness: 0, emissive: col.positive, emissiveIntensity: 0.35 } ) ),
    minus: own( new MeshStandardMaterial( { color: col.negative, roughness: 0.45, metalness: 0, emissive: col.negative, emissiveIntensity: 0.35 } ) ),
    field: own( new MeshBasicMaterial( { color: col.text, transparent: true, opacity: 0.8, toneMapped: false } ) ),
    board: phys( col.plastic, { roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.4 } ),
    lcd: phys( col.surface, { roughness: 0.25, clearcoat: 0.6 } )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

  /** Rounded polyline as a tube (corners replaced by quadratic arcs of radius r), with round caps. */
  const roundedTube = ( pts, r, tubeR, m ) => {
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
    const len = path.getLength();
    const o = new Mesh( own( new TubeGeometry( path, Math.max( 24, Math.ceil( len / 3 ) ), tubeR, 12, false ) ), m );
    shadowed( o );
    for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( own( new SphereGeometry( tubeR, 14, 10 ) ), m ); cap.position.copy( p ); shadowed( cap ); o.add( cap ); }
    return o;
  };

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
    ambient.intensity *= 0.32; fill.intensity *= 0.5; key.intensity *= 0.9;
    key.position.set( -0.3, 0.55, 1 ).multiplyScalar( 600 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
  }

  // ---- stages: followed frames, y up; `sh` is the 「고정」 oblique shear (layout px of shift per px of depth, toward the viewer) --
  const stages = [];
  let shear = 1;
  const applyShear = k => {
    for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, 0, 0, -1, -sh.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; }
  };
  /** A frame following a 2D node: root (the node's matrix) and a stage child (y up, shear). */
  const frame = ( nodeId, sh = { x: 0, y: 0 } ) => {
    const root = new Group(); kit.follow( root, nodeId );
    const stage = new Group(); stage.matrixAutoUpdate = false; stage.userData.shear = sh; root.add( stage ); stages.push( stage );
    applyShear( shear );
    return { root, stage };
  };

  // ---- studio: gradient wall that catches the shadows (fixed view), gradient sphere behind everything (rotating view) --------
  const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
    const gr = g.createLinearGradient( 0, 0, 0, h );
    gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.7, hex( col.bottom ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false, depthWrite: true } ) ) );
  wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
  const catcher = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.12 } ) ) );
  catcher.receiveShadow = true; catcher.userData.noPick = true; kit.add( catcher );
  const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
  {
    const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
    for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
    sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
  }
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

  let last = performance.now();
  let layoutRoot = null;
  return {
    kit, T, col, mat, own, mesh, shadowed, roundedTube, frame,
    get shear() { return shear; },
    /** the frame whose scale places the wall (the screen view) */
    setLayoutRoot( r ) { layoutRoot = r; },
    /** first in every update(): eases the shear while the camera turns, keeps the wall behind the deepest plate */
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      const want = k.mode === 'fixed' ? 1 : 0;
      if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
      const s = layoutRoot ? Math.abs( layoutRoot.matrix.elements[ 10 ] ) || 1 : 1;
      wall.position.z = ( WALL_Z - 1 ) * s; catcher.position.z = WALL_Z * s;
      return dt;
    },
    dispose() {
      if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
      if ( envTarget ) { envTarget.dispose(); }
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}
