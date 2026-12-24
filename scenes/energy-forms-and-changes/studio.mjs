// Studio shared by both screens: colours and materials from the tokens (plus colours read from PhET's own art at run time),
// followed frames (y up, layout px) whose 「고정」 matrix carries PhET's own oblique drawing as a shear, the gradient wall
// that catches the shadows, the reflection environment and the light rig. Read-only: nothing here writes the model.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, SphereGeometry,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, Vector3,
  TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Depth of the studio wall behind everything (layout px). */
export const WALL_Z = -300;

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

/**
 * Mean colour of a PhET image (an HTMLImageElement or canvas of the sim's own art) inside a sub-rectangle given as fractions of
 * the image (u0, v0, u1, v1), over pixels with alpha > 0.5. Null when the image cannot be read. Used so that objects whose colour
 * identifies them (brick, iron, the bench, the bicycle frame) match what PhET shows in 2D.
 */
export function imageColour( img, u0 = 0, v0 = 0, u1 = 1, v1 = 1 ) {
  try {
    const w = img && ( img.naturalWidth || img.width ), h = img && ( img.naturalHeight || img.height );
    if ( !w || !h ) { return null; }
    const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
    const g = c.getContext( '2d' ); g.drawImage( img, 0, 0 );
    const x0 = Math.floor( u0 * w ), y0 = Math.floor( v0 * h ), x1 = Math.max( x0 + 1, Math.floor( u1 * w ) ), y1 = Math.max( y0 + 1, Math.floor( v1 * h ) );
    const d = g.getImageData( x0, y0, x1 - x0, y1 - y0 ).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for ( let i = 0; i < d.length; i += 4 ) { if ( d[ i + 3 ] > 128 ) { r += d[ i ]; gg += d[ i + 1 ]; b += d[ i + 2 ]; n++; } }
    if ( !n ) { return null; }
    return new Color().setRGB( r / n / 255, gg / n / 255, b / n / 255, SRGBColorSpace );
  }
  catch { return null; }
}

/** The image element behind a PhET Image node (or the first Image below a node), or null. */
export function imageOf( node ) {
  if ( !node ) { return null; }
  if ( node._image ) { return node._image; }
  for ( const c of node.children || [] ) { const i = imageOf( c ); if ( i ) { return i; } }
  return null;
}

export function createStudio( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const col = {
    copper: C( T.physics.copper ), light: C( T.physics.light ), energy: C( T.physics.energy ), positive: C( T.physics.positive ), negative: C( T.physics.negative ),
    conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ), glass: C( T.physics.glass ), water: C( T.physics.water ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glassTint: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ),
    surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    steel: phys( col.metal, { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
    chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.15 } ),
    brushed: phys( col.metal.clone().lerp( col.text, 0.15 ), { metalness: 0.9, roughness: 0.42, envMapIntensity: 1 } ),
    darkSteel: phys( col.rubber.clone().lerp( col.metal, 0.35 ), { metalness: 0.85, roughness: 0.4, envMapIntensity: 0.9 } ),
    copper: phys( col.copper, { metalness: 1, roughness: 0.28, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
    brass: phys( col.copper.clone().lerp( col.light, 0.45 ), { metalness: 1, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.25, envMapIntensity: 1.1 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    rubber: phys( col.rubber, { roughness: 0.78 } ),
    plastic: phys( col.plastic, { roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 } ),
    paintGrey: phys( col.metal.clone().lerp( col.surface, 0.25 ), { roughness: 0.4, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 0.6 } ),
    glass: phys( col.glassTint, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    glassRim: phys( col.glassTint, { metalness: 0, roughness: 0.06, transparent: true, opacity: 0.45, envMapIntensity: 1.6, clearcoat: 1, depthWrite: false } ),
    // an invisible solid stand-in for a see-through object: it writes neither colour nor depth (rendering is unchanged) but the kit's
    // id buffer and orbit press treat it as the object's volume, so a glass beaker is grabbed where its glass is seen
    proxy: own( new MeshBasicMaterial( { colorWrite: false, depthWrite: false } ) ),
    // flame: warm translucent layers (normal blending: on the light studio an additive flame washes out to white)
    flameCore: own( new MeshBasicMaterial( { color: col.emissive.clone().lerp( col.surface, 0.3 ), transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false } ) ),
    flameOuter: own( new MeshBasicMaterial( { color: col.energy.clone().lerp( col.light, 0.35 ), transparent: true, opacity: 0.82, depthWrite: false, toneMapped: false } ) ),
    flameTip: own( new MeshBasicMaterial( { color: col.energy.clone().lerp( col.positive, 0.25 ), transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false } ) ),
    ice: phys( col.glassTint.clone().lerp( col.water, 0.35 ), { metalness: 0, roughness: 0.12, transmission: 0, transparent: true, opacity: 0.82, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.4 } ),
    tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

  /** Rounded polyline as a tube (corners replaced by quadratic arcs of radius r), with round caps. */
  const roundedTube = ( pts, r, tubeR, m, caps = true ) => {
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
    if ( caps ) { for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( own( new SphereGeometry( tubeR, 14, 10 ) ), m ); cap.position.copy( p ); shadowed( cap ); o.add( cap ); } }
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
    scene3.environmentIntensity = 0.5;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
    const { ambient, key, fill } = lights;
    for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
    ambient.intensity *= 0.35; fill.intensity *= 0.5; key.intensity *= 0.9;
    key.position.set( -0.35, 0.8, 0.9 ).multiplyScalar( 700 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
  }

  // ---- stages: followed frames, y up; `sh` is the 「고정」 oblique shear (layout px of shift per px of depth toward the viewer:
  // x + sh.x z, y_down - sh.y z), `zf` the depth that stays exactly on the 2D drawing ----------------------------------------
  const stages = [];
  let shear = 1;
  const applyShear = k => {
    for ( const s of stages ) {
      const sh = s.userData.shear, zf = sh.zf || 0;
      s.matrix.set( 1, 0, sh.x * k, -sh.x * k * zf, 0, -1, -sh.y * k, sh.y * k * zf, 0, 0, 1, 0, 0, 0, 0, 1 );
      s.matrixWorldNeedsUpdate = true;
    }
  };
  /** A frame following a 2D node: root (the node's matrix) and a stage child (y up, shear). */
  const frame = ( nodeId, sh = { x: 0, y: 0 } ) => {
    const root = new Group(); kit.follow( root, nodeId );
    const stage = new Group(); stage.matrixAutoUpdate = false; stage.userData.shear = sh; root.add( stage ); stages.push( stage );
    applyShear( shear );
    return { root, stage };
  };
  /** An extra stage under an existing root (another object drawn in the same node frame with its own shear). */
  const subStage = ( root, sh ) => { const stage = new Group(); stage.matrixAutoUpdate = false; stage.userData.shear = sh; root.add( stage ); stages.push( stage ); applyShear( shear ); return stage; };

  // ---- studio: gradient wall that catches the shadows (fixed view), gradient sphere behind everything (rotating view) --------
  const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
    const gr = g.createLinearGradient( 0, 0, 0, h );
    gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.7, hex( col.bottom ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } );
  const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false, depthWrite: true } ) ) );
  wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
  const catcher = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.1 } ) ) );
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
    kit, T, col, mat, own, mesh, shadowed, roundedTube, frame, subStage, phys,
    get shear() { return shear; },
    /** the frame whose scale places the wall (the screen view) */
    setLayoutRoot( r ) { layoutRoot = r; },
    /** first in every update(): eases the shear while the camera turns, keeps the wall behind the deepest object */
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
