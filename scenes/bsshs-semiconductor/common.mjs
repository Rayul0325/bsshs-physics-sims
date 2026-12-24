// Shared plumbing of the two bsshs-semiconductor screens: the light rig and environment for metal, epoxy and glassy crystal,
// materials from the theme tokens, followed stage frames with the oblique 「고정」 shear, tubes along rounded polylines, canvas
// textures, and colours read from the sim's own 2D nodes (so the 3D carriers and traces wear exactly the legend's colours).
import {
  Group, Mesh, Color, Vector3, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry, SphereGeometry,
  TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3, CanvasTexture, SRGBColorSpace, PMREMGenerator, VSMShadowMap, PCFShadowMap
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** 「고정」 view: z = 0 stays on the 2D layout, depth shows as a small oblique parallax (back faces up and to the left). */
export const SHEAR = Object.freeze( { x: 0.16, y: -0.26 } );

/** Point in a stage frame: x right, layout y DOWN given, stage y up. */
export const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** A scenery paint (Color object or CSS string) as a three.js colour, or the fallback. */
export function paintColor( paint, fallback ) {
  try {
    if ( paint && typeof paint.toCSS === 'function' ) { return new Color().setStyle( paint.toCSS() ); }
    if ( typeof paint === 'string' ) { return new Color().setStyle( paint ); }
  }
  catch { /* fall through */ }
  return fallback.clone();
}

export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
export const css = c => `#${c.getHexString()}`;

export function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return { texture: t, canvas: c, redraw( fn ) { fn( c.getContext( '2d' ), w, h ); t.needsUpdate = true; } };
}

/**
 * The look: RoomEnvironment reflections, the kit's light rig scaled for metal and glassy surfaces, soft shadows, token
 * colours and the shared materials. Everything changed on the kit's renderer, scene and lights is put back by dispose().
 */
export function createLook( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const col = {
    copper: C( T.physics.copper ), electron: C( T.physics.electron ), positive: C( T.physics.positive ), negative: C( T.physics.negative ),
    energy: C( T.physics.energy ), light: C( T.physics.light ), insulator: C( T.physics.insulator ), conductor: C( T.physics.conductor ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), text: C( T.text ), surface: C( T.surface ),
    line: C( T.line ), canvas: C( T.canvas ), floor: C( T.scene.backdrop.floor ), dark: C( T.canvasDark || T.text )
  };
  const renderer = kit.renderer, scene = kit.scene;
  let envTarget = null;
  const rig = [];
  const before = renderer ? { type: renderer.shadowMap.type, env: scene.environment, envI: scene.environmentIntensity } : null;
  if ( renderer && scene ) {
    const pm = new PMREMGenerator( renderer );
    envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.5;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
  }
  const lights = kit.lights || {};
  if ( lights.ambient ) { rig.push( [ lights.ambient, lights.ambient.intensity ] ); lights.ambient.intensity *= 0.35; }
  if ( lights.fill ) { rig.push( [ lights.fill, lights.fill.intensity ] ); lights.fill.intensity *= 0.5; }
  if ( lights.key ) {
    const k = lights.key;
    rig.push( [ k, k.intensity, k.position.clone(), k.shadow.radius, k.shadow.blurSamples, k.shadow.bias ] );
    k.intensity *= 0.9; k.position.set( -0.35, 0.8, 1 ).multiplyScalar( 700 );
    k.shadow.radius = 8; k.shadow.blurSamples = 16; k.shadow.bias = -0.0004;
  }
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    copper: phys( col.copper, { metalness: 1, roughness: 0.3, clearcoat: 0.3, envMapIntensity: 1.2 } ),
    tin: phys( col.metal, { metalness: 1, roughness: 0.32, envMapIntensity: 1.1 } ),
    chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.2 } ),
    aluminium: phys( col.metal, { metalness: 0.9, roughness: 0.45, envMapIntensity: 1 } ),
    epoxy: phys( col.rubber, { roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 } ),
    jacket: phys( col.rubber, { roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.3 } ),
    plastic: phys( col.plastic, { roughness: 0.5, clearcoat: 0.2 } ),
    board: phys( col.insulator, { roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.5 } ),
    ceramic: phys( col.insulator.clone().lerp( col.surface, 0.35 ), { roughness: 0.45, clearcoat: 0.5 } ),
    gold: phys( col.energy, { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
    paintRed: phys( col.positive, { roughness: 0.4, clearcoat: 0.5 } ),
    paintCopper: phys( col.copper, { roughness: 0.45, clearcoat: 0.4 } ),
    paintBlack: phys( col.rubber.clone().multiplyScalar( 0.6 ), { roughness: 0.4, clearcoat: 0.5 } )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

  // followed frames: `root` takes the 2D node's matrix (y down), `stage` flips y and carries the 「고정」 shear
  const stages = [];
  const makeStage = ( parent, sh ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); stages.push( g ); return g; };
  let shear = 1;
  const applyShear = k => {
    for ( const s of stages ) {
      const sh = s.userData.shear;
      s.matrix.set( 1, 0, sh.x * k, -sh.x * k * sh.zf, 0, -1, -sh.y * k, sh.y * k * sh.zf, 0, 0, 1, 0, 0, 0, 0, 1 );
      s.matrixWorldNeedsUpdate = true;
    }
  };
  const frame = ( nodeId, sh = { ...SHEAR, zf: 0 } ) => { const root = new Group(); kit.follow( root, nodeId ); const stage = makeStage( root, sh ); return { root, stage }; };
  let last = performance.now();
  /** Per frame: the shear eases out while the camera orbits and back in at 「고정」. Returns dt in seconds. */
  const tick = k => {
    const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
    const want = k.mode === 'fixed' ? 1 : 0;
    if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); }
    else if ( shear !== want ) { shear = want; applyShear( shear ); }
    return dt;
  };

  /** Invisible plane that only catches soft shadows (a studio back wall), never picked. */
  const shadowWall = ( parent, cx, cy, w, h, z, opacity = 0.11 ) => {
    const m = new Mesh( own( new PlaneGeometry( w, h ) ), own( new ShadowMaterial( { color: col.text, opacity } ) ) );
    m.position.copy( L( cx, cy, z ) ); m.receiveShadow = true; m.userData.noPick = true; parent.add( m );
    return m;
  };

  /** A tube along a polyline whose corners are rounded with radius r (points in stage coordinates), with round end caps. */
  const roundedTube = ( pts, r, tubeR, m, segs = 10 ) => {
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
    const tube = shadowed( new Mesh( own( new TubeGeometry( path, Math.max( 8, Math.ceil( len / 3 ) ), tubeR, segs, false ) ), m ) );
    for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = shadowed( new Mesh( own( new SphereGeometry( tubeR, segs + 2, 8 ) ), m ) ); cap.position.copy( p ); tube.add( cap ); }
    return tube;
  };

  return {
    col, mat, own, mesh, shadowed, frame, tick, applyShear, shadowWall, roundedTube, phys,
    basic: o => own( new MeshBasicMaterial( o ) ), standard: o => own( new MeshStandardMaterial( o ) ),
    dispose() {
      if ( renderer && before ) { renderer.shadowMap.type = before.type === VSMShadowMap ? PCFShadowMap : before.type; renderer.shadowMap.needsUpdate = true; scene.environment = before.env; scene.environmentIntensity = before.envI; }
      for ( const [ l, v, pos, rad, bs, bias ] of rig ) {
        l.intensity = v;
        if ( pos ) { l.position.copy( pos ); l.shadow.radius = rad; l.shadow.blurSamples = bs; l.shadow.bias = bias; }
      }
      if ( envTarget ) { envTarget.dispose(); }
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}
