// gases-intro as a real-time 3D bench (both screens, 소개 and 법칙): a steel-and-acrylic gas chamber with a sliding lid and a movable
// left wall, a bicycle pump with its hose, a pressure gauge, a glass thermometer through a rubber stopper, and a heater/cooler can
// under the chamber. World units are layout pixels of the PhET screen (y up in the stages). Read-only: every place and size comes
// from the model (kit.read) or from the PhET node a part stands for (kit.follow / its bounds); the scene never writes the model.
// The particle model is two-dimensional: the spheres take PhET's positions and radii and are drawn in one layer at half the chamber
// depth (derive.mjs particleLayerZ, a 「개념도」 choice). The 「고정」 view is the only 3D view (rotation off on both screens): its
// oblique depth cue is VERTICAL only (SHEAR_Y), so every horizontal position stays exactly PhET's.
// Readouts stay PhET 2D (pressure dial, pump's particle-count bar, temperature and pressure displays, width ruler, tools).
import {
  Group, Mesh, Color, Vector2, Vector3, Matrix4, SRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, LatheGeometry, TubeGeometry, CatmullRomCurve3, Shape, ExtrudeGeometry,
  BackSide, DoubleSide, BufferAttribute, PMREMGenerator, PointLight, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { containerBox, particleViewRadius, meanParticleViewRadius, particleLayerZ } from './derive.mjs';

const SHEAR_Y = -0.26;   // 「고정」: a point `z` px behind the front plane is drawn 0.26 z px higher (a view from slightly above, no sideways shift)
const PUMP_AXIS_Z = -7;  // pump body axis (body radius 7 px: its front touches the chamber's front plane)
const THERMO_Z = -16;    // thermometer axis: the bulb glass (radius 14) stays behind the front pane
const GAUGE_DEPTH = 18;  // pressure gauge housing depth behind its dial

/** A scenery paint (Color, ColorProperty, gradient) as a three.js Color, or null. `pick` chooses a gradient stop (0 first .. 1 last). */
function paintColor( paint, pick = 0.5 ) {
  let p = paint;
  if ( p && Array.isArray( p.stops ) && p.stops.length ) { p = p.stops[ Math.round( pick * ( p.stops.length - 1 ) ) ].color; }
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( p && typeof p === 'object' && typeof p.r === 'number' && typeof p.g === 'number' && typeof p.b === 'number' ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  return null;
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
    const D = g0.depth, ZL = particleLayerZ( D );
    const chamber = new Group(); chamber.name = 'chamber'; S.add( chamber );
    const slab = ( m, name ) => { const o = new Mesh( unitBox, m ); o.name = name; chamber.add( o ); return o; };
    const wallM = mat.steel;
    const walls = { left: slab( wallM, 'wallLeft' ), right: slab( wallM, 'wallRight' ), bottom: slab( wallM, 'wallBottom' ), };
    const back = slab( mat.panel, 'backPanel' );
    const front = new Mesh( unitBox, mat.acrylic ); front.renderOrder = 5; front.userData.noPick = true; chamber.add( front );
    // the open top of the chamber: two fixed rims, the thermometer's stopper in the right one, a sliding lid
    const rimLeft = slab( wallM, 'rimLeft' );
    const rimRightParts = [ slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ), slab( wallM, 'rimRight' ) ];
    const thermoX = layoutOf( 'thermoArt' ).x;
    const stopper = new Mesh( own( new RoundedBoxGeometry( 24, 9, 24, 2, 2.5 ) ), mat.rubber ); stopper.name = 'stopper'; chamber.add( stopper );
    const updateChamber = g => {
      const { xL, xR, yT, yB, wall: w } = g;
      const lidOn = !!kit.read( 'lidOn' );
      // walls lie outside the inner bounds (the faces the particles bounce off); no two slabs overlap (no z-fighting at corners)
      placeSlab( walls.bottom, xL - w, xR + w, yB, yB + w, -D, 0 );
      placeSlab( walls.left, xL - w, xL, lidOn ? yT : yT - w, yB, -D, 0 );
      placeSlab( walls.right, xR, xR + w, yT - w, yB, -D, 0 );
      placeSlab( back, xL - w, xR + w, yT, yB + w, -D - 2.5, -D );
      placeSlab( front, xL, xR, yT, yB, -0.6, 0 );
      // rims: PhET strokes the open top from the corners inward by openingLeftInset / openingRightInset (butt ends)
      const k = g.e[ 0 ];
      const leftEnd = xL - w / 2 + kit.read( 'openingLeftInset' ) * k, rightStart = xR + w / 2 - kit.read( 'openingRightInset' ) * k;
      placeSlab( rimLeft, xL, leftEnd, yT - w, yT, -D, 0 );
      rimLeft.visible = !lidOn; // with the lid on, the lid (7 px thick, flush with the inner top) covers this rim in 2D and in 3D
      const sx0 = thermoX - 12, sx1 = thermoX + 12, sz0 = THERMO_Z - 12, sz1 = THERMO_Z + 12;
      placeSlab( rimRightParts[ 0 ], rightStart, sx0, yT - w, yT, -D, 0 );
      placeSlab( rimRightParts[ 1 ], sx1, xR, yT - w, yT, -D, 0 );
      placeSlab( rimRightParts[ 2 ], sx0, sx1, yT - w, yT, -D, sz0 );
      placeSlab( rimRightParts[ 3 ], sx0, sx1, yT - w, yT, sz1, 0 );
      stopper.position.set( thermoX, -( yT - 1.5 ), THERMO_Z );
    };
    updateChamber( g0 );
    let containerValue = 0;
    kit.register( 'container', chamber, { anchor: [ 0, 0, 0 ], value: () => containerValue } );

    // ---- particles: glossy spheres from the model lists, coloured like PhET's own particles --------------------------
    const detail = kit.quality.detail;
    const sphereGeo = own( new SphereGeometry( 1, detail > 0.6 ? 16 : 10, detail > 0.6 ? 12 : 8 ) );
    const ballMat = c => phys( c, { roughness: 0.26, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9 } );
    const particleGroup = new Group(); particleGroup.name = 'particles'; S.add( particleGroup );
    const MAX = 2400;
    const makeBalls = c => { const m = kit.instances( sphereGeo, ballMat( c ), MAX ); m.userData.noPick = true; particleGroup.add( m ); return m; };
    // colours: each particle record carries PhET's own colorProperty (heavyParticleColorProperty / lightParticleColorProperty, the
    // colours of PhET's canvas particles and of the pump bodies); before the first particle exists the pump body fills stand in
    const heavyColor = paintColor( kit.node( 'pumpBodyH' ).fill, 0.5 );
    const lightColor = paintColor( kit.node( 'pumpBodyL' ).fill, 0.5 );
    const typeA = makeBalls( heavyColor || col.metal ), typeB = makeBalls( lightColor || col.metal );
    let meanRadius = null;
    const fill = ( m, lists, e ) => {
      let n = 0;
      for ( const list of lists ) {
        if ( !list ) { continue; }
        for ( const rec of list ) {
          if ( n >= MAX || typeof rec._x !== 'number' ) { continue; }
          const r = particleViewRadius( rec._radius, e[ 0 ] );
          kit.setInstance( m, n++, e[ 0 ] * rec._x + e[ 6 ], -( e[ 4 ] * rec._y + e[ 7 ] ), ZL, r );
        }
      }
      m.count = n; m.instanceMatrix.needsUpdate = true;
      return n;
    };
    const colorOfRecord = rec => {
      const c = rec && rec.colorProperty;
      const v = c && typeof c.r === 'number' ? c : c && c.value && typeof c.value.r === 'number' ? c.value : null;
      return v ? new Color().setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ) : null;
    };
    kit.register( 'particles', particleGroup, { anchor: [ 0, 0, 0 ], value: () => meanRadius } );

    // ---- apparatus -------------------------------------------------------------------------------
    const parts = { update: () => {} };
    {
      // lid: a steel plate as long as PhET's lid base, the full chamber depth, 7 px thick (lidThickness), sliding on the rims
      const lf = frame( 'lidBase' );
      const lid = new Group(); lid.name = 'lid'; lf.stage.add( lid );
      const lidPlate = new Mesh( unitBox, mat.darkSteel ); lidPlate.name = 'lidPlate'; lid.add( lidPlate );
      kit.register( 'lid', lf.root, { anchor: [ 0, 0, 0 ] } );

      // handles: a grip turned from PhET's own grip outline (silhouette = 2D shape), arms extruded from PhET's arm outlines
      const gripColorOf = n => paintColor( n.fill, 0 ) || col.metal;
      const makeHandle = ( nodeId, name ) => {
        const node = kit.node( nodeId );
        const root = new Group(); kit.follow( root, nodeId ); root.name = name;
        const kids = node.children, grip = kids[ kids.length - 1 ];
        const g = gripLathe( outlineOf( grip.shape, grip.matrix )[ 0 ], 28 );
        const gm = phys( gripColorOf( grip ), { metalness: 0.2, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 } );
        const gripMesh = mesh( g.geo, gm, root, 0, 0, -g.radius );
        const armW = g.radius * 0.7;
        for ( const a of kids.slice( 0, -1 ) ) {
          for ( const pts of outlineOf( a.shape, a.matrix ) ) { mesh( extrude( pts, -g.radius - armW / 2, armW ), mat.chrome, root ); }
        }
        const lb = node.localBounds;
        return { root, node, gripMesh, anchor: [ lb.centerX, lb.centerY, 0 ] };
      };
      const resize = makeHandle( 'resizeHandle', 'resizeHandle' );
      const lidH = makeHandle( 'lidHandle', 'lidHandle' );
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
      mesh( new CylinderGeometry( body.width / 2 + 1, cone.width / 2, cone.height, 32 ), mat.darkSteel, pumpGroup, cone.centerX, -cone.centerY, pz );
      const bodyMat = phys( heavyColor || col.metal, { roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 } );
      mesh( new CylinderGeometry( body.width / 2, body.width / 2, body.height, 40 ), bodyMat, pumpGroup, body.centerX, -body.centerY, pz );
      mesh( new CylinderGeometry( body.width / 2 + 1.2, body.width / 2 + 1.2, topC.height + 2, 40 ), mat.chrome, pumpGroup, body.centerX, -( body.minY - ( topC.height + 2 ) / 2 ), pz );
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
      const gf = frame( 'gaugeDial' ), GS = gf.stage;
      const gaugeGroup = new Group(); gaugeGroup.name = 'gauge'; GS.add( gaugeGroup );
      const dialR = kit.node( 'gaugeDial' ).localBounds.width / 2;
      const housing = mesh( new CylinderGeometry( dialR + 4, dialR + 4, GAUGE_DEPTH, 64 ), mat.darkSteel, gaugeGroup, 0, 0, -GAUGE_DEPTH / 2 );
      housing.rotation.x = Math.PI / 2;
      mesh( new TorusGeometry( dialR + 2.5, 2.4, 12, 72 ), mat.chrome, gaugeGroup, 0, 0, -1.6 );
      {
        const gk = relScale( 'gaugeDial' );
        const wallX = ( g0.xR + g0.wall - layoutOf( 'gaugeDial' ).x ) / gk; // chamber's outer right face in dial units
        const len = -( dialR + 2 ) - wallX;
        const pipe = mesh( new CylinderGeometry( 6, 6, len, 24 ), mat.brass, gaugeGroup, wallX + len / 2, 0, -GAUGE_DEPTH / 2 );
        pipe.rotation.z = Math.PI / 2;
        const nut = mesh( new CylinderGeometry( 9, 9, 6, 6 ), mat.brass, gaugeGroup, wallX + 4, 0, -GAUGE_DEPTH / 2 );
        nut.rotation.z = Math.PI / 2;
      }

      // ---- thermometer: glass tube and bulb, liquid column as tall as PhET's fluid rectangle -------------------------------
      const tf = frame( 'thermoArt', THERMO_Z ), TS = tf.stage;
      const thermo = new Group(); thermo.name = 'thermometer'; thermo.position.z = THERMO_Z; TS.add( thermo );
      const fluidN = kit.node( 'thermoFluid' ), bulbB = kit.node( 'thermoBulb' ).bounds, tubeB = kit.node( 'thermoTube' ).bounds;
      const bulbR = bulbB.width / 2, bulbCy = bulbB.centerY;
      const liquidColor = paintColor( fluidN.fill, 0.5 ) || paintColor( kit.node( 'thermoBulb' ).mainColor, 0.5 ) || col.energy;
      const liquid = phys( liquidColor, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 } );
      const tubeTop = tubeB.minY + 6, tubeLen = bulbCy - tubeTop;
      const glassTube = mesh( new CylinderGeometry( 8, 8, tubeLen, 32, 1, true ), mat.glass, thermo, 0, -( tubeTop + tubeLen / 2 ) );
      glassTube.renderOrder = 6;
      mesh( new SphereGeometry( 8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.glass, thermo, 0, -tubeTop ).renderOrder = 6;
      mesh( new SphereGeometry( bulbR + 1.5, 32, 20 ), mat.glass, thermo, 0, -bulbCy ).renderOrder = 6;
      mesh( new SphereGeometry( bulbR - 1, 32, 20 ), liquid, thermo, 0, -bulbCy );
      const column = new Group(); column.name = 'thermoLiquid'; thermo.add( column );
      const columnMesh = mesh( new CylinderGeometry( 4.2, 4.2, 1, 20 ), liquid, column );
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
        const lidBase = kit.node( 'lidBase' ), lw = lidBase.localBounds.width, lh = lidBase.localBounds.height;
        const lidOn = !!kit.read( 'lidOn' );
        const lidLeft = layoutOf( 'lidBase' ).x, rightStart = g.xR + g.wall / 2 - kit.read( 'openingRightInset' ) * g.e[ 0 ];
        const w = lidOn ? Math.min( lw, ( rightStart - lidLeft ) / relScale( 'lidBase' ) ) : lw;
        if ( Math.abs( w - lastLidW ) > 0.05 ) { lidPlate.scale.set( w, lh, D ); lidPlate.position.set( w / 2, lh / 2, -D / 2 ); lastLidW = w; }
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

    return {
      update( k ) {
        const g = geom();
        updateChamber( g );
        containerValue = g.outerW * viewScale();
        parts.update( g );
        const e = g.e;
        const heavy = [ k.read( 'heavy' ), k.read( 'heavyOut' ) ], light = [ k.read( 'light' ), k.read( 'lightOut' ) ];
        const firstOf = lists => { for ( const l of lists ) { if ( l && l.length ) { return l[ 0 ]; } } return null; };
        const ch = colorOfRecord( firstOf( heavy ) ), cl = colorOfRecord( firstOf( light ) );
        if ( ch ) { typeA.material.color.copy( ch ); }
        if ( cl ) { typeB.material.color.copy( cl ); }
        fill( typeA, heavy, e ); fill( typeB, light, e );
        meanRadius = meanParticleViewRadius( [ ...heavy, ...light ], e[ 0 ] );
        particleGroup.visible = true;
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
