// Shared parts of the quantum-measurement scenes: the look (environment, light rig, materials from tokens), the
// follower frames, and canvas-text labels. World units are layout pixels of the PhET screen (y up); a frame made by
// frame( kit, nodeId ) follows that 2D node and has x right, y UP, z toward the viewer, in the node's own pixels.
import {
  Group, Mesh, Color, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PlaneGeometry,
  CanvasTexture, SRGBColorSpace, PMREMGenerator, VSMShadowMap, PCFShadowMap, Sprite, SpriteMaterial, BackSide
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const css = c => `#${c.getHexString()}`;
export const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

/** Palette (THREE.Color) from the scene tokens. @param {any} T kit.tokens */
export function palette( T ) {
  const C = s => new Color( s );
  return {
    positive: C( T.physics.positive ), negative: C( T.physics.negative ), north: C( T.physics.magnetN ), south: C( T.physics.magnetS ),
    copper: C( T.physics.copper ), glass: C( T.physics.glass ), light: C( T.physics.light ), energy: C( T.physics.energy ),
    conductor: C( T.physics.conductor ), insulator: C( T.physics.insulator ), electron: C( T.physics.electron ), proton: C( T.physics.proton ),
    forceA: C( T.physics.forceA ), forceB: C( T.physics.forceB ),
    metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
    emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
    control: C( T.control || T.line )
  };
}

/**
 * Environment map for metal and glass, light rig tuned for painted objects, soft shadows. Uses the kit's own handles (kit.renderer,
 * kit.scene, kit.lights); everything is restored by dispose(). The key light stands in front of the apparatus (more toward the viewer
 * than above it), so a shadow lands just behind and below the object that casts it on the catcher right behind that object and never
 * floats away from it.
 * @param {any} kit
 */
export function setupLook( kit ) {
  const renderer = kit.renderer, scene = kit.scene, lights = kit.lights || {};
  let env = null;
  const rig = [];
  if ( renderer && scene ) {
    const pm = new PMREMGenerator( renderer );
    env = pm.fromScene( new RoomEnvironment(), 0.04 );
    scene.environment = env.texture;
    scene.environmentIntensity = 0.5;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
  }
  if ( lights.ambient ) { rig.push( [ lights.ambient, lights.ambient.intensity ] ); lights.ambient.intensity *= 0.3; }
  if ( lights.key ) {
    const l = lights.key;
    rig.push( [ l, l.intensity, l.position.clone(), l.shadow.radius, l.shadow.bias ] );
    l.intensity *= 0.9; l.position.set( -0.3, 0.5, 1 ).multiplyScalar( 600 ); l.shadow.radius = 5; l.shadow.bias = -0.0004;
  }
  if ( lights.fill ) { rig.push( [ lights.fill, lights.fill.intensity ] ); lights.fill.intensity *= 0.45; }
  return {
    dispose() {
      if ( renderer && scene ) { renderer.shadowMap.type = PCFShadowMap; scene.environment = null; }
      for ( const [ l, v, pos, radius, bias ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); l.shadow.radius = radius; l.shadow.bias = bias; } }
      if ( env ) { env.dispose(); }
    }
  };
}

/** Disposable bookkeeping: own( thing ) remembers it, disposeAll() frees it. */
export function owner() {
  const list = [];
  return { own: o => { list.push( o ); return o; }, disposeAll() { for ( const d of list ) { if ( d && d.map && d.map.dispose ) { d.map.dispose(); } if ( d && d.dispose ) { d.dispose(); } } list.length = 0; } };
}

/** Physical materials of the scene (colours from tokens only). @param {ReturnType<typeof palette>} col @param {( o: any ) => any} own */
export function materials( col, own ) {
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  return {
    steel: phys( col.metal, { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
    brushed: phys( col.metal, { metalness: 1, roughness: 0.5, envMapIntensity: 0.9 } ),
    copper: phys( col.copper, { metalness: 1, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
    dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
    black: phys( col.text, { metalness: 0.2, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
    paintN: phys( col.north, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
    paintS: phys( col.south, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
    glassFront: phys( col.glass, { metalness: 0, roughness: 0.06, transparent: true, opacity: 0.2, envMapIntensity: 0.7, clearcoat: 0.6, clearcoatRoughness: 0.08, depthWrite: false } ),
    glassBack: phys( col.glass, { metalness: 0, roughness: 0.2, transparent: true, opacity: 0.16, side: BackSide, depthWrite: false, envMapIntensity: 0.1 } ),
    plastic: phys( col.plastic, { metalness: 0, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 } )
  };
}

/** One follower frame: `root` follows the node, `stage` has y up (and z toward the viewer) in node pixels. */
export function frame( kit, nodeId ) {
  const root = new Group();
  kit.follow( root, nodeId );
  const stage = new Group();
  stage.matrixAutoUpdate = false;
  stage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 );
  stage.matrixWorldNeedsUpdate = true;
  root.add( stage );
  return { root, stage };
}

/** Canvas texture helper. */
export function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Paints a PhET string (minimal markup <sub> <sup>, bold sans, `color`) onto a canvas texture: returns { texture, aspect }. */
function paintText( T, color, str ) {
  const k = 6, fs = 22 * k;
  const parts = []; // [ text, 'n'|'sub'|'sup' ]
  for ( const piece of String( str ).split( /(<sub>.*?<\/sub>|<sup>.*?<\/sup>)/ ) ) {
    const m = /^<(sub|sup)>(.*)<\/\1>$/.exec( piece );
    if ( m ) { parts.push( [ m[ 2 ], m[ 1 ] ] ); } else if ( piece ) { parts.push( [ piece, 'n' ] ); }
  }
  const measure = document.createElement( 'canvas' ).getContext( '2d' );
  const widthOf = ( s, kind ) => { measure.font = `700 ${kind === 'n' ? fs : fs * 0.65}px ${T.fontStack}`; return measure.measureText( s ).width; };
  const total = parts.reduce( ( a, [ s, kind ] ) => a + widthOf( s, kind ), 0 );
  const w = Math.max( 8, Math.ceil( total + fs * 0.5 ) ), hh = Math.ceil( fs * 1.5 );
  const texture = canvasTexture( w, hh, g => {
    g.fillStyle = css( color ); g.textBaseline = 'middle'; g.textAlign = 'left';
    let x = fs * 0.25;
    for ( const [ s, kind ] of parts ) {
      g.font = `700 ${kind === 'n' ? fs : fs * 0.65}px ${T.fontStack}`;
      g.fillText( s, x, hh / 2 + ( kind === 'sub' ? fs * 0.22 : kind === 'sup' ? -fs * 0.3 : 0 ) );
      x += widthOf( s, kind );
    }
  } );
  return { texture, aspect: w / hh };
}

/**
 * Billboard label of a PhET string (e.g. "+X", "|↑<sub>Z</sub> 〉"), `h` units high in the parent's units.
 * Returns { sprite, set( string ) }.
 */
export function labelSprite( T, color, text, h, own ) {
  const mat = own( new SpriteMaterial( { transparent: true, depthWrite: false, toneMapped: false } ) );
  const sprite = new Sprite( mat );
  sprite.renderOrder = 30; sprite.userData.noPick = true;
  let current = null;
  const paint = str => {
    if ( str === current ) { return; }
    current = str;
    const { texture, aspect } = paintText( T, color, str );
    if ( mat.map ) { mat.map.dispose(); }
    mat.map = texture; mat.needsUpdate = true;
    sprite.scale.set( h * aspect, h, 1 );
  };
  paint( text );
  return { sprite, set: paint };
}

/** The same text as a flat decal (a plane that stays on the surface it is stuck to, like a printed label). */
export function labelDecal( T, color, text, h, own ) {
  const mat = own( new MeshBasicMaterial( { transparent: true, depthWrite: false, toneMapped: false } ) );
  const mesh = new Mesh( own( new PlaneGeometry( 1, 1 ) ), mat );
  mesh.renderOrder = 5; mesh.userData.noPick = true;
  let current = null;
  const paint = str => {
    if ( str === current ) { return; }
    current = str;
    const { texture, aspect } = paintText( T, color, str );
    if ( mat.map ) { mat.map.dispose(); }
    mat.map = texture; mat.needsUpdate = true;
    mesh.scale.set( h * aspect, h, 1 );
  };
  paint( text );
  return { mesh, set: paint };
}

export const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

/**
 * An invisible shadow catcher right behind one object (not pickable, writes no depth so nothing behind it is cut): `w` x `h` centred
 * at (x, y), at depth z. Sized a little larger than its object, so the soft shadow stays attached to the object that casts it.
 */
export function shadowCatcher( own, parent, w, h, z, col, x = 0, y = 0 ) {
  const wall = new Mesh( own( new PlaneGeometry( w, h ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.12, depthWrite: false } ) ) );
  wall.position.set( x, y, z ); wall.receiveShadow = true; wall.userData.noPick = true; wall.renderOrder = -5;
  parent.add( wall );
  return wall;
}

export { Matrix4 };

/**
 * A group whose z axis leans (oblique projection) while the camera is fixed, so depth shows as parallax; z = 0 stays exactly where the
 * 2D art is. `ease( k )` (0 = upright, 1 = leaning) is called every frame and fades the lean out while the camera orbits.
 */
export function leaning( parent, sx = 0.14, sy = -0.22 ) {
  const g = new Group(); g.matrixAutoUpdate = false; parent.add( g );
  let k = -1;
  const apply = v => { g.matrix.set( 1, 0, sx * v, 0, 0, 1, -sy * v, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); g.matrixWorldNeedsUpdate = true; };
  apply( 1 ); k = 1;
  return { group: g, ease( want, dt ) { if ( Math.abs( want - k ) > 1e-3 ) { k += ( want - k ) * Math.min( 1, dt * 9 ); apply( k ); } else if ( k !== want ) { k = want; apply( k ); } } };
}
