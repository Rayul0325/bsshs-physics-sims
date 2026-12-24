// gas-properties as a real-time 3D bench: a steel-and-acrylic gas chamber with a sliding lid and a movable left wall, a bicycle
// pump with its hose, a pressure gauge, a glass thermometer through a rubber stopper, and a heater/cooler can under the chamber.
// World units are layout pixels of the PhET screen (y up in the stages). Read-only: every place and size comes from the model
// (kit.read) or from the PhET node a part stands for (kit.follow / its bounds); the scene never writes the model.
// The particle model is two-dimensional: the spheres take PhET's positions and radii and are drawn in one shallow layer behind the
// thermometer bulb (derive.mjs particleLayerZ, a 「개념도」 choice). The 「고정」 view is the only view (rotation off on every screen):
// its oblique depth cue is VERTICAL only (SHEAR_Y), so every horizontal position stays exactly PhET's.
// Readouts stay PhET 2D (pressure dial, pump's particle-count bar, temperature and pressure displays, histograms, rulers).
import {
  Group, Mesh, Color, Vector2, Vector3, Matrix4, SRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, LatheGeometry, TubeGeometry, CatmullRomCurve3, Shape, ExtrudeGeometry,
  BackSide, DoubleSide, BufferAttribute, ShapeGeometry, PMREMGenerator, PointLight, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { containerBox, particleViewRadius, particleLayerZ } from './derive.mjs';

const SHEAR_Y = -0.22;   // 「고정」: a point `z` px behind the front plane is drawn 0.22 z px higher (a view from slightly above, no sideways shift)
const PUMP_AXIS_Z = -7;  // pump body axis (body radius 7 px: its front touches the chamber's front plane)
const THERMO_Z = -16;    // thermometer axis: the bulb glass (radius 14) stays behind the front pane
const GAUGE_DEPTH = 18;  // pressure gauge housing depth behind its dial
const GAUGE_FRONT = -16; // the gauge stands behind the pump's lane: PhET lets the pump handle rise across the dial (2D draws the dial over it)

/**
 * A scenery paint as a three.js Color, or null. PhET gives paints in several forms: a CSS colour string (hex, a colour keyword), a scenery
 * Color, a Property holding either, or a Linear/RadialGradient whose stops hold any of those. `pick` chooses a gradient stop (0 first ..
 * 1 last), or 'mean': the gradient's average colour across its length (each segment between two stops weighted by its length, in sRGB),
 * the colour a lit 3D body of the same paint should have (PhET's thermometer liquid: a dark-bright-dark tube gradient).
 */
function paintColor( paint, pick = 0.5 ) {
  let p = paint;
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( p && Array.isArray( p.stops ) && p.stops.length ) {
    if ( pick !== 'mean' ) { return paintColor( p.stops[ Math.round( pick * ( p.stops.length - 1 ) ) ].color ); }
    const stops = p.stops.map( st => ( { t: st.ratio, c: paintColor( st.color ) } ) ).filter( st => st.c && Number.isFinite( st.t ) ).sort( ( a, b ) => a.t - b.t );
    if ( !stops.length ) { return null; }
    const sum = [ 0, 0, 0 ], srgb = c => { const o = {}; c.getRGB( o, SRGBColorSpace ); return [ o.r, o.g, o.b ]; };
    let w = 0;
    const seg = ( a, b, len ) => { if ( len <= 0 ) { return; } const ca = srgb( a ), cb = srgb( b ); for ( let k = 0; k < 3; k++ ) { sum[ k ] += len * ( ca[ k ] + cb[ k ] ) / 2; } w += len; };
    seg( stops[ 0 ].c, stops[ 0 ].c, stops[ 0 ].t );
    for ( let i = 1; i < stops.length; i++ ) { seg( stops[ i - 1 ].c, stops[ i ].c, stops[ i ].t - stops[ i - 1 ].t ); }
    seg( stops[ stops.length - 1 ].c, stops[ stops.length - 1 ].c, 1 - stops[ stops.length - 1 ].t );
    return w > 0 ? new Color().setRGB( sum[ 0 ] / w, sum[ 1 ] / w, sum[ 2 ] / w, SRGBColorSpace ) : stops[ 0 ].c;
  }
  if ( typeof p === 'string' ) {
    // CSS forms PhET uses: #rgb / #rrggbb, rgb() / rgba() / hsl(), colour keywords ('black'); 'transparent' and unknown words give null
    const s = p.trim().toLowerCase();
    return /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgba?\(|hsla?\()/.test( s ) || Object.prototype.hasOwnProperty.call( Color.NAMES, s ) ? new Color().setStyle( s, SRGBColorSpace ) : null;
  }
  if ( p && typeof p === 'object' && typeof p.r === 'number' && typeof p.g === 'number' && typeof p.b === 'number' ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  return null;
}

/** A scenery Linear/RadialGradient's colour at a point (the gradient's own coordinates), stops interpolated in sRGB; null if not a gradient. */
function gradientAt( paint, x, y ) {
  let p = paint;
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( !p || !Array.isArray( p.stops ) || !p.stops.length ) { return null; }
  let t;
  if ( p.start && p.end && typeof p.startRadius === 'number' ) { // RadialGradient (concentric or nearly: PhET's highlight bulbs)
    t = ( Math.hypot( x - p.start.x, y - p.start.y ) - p.startRadius ) / Math.max( 1e-6, p.endRadius - p.startRadius );
  } else if ( p.start && p.end ) { // LinearGradient: projection onto start -> end
    const dx = p.end.x - p.start.x, dy = p.end.y - p.start.y, l2 = dx * dx + dy * dy || 1;
    t = ( ( x - p.start.x ) * dx + ( y - p.start.y ) * dy ) / l2;
  } else { return null; }
  t = MathUtils.clamp( t, 0, 1 );
  const stops = p.stops.map( st => ( { t: st.ratio, c: paintColor( st.color ) } ) ).filter( st => st.c ).sort( ( a, b ) => a.t - b.t );
  if ( !stops.length ) { return null; }
  if ( t <= stops[ 0 ].t ) { return stops[ 0 ].c.clone(); }
  for ( let i = 1; i < stops.length; i++ ) {
    if ( t <= stops[ i ].t ) {
      const a = stops[ i - 1 ], b = stops[ i ], f = ( t - a.t ) / Math.max( 1e-9, b.t - a.t ), ca = {}, cb = {};
      a.c.getRGB( ca, SRGBColorSpace ); b.c.getRGB( cb, SRGBColorSpace );
      return new Color().setRGB( ca.r + ( cb.r - ca.r ) * f, ca.g + ( cb.g - ca.g ) * f, ca.b + ( cb.b - ca.b ) * f, SRGBColorSpace );
    }
  }
  return stops[ stops.length - 1 ].c.clone();
}

/** Vertex colours of a geometry from a PhET paint: `toPaint( x, y )` maps a vertex (geometry x, y) to the paint's coordinates. */
function paintVertices( geo, paint, fallback, toPaint ) {
  const pos = geo.attributes.position, colors = new Float32Array( pos.count * 3 );
  for ( let i = 0; i < pos.count; i++ ) {
    const q = toPaint( pos.getX( i ), pos.getY( i ) );
    const c = gradientAt( paint, q.x, q.y ) || fallback;
    colors[ i * 3 ] = c.r; colors[ i * 3 + 1 ] = c.g; colors[ i * 3 + 2 ] = c.b;
  }
  geo.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
}

/** Outline points of a kite Shape (each subpath a list), through an optional scenery Matrix3 (child -> parent). */
function outlineOf( shape, m3 ) {
  const out = [];
  for ( const sp of shape.subpaths || [] ) {
    const pts = [];
    for ( const seg of sp.segments || [] ) {
      const curved = seg.control !== undefined || seg.control1 !== undefined || seg.radius !== undefined || seg.radiusX !== undefined;
      const n = curved ? 10 : 1;
      if ( !pts.length ) { pts.push( seg.positionAt( 0 ) ); }
      for ( let k = 1; k <= n; k++ ) { pts.push( seg.positionAt( k / n ) ); }
    }
    if ( pts.length > 2 ) { out.push( pts.map( p => { const q = m3 ? m3.timesVector2( p ) : p; return new Vector2( q.x, q.y ); } ) ); }
  }
  return out;
}

/** A grip as a body of revolution about its horizontal centre line: the silhouette is the 2D outline (both outlines are symmetric). */
function gripLathe( pts, segments ) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for ( const p of pts ) { minX = Math.min( minX, p.x ); maxX = Math.max( maxX, p.x ); minY = Math.min( minY, p.y ); maxY = Math.max( maxY, p.y ); }
  const cy = ( minY + maxY ) / 2, mid = ( minX + maxX ) / 2;
  const half = pts.filter( p => p.y >= cy - 1e-6 ).map( p => ( { h: p.x, r: Math.max( 0, p.y - cy ) } ) );
  half.push( { h: minX, r: 0 }, { h: maxX, r: 0 } );
  half.sort( ( a, b ) => ( Math.abs( a.h - b.h ) > 1e-6 ? a.h - b.h : a.h < mid ? a.r - b.r : b.r - a.r ) );
  const prof = [];
  for ( const q of half ) { const l = prof[ prof.length - 1 ]; if ( !l || Math.abs( l.y - q.h ) > 1e-4 || Math.abs( l.x - q.r ) > 1e-4 ) { prof.push( new Vector2( q.r, q.h ) ); } }
  const geo = new LatheGeometry( prof, segments );
  geo.rotateZ( -Math.PI / 2 ); // lathe axis (y) -> x; the profile radius goes to y and z
  geo.translate( 0, cy, 0 );
  return { geo, radius: ( maxY - minY ) / 2, bounds: { minX, maxX, minY, maxY } };
}

/** Flat outline extruded between z0 and z0 + depth (node-local units). */
function extrude( pts, z0, depth ) {
  const g = new ExtrudeGeometry( new Shape( pts ), { depth, bevelEnabled: false, curveSegments: 2 } );
  g.translate( 0, 0, z0 );
  return g;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), copper: C( T.physics.copper ), energy: C( T.physics.energy ), light: C( T.physics.light ),
      water: C( T.physics.water ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const nodes = kit.entry.nodes;
    const has = id => !!nodes[ id ];
    const diffusion = has( 'divider' );
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) || 1; };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ----------------------------------------------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.5;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.35; kit.lights.key.intensity *= 0.8; kit.lights.fill.intensity *= 0.5;

    // ---- materials ------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      steel: phys( col.metal, { metalness: 1, roughness: 0.34, envMapIntensity: 1.1 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.14, envMapIntensity: 1.2 } ),
      darkSteel: phys( col.metal.clone().lerp( col.rubber, 0.45 ), { metalness: 0.9, roughness: 0.4 } ),
      brass: phys( col.copper.clone().lerp( col.light, 0.35 ), { metalness: 1, roughness: 0.3, envMapIntensity: 1.2 } ),
      panel: phys( col.surface.clone().lerp( col.bottom, 0.5 ), { metalness: 0, roughness: 0.82 } ),
      acrylic: phys( col.glass, { roughness: 0.05, transparent: true, opacity: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4, depthWrite: false } ),
      glass: phys( col.glass, { roughness: 0.04, transparent: true, opacity: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false } ),
      rubber: phys( col.rubber, { roughness: 0.75 } ),
      canEnamel: phys( col.plastic, { roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.2, side: DoubleSide } ),
      hose: phys( col.rubber.clone().lerp( col.plastic, 0.25 ), { roughness: 0.55, clearcoat: 0.4 } ),
      coil: own( new MeshStandardMaterial( { color: col.rubber.clone().lerp( col.metal, 0.3 ), metalness: 0.7, roughness: 0.45, emissive: col.energy, emissiveIntensity: 0 } ) )
    };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = new Mesh( own( geo ), m ); o.position.set( x, y, z ); parent.add( o ); return o; };
    const unitBox = own( new BoxGeometry( 1, 1, 1 ) );
    /** Axis-aligned slab in a stage: x0..x1, layout y0..y1 (y down), z0..z1. */
    const placeSlab = ( m, x0, x1, y0, y1, z0, z1 ) => {
      const w = Math.max( 1e-3, x1 - x0 ), h = Math.max( 1e-3, y1 - y0 ), d = Math.max( 1e-3, z1 - z0 );
      m.position.set( ( x0 + x1 ) / 2, -( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); m.scale.set( w, h, d );
    };

    // ---- stages: followed frames, y up, with the vertical oblique shear (plane z = zf stays on the 2D art) --------------
    const makeStage = ( parent, zf = 0 ) => {
      const g = new Group(); g.matrixAutoUpdate = false;
      g.matrix.set( 1, 0, 0, 0, 0, -1, -SHEAR_Y, SHEAR_Y * zf, 0, 0, 1, 0, 0, 0, 0, 1 );
      parent.add( g ); return g;
    };
    const frame = ( nodeId, zf = 0 ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, zf ) }; };
    const S = frame( 'view' ).stage; // layout coordinates
    // layout position of a node's local point
    const layoutOf = ( nodeId, p = new Vector2( 0, 0 ) ) => view.getLocalToGlobalMatrix().inverted().timesMatrix( kit.node( nodeId ).getLocalToGlobalMatrix() ).timesVector2( p );
    // a node's scale relative to the view (layout px per node unit)
    const relScale = nodeId => { const g = kit.node( nodeId ).getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) / viewScale(); };

    // ---- seamless studio backdrop ----------------------------------------------------------------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );

    // ---- the chamber ----------------------------------------------------------------------------------------------------
    const geom = () => {
      const e = kit.read( 'mvt' ), pos = kit.read( 'containerPos' ) || { x: 0, y: 0 };
      const box = containerBox( { widthPm: kit.read( 'containerWidth' ), heightPm: kit.read( 'containerHeight' ), depthPm: kit.read( 'containerDepth' ), wallPm: kit.read( 'wallThickness' ), pxPerPm: e[ 0 ] } );
      const xR = e[ 0 ] * pos.x + e[ 6 ], yB = e[ 4 ] * pos.y + e[ 7 ];
      return { ...box, xR, xL: xR - box.innerW, yB, yT: yB - box.innerH, e };
    };
    const g0 = geom();
    const D = g0.depth, ZL = particleLayerZ( D, -THERMO_Z + 14 + 10 + 4 ); // behind the thermometer bulb (glass radius 14) with room for a 10 px particle
    const chamber = new Group(); chamber.name = 'chamber'; S.add( chamber );
    const slab = ( m, name ) => { const o = new Mesh( unitBox, m ); o.name = name; chamber.add( o ); return o; };
    const wallM = mat.steel;
    const walls = { left: slab( wallM, 'wallLeft' ), right: slab( wallM, 'wallRight' ), bottom: slab( wallM, 'wallBottom' ), top: diffusion ? slab( wallM, 'wallTop' ) : null };
    const back = slab( mat.panel, 'backPanel' );
    const front = new Mesh( unitBox, mat.acrylic ); front.renderOrder = 5; front.userData.noPick = true; chamber.add( front );
    // the open top of the Ideal/Explore/Energy chamber: two fixed rims, the thermometer's stopper in the right one, a sliding lid
    let rimLeft = null, rimRightParts = [], stopper = null, thermoX = null, stopperHalf = 12;
    if ( !diffusion ) {
      rimLeft = slab( wallM, 'rimLeft' );
      rimRightParts = [ slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ) ];
      thermoX = layoutOf( 'thermoArt' ).x;
      // the stopper hugs the thermometer's glass tube, which is PhET's tube (ThermometerNode outline, see the thermometer below):
      // 1 px of rubber around it (layout px), kept behind the front pane (THERMO_Z + half < 0)
      const tubeNode = kit.node( 'thermoTube' ), tubeW = tubeNode.bounds.width - ( tubeNode.lineWidth || 0 );
      stopperHalf = Math.min( ( tubeW / 2 + 1 ) * relScale( 'thermoArt' ), -THERMO_Z - 0.5 );
      stopper = new Mesh( own( new RoundedBoxGeometry( 2 * stopperHalf, 9, 2 * stopperHalf, 2, 2.5 ) ), mat.rubber ); stopper.name = 'stopper'; chamber.add( stopper );
    }
    const updateChamber = g => {
      const { xL, xR, yT, yB, wall: w } = g;
      const lidOn = !diffusion && !!kit.read( 'lidOn' );
      // walls lie outside the inner bounds (the faces the particles bounce off); no two slabs overlap (no z-fighting at corners)
      placeSlab( walls.bottom, xL - w, xR + w, yB, yB + w, -D, 0 );
      placeSlab( walls.left, xL - w, xL, diffusion ? yT : ( lidOn ? yT : yT - w ), yB, -D, 0 );
      placeSlab( walls.right, xR, xR + w, diffusion ? yT : yT - w, yB, -D, 0 );
      if ( walls.top ) { placeSlab( walls.top, xL - w, xR + w, yT - w, yT, -D, 0 ); }
      placeSlab( back, xL - w, xR + w, yT - ( diffusion ? w : 0 ), yB + w, -D - 2.5, -D );
      placeSlab( front, xL, xR, yT, yB, -0.6, 0 );
      if ( !diffusion ) {
        // rims: PhET strokes the open top from the corners inward by openingLeftInset / openingRightInset (butt ends)
        const k = g.e[ 0 ];
        const leftEnd = xL - w / 2 + kit.read( 'openingLeftInset' ) * k, rightStart = xR + w / 2 - kit.read( 'openingRightInset' ) * k;
        placeSlab( rimLeft, xL, leftEnd, yT - w, yT, -D, 0 );
        rimLeft.visible = !lidOn; // with the lid on, the lid (7 px thick, flush with the inner top) covers this rim in 2D and in 3D
        const sx0 = thermoX - stopperHalf, sx1 = thermoX + stopperHalf, sz0 = THERMO_Z - stopperHalf, sz1 = THERMO_Z + stopperHalf;
        placeSlab( rimRightParts[ 0 ], rightStart, sx0, yT - w, yT, -D, 0 );
        placeSlab( rimRightParts[ 1 ], sx1, xR, yT - w, yT, -D, 0 );
        placeSlab( rimRightParts[ 2 ], sx0, sx1, yT - w, yT, -D, sz0 );
        placeSlab( rimRightParts[ 3 ], sx0, sx1, yT - w, yT, sz1, 0 );
        stopper.position.set( thermoX, -( yT - 1.5 ), THERMO_Z );
      }
    };
    updateChamber( g0 );
    let containerValue = 0;
    kit.register( 'container', chamber, { anchor: [ 0, 0, 0 ], value: () => containerValue } );

    // ---- particles: glossy spheres from the model lists, coloured like PhET's own particles --------------------------
    const detail = kit.quality.detail;
    const sphereGeo = own( new SphereGeometry( 1, detail > 0.6 ? 12 : 8, detail > 0.6 ? 9 : 6 ) ); // up to 2 x 1000 instances: keep them light
    const ballMat = c => phys( c, { roughness: 0.26, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9 } );
    const particleGroup = new Group(); particleGroup.name = 'particles'; S.add( particleGroup );
    const MAX = 2400;
    const makeBalls = c => { const m = kit.instances( sphereGeo, ballMat( c ), MAX ); m.userData.noPick = true; particleGroup.add( m ); return m; };
    // colours: Ideal/Explore/Energy read the pump bodies (PhET fills them with heavyParticleColorProperty / lightParticleColorProperty,
    // the same Properties the particles carry); Diffusion reads each list's particle colorProperty (it follows the settings)
    const heavyColor = !diffusion ? paintColor( kit.node( 'pumpBodyH' ).fill, 0.5 ) : null;
    const lightColor = !diffusion ? paintColor( kit.node( 'pumpBodyL' ).fill, 0.5 ) : null;
    const typeA = makeBalls( heavyColor || col.metal ), typeB = makeBalls( lightColor || col.metal );
    let firstRadius = null, drawnCount = 0;
    // V13 list rows (PhET paints the particles on a canvas: no 2D node per particle): one set per model list, each particle's
    // centre carried along the stage's depth axis from its layer (z = ZL) to the stage plane z = 0, the plane that lies on the 2D
    // art. The sphere itself is drawn ZL behind that point, so on screen it sits up to ~15 px (1280 px window) from PhET's 2D
    // particle: the oblique shear lifts it SHEAR_Y x ZL and the perspective draws the deeper layer slightly smaller about the
    // window centre, together with the chamber walls at the same depth (measured in scene-work/gas-properties/fix/probe-pts.mjs)
    const sets = {};
    for ( const name of diffusion ? [ 'p1', 'p2' ] : [ 'heavy', 'heavyOut', 'light', 'lightOut' ] ) {
      const pts = sets[ name ] = [];
      const holder = new Group(); holder.name = `${name}Set`; particleGroup.add( holder );
      kit.register( holder.name, holder, { anchor: [ 0, 0, 0 ], points: () => pts } );
    }
    const fill = ( m, lists, e, names ) => {
      let n = 0;
      lists.forEach( ( list, li ) => {
        const pts = sets[ names[ li ] ];
        let k = 0;
        if ( list ) {
          for ( const rec of list ) {
            if ( n >= MAX || typeof rec._x !== 'number' ) { continue; }
            const r = particleViewRadius( rec._radius, e[ 0 ] );
            const x = e[ 0 ] * rec._x + e[ 6 ], y = -( e[ 4 ] * rec._y + e[ 7 ] );
            kit.setInstance( m, n++, x, y, ZL, r );
            if ( pts[ k ] ) { pts[ k ].set( x, y, 0 ); } else { pts[ k ] = new Vector3( x, y, 0 ); }
            k++;
          }
        }
        pts.length = k;
      } );
      m.count = n; m.instanceMatrix.needsUpdate = true;
      return n;
    };
    const colorOfRecord = rec => ( rec && rec.colorProperty && typeof rec.colorProperty.r === 'number' ? new Color().setRGB( rec.colorProperty.r / 255, rec.colorProperty.g / 255, rec.colorProperty.b / 255, SRGBColorSpace ) : null );
    kit.register( 'particles', particleGroup, { anchor: [ 0, 0, 0 ], value: () => ( diffusion ? firstRadius : drawnCount ) } );

    // ---- Ideal / Explore / Energy apparatus -------------------------------------------------------------------------------
    const parts = { update: () => {} };
    if ( !diffusion ) {
      // lid: a steel plate as long as PhET's lid base, the full chamber depth, 7 px thick (lidThickness), sliding on the rims
      const lf = frame( 'lidBase' );
      const lid = new Group(); lid.name = 'lid'; lf.stage.add( lid );
      const lidPlate = new Mesh( unitBox, mat.darkSteel ); lidPlate.name = 'lidPlate'; lid.add( lidPlate );
      kit.register( 'lid', lf.root, { anchor: [ 0, 0, 0 ] } );

      // handles: a grip turned from PhET's own grip outline (silhouette = 2D shape), arms extruded from PhET's arm outlines
      const gripColorOf = n => paintColor( n.fill, 0 ) || col.metal;
      // sheared: the handle stands on a sheared part (the lid), so it takes the same oblique shear (plane z = 0 stays on the 2D art) and a
      // grip flattened in depth (0.6) so its silhouette stays within ~2.5 px of PhET's shape
      const makeHandle = ( nodeId, name, seatY = null, sheared = false ) => {
        const node = kit.node( nodeId );
        const root = new Group(); kit.follow( root, nodeId ); root.name = name;
        const holder = new Group(); root.add( holder );
        if ( sheared ) { holder.matrixAutoUpdate = false; holder.matrix.set( 1, 0, 0, 0, 0, 1, -SHEAR_Y, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); }
        const zs = sheared ? 0.6 : 1;
        const kids = node.children, grip = kids[ kids.length - 1 ];
        const g = gripLathe( outlineOf( grip.shape, grip.matrix )[ 0 ], 28 );
        const gm = phys( gripColorOf( grip ), { metalness: 0.2, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 } );
        const gripMesh = mesh( g.geo, gm, holder, 0, 0, -g.radius * zs ); gripMesh.scale.z = zs;
        const armW = g.radius * 0.7 * zs;
        for ( const a of kids.slice( 0, -1 ) ) {
          // seatY (handle-local): the face the arm feet stand on; PhET overlaps them 1 px into it to hide the seam, the 3D feet stop on it
          for ( const pts of outlineOf( a.shape, a.matrix ) ) { mesh( extrude( seatY === null ? pts : pts.map( p => new Vector2( p.x, Math.min( p.y, seatY ) ) ), -g.radius * zs - armW / 2, armW ), mat.chrome, holder ); }
        }
        const lb = node.localBounds;
        return { root, node, gripMesh, anchor: [ lb.centerX, lb.centerY, 0 ] };
      };
      const resize = makeHandle( 'resizeHandle', 'resizeHandle' );
      const lidHN = kit.node( 'lidHandle' ), lidTop = kit.node( 'lidBase' ).bounds.minY; // lid node coordinates
      const lidH = makeHandle( 'lidHandle', 'lidHandle', lidHN.parentToLocalPoint( new Vector2( lidHN.localBounds.centerX, lidTop ) ).y, true );
      kit.register( 'resizeHandle', resize.root, { anchor: resize.anchor, draggable: true, node: 'resizeHandle' } );
      kit.register( 'lidHandle', lidH.root, { anchor: lidH.anchor, draggable: true, node: 'lidHandle' } );

      // ---- bicycle pump (one 3D pump; PhET has one per particle type, only one visible) ----------------------------------
      const pf = frame( 'pumpH', PUMP_AXIS_Z ), P = pf.stage;
      const pumpGroup = new Group(); pumpGroup.name = 'pump'; P.add( pumpGroup );
      const pz = PUMP_AXIS_Z;
      const lb = id => kit.node( id ).bounds; // bounds in the pump node's own coordinates (parent of the part)
      const base = lb( 'pumpBaseH' ), cone = lb( 'pumpConeH' ), body = lb( 'pumpBodyH' ), topC = lb( 'pumpTopBackH' );
      const footD = 30;
      const foot = mesh( new RoundedBoxGeometry( base.width, base.height * 0.62, footD, 2, 2.5 ), mat.darkSteel, pumpGroup, base.centerX, -( base.maxY - base.height * 0.31 ), pz );
      foot.name = 'pumpFoot';
      const footTop = base.maxY - base.height * 0.62, coneH = footTop - cone.minY; // the cone stands ON the foot (PhET overlaps them by 8 px)
      mesh( new CylinderGeometry( body.width / 2 + 1, cone.width / 2, coneH, 32 ), mat.darkSteel, pumpGroup, cone.centerX, -( cone.minY + coneH / 2 ), pz );
      const bodyMat = phys( heavyColor || col.metal, { side: DoubleSide, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 } );
      // the barrel is a hollow tube closed by a chrome collar with a bore: the shaft slides through the bore into the empty barrel
      const barrelH = cone.minY - body.minY; // PhET tucks the body 18 px into the cone; the 3D barrel stands on the cone top
      const barrel = mesh( new CylinderGeometry( body.width / 2, body.width / 2, barrelH, 40, 1, true ), bodyMat, pumpGroup, body.centerX, -( body.minY + barrelH / 2 ), pz );
      barrel.name = 'pumpBarrel';
      const cR = body.width / 2 + 1.2, cH = topC.height + 2, bore = kit.node( 'pumpShaftH' ).localBounds.width / 2 + 0.6;
      const collarProf = [ [ bore, 0 ], [ cR - 0.8, 0 ], [ cR, 0.8 ], [ cR, cH - 0.8 ], [ cR - 0.8, cH ], [ bore, cH ], [ bore, 0 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
      mesh( new LatheGeometry( collarProf, 40 ), mat.chrome, pumpGroup, body.centerX, -body.minY, pz ).name = 'pumpCollar';
      // hose: PhET's hose centre line, as a rubber tube at the pump's depth, into a brass nipple on the chamber's right wall
      const hose = kit.node( 'pumpHoseH' );
      const hosePts = outlineOf( hose.shape, hose.matrix )[ 0 ] || [];
      if ( hosePts.length > 3 ) {
        const curve = new CatmullRomCurve3( hosePts.filter( ( p, i ) => i % 2 === 0 || i === hosePts.length - 1 ).map( p => new Vector3( p.x, -p.y, pz ) ) );
        mesh( new TubeGeometry( curve, 80, 2.3, 10, false ), mat.hose, pumpGroup );
      }
      for ( const [ id, toward ] of [ [ 'pumpHoseExtH', -1 ], [ 'pumpHoseLocalH', 1 ] ] ) {
        const b = lb( id );
        const nip = mesh( new CylinderGeometry( b.height / 2 - 1, b.height / 2 - 1, b.width, 20 ), mat.brass, pumpGroup, b.centerX, -b.centerY, pz );
        nip.rotation.z = Math.PI / 2;
        const flange = mesh( new CylinderGeometry( b.height / 2 + 1.5, b.height / 2 + 1.5, 2, 24 ), mat.brass, pumpGroup, toward < 0 ? b.minX + 1 : b.maxX - 1, -b.centerY, pz );
        flange.rotation.z = Math.PI / 2;
      }
      // handle and shaft follow the visible pump's own nodes (manual matrices: one 3D object for both PhET pumps)
      const nodeMatrix = ( node, out ) => {
        const G = node.getLocalToGlobalMatrix(), s = Math.hypot( G.m00(), G.m10() ) || 1, W = kit.view.W, H = kit.view.H;
        out.set( G.m00(), G.m01(), 0, G.m02() - W / 2, -G.m10(), -G.m11(), 0, -( G.m12() - H / 2 ), 0, 0, s, 0, 0, 0, 0, 1 );
        return out;
      };
      const handleH = kit.node( 'pumpHandleH' ), handleL = kit.node( 'pumpHandleL' ), shaftH = kit.node( 'pumpShaftH' ), shaftL = kit.node( 'pumpShaftL' );
      const pumpHandle = new Group(); pumpHandle.name = 'pumpHandle'; pumpHandle.matrixAutoUpdate = false; kit.add( pumpHandle );
      const hk = relScale( 'pumpHandleH' );
      const hg = gripLathe( outlineOf( handleH.shape, null )[ 0 ], 28 );
      mesh( hg.geo, phys( paintColor( handleH.fill, 0.5 ) || col.metal, { metalness: 0.35, roughness: 0.3, clearcoat: 0.7 } ), pumpHandle, 0, 0, pz / hk );
      const hlb = handleH.localBounds;
      const pumpShaft = new Group(); pumpShaft.name = 'pumpShaft'; pumpShaft.matrixAutoUpdate = false; kit.add( pumpShaft );
      const sk = relScale( 'pumpShaftH' ), slb = shaftH.localBounds;
      mesh( new CylinderGeometry( slb.width / 2, slb.width / 2, slb.height, 16 ), mat.chrome, pumpShaft, slb.centerX, slb.centerY, pz / sk ); // node-local coordinates (y down)
      kit.register( 'pumpHandle', pumpHandle, { anchor: [ hlb.centerX, hlb.centerY, 0 ], draggable: true, node: [ 'pumpHandleH', 'pumpHandleL' ] } );
      kit.register( 'pumpShaft', pumpShaft, { anchor: [ slb.centerX, slb.centerY, 0 ] } );

      // ---- pressure gauge: steel housing and bezel behind PhET's dial (the dial and its needle stay 2D), pipe to the right wall
      const gf = frame( 'gaugeDial', GAUGE_FRONT ), GS = gf.stage;
      const gaugeGroup = new Group(); gaugeGroup.name = 'gauge'; GS.add( gaugeGroup );
      const dialR = kit.node( 'gaugeDial' ).localBounds.width / 2;
      const housing = mesh( new CylinderGeometry( dialR + 4, dialR + 4, GAUGE_DEPTH, 64 ), mat.darkSteel, gaugeGroup, 0, 0, GAUGE_FRONT - GAUGE_DEPTH / 2 );
      housing.rotation.x = Math.PI / 2;
      mesh( new TorusGeometry( dialR + 2.5, 2.4, 12, 72 ), mat.chrome, gaugeGroup, 0, 0, GAUGE_FRONT - 1.6 );
      {
        const gk = relScale( 'gaugeDial' );
        const wallX = ( g0.xR + g0.wall - layoutOf( 'gaugeDial' ).x ) / gk; // chamber's outer right face in dial units
        const len = -( dialR + 2 ) - wallX;
        const pipe = mesh( new CylinderGeometry( 6, 6, len, 24 ), mat.brass, gaugeGroup, wallX + len / 2, 0, GAUGE_FRONT - GAUGE_DEPTH / 2 );
        pipe.rotation.z = Math.PI / 2;
        const nut = mesh( new CylinderGeometry( 9, 9, 6, 6 ), mat.brass, gaugeGroup, wallX + 4, 0, GAUGE_FRONT - GAUGE_DEPTH / 2 );
        nut.rotation.z = Math.PI / 2;
      }

      // ---- thermometer: glass tube and bulb, liquid column as tall as PhET's fluid rectangle -------------------------------
      const tf = frame( 'thermoArt', THERMO_Z ), TS = tf.stage;
      const thermo = new Group(); thermo.name = 'thermometer'; thermo.position.z = THERMO_Z; TS.add( thermo );
      const fluidN = kit.node( 'thermoFluid' ), bulbB = kit.node( 'thermoBulb' ).bounds, tubeB = kit.node( 'thermoTube' ).bounds;
      const bulbR = bulbB.width / 2, bulbCy = bulbB.centerY;
      // PhET's liquid: the fluid rectangle's dark-bright-dark tube gradient and the bulb's radial gradient, read at run time and painted
      // onto the 3D column and bulb as unlit vertex colours (the 「고정」 view is the only view, so the across-the-tube gradient faces the
      // camera as in 2D). A lit material turned the red 30-45 levels paler in green/blue than PhET's (measured r3, scene-work/gas-properties/r3).
      const bulbN = kit.node( 'thermoBulb' );
      const solid = paintColor( fluidN.fill, 'mean' ) || paintColor( bulbN.fill, 0 ) || col.energy;
      // drawn in the transparent pass right after the chamber's front acrylic (renderOrder 5): the clear pane's reflections washed the red
      // 25-70 levels paler in green/blue (measured); opaque stopper and walls still hide it by depth
      const liquid = own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false, transparent: true, opacity: 1, depthWrite: true } ) );
      // glass tube as wide as PhET's tube (its outline's inner width), its rounded top where PhET's is; the liquid column as wide as PhET's
      // fluid rectangle (r4: the column was 9 px against PhET's 19 px at 1280, so its edges stayed paler than PhET's dark tube gradient)
      const tubeR = ( tubeB.width - ( kit.node( 'thermoTube' ).lineWidth || 0 ) ) / 2, colR = fluidN.bounds.width / 2;
      const tubeTop = tubeB.minY + ( kit.node( 'thermoTube' ).lineWidth || 0 ) / 2 + tubeR, tubeLen = bulbCy - tubeTop;
      // thin thermometer glass: lighter than the chamber glass so the liquid keeps PhET's red
      const thermoGlass = phys( col.glass, { roughness: 0.04, transparent: true, opacity: 0.1, clearcoat: 0.3, clearcoatRoughness: 0.03, envMapIntensity: 0.15, depthWrite: false } );
      const glassTube = mesh( new CylinderGeometry( tubeR, tubeR, tubeLen, 32, 1, true ), thermoGlass, thermo, 0, -( tubeTop + tubeLen / 2 ) );
      glassTube.renderOrder = 6;
      mesh( new SphereGeometry( tubeR, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ), thermoGlass, thermo, 0, -tubeTop ).renderOrder = 6;
      mesh( new SphereGeometry( bulbR + 1.5, 32, 20 ), thermoGlass, thermo, 0, -bulbCy ).renderOrder = 6;
      const bulbMesh = mesh( new SphereGeometry( bulbR - 1, 32, 20 ), liquid, thermo, 0, -bulbCy );
      bulbMesh.renderOrder = 5.5;
      // bulb: PhET's radial gradient in the bulb node's own coordinates (y down), the 3D sphere scaled onto the node's local box
      const bulbLB = bulbN.localBounds, kb = ( bulbLB.width / 2 ) / ( bulbR - 1 );
      paintVertices( bulbMesh.geometry, bulbN.fill, solid, ( x, y ) => ( { x: bulbLB.centerX + x * kb, y: bulbLB.centerY - y * kb } ) );
      const column = new Group(); column.name = 'thermoLiquid'; thermo.add( column );
      const columnMesh = mesh( new CylinderGeometry( colR, colR, 1, 24 ), liquid, column );
      columnMesh.renderOrder = 5.5;
      // column: the tube gradient across the fluid rectangle's width (fluid node coordinates)
      const fb = fluidN.localBounds;
      paintVertices( columnMesh.geometry, fluidN.fill, solid, x => ( { x: fb.centerX + ( x / colR ) * fb.width / 2, y: fb.centerY } ) );
      let columnValue = 0;
      kit.register( 'thermoLiquid', column, { anchor: [ 0, 0, 0 ], value: () => columnValue } );

      // ---- heater / cooler: enamelled can with a coil hot plate; glows when heating, frosts when cooling --------------------
      const hf = frame( 'heater' ), HS = hf.stage;
      const hFront = kit.node( 'heaterFront' ).localToParentBounds( kit.node( 'heaterFrontArt' ).bounds );
      const rim = kit.node( 'heaterBack' ).localToParentBounds( kit.node( 'heaterBack' ).children[ 0 ].bounds );
      const canR = hFront.width / 2 - 1, canCx = hFront.centerX, canTop = rim.centerY, canBot = hFront.maxY, canZ = -canR;
      const can = new Group(); can.name = 'heaterCan'; HS.add( can );
      const prof = [ [ canR - 3, canTop + 8 ], [ canR - 3, canTop + 1 ], [ canR - 1.5, canTop ], [ canR, canTop + 1.5 ], [ canR, canBot - 3 ], [ canR - 3, canBot ], [ 0, canBot ] ]
        .map( ( [ r, y ] ) => new Vector2( r, -y ) );
      mesh( new LatheGeometry( prof.reverse(), 64 ), mat.canEnamel, can, canCx, 0, canZ );
      mesh( new CylinderGeometry( canR - 3, canR - 3, 2, 64 ), mat.darkSteel, can, canCx, -( canTop + 9 ), canZ );
      const coilPts = [];
      for ( let i = 0; i <= 240; i++ ) { const t = i / 240, a = t * Math.PI * 2 * 3.5, r = 6 + ( canR - 12 ) * t; coilPts.push( new Vector3( canCx + r * Math.cos( a ), -( canTop + 6 ), canZ + r * Math.sin( a ) ) ); }
      mesh( new TubeGeometry( new CatmullRomCurve3( coilPts ), 480, 2, 8, false ), mat.coil, can );
      const flame = new Group(); flame.name = 'heaterFlame'; can.add( flame );
      const heatLight = new PointLight( col.energy, 0, 420, 1.6 ); heatLight.position.set( canCx, -( canTop - 30 ), canZ ); flame.add( heatLight );
      const frost = new Group(); frost.name = 'heaterFrost'; can.add( frost );
      const iceMat = phys( col.glass.clone().lerp( col.surface, 0.5 ), { roughness: 0.15, transmission: 0, transparent: true, opacity: 0.92, clearcoat: 1 } );
      const ice = [];
      for ( let i = 0; i < 7; i++ ) {
        const a = i / 7 * Math.PI * 2 + 0.4, r = ( canR - 16 ) * ( i % 2 ? 0.55 : 0.9 );
        const cube = mesh( new RoundedBoxGeometry( 10, 10, 10, 2, 2.2 ), iceMat, frost, canCx + r * Math.cos( a ), -( canTop - 5 ), canZ + r * Math.sin( a ) );
        cube.rotation.set( 0.3 * i, 0.9 * i, 0.2 * i ); ice.push( cube );
      }
      kit.register( 'heaterFlame', flame, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'heaterFrost', frost, { anchor: [ 0, 0, 0 ] } );

      const visibleChain = n => { for ( let a = n; a; a = a.parents[ 0 ] ) { if ( !a.visible ) { return false; } } return true; };
      const m4 = new Matrix4();
      let lastLidW = -1;
      parts.update = g => {
        // lid plate as long as PhET's lid base (it narrows while the lid handle is dragged); stops at the right rim while on
        const lidBase = kit.node( 'lidBase' ), llb = lidBase.localBounds, lw = llb.width, lh = llb.height; // node-local rectangle (y down from its top)
        const lidOn = !!kit.read( 'lidOn' );
        const lidLeft = layoutOf( 'lidBase' ).x, rightStart = g.xR + g.wall / 2 - kit.read( 'openingRightInset' ) * g.e[ 0 ];
        const w = lidOn ? Math.min( lw, ( rightStart - lidLeft ) / relScale( 'lidBase' ) ) : lw;
        if ( Math.abs( w - lastLidW ) > 0.05 ) { lidPlate.scale.set( w, lh, D ); lidPlate.position.set( llb.minX + w / 2, -( llb.minY + lh / 2 ), -D / 2 ); lastLidW = w; }
        lf.root.visible = visibleChain( kit.node( 'lid' ) );
        resize.root.visible = visibleChain( resize.node );
        lidH.root.visible = visibleChain( lidH.node );
        // pump: the visible PhET pump decides the body colour and which handle/shaft the 3D ones follow
        const light = visibleChain( kit.node( 'pumpL' ) ) && !visibleChain( kit.node( 'pumpH' ) );
        bodyMat.color.copy( ( light ? lightColor : heavyColor ) || col.metal );
        pumpHandle.matrix.copy( nodeMatrix( light ? handleL : handleH, m4 ) ); pumpHandle.matrixWorldNeedsUpdate = true;
        pumpShaft.matrix.copy( nodeMatrix( light ? shaftL : shaftH, m4 ) ); pumpShaft.matrixWorldNeedsUpdate = true;
        pumpGroup.visible = pumpHandle.visible = pumpShaft.visible = visibleChain( kit.node( 'pumpControl' ) );
        // thermometer column: from the bulb centre to the top of PhET's fluid rectangle (thermometer node units)
        const fb = fluidN.localBounds, ft = fluidN.translation;
        const top = fb.minY + ft.y, hgt = Math.max( 0, bulbCy - top );
        column.visible = fluidN.visible && hgt > 0.5;
        columnMesh.scale.set( 1, Math.max( hgt, 0.01 ), 1 ); columnMesh.position.set( 0, -( top + hgt / 2 ), 0 );
        const tg = fluidN.getLocalToGlobalMatrix(); columnValue = fb.height * Math.hypot( tg.m01(), tg.m11() );
        // heater: PhET's heatCoolAmount in -1..1 drives the coil glow, the warm light and the frost
        const a = kit.read( 'heat' ) || 0;
        flame.visible = a > 0; frost.visible = a < 0;
        mat.coil.emissive.copy( a >= 0 ? col.energy : col.water ); mat.coil.emissiveIntensity = Math.abs( a ) * ( a >= 0 ? 2.6 : 0.8 );
        heatLight.intensity = Math.max( 0, a ) * 2600;
        for ( const c of ice ) { c.scale.setScalar( 0.35 + 0.65 * Math.abs( Math.min( 0, a ) ) ); }
      };
    }

    // ---- Diffusion: divider plate and its dashed line when removed ---------------------------------------------------
    let divider = null, dividerMark = null;
    if ( diffusion ) {
      divider = new Group(); divider.name = 'divider'; S.add( divider );
      const plate = new Mesh( unitBox, mat.darkSteel ); divider.add( plate );
      dividerMark = new Group(); dividerMark.name = 'dividerMark'; S.add( dividerMark );
      const markColor = paintColor( kit.node( 'dividerSolid' ).stroke, 0.5 ) || col.text;
      const markMat = own( new MeshBasicMaterial( { color: markColor, transparent: true, opacity: 0.55, toneMapped: false } ) );
      const dashes = [];
      const g = g0, e = g.e;
      const dx = e[ 0 ] * kit.read( 'dividerX' ) + e[ 6 ], th = kit.read( 'dividerThickness' ) * e[ 0 ];
      placeSlab( plate, dx - th / 2, dx + th / 2, g.yT, g.yB, -D, -0.6 );
      // PhET's dashed line: dash 10, gap 24 (DividerNode lineDash) up the back panel and across the floor
      for ( let y = g.yT; y < g.yB; y += 34 ) { const m = new Mesh( unitBox, markMat ); placeSlab( m, dx - th / 4, dx + th / 4, y, Math.min( y + 10, g.yB ), -D, -D + 0.6 ); m.userData.noPick = true; dividerMark.add( m ); dashes.push( m ); }
      for ( let z = -D; z < 0; z += 34 ) { const m = new Mesh( unitBox, markMat ); placeSlab( m, dx - th / 4, dx + th / 4, g.yB - 0.6, g.yB, z, Math.min( z + 10, 0 ) - 0.6 ); m.userData.noPick = true; dividerMark.add( m ); dashes.push( m ); }
      kit.register( 'divider', divider, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'dividerMark', dividerMark, { anchor: [ 0, 0, 0 ] } );
    }

    // ---- a plate behind PhET's time-speed radio labels (확산): PhET writes them in its panel text colour for its own dark canvas, so on
    // the light 3D backdrop they vanish. The plate takes PhET's panel fill and corner radius every frame (the projector profile turns
    // panel and text around together), so the labels read as they do on PhET's panels.
    const speedPlate = ( () => {
      const tc = has( 'timeControls' ) ? kit.node( 'timeControls' ) : null;
      const speed = tc && tc.children.length > 1 ? tc.children[ tc.children.length - 1 ] : null;
      const panelNode = has( 'settings' ) ? kit.node( 'settings' ) : null;
      // the first filled rectangle in the settings panel (the Panel background)
      const findFill = n => { if ( !n ) { return null; } if ( paintColor( n.fill ) && typeof n.cornerXRadius === 'number' ) { return n; } for ( const c of n.children ) { const f = findFill( c ); if ( f ) { return f; } } return null; };
      const bg = findFill( panelNode );
      if ( !speed || !bg ) { return null; }
      const f = frame( 'timeControls' );
      const plateMat = own( new MeshBasicMaterial( { toneMapped: false, depthWrite: false } ) );
      const PAD = 6;
      let key = '', m = null;
      return {
        update() {
          const b = speed.bounds, r = Math.min( bg.cornerXRadius, 8 );
          const k2 = [ b.minX, b.minY, b.maxX, b.maxY, r ].map( v => v.toFixed( 2 ) ).join( ',' );
          if ( k2 !== key && Number.isFinite( b.minX ) ) {
            key = k2;
            const x0 = b.minX - PAD, x1 = b.maxX + PAD, y0 = -( b.maxY + PAD ), y1 = -( b.minY - PAD );
            const sh = new Shape();
            sh.moveTo( x0 + r, y0 ); sh.lineTo( x1 - r, y0 ); sh.quadraticCurveTo( x1, y0, x1, y0 + r ); sh.lineTo( x1, y1 - r ); sh.quadraticCurveTo( x1, y1, x1 - r, y1 );
            sh.lineTo( x0 + r, y1 ); sh.quadraticCurveTo( x0, y1, x0, y1 - r ); sh.lineTo( x0, y0 + r ); sh.quadraticCurveTo( x0, y0, x0 + r, y0 );
            if ( m ) { m.geometry.dispose(); f.stage.remove( m ); }
            m = new Mesh( new ShapeGeometry( sh, 6 ), plateMat ); m.name = 'speedPlate'; m.userData.noPick = true; m.renderOrder = -5; f.stage.add( m );
          }
          const c = paintColor( bg.fill );
          if ( c ) { plateMat.color.copy( c ); }
          if ( m ) { m.visible = !!( tc.visible && speed.visible ); }
        },
        dispose() { if ( m ) { m.geometry.dispose(); } }
      };
    } )();

    return {
      update( k ) {
        const g = geom();
        updateChamber( g );
        containerValue = g.outerW * viewScale();
        parts.update( g );
        const e = g.e;
        if ( diffusion ) {
          const p1 = k.read( 'p1' ) || [], p2 = k.read( 'p2' ) || [];
          const c1 = colorOfRecord( p1[ 0 ] ), c2 = colorOfRecord( p2[ 0 ] );
          if ( c1 ) { typeA.material.color.copy( c1 ); }
          if ( c2 ) { typeB.material.color.copy( c2 ); }
          drawnCount = fill( typeA, [ p1 ], e, [ 'p1' ] ) + fill( typeB, [ p2 ], e, [ 'p2' ] );
          firstRadius = p1.length ? particleViewRadius( p1[ 0 ]._radius, e[ 0 ] ) : null; // no particle drawn: no radius to report
          const divided = !!k.read( 'divided' );
          divider.visible = divided; dividerMark.visible = !divided;
        } else {
          drawnCount = fill( typeA, [ k.read( 'heavy' ), k.read( 'heavyOut' ) ], e, [ 'heavy', 'heavyOut' ] ) + fill( typeB, [ k.read( 'light' ), k.read( 'lightOut' ) ], e, [ 'light', 'lightOut' ] );
        }
        particleGroup.visible = true;
        if ( speedPlate ) { speedPlate.update(); }
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        if ( speedPlate ) { speedPlate.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
