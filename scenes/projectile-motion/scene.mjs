// projectile-motion as a fixed real-time 3D launch range. World units are layout px of the PhET screen; every object sits where
// its 2D counterpart is (kit.follow on PhET's nodes, or the model point through derive.modelToLayout). Read-only: the scene never
// writes the model. The fixed view is an oblique parallel view (ortho camera + a vertical shear per object), so the launch plane
// z = 0 is exactly the 2D layout and the cannon, the target and the projectiles keep PhET's places to the pixel. Rotation is off
// on every screen (truth.json orbitReason).
//
// Depth: each object has its own depth lane (2D draw order: target < size reference < pedestal < cannon < trajectories <
// projectiles) and its stage shear is centred on that lane, so objects whose 2D pictures overlap (a target dragged under the
// cannon, a projectile falling past the barrel) are drawn one in front of the other and never pass through each other.
import {
  Group, Mesh, Color, Vector3, Vector2, Box3, Plane, Quaternion, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  CylinderGeometry, SphereGeometry, PlaneGeometry, BoxGeometry, TubeGeometry, CatmullRomCurve3, LatheGeometry, ExtrudeGeometry, Shape,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, BufferGeometry, BufferAttribute, MathUtils, Sprite, SpriteMaterial,
  AdditiveBlending, CircleGeometry, RingGeometry, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelToLayout, projectileSize, customProfile, CANNON_LENGTH } from './derive.mjs';
import { standingPrims, flyingPrims, primBounds, STAND_HEIGHT } from './figure.mjs';

// ---- PhET geometry (CannonNode, 1.0.33), in the cannon's clip units (the barrel-top image is 275 units = CANNON_LENGTH) --------
const BARREL = { x0: -51, x1: 275, half: 71, top0: 0 };      // barrel image rectangle around the pivot; the angle handle is x 0..275
const BASE = { half: 80, top: 39, bottom: 135 };              // base images: dome 160 x 39 above the pivot, bell 160 x 135 below
const PED = { r: 200, ellipse: 25, topBelowBase: 12.5 };      // pedestal: ellipse 400 x 50, its top centred 12.5 above the bell bottom
const SHEAR = -0.125;                                         // the pedestal ellipse 400 x 50: depth shows as 1/8 of its size, down = toward the viewer
// depth lanes. Cannon frame (clip units): the pedestal stands BEHIND the gun (the barrel may point down past it), the gun in front.
const PED_LANE = -175, PED_DEPTH = 95;                        // pedestal centre and depth radius (the ellipse 50 = 2 x 95 x shear)
const PED_SHEAR = -PED.ellipse / PED_DEPTH;
// layout lanes (px)
const Z_TARGET = -520, Z_DAVID = -330, Z_TRACE = 330, Z_FLY = 470, SLOT = 240; // every projectile its own lane SLOT deep (PhET lets them overlap)

const hex = c => `#${c.getHexString()}`;
const rgba = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

/** A colour PhET paints with (CSS string or scenery Color), as a three Color; `fallback` when there is none. */
function phetColor( fill, fallback ) {
  const f = fill && typeof fill === 'object' && 'value' in fill && typeof fill.link === 'function' ? fill.value : fill;
  if ( typeof f === 'string' ) { try { return new Color().setStyle( f.replace( /\s+/g, '' ) ); } catch ( e ) { return fallback.clone(); } }
  if ( f && typeof f.r === 'number' && typeof f.g === 'number' ) { return new Color().setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Tapered capsule (convex hull of two spheres) from a (radius ra) to b (radius rb). */
function capsuleGeometry( a, b, ra, rb, seg = 12 ) {
  const ab = new Vector3().subVectors( b, a ), L = ab.length();
  if ( L < 1e-6 ) { const g = new SphereGeometry( ra, seg + 4, seg ); g.translate( a.x, a.y, a.z ); return g; }
  const c = MathUtils.clamp( ( ra - rb ) / L, -0.999, 0.999 ), beta = Math.acos( c ), prof = [];
  const nA = Math.max( 4, Math.round( seg * ( Math.PI - beta ) / Math.PI ) ), nB = Math.max( 3, Math.round( seg * beta / Math.PI ) );
  for ( let i = 0; i <= nA; i++ ) { const th = Math.PI - ( Math.PI - beta ) * i / nA; prof.push( new Vector2( Math.max( 1e-4, ra * Math.sin( th ) ), ra * Math.cos( th ) ) ); }
  for ( let i = 1; i <= nB; i++ ) { const th = beta - beta * i / nB; prof.push( new Vector2( Math.max( 1e-4, rb * Math.sin( th ) ), L + rb * Math.cos( th ) ) ); }
  const g = new LatheGeometry( prof, seg + 4 );
  g.applyQuaternion( new Quaternion().setFromUnitVectors( new Vector3( 0, 1, 0 ), ab.normalize() ) );
  g.translate( a.x, a.y, a.z );
  return g;
}

/** Stage matrix: y flip (node-local y down -> y up) and the oblique shear about the plane z = zf. */
function setStage( g, sy, zf ) {
  g.matrix.set( 1, 0, 0, 0, 0, -1, -sy, sy * zf, 0, 0, 1, 0, 0, 0, 0, 1 );
  g.matrixWorldNeedsUpdate = true;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), text: C( T.text ), surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      floor: C( T.scene.backdrop.floor ), positive: C( T.physics.positive ), negative: C( T.physics.negative ), energy: C( T.physics.energy ),
      light: C( T.physics.light ), copper: C( T.physics.copper ), forceA: C( T.physics.forceA ), insulator: C( T.physics.insulator ), conductor: C( T.physics.conductor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const view = kit.node( 'view' );

    // ---- environment, lights, local clipping (all restored on dispose) ----------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const saved = { env: scene3.environment, ei: scene3.environmentIntensity, clip: renderer.localClippingEnabled, sceneBefore: scene3.onBeforeRender };
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.32;
    renderer.localClippingEnabled = true;
    const rig = [];
    for ( const [ l, f ] of [ [ kit.lights.ambient, 0.22 ], [ kit.lights.fill, 0.42 ], [ kit.lights.key, 0.95 ] ] ) {
      if ( !l ) { continue; }
      rig.push( [ l, l.intensity, l.position.clone(), l.castShadow ] );
      l.intensity *= f; l.castShadow = false; // contact shadows are drawn as soft blobs: each object has its own depth lane
    }
    if ( kit.lights.key ) { kit.lights.key.position.set( -0.45, 1, 0.6 ).multiplyScalar( 900 ); }

    // ---- materials -------------------------------------------------------------------------------------------------------------
    const std = ( color, o = {} ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const mat = {
      // a light gun-steel barrel: PhET's angle label (black text on a 60 % white box) sits on the barrel at small angles and must
      // stay readable there, so the barrel is not the dark gunmetal it was (QA 2026-11-08)
      gun: std( col.rubber.clone().lerp( col.metal, 0.55 ), { metalness: 0.7, roughness: 0.36, envMapIntensity: 0.9 } ),
      gunDark: std( col.rubber.clone().lerp( col.metal, 0.4 ), { metalness: 0.7, roughness: 0.42 } ),
      mount: std( col.metal.clone().lerp( col.rubber, 0.62 ), { metalness: 0.5, roughness: 0.5, envMapIntensity: 0.7 } ),
      steel: std( col.metal, { metalness: 0.92, roughness: 0.28 } ),
      bore: own( new MeshBasicMaterial( { color: col.rubber.clone().multiplyScalar( 0.35 ) } ) ),
      pedestal: std( col.metal.clone().lerp( col.rubber, 0.3 ), { metalness: 0.45, roughness: 0.5, envMapIntensity: 0.7 } ),
      pedestalTop: std( col.metal.clone().lerp( col.rubber, 0.25 ), { metalness: 0.6, roughness: 0.4 } ),
      shell: own( new MeshPhysicalMaterial( { color: col.plastic.clone().lerp( col.metal, 0.45 ), roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.4 } ) ),
      joint: std( col.metal.clone().lerp( col.rubber, 0.35 ), { roughness: 0.3, metalness: 0.6 } ),
      iron: std( col.rubber.clone().lerp( col.metal, 0.15 ), { metalness: 0.65, roughness: 0.45 } ),
      white: std( col.surface, { roughness: 0.5 } ),
      seam: std( col.positive, { roughness: 0.6 } ),
      leather: std( col.copper.clone().lerp( col.rubber, 0.45 ), { roughness: 0.62 } ),
      pumpkin: std( col.energy, { roughness: 0.5 } ),
      stem: std( col.forceA.clone().lerp( col.rubber, 0.35 ), { roughness: 0.7 } ),
      carPaint: std( col.positive, { metalness: 0.35, roughness: 0.28, envMapIntensity: 1.2 } ),
      carGlass: std( col.glass.clone().lerp( col.rubber, 0.55 ), { metalness: 0.2, roughness: 0.08 } ),
      tyre: std( col.rubber, { roughness: 0.85 } ),
      chrome: std( col.metal, { metalness: 1, roughness: 0.18 } ),
      lacquer: std( col.rubber.clone().multiplyScalar( 0.55 ), { metalness: 0.15, roughness: 0.18, envMapIntensity: 1.3 } ),
      keys: std( col.surface, { roughness: 0.35 } ),
      brass: std( col.energy.clone().lerp( col.copper, 0.4 ), { metalness: 0.85, roughness: 0.3 } ),
      khaki: std( col.insulator.clone().lerp( col.forceA, 0.3 ).lerp( col.rubber, 0.25 ), { metalness: 0.4, roughness: 0.5 } ),
      custom: std( col.rubber.clone().lerp( col.metal, 0.1 ), { metalness: 0.5, roughness: 0.4 } )
    };

    // ---- clipping at the ground: a part below the ground of its own lane is cut away (the ground is a backdrop and hides
    // nothing). The kit's V15 id pass swaps materials, so each clipped mesh hands its planes to whatever material it is drawn with.
    const clipStages = []; // { stage, groundY (stage y-up), plane }
    const clipFor = ( stage, groundY ) => { const e = { stage, groundY, plane: new Plane( new Vector3( 0, 1, 0 ), 0 ), list: null }; e.list = [ e.plane ]; clipStages.push( e ); return e; };
    const updatePlanes = () => {
      for ( const e of clipStages ) { e.plane.set( new Vector3( 0, 1, 0 ), -e.groundY() ).applyMatrix4( e.stage.matrixWorld ); }
    };
    scene3.onBeforeRender = function( ...args ) { updatePlanes(); if ( saved.sceneBefore ) { saved.sceneBefore.apply( this, args ); } };
    const clipped = new Map(); // material -> planes list (own materials are cloned per clip group)
    const clipMat = ( m, e ) => { const key = `${m.uuid}|${clipStages.indexOf( e )}`; if ( !clipped.has( key ) ) { const c = own( m.clone() ); c.clippingPlanes = e.list; clipped.set( key, c ); } return clipped.get( key ); };
    const applyClip = ( root, e ) => root.traverse( o => {
      if ( !o.isMesh || o.userData.noClip ) { return; }
      o.material = clipMat( o.material, e );
      const mine = o.material;
      o.onBeforeRender = ( r, s, c, g, m ) => { if ( m !== mine && m.isMeshBasicMaterial ) { m.clippingPlanes = e.list; o.userData.lent = m; } };
      o.onAfterRender = () => { if ( o.userData.lent ) { o.userData.lent.clippingPlanes = null; o.userData.lent = null; } };
    } );

    const mesh = ( geo, m, parent, pos ) => { const o = new Mesh( own( geo ), m ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- frames ------------------------------------------------------------------------------------------------------------------
    const layoutRoot = new Group(); kit.follow( layoutRoot, 'view' );
    const layStage = ( sy, zf ) => { const g = new Group(); g.matrixAutoUpdate = false; setStage( g, sy, zf ); layoutRoot.add( g ); return g; };
    const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );
    const ground = kit.node( 'cannonClip' ).translation;                 // model origin in layout px (PhET VIEW_ORIGIN)
    const GROUND_LY = ground.y;
    const metres = () => kit.node( 'targetArt' ).matrix.m00() / 1.5;     // view px per metre: the target is 3 m wide (zoom-aware)

    // ---- studio: gradient sphere, a lit floor with the range strip (a backdrop: never hides anything) ---------------------------
    const sky = new Mesh( own( new SphereGeometry( 3400, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false, depthTest: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 3400 * 2.2, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -20; sky.frustumCulled = false; sky.userData.noPick = true; sky.matrixAutoUpdate = false; kit.add( sky );
    const groundStage = layStage( SHEAR, 0 );
    const backdrop = ( m, order ) => { m.renderOrder = order; m.userData.noPick = true; m.material.depthTest = false; m.material.depthWrite = false; return m; };
    const floorTex = canvasTexture( 512, 512, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, 0, h ); // far edge (top of the texture) fades into the backdrop
      gr.addColorStop( 0, rgba( col.floor, 0 ) ); gr.addColorStop( 0.18, rgba( col.floor, 0.85 ) ); gr.addColorStop( 0.5, rgba( col.floor, 1 ) ); gr.addColorStop( 1, rgba( col.floor.clone().lerp( col.bottom, 0.4 ), 1 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      const side = g.createLinearGradient( 0, 0, w, 0 );
      side.addColorStop( 0, rgba( col.bottom, 0.9 ) ); side.addColorStop( 0.08, rgba( col.bottom, 0 ) ); side.addColorStop( 0.92, rgba( col.bottom, 0 ) ); side.addColorStop( 1, rgba( col.bottom, 0.9 ) );
      g.fillStyle = side; g.fillRect( 0, 0, w, h );
    } );
    const floor = backdrop( new Mesh( own( new PlaneGeometry( 4200, 5200 ) ), own( new MeshBasicMaterial( { map: floorTex, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, toneMapped: false } ) ) ), -12 );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 520, GROUND_LY, 5200 / 2 - 900 ) ); groundStage.add( floor );
    // the range strip along the launch plane (PhET's road: 20 px around the ground line = 80 px deep at 1/8) and its centre marks
    const stripTex = canvasTexture( 64, 256, ( g, w, h ) => {
      const asphalt = col.rubber.clone().lerp( col.floor, 0.38 );
      g.fillStyle = hex( asphalt ); g.fillRect( 0, 0, w, h );
      for ( let i = 0; i < 900; i++ ) { const v = ( ( i * 7919 ) % 97 ) / 97; g.fillStyle = rgba( v > 0.5 ? col.floor : col.rubber, 0.12 ); g.fillRect( ( i * 37 ) % w, ( i * 53 ) % h, 1, 1 ); }
      g.fillStyle = rgba( col.surface, 0.9 ); g.fillRect( 0, 4, w, 10 ); g.fillRect( 0, h - 14, w, 10 );
    } );
    const strip = backdrop( new Mesh( own( new PlaneGeometry( 4200, 160 ) ), own( new MeshBasicMaterial( { map: stripTex, toneMapped: false } ) ) ), -11 );
    strip.rotation.x = -Math.PI / 2; strip.position.copy( L( 520, GROUND_LY, 0 ) ); groundStage.add( strip );
    { // dashed centre line: the launch plane z = 0, where every projectile lands
      const dashes = [];
      for ( let x = -1400; x < 2600; x += 40 ) { const d = new PlaneGeometry( 22, 14 ); d.rotateX( -Math.PI / 2 ); d.translate( x, -GROUND_LY + 0.2, 0 ); dashes.push( d ); }
      groundStage.add( backdrop( new Mesh( own( mergeGeometries( dashes ) ), own( new MeshBasicMaterial( { color: col.energy.clone().lerp( col.surface, 0.35 ), toneMapped: false } ) ) ), -10 ) );
      dashes.forEach( d => d.dispose() );
    }
    const blobTex = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, rgba( col.text, 0.5 ) ); gr.addColorStop( 0.55, rgba( col.text, 0.18 ) ); gr.addColorStop( 1, rgba( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blob = parent => { const m = new Mesh( own( new PlaneGeometry( 2, 2 ) ), own( new MeshBasicMaterial( { map: blobTex, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false, toneMapped: false } ) ) ); m.rotation.x = -Math.PI / 2; m.renderOrder = -9; m.userData.noPick = true; parent.add( m ); return m; };

    // ---- target: a bullseye board lying on the range (PhET's target node: ellipse 3 m wide; its height stays 18 view px) ----------
    const targetStage = new Group(); targetStage.matrixAutoUpdate = false; layoutRoot.add( targetStage );
    const targetGroup = new Group(); targetGroup.name = 'target'; targetStage.add( targetGroup );
    const targetDisc = new Group(); targetGroup.add( targetDisc );
    {
      const art = kit.node( 'targetArt' );
      const ringCols = art.children.map( ( c, i ) => phetColor( c.fill, i === 1 ? col.surface : col.positive ) );
      const rimCol = phetColor( art.children[ 0 ].stroke, col.rubber );
      const paint = ( c ) => std( c, { roughness: 0.62, metalness: 0, envMapIntensity: 0.25, toneMapped: false } );
      const thick = 0.05;
      // unit radius (scaled to the node's x radius), thickness in the same units: rings as stacked flat cylinders
      mesh( new CylinderGeometry( 1, 1, thick, 72 ), paint( rimCol ), targetDisc, new Vector3( 0, thick / 2, 0 ) );
      mesh( new CylinderGeometry( 0.985, 0.985, 0.004, 72 ), paint( ringCols[ 0 ] ), targetDisc, new Vector3( 0, thick + 0.002, 0 ) );
      mesh( new CylinderGeometry( 2 / 3 - 0.006, 2 / 3 - 0.006, 0.004, 72 ), paint( ringCols[ 1 ] ), targetDisc, new Vector3( 0, thick + 0.006, 0 ) );
      mesh( new CylinderGeometry( 1 / 3 - 0.006, 1 / 3 - 0.006, 0.004, 72 ), paint( ringCols[ 2 ] ), targetDisc, new Vector3( 0, thick + 0.01, 0 ) );
      for ( const r of [ 2 / 3, 1 / 3 ] ) { const ring = mesh( new RingGeometry( r - 0.008, r + 0.002, 72 ), paint( rimCol ), targetDisc, new Vector3( 0, thick + 0.013, 0 ) ); ring.rotation.x = -Math.PI / 2; }
    }
    const placeTarget = () => {
      const m = kit.node( 'targetArt' ).matrix; // in TargetNode = layout coordinates
      const rx = m.m00(), ry = m.m11(), cx = m.m02(), cy = m.m12();
      setStage( targetStage, -ry / rx, Z_TARGET );          // a circle of radius rx lying flat shows as the 2D ellipse rx x ry
      targetGroup.position.copy( L( cx, cy, Z_TARGET ) );
      targetDisc.scale.set( rx, rx, rx ); targetDisc.position.y = 0;
    };
    placeTarget();
    kit.register( 'target', targetGroup, { anchor: [ 0, 0, 0 ], draggable: true, node: 'targetArt' } );

    // ---- size reference: PhET's 2 m figure beside the range, as a mannequin ----------------------------------------------------------
    const davidStage = layStage( SHEAR, Z_DAVID );
    const david = new Group(); david.name = 'david'; davidStage.add( david );
    const buildFigure = ( prims, parent ) => {
      const byPart = {};
      for ( const p of prims ) { ( byPart[ p.part ] = byPart[ p.part ] || [] ).push( capsuleGeometry( new Vector3( ...p.a ), new Vector3( ...p.b ), p.ra, p.rb, p.part === 'body' ? 14 : 10 ) ); }
      for ( const [ part, list ] of Object.entries( byPart ) ) { parent.add( new Mesh( own( mergeGeometries( list ) ), part === 'body' ? mat.shell : mat.joint ) ); list.forEach( x => x.dispose() ); }
    };
    buildFigure( standingPrims(), david );
    const davidBlob = blob( davidStage ); davidBlob.scale.set( 22, 1, 10 );
    const placeDavid = () => {
      const n = kit.node( 'david' ), m = n.matrix, b = n.localBounds; // image node in layout coordinates
      const s = m.m00(), x = m.m02() + s * b.centerX, yb = m.m12() + s * b.maxY, H = s * b.height;
      david.position.copy( L( x, yb, Z_DAVID ) ); david.scale.setScalar( H / STAND_HEIGHT );
      davidBlob.position.copy( L( x, GROUND_LY - 0.3, Z_DAVID ) ); davidBlob.scale.set( H * 0.22, 1, H * 0.12 );
    };
    placeDavid();
    kit.register( 'david', david, { anchor: [ 0, STAND_HEIGHT / 2, 0 ] } );

    // ---- cannon: follows PhET's base node (its translation is the pivot height, its scale the zoom); clip units, y up ------------
    const cannonRoot = new Group(); cannonRoot.name = 'cannon'; kit.follow( cannonRoot, 'base' );
    const gunStage = new Group(); gunStage.matrixAutoUpdate = false; setStage( gunStage, SHEAR, 0 ); cannonRoot.add( gunStage );
    const pedStage = new Group(); pedStage.matrixAutoUpdate = false; setStage( pedStage, PED_SHEAR, PED_LANE ); cannonRoot.add( pedStage );
    const groundUp = () => kit.node( 'base' ).translation.y;   // the ground (clip y = 0) in the base frame, y up
    // pedestal: a steel drum rising out of a round pit; its top carries the mount (scaled to the model height every frame)
    const pedestal = new Group(); pedestal.position.z = PED_LANE; pedStage.add( pedestal );
    const drum = new Mesh( own( new CylinderGeometry( PED.r, PED.r, 1, 72, 1, true ) ), mat.pedestal ); drum.scale.set( 1, 1, PED_DEPTH / PED.r ); pedestal.add( drum );
    const capTop = new Mesh( own( new CylinderGeometry( PED.r, PED.r, 6, 72 ) ), mat.pedestalTop ); capTop.scale.set( 1, 1, PED_DEPTH / PED.r ); pedestal.add( capTop );
    const bands = [];
    for ( let i = 0; i < 2; i++ ) { const b = new Mesh( own( new CylinderGeometry( PED.r + 1.5, PED.r + 1.5, 7, 72, 1, true ) ), mat.steel ); b.scale.set( 1, 1, ( PED_DEPTH + 1.5 ) / ( PED.r + 1.5 ) ); pedestal.add( b ); bands.push( b ); }
    // the pit: the hole's inside, back half (above the ground line, scenery) and front half (below it, part of what you grab)
    const pitTex = canvasTexture( 256, 128, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, w, 0 );
      gr.addColorStop( 0, hex( col.rubber ) ); gr.addColorStop( 0.3, hex( col.rubber.clone().lerp( col.metal, 0.5 ) ) ); gr.addColorStop( 1, hex( col.rubber ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pitMat = own( new MeshBasicMaterial( { map: pitTex, toneMapped: false } ) );
    const pitHalf = front => { const geo = own( new CircleGeometry( PED.r, 48, front ? Math.PI : 0, Math.PI ) ); geo.rotateX( -Math.PI / 2 ); geo.scale( 1, 1, PED_DEPTH / PED.r ); return new Mesh( geo, pitMat ); };
    const pitBack = pitHalf( false ), pitFront = pitHalf( true );
    // the back half and the rim are scenery: they follow PhET's hole node (groundCircle, same clip scale), not the cannon
    const pitRoot = new Group(); pitRoot.name = 'pit'; kit.follow( pitRoot, 'groundCircle' );
    const pitStage = new Group(); pitStage.matrixAutoUpdate = false; setStage( pitStage, PED_SHEAR, PED_LANE ); pitRoot.add( pitStage );
    pitBack.position.set( 0, 0.4, PED_LANE ); pitStage.add( pitBack );
    pitFront.position.set( 0, 0.4, PED_LANE ); pitStage.add( pitFront ); // with the pedestal down PhET's clip leaves nothing grabbable in the hole
    const pitRim = new Mesh( own( new RingGeometry( PED.r, PED.r + 6, 72 ) ), mat.steel ); pitRim.rotation.x = -Math.PI / 2; pitRim.scale.set( 1, ( PED_DEPTH + 6 ) / ( PED.r + 6 ), 1 ); pitRim.userData.noPick = true; pitRim.position.set( 0, 0.6, PED_LANE ); pitStage.add( pitRim );
    kit.register( 'pit', pitRoot, { anchor: [ 0, 0, 0 ] } );
    const pedBlob = blob( pedStage );

    // mount: steel cheeks on a slewing ring, trunnion bosses at the pivot; fills PhET's base images (x +-80, y -122.5..39)
    const mount = new Group(); gunStage.add( mount );
    const RING_Y = -( BASE.bottom - PED.topBelowBase ); // -122.5: the ring stands on the pedestal top
    {
      // the cheeks are joined only at the BACK (a back plate on a steel foot): the barrel may swing straight down between them
      mesh( new RoundedBoxGeometry( 2 * BASE.half, 12.5, 18, 2, 3 ), mat.steel, mount, new Vector3( 0, RING_Y + 6.25, -55 ) );
      mesh( new RoundedBoxGeometry( 2 * BASE.half, 32, 14, 2, 3 ), mat.mount, mount, new Vector3( 0, RING_Y + 12.5 + 16, -55 ) );
      for ( const zc of [ 56, -56 ] ) { mesh( new RoundedBoxGeometry( 2 * BASE.half, 12.5, 14, 2, 3 ), mat.steel, mount, new Vector3( 0, RING_Y + 6.25, zc ) ); }
      const sh = new Shape(), r = 22, x0 = -BASE.half, x1 = BASE.half, y0 = RING_Y + 12.5, y1 = BASE.top;
      sh.moveTo( x0, y0 ); sh.lineTo( x1, y0 ); sh.lineTo( x1, y1 - r ); sh.quadraticCurveTo( x1, y1, x1 - r, y1 ); sh.lineTo( x0 + r, y1 ); sh.quadraticCurveTo( x0, y1, x0, y1 - r ); sh.closePath();
      for ( const zc of [ 56, -56 ] ) {
        const g = new ExtrudeGeometry( sh, { depth: 10, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1.5, bevelSegments: 2, curveSegments: 8 } );
        g.translate( 0, 0, zc - 5 ); mesh( g, mat.mount, mount );
        const boss = mesh( new CylinderGeometry( 24, 24, 12, 36 ), mat.steel, mount, new Vector3( 0, 0, zc + Math.sign( zc ) * 7 ) ); boss.rotation.x = Math.PI / 2;
        const nut = mesh( new CylinderGeometry( 10, 10, 4, 6 ), mat.gunDark, mount, new Vector3( 0, 0, zc + Math.sign( zc ) * 14.5 ) ); nut.rotation.x = Math.PI / 2;
      }
    }
    // pivot: turns with the model angle. The breech belongs to the height handle (PhET's barrel base), the rest to the angle handle.
    const pivot = new Group(); gunStage.add( pivot );
    mesh( new RoundedBoxGeometry( 37, 128, 92, 3, 6 ), mat.gunDark, pivot, new Vector3( -32.5, 0, 0 ) );          // breech block x -51..-14
    const barrel = new Group(); barrel.name = 'barrel'; pivot.add( barrel );
    {
      const along = g => { g.rotateZ( -Math.PI / 2 ); return g; };
      const tube = along( new CylinderGeometry( 34, 40, 258, 48 ) ); tube.translate( -20 + 129, 0, 0 ); mesh( tube, mat.gun, barrel );
      for ( const y of [ 52, -52 ] ) { const rc = capsuleGeometry( new Vector3( 5, y, 0 ), new Vector3( 219, y, 0 ), 19, 19, 16 ); mesh( rc, mat.gun, barrel ); }
      for ( const x of [ 40, 120, 200 ] ) { const band = along( new CylinderGeometry( 42, 42, 8, 40 ) ); band.translate( x, 0, 0 ); mesh( band, mat.steel, barrel ); const clamp = new RoundedBoxGeometry( 10, 142 - 2, 44, 2, 3 ); clamp.translate( x, 0, 0 ); mesh( clamp, mat.steel, barrel ); }
      mesh( new RoundedBoxGeometry( 37, 140, 88, 3, 8 ), mat.gunDark, barrel, new Vector3( 256.5, 0, 0 ) ); // muzzle brake x 238..275
      for ( const z of [ 45, -45 ] ) { const port = new BoxGeometry( 22, 96, 2 ); port.translate( 256.5, 0, z ); mesh( port, mat.bore, barrel ); }
      const bore = new CircleGeometry( 16, 32 ); bore.rotateY( Math.PI / 2 ); bore.translate( 275.3, 0, 0 ); mesh( bore, mat.bore, barrel );
    }
    // muzzle flash: PhET's flash node (opacity and scale) drawn as a glow at the muzzle
    const flashTex = canvasTexture( 256, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w * 0.3, h / 2, 0, w * 0.3, h / 2, w * 0.7 );
      gr.addColorStop( 0, rgba( col.surface, 1 ) ); gr.addColorStop( 0.25, rgba( col.light, 0.95 ) ); gr.addColorStop( 0.6, rgba( col.energy, 0.45 ) ); gr.addColorStop( 1, rgba( col.energy, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const flash = new Sprite( own( new SpriteMaterial( { map: flashTex, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false } ) ) );
    flash.userData.noPick = true; flash.renderOrder = 30; barrel.add( flash );
    // ground cut: the barrel at the ground; the mount (all within x +-80) 23 units lower, the depth of the hole's front half there
    // (PhET's clip keeps the hole's front half-ellipse 400 x 50: at |x| <= 80 it is >= 22.9 deep): seen through the hole's mouth
    const groundClip = clipFor( gunStage, groundUp ), pitClip = clipFor( gunStage, () => groundUp() - 23 );
    applyClip( mount, pitClip ); applyClip( pivot, groundClip );
    flash.userData.noClip = true;
    kit.register( 'cannon', cannonRoot, { anchor: [ 0, -( BASE.top / 2 ), 0 ], draggable: true, node: [ 'side', 'top', 'barrelBase', 'baseBottom', 'baseTop' ] } );
    kit.register( 'barrel', barrel, { anchor: [ ( BARREL.top0 + BARREL.x1 ) / 2, 0, 0 ], draggable: true, node: 'barrelTop' } );
    const placeCannon = () => {
      const g = groundUp(), topY = RING_Y;
      const h = topY - g; // pedestal height above the ground (clip units)
      pedestal.visible = h > 1;
      pitBack.visible = h <= 8; pitFront.visible = h <= 8;
      drum.scale.y = Math.max( 1, h ); drum.position.y = g + Math.max( 1, h ) / 2;
      capTop.position.y = topY - 3;
      bands[ 0 ].position.y = g + Math.min( h - 4, 14 ); bands[ 1 ].position.y = topY - 14; bands[ 1 ].visible = bands[ 0 ].visible = h > 40;
      pedBlob.position.set( 0, g + 0.2, PED_LANE ); pedBlob.scale.set( PED.r * 1.25, 1, PED_DEPTH * 1.5 ); pedBlob.visible = h > 1;
      pivot.rotation.z = MathUtils.degToRad( kit.read( 'angle' ) || 0 );
      const f = kit.node( 'flash' ), sc = f.getScaleVector ? f.getScaleVector().x : 1;
      flash.visible = f.opacity > 0.01 && sc > 0.01;
      if ( flash.visible ) { flash.material.opacity = Math.min( 1, f.opacity * 1.3 ); flash.scale.set( 230 * sc, 120 * sc, 1 ); flash.position.set( BARREL.x1 + 100 * sc, 0, 0 ); }
    };

    // ---- projectiles and their trajectories (model readouts; the trajectory nodes' own art is hidden, their vectors and time
    // dots stay PhET 2D) ----------------------------------------------------------------------------------------------------------
    const traceStage = layStage( SHEAR, Z_TRACE );
    const flight = new Group(); flight.name = 'flight'; layoutRoot.add( flight );
    // projectile k (trajectory i, object j: k = 3 i + j) lives in its own stage at z = Z_FLY + k SLOT with its own ground clip
    const slots = [];
    const slotOf = k => {
      if ( !slots[ k ] ) { const st = new Group(); st.matrixAutoUpdate = false; const z = Z_FLY + k * SLOT; setStage( st, SHEAR, z ); flight.add( st ); slots[ k ] = { stage: st, z, clip: clipFor( st, () => -GROUND_LY ), blob: null }; slots[ k ].blob = blob( st ); }
      return slots[ k ];
    };
    const traces = new Group(); traceStage.add( traces );
    const lathe = ( prof, seg = 32 ) => { const g = new LatheGeometry( prof.map( p => new Vector2( Math.max( 1e-4, p.y ), p.x ) ), seg ); g.rotateZ( -Math.PI / 2 ); return g; }; // axis along +x
    /** One projectile object, metres, centred on its model point, nose along +x. */
    function buildProjectile( type, d, cd, landed ) {
      const g = new Group();
      const sz = projectileSize( type, d, landed );
      const add = ( geo, m, pos ) => { const o = new Mesh( geo, m ); if ( pos ) { o.position.copy( pos ); } g.add( o ); return o; };
      const r = d / 2;
      if ( type === 'cannonball' || type === 'golfBall' ) { add( new SphereGeometry( r, 32, 20 ), type === 'golfBall' ? mat.white : mat.iron ); }
      else if ( type === 'baseball' ) {
        add( new SphereGeometry( r, 32, 20 ), mat.white );
        const pts = []; for ( let i = 0; i <= 96; i++ ) { const t = i / 96 * Math.PI * 2, a = 0.75, b = 0.25; const v = new Vector3( a * Math.cos( t ) + b * Math.cos( 3 * t ), a * Math.sin( t ) - b * Math.sin( 3 * t ), 2 * Math.sqrt( a * b ) * Math.sin( 2 * t ) ).normalize().multiplyScalar( r * 1.01 ); pts.push( v ); }
        add( new TubeGeometry( new CatmullRomCurve3( pts, true ), 96, r * 0.045, 5, true ), mat.seam );
      }
      else if ( type === 'football' ) {
        const s = new SphereGeometry( 1, 32, 20 ); s.scale( sz.w / 2, sz.h / 2, sz.h / 2 ); add( s, mat.leather );
        const lace = new BoxGeometry( sz.w * 0.3, sz.h * 0.04, sz.h * 0.1 ); lace.translate( 0, sz.h / 2 * 0.99, 0 ); add( lace, mat.white );
      }
      else if ( type === 'tankShell' ) {
        const L0 = sz.w, R = sz.h / 2, bodyL = L0 * 0.62;
        const body = new CylinderGeometry( R, R, bodyL, 32 ); body.rotateZ( -Math.PI / 2 ); body.translate( -L0 / 2 + bodyL / 2, 0, 0 ); add( body, mat.khaki );
        const ogive = []; for ( let i = 0; i <= 16; i++ ) { const t = i / 16; ogive.push( { x: -L0 / 2 + bodyL + t * ( L0 - bodyL ), y: R * Math.sqrt( Math.max( 0, 1 - t * t ) ) * ( 1 - 0.02 * t ) } ); }
        add( lathe( ogive ), mat.steel );
        const band = new CylinderGeometry( R * 1.04, R * 1.04, L0 * 0.05, 32 ); band.rotateZ( -Math.PI / 2 ); band.translate( -L0 / 2 + bodyL * 0.8, 0, 0 ); add( band, mat.brass );
      }
      else if ( type === 'pumpkin' ) {
        const s = new SphereGeometry( 1, 40, 24 ), p = s.attributes.position;
        for ( let i = 0; i < p.count; i++ ) { const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i ); const k = 1 + 0.07 * Math.cos( 10 * Math.atan2( z, x ) ) * Math.sqrt( Math.max( 0, 1 - y * y ) ); p.setXYZ( i, x * k, y * 0.88, z * k ); }
        s.computeVertexNormals(); s.scale( sz.w / 2, sz.h / 2 / 0.88, sz.w / 2 ); add( s, mat.pumpkin );
        const stem = new CylinderGeometry( sz.w * 0.035, sz.w * 0.05, sz.h * 0.2, 10 ); stem.rotateZ( 0.35 ); stem.translate( sz.w * 0.03, sz.h * 0.48, 0 ); add( stem, mat.stem );
      }
      else if ( type === 'car' ) {
        const Lc = landed ? projectileSize( 'car', d ).w : sz.w, Hc = landed ? projectileSize( 'car', d ).h : sz.h, Wc = Lc * 0.38;
        const car = new Group(); g.add( car );
        const wheelR = Hc * 0.2;
        const body = new RoundedBoxGeometry( Lc, Hc * 0.42, Wc, 4, Hc * 0.12 ); body.translate( 0, -Hc / 2 + wheelR + Hc * 0.17, 0 ); car.add( new Mesh( body, mat.carPaint ) );
        const cabin = new RoundedBoxGeometry( Lc * 0.48, Hc * 0.36, Wc * 0.9, 4, Hc * 0.12 ); cabin.translate( -Lc * 0.04, Hc / 2 - Hc * 0.2, 0 ); car.add( new Mesh( cabin, mat.carPaint ) );
        const win = new RoundedBoxGeometry( Lc * 0.44, Hc * 0.24, Wc * 0.92, 2, Hc * 0.05 ); win.translate( -Lc * 0.04, Hc / 2 - Hc * 0.2, 0 ); car.add( new Mesh( win, mat.carGlass ) );
        for ( const x of [ -Lc * 0.32, Lc * 0.32 ] ) { for ( const z of [ Wc * 0.42, -Wc * 0.42 ] ) { const w = new CylinderGeometry( wheelR, wheelR, Wc * 0.18, 24 ); w.rotateX( Math.PI / 2 ); w.translate( x, -Hc / 2 + wheelR, z ); car.add( new Mesh( w, mat.tyre ) ); const hub = new CylinderGeometry( wheelR * 0.5, wheelR * 0.5, Wc * 0.19, 16 ); hub.rotateX( Math.PI / 2 ); hub.translate( x, -Hc / 2 + wheelR, z ); car.add( new Mesh( hub, mat.chrome ) ); } }
        for ( const x of [ -Lc / 2, Lc / 2 ] ) { const bump = new RoundedBoxGeometry( Hc * 0.06, Hc * 0.1, Wc * 0.95, 2, Hc * 0.02 ); bump.translate( x, -Hc / 2 + wheelR + Hc * 0.05, 0 ); car.add( new Mesh( bump, mat.chrome ) ); }
        if ( landed ) { // crashed nose first, as PhET's landed picture: 1.7 d tall, its bottom on the model point
          car.rotation.z = -1.15; car.updateMatrixWorld( true );
          const bb = new Box3().setFromObject( car ), k = sz.h / ( bb.max.y - bb.min.y );
          car.scale.setScalar( k ); car.position.y = -bb.min.y * k; car.position.x = -( bb.min.x + bb.max.x ) / 2 * k;
        }
      }
      else if ( type === 'piano' ) {
        const Wp = projectileSize( 'piano', d ).w, Hp = projectileSize( 'piano', d ).h, Dp = Wp * 0.62;
        const piano = new Group(); g.add( piano );
        const sh = new Shape(); // grand piano case seen from above (x along the keyboard depth, z across)
        sh.moveTo( -Wp * 0.5, -Dp / 2 ); sh.lineTo( -Wp * 0.5, Dp / 2 ); sh.lineTo( Wp * 0.1, Dp / 2 ); sh.bezierCurveTo( Wp * 0.4, Dp / 2, Wp * 0.3, -Dp * 0.05, Wp * 0.5, -Dp * 0.2 ); sh.quadraticCurveTo( Wp * 0.52, -Dp / 2, Wp * 0.35, -Dp / 2 ); sh.closePath();
        const caseGeo = new ExtrudeGeometry( sh, { depth: Hp * 0.24, bevelEnabled: true, bevelThickness: Hp * 0.01, bevelSize: Hp * 0.01, bevelSegments: 2, curveSegments: 16 } );
        caseGeo.rotateX( Math.PI / 2 ); caseGeo.translate( 0, Hp * 0.24, 0 );
        const caseMesh = new Mesh( caseGeo, mat.lacquer ); caseMesh.position.y = Hp * 0.06; piano.add( caseMesh );
        const keys = new BoxGeometry( Wp * 0.14, Hp * 0.03, Dp * 0.9 ); keys.translate( -Wp * 0.5 - Wp * 0.06, Hp * 0.2, 0 ); piano.add( new Mesh( keys, mat.keys ) );
        const lid = new BoxGeometry( Wp * 0.85, Hp * 0.015, Dp * 0.9 ); lid.translate( Wp * 0.42, 0, 0 ); const lidM = new Mesh( lid, mat.lacquer ); lidM.position.set( -Wp * 0.4, Hp * 0.31, 0 ); lidM.rotation.z = landed ? -0.05 : 0.55; piano.add( lidM );
        if ( !landed ) { for ( const [ x, z ] of [ [ -Wp * 0.42, Dp * 0.38 ], [ -Wp * 0.42, -Dp * 0.38 ], [ Wp * 0.35, -Dp * 0.3 ] ] ) { const leg = new CylinderGeometry( Wp * 0.03, Wp * 0.02, Hp * 0.52, 12 ); leg.translate( x, -Hp * 0.24, z ); piano.add( new Mesh( leg, mat.lacquer ) ); } }
        piano.position.y = landed ? -Hp * 0.18 : 0;
        if ( landed ) { piano.rotation.z = 0.12; piano.scale.set( sz.w / Wp, 1, 1 ); }
      }
      else if ( type === 'human' ) {
        const prims = landed ? standingPrims() : flyingPrims(), b = primBounds( prims ), fg = new Group(); g.add( fg );
        buildFigure( prims, fg );
        if ( landed ) { const s = sz.h / ( b.maxY - b.minY ); fg.scale.setScalar( s ); fg.position.y = 0; } // bottom on the model point (PhET: landed bottom = centre)
        else { const s = sz.w / ( b.maxX - b.minX ); fg.scale.setScalar( s ); fg.position.x = -s * ( b.minX + b.maxX ) / 2; }
      }
      else { add( lathe( customProfile( d, cd ), 40 ), mat.custom ); } // custom shape (no benchmark): PhET's drag-coefficient body, turned
      return g;
    }
    const live = new Map(); // `${trajIndex}:${objIndex}` -> { key, obj }
    const traceLive = new Map();
    let firstValue = null, firstSize = null, firstAspect = null;
    const aspectOf = o => { o.updateMatrixWorld( true ); const bx = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }; o.traverse( m => { if ( m.isMesh ) { m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; bx.x0 = Math.min( bx.x0, bb.min.x ); bx.x1 = Math.max( bx.x1, bb.max.x ); bx.y0 = Math.min( bx.y0, bb.min.y ); bx.y1 = Math.max( bx.y1, bb.max.y ); } } ); return ( bx.x1 - bx.x0 ) / ( bx.y1 - bx.y0 ); };
    const pathColours = trajIndex => {
      const tn = kit.node( 'trajLayer' ).children[ trajIndex ];
      const segs = tn && tn.children[ 1 ] ? tn.children[ 1 ].children : [];
      return segs.map( s => s.stroke );
    };
    const updateFlight = () => {
      const s = metres(), origin = { x: ground.x, y: ground.y };
      const count = kit.read( 'trajCount' ) || 0;
      const seen = new Set(), seenTrace = new Set();
      const shown = new Set();
      firstValue = null; firstSize = null; firstAspect = null;
      for ( let i = 0; i < Math.min( 5, count ); i++ ) {
        const len = kit.read( `t${i}len` ) || 0, rank = kit.read( `t${i}rank` ) || 0;
        const type = kit.read( `t${i}type` ), d = kit.read( `t${i}d` ) || 0.1, cd = kit.read( `t${i}cd` ) || 0.47;
        // trajectory tube: rebuilt when its points or the zoom change
        const tkey = `${len}|${s.toFixed( 4 )}|${type}|${d}|${rank}`;
        let tr = traceLive.get( i );
        if ( !tr || tr.key !== tkey ) {
          const pts = kit.read( `t${i}pts` ) || [];
          if ( tr && tr.obj ) { traces.remove( tr.obj ); tr.obj.geometry.dispose(); }
          tr = { key: tkey, obj: null, v0: 0 };
          if ( pts.length >= 2 ) {
            const strokes = pathColours( i );
            const zt = Z_TRACE + ( 5 - rank ) * 5; // newest in front
            const v = pts.map( p => { const q = modelToLayout( p.position, s, origin ); return new Vector3( q.x, -q.y - SHEAR * ( zt - Z_TRACE ), zt ); } );
            const curve = new CatmullRomCurve3( v, false, 'catmullrom', 0 );
            const geo = new TubeGeometry( curve, Math.min( 900, v.length * 2 ), 1.25, 6, false );
            // colour per point: PhET's stroke of the segment the point belongs to (air resistance on / off)
            const cols = new Float32Array( geo.attributes.position.count * 3 );
            let run = 0; const runOf = [];
            for ( let k = 0; k < pts.length; k++ ) { if ( k > 1 && ( pts[ k ].airDensity > 0 ) !== ( pts[ k - 1 ].airDensity > 0 ) ) { run++; } runOf.push( run ); }
            const colOf = k => { const st = strokes[ runOf[ Math.min( k, runOf.length - 1 ) ] ]; const on = pts[ Math.min( k, pts.length - 1 ) ].airDensity > 0, fb = on ? col.positive : col.negative; return st ? phetColor( st, fb ) : fb.clone(); };
            const rings = geo.parameters.tubularSegments + 1, radial = geo.parameters.radialSegments + 1;
            for ( let a = 0; a < rings; a++ ) { const c = colOf( Math.round( a / ( rings - 1 ) * ( pts.length - 1 ) ) ); for ( let b = 0; b < radial; b++ ) { cols.set( [ c.r, c.g, c.b ], ( a * radial + b ) * 3 ); } }
            geo.setAttribute( 'color', new BufferAttribute( cols, 3 ) );
            const m = new MeshStandardMaterial( { vertexColors: true, roughness: 0.4, metalness: 0.1, emissive: col.text, emissiveIntensity: 0, transparent: true } );
            tr.obj = new Mesh( geo, m ); tr.obj.userData.noPick = true; traces.add( tr.obj );
            tr.v0 = Math.hypot( pts[ 0 ].velocity.x, pts[ 0 ].velocity.y );
          }
          traceLive.set( i, tr );
        }
        if ( tr.obj ) { tr.obj.material.opacity = ( 5 - rank ) / 5; tr.obj.visible = rank < 5; }
        seenTrace.add( i );
        // projectiles of this trajectory
        const objs = kit.read( `t${i}obj` ) || [];
        objs.forEach( ( rec, j ) => {
          const dp = rec.dataPointProperty; if ( !dp || !dp.position ) { return; }
          const landed = !!dp.reachedGround;
          const key = `${i}:${j}`, want = `${type}|${d}|${cd}|${landed}`;
          let e = live.get( key );
          if ( !e || e.want !== want ) {
            if ( e ) { e.obj.parent.remove( e.obj ); e.obj.traverse( m => { if ( m.geometry ) { m.geometry.dispose(); } } ); }
            const slot = slotOf( Math.min( 14, 3 * i + j ) );
            const obj = buildProjectile( type || null, d, cd, landed ); applyClip( obj, slot.clip ); slot.stage.add( obj ); obj.userData.slot = slot;
            e = { want, obj, aspect: type ? null : aspectOf( obj.children[ 0 ] ) }; live.set( key, e );
          }
          seen.add( key );
          const q = modelToLayout( dp.position, s, origin );
          const slot = e.obj.userData.slot;
          e.obj.position.copy( L( q.x, q.y, slot.z ) );
          e.obj.scale.setScalar( s );
          const rotates = type === null || type === undefined || [ 'car', 'football', 'human', 'tankShell' ].includes( type );
          let ang = 0;
          if ( rotates && !landed ) { ang = dp.velocity.x ? Math.atan( dp.velocity.y / dp.velocity.x ) : ( dp.velocity.y > 0 ? Math.PI / 2 : 3 * Math.PI / 2 ); }
          e.obj.rotation.z = ang;
          // inside the barrel: the model launches from the pivot; the body is shown once it has cleared the muzzle
          const sz = projectileSize( type || null, d, landed ), rr = Math.max( sz.w, sz.h ) / 2;
          e.obj.visible = !( !landed && tr.v0 * dp.time < CANNON_LENGTH + rr );
          if ( i === 0 && j === 0 ) {
            firstValue = q.x; firstSize = sz.h * s;
            firstAspect = e.aspect;
          }
          // soft contact shadow on the range under the projectile, fading with height
          const bl = slot.blob; shown.add( bl );
          const hgt = Math.max( 0, dp.position.y );
          bl.visible = e.obj.visible; bl.position.copy( L( q.x, GROUND_LY - 0.2, slot.z ) ); const br = Math.max( sz.w, sz.h * 0.6 ) * s * 0.6 + 2;
          bl.scale.set( br * ( 1 + hgt * 0.05 ), 1, br * 0.4 ); bl.material.opacity = 1 / ( 1 + hgt * 0.35 );
        } );
      }
      for ( const [ k, e ] of [ ...live ] ) { if ( !seen.has( k ) ) { e.obj.parent.remove( e.obj ); e.obj.traverse( m => { if ( m.geometry ) { m.geometry.dispose(); } } ); live.delete( k ); } }
      for ( const [ k, tr ] of [ ...traceLive ] ) { if ( !seenTrace.has( k ) ) { if ( tr.obj ) { traces.remove( tr.obj ); tr.obj.geometry.dispose(); tr.obj.material.dispose(); } traceLive.delete( k ); } }
      for ( const sl of slots ) { if ( sl && !shown.has( sl.blob ) ) { sl.blob.visible = false; } }
    };
    kit.register( 'flight', flight, { anchor: [ 0, 0, 0 ], value: () => firstValue } );
    kit.register( 'trace', traces, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'flightSize', flight, { anchor: [ 0, 0, 0 ], value: () => firstSize } );
    kit.register( 'customShape', flight, { anchor: [ 0, 0, 0 ], value: () => firstAspect } );

    // PhET's projectile pictures and trajectory lines inside each trajectory node (created while the sim runs) are hidden by the
    // kit's truth.json hide row `trajLayer` with `each: [[0],[1]]`; their arrows, time dots and labels stay.

    return {
      update( k ) {
        placeTarget();
        placeDavid();
        placeCannon();
        updateFlight();
      },
      dispose() {
        scene3.environment = saved.env; scene3.environmentIntensity = saved.ei; renderer.localClippingEnabled = saved.clip; scene3.onBeforeRender = saved.sceneBefore || ( () => {} );
        for ( const [ l, v, pos, cs ] of rig ) { l.intensity = v; l.position.copy( pos ); l.castShadow = cs; }
        envTarget.dispose();
        for ( const e of live.values() ) { e.obj.traverse( m => { if ( m.geometry ) { m.geometry.dispose(); } } ); }
        for ( const tr of traceLive.values() ) { if ( tr.obj ) { tr.obj.geometry.dispose(); tr.obj.material.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
