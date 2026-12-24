// states-of-matter as a real-time 3D view, three screens. FIXED 3D ONLY (truth.json orbit "none"): the particle model is a plane
// (atom positions and velocities have x, y only), so turning the view would show a flat sheet of molecules in an invented box.
// The camera is orthographic: depth never moves or scales anything, so every ball lies on PhET's disc and every part on its 2D
// picture. The 「고정」 depth cue is an oblique shear (y' = y - S z, S = PhET's own PERSPECTIVE_TILT_FACTOR 0.15): the z = 0 plane
// stays exactly on the 2D layout and a circle of radius r lying flat shows as PhET's ellipse with half-height S r.
// World units are layout px (y up inside each frame). Everything follows a 2D node (kit.follow) or is read from the model
// (kit.read) or from a 2D node's own geometry. Read-only: the scene never writes the model.
//
// 상태 / 상변화 (screens 0, 1):
//   - atoms: one instanced mesh of glossy balls at the model positions (scaledAtoms, through the particle container's own
//     model-view transform), radius = the disc PhET paints (derive.atomDiscRadius), colour = the model atom colour. They form one
//     thin sheet at z = 0 (water hydrogens just behind / in front of their oxygen, PhET's painting order: derive.atomDepth).
//   - container: a steel cylinder (PhET's 290 px can, 6 px wall) with a glass viewing window where PhET cuts the window out of its
//     picture, a floor at the model's y = 0 and an inner wall the atoms never reach (the model keeps every atom one radius off the
//     walls, measured). Lid: a steel plate at the model's container height (follows PhET's lid ellipse), on 상변화 with PhET's
//     grip plate (the only part PhET lets you drag: the handle ellipse) and a handle. The pointing finger stays PhET 2D (input).
//   - heater/cooler: a steel bucket (PhET's HeaterCoolerNode picture) with a gas flame or a stack of ice whose height follows the
//     model's heatingCoolingAmount the way PhET slides its flame / ice images, stopped where it would touch the can. Slider: 2D.
//   - 상변화 only: the pressure gauge's housing and pipe (the dial, needle and readout stay PhET 2D: measuring readouts), the bicycle
//     pump (handle = PhET's grab rectangle, its remaining-capacity bar copied segment by segment from the 2D bar), hose and fittings.
//   - kept PhET 2D: thermometer and its readout, panels, phase diagram, interaction potential graph, time controls, reset.
// 상호작용 (screen 2): the atomic-interactions scene (glossy atoms at PhET's drawn radius, push pin, force arrows from the model).
import {
  Group, Mesh, InstancedMesh, Color, Vector3, Vector2, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  CylinderGeometry, ConeGeometry, SphereGeometry, PlaneGeometry, LatheGeometry, TubeGeometry, TorusGeometry, CircleGeometry,
  BufferGeometry, Float32BufferAttribute, CubicBezierCurve3, CurvePath, LineCurve3, QuadraticBezierCurve3, CanvasTexture,
  SRGBColorSpace, PMREMGenerator, DoubleSide, AdditiveBlending, Object3D
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atomDiscRadius, atomDepth, drawnAtomRadius, forceArrows, ARROW } from './derive.mjs';

const S = 0.15;              // ParticleContainerNode PERSPECTIVE_TILT_FACTOR: the container's ellipses are 0.15 x their width
const S_HEATER = 0.1;        // HeaterCoolerBack OPENING_HEIGHT_SCALE: the bucket opening is 0.1 x its width
const WALL = 5;              // can wall thickness (px); the model keeps atom centres >= one diameter off the walls (diatomic oxygen
                             // atoms reach 139.3 px from the axis, measured), the inner wall is at 140
// ice paint (r4, measured at heat -1 on screen 0, 1280: the cubes' median blue pixel within 7/255 of PhET's ice picture on screen,
// was 87,200,244 vs 33,185,237): PhET's picture's MEDIAN colour (its mean takes in the white glints, red +37), a thin sheen (clear coat
// and a strong specular added white, red +40), not tone-mapped, the key light's over-exposure taken back by gain (an albedo factor)
const ICE_PAINT = { gain: 0.65, roughness: 0.45, specular: 0.1, env: 0.05, opacity: 0.9 };
const CUTOUT = { x: 25, y: 20 }; // ParticleContainerNode CONTAINER_CUTOUT_X_MARGIN / _Y_MARGIN: where PhET cuts its window
const LID_T = 2;             // lid plate thickness (px), ABOVE PhET's lid line: oxygen atom tops reach 0.15 px under the line (measured)
const GRIP_T = 1;            // grip plate on the lid (상변화), on top of the plate: its face shows 3.3 px above PhET's handle ellipse
const LID_LIFT = 0.3;        // the plate's underside 0.3 px above the lid line (oxygen atoms reach 0.15 px under it while the lid moves)
const INLET = { y: 12, z: 7 };      // 상변화: the pump injects molecules at the left wall (model injection point) through this duct;
                                     // a fresh molecule drifts up to 12 px along the wall before the wall force pushes it in (measured)
const H_DZ = 1.6;            // water hydrogen depth offset (px) behind / in front of its oxygen (derive.atomDepth)
const WALL_Z = -900;         // studio backdrop
const MAX_ATOMS = 500;       // SOMConstants.MAX_NUM_ATOMS

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const luminance = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A scenery paint (Color, Property of one, CSS string, or a gradient: its first stop) as a three.js colour, or null. */
function paintColor( p ) {
  let v = p;
  if ( v && typeof v === 'object' && v.stops && v.stops.length ) { v = v.stops[ 0 ].color; }
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  if ( v && typeof v === 'object' && v.r !== undefined ) { return new Color().setRGB( v.r / 255, v.g / 255, v.b / 255 ); }
  if ( typeof v === 'string' ) { const c = new Color(); try { c.setStyle( v ); return c; } catch ( e ) { return null; } }
  return null;
}

/** Oblique 「고정」 shear y' = y - s z (z toward the viewer): a group whose matrix is the shear. */
function shearGroup( parent, s ) {
  const g = new Group();
  g.matrixAutoUpdate = false;
  g.matrix.set( 1, 0, 0, 0, 0, 1, -s, 0, 0, 0, 1, 0, 0, 0, 0, 1 );
  parent.add( g );
  return g;
}

/** Small mesh builder: quads with an explicit outward normal (the winding is chosen to face it). */
class Builder {
  constructor() { this.p = []; this.n = []; this.i = []; }
  vert( v, n ) { this.p.push( v.x, v.y, v.z ); this.n.push( n.x, n.y, n.z ); return this.p.length / 3 - 1; }
  /** a, b, c, d around the quad; na..nd vertex normals (or one normal); the winding follows the normal */
  quad( a, b, c, d, na, nb = na, nc = na, nd = na ) {
    const face = new Vector3().subVectors( b, a ).cross( new Vector3().subVectors( c, a ) );
    const avg = new Vector3().add( na ).add( nb ).add( nc ).add( nd );
    const ia = this.vert( a, na ), ib = this.vert( b, nb ), ic = this.vert( c, nc ), id = this.vert( d, nd );
    if ( face.dot( avg ) >= 0 ) { this.i.push( ia, ib, ic, ia, ic, id ); } else { this.i.push( ia, ic, ib, ia, id, ic ); }
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute( 'position', new Float32BufferAttribute( this.p, 3 ) );
    g.setAttribute( 'normal', new Float32BufferAttribute( this.n, 3 ) );
    g.setIndex( this.i );
    return g;
  }
}
const polar = ( r, t, y ) => new Vector3( r * Math.sin( t ), y, r * Math.cos( t ) ); // t = 0 faces the viewer (+z)
const radial = ( t, sign ) => new Vector3( sign * Math.sin( t ), 0, sign * Math.cos( t ) );
/** curved wall patch of radius r between angles t0..t1 and heights y0..y1, facing out (sign 1) or in (-1) */
function cylPatch( b, r, t0, t1, y0, y1, sign, segs ) {
  const n = Math.max( 2, Math.ceil( segs * Math.abs( t1 - t0 ) / ( 2 * Math.PI ) ) );
  for ( let k = 0; k < n; k++ ) {
    const a = t0 + ( t1 - t0 ) * k / n, c = t0 + ( t1 - t0 ) * ( k + 1 ) / n;
    b.quad( polar( r, a, y0 ), polar( r, c, y0 ), polar( r, c, y1 ), polar( r, a, y1 ), radial( a, sign ), radial( c, sign ), radial( c, sign ), radial( a, sign ) );
  }
}
/** flat annular sector at height y between radii r0..r1, facing up (sign 1) or down (-1) */
function ringPatch( b, r0, r1, t0, t1, y, sign, segs ) {
  const n = Math.max( 2, Math.ceil( segs * Math.abs( t1 - t0 ) / ( 2 * Math.PI ) ) ), up = new Vector3( 0, sign, 0 );
  for ( let k = 0; k < n; k++ ) {
    const a = t0 + ( t1 - t0 ) * k / n, c = t0 + ( t1 - t0 ) * ( k + 1 ) / n;
    b.quad( polar( r0, a, y ), polar( r0, c, y ), polar( r1, c, y ), polar( r1, a, y ), up );
  }
}
/** flat radial quad at angle t (a window jamb), radii r0..r1, heights y0..y1, facing toward increasing angle (sign 1) or back */
function jamb( b, t, r0, r1, y0, y1, sign ) {
  const n = new Vector3( Math.cos( t ), 0, -Math.sin( t ) ).multiplyScalar( sign );
  b.quad( polar( r0, t, y0 ), polar( r1, t, y0 ), polar( r1, t, y1 ), polar( r0, t, y1 ), n );
}

/** Rounded polyline tube (corners replaced by quadratic arcs of radius r). */
function roundedPath( pts, r ) {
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
  return path;
}

// ---- shared studio: reflections, light rig, backdrop --------------------------------------------------------------------
function studio( kit, own, darkProbe ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights || {};
  let envTarget = null, shadowBias = null;
  const rig = [];
  if ( renderer && scene3 ) {
    const pm = new PMREMGenerator( renderer );
    envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    scene3.environment = envTarget.texture;
    scene3.environmentIntensity = 0.6;
    pm.dispose();
    for ( const l of [ lights.ambient, lights.key, lights.fill ] ) { if ( l ) { rig.push( [ l, l.intensity, l.position.clone() ] ); } }
    if ( lights.ambient ) { lights.ambient.intensity *= 0.35; }
    if ( lights.fill ) { lights.fill.intensity *= 0.5; }
    if ( lights.key ) {
      lights.key.intensity *= 0.95; lights.key.position.set( -0.4, 0.75, 1 ).multiplyScalar( 900 );
      if ( lights.key.shadow ) { shadowBias = lights.key.shadow.bias; lights.key.shadow.bias = -0.0006; }
    }
  }
  const canvasDark = C( T.canvasDark ), line = C( T.line ), top = C( T.scene.backdrop.top ), bottom = C( T.scene.backdrop.bottom );
  const view = new Group(); kit.follow( view, 'view' );
  const flat = new Group(); flat.scale.set( 1, -1, 1 ); view.add( flat );
  const wallMat = own( new MeshBasicMaterial( { toneMapped: false } ) );
  const wall = new Mesh( own( new PlaneGeometry( 9000, 5400 ) ), wallMat );
  wall.position.set( 417, -280, WALL_Z ); wall.userData.noPick = true; wall.renderOrder = -9; flat.add( wall );
  let dark = null;
  const set = d => {
    if ( d === dark ) { return; }
    dark = d;
    const edge = d ? canvasDark.clone().multiplyScalar( 0.55 ) : bottom;
    const centre = d ? canvasDark.clone().lerp( line, 0.1 ) : top;
    if ( wallMat.map ) { wallMat.map.dispose(); }
    wallMat.map = canvasTexture( 512, 308, ( g, w, h ) => {
      g.fillStyle = hex( edge ); g.fillRect( 0, 0, w, h );
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w * 0.09 );
      gr.addColorStop( 0, withAlpha( centre, 1 ) ); gr.addColorStop( 0.6, withAlpha( centre, 0.45 ) ); gr.addColorStop( 1, withAlpha( centre, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    wallMat.needsUpdate = true;
  };
  own( { dispose: () => { if ( wallMat.map ) { wallMat.map.dispose(); } } } );
  const update = () => set( darkProbe() );
  update();
  return {
    update,
    dispose() {
      if ( scene3 ) { scene3.environment = null; }
      for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); }
      if ( shadowBias !== null ) { lights.key.shadow.bias = shadowBias; }
      if ( envTarget ) { envTarget.dispose(); }
    }
  };
}

// =============================================================================================================================
// 상태 / 상변화: particles in a steel can
// =============================================================================================================================
function createContainerScreen( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const phase = kit.screenIndex === 1;
  const col = {
    metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
    plastic: C( T.scene.material.plastic.color ), emissive: C( T.scene.material.emissive.color ), energy: C( T.physics.energy ),
    positive: C( T.physics.positive ), water: C( T.physics.water ), line: C( T.line )
  };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
  const panelTitle = kit.node( 'panelTitle' );
  const env = studio( kit, own, () => { const c = panelTitle && paintColor( panelTitle.fill ); return c ? luminance( c ) > 0.5 : true; } );

  // ---- materials ----------------------------------------------------------------------------------------------------------
  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const mat = {
    steel: phys( col.metal, { metalness: 1, roughness: 0.32, envMapIntensity: 1.1 } ),
    steelInner: phys( col.metal.clone().multiplyScalar( 0.14 ), { metalness: 0.6, roughness: 0.6, envMapIntensity: 0.18 } ),
    steelBright: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.25 } ),
    lid: phys( col.metal.clone().multiplyScalar( 0.85 ), { metalness: 1, roughness: 0.26, envMapIntensity: 1.1 } ),
    grip: phys( col.metal.clone().lerp( col.plastic, 0.4 ), { metalness: 0.6, roughness: 0.55, envMapIntensity: 0.9 } ),
    glass: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.12, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
    rubber: phys( col.rubber, { metalness: 0, roughness: 0.62, clearcoat: 0.2 } ),
    paintRed: phys( col.positive, { metalness: 0.1, roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.15 } ),
    hose: phys( col.metal.clone().lerp( col.plastic, 0.5 ), { metalness: 0.15, roughness: 0.45, clearcoat: 0.4 } ),
    darkGlass: phys( col.rubber.clone().multiplyScalar( 0.6 ), { metalness: 0, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 } ),
    ice: phys( col.glass, { metalness: 0, roughness: ICE_PAINT.roughness, specularIntensity: ICE_PAINT.specular, transparent: true, opacity: ICE_PAINT.opacity,
      envMapIntensity: ICE_PAINT.env, toneMapped: false } ), // colour: PhET's ice picture (below)
    flameCore: own( new MeshBasicMaterial( { color: col.emissive, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ),
    flameOuter: own( new MeshBasicMaterial( { color: col.energy, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const mesh = ( geo, m, parent, opt = {} ) => { const o = shadowed( new Mesh( own( geo ), m ), opt.cast !== false, opt.recv !== false ); if ( opt.pos ) { o.position.copy( opt.pos ); } parent.add( o ); return o; };
  const frame = nodeId => { const root = new Group(); root.name = nodeId; kit.follow( root, nodeId ); const flat = new Group(); flat.scale.set( 1, -1, 1 ); root.add( flat ); return { root, flat }; };

  // ---- the can (layout px from PhET's own particle container node) -----------------------------------------------------------
  const pc = kit.node( 'particleContainer' );
  const pab = pc.particleAreaViewBounds;               // the model's particle area in layout px (x 0..W, y 0..initial height)
  const E = pc.modelViewTransform.matrix.entries;      // [ sx, 0, 0, 0, sy, 0, tx, ty, 1 ] (column-major, scale + translation)
  const mvt = { sx: E[ 0 ], sy: E[ 4 ], tx: E[ 6 ], ty: E[ 7 ] };
  const body = kit.node( 'containerBody' );
  const R = body.localBounds.width / 2;               // PhET's can: particle area + 5 px each side = 145 px
  const Rin = R - WALL;
  const cx = ( pab.minX + pab.maxX ) / 2;
  const rimY = pab.minY, floorY = pab.maxY, bottomY = floorY + 1.5;   // layout y (down)
  const alpha = Math.asin( ( R - CUTOUT.x ) / R );    // window half-angle: PhET's cutout spans x = 25 .. 265 of the 290 px can
  // PhET's cutout top at its side edges is 20 px under the rim ellipse's lower edge there, which is exactly where a 3D window edge
  // at depth zEdge shows (S zEdge below its true height): the true window top is 20 px under the rim
  const winTop = rimY + CUTOUT.y;
  const winBot = winTop + ( floorY - rimY - 2 * CUTOUT.y );                                               // cutout height = area - 40

  const can = frame( 'particleContainer' );
  const canStage = shearGroup( can.flat, S );
  const canAxis = new Group(); canAxis.position.set( cx, 0, 0 ); canStage.add( canAxis );
  {
    const SEG = 160, Y = y => -y;
    // 상변화: an inlet bore at the pump's injection point (the model's injection point sits on the left wall, where PhET's hose
    // connector meets the can): the wall is open there and a short bore tube lines the hole
    const inletY = phase ? kit.node( 'pump' ).translation.y + kit.node( 'hoseFarConnector' ).bounds.centerY : null;
    const back = ( b, r, y0, y1, sign ) => {
      if ( inletY === null ) { cylPatch( b, r, alpha, 2 * Math.PI - alpha, y0, y1, sign, SEG ); return; }
      const tc = 1.5 * Math.PI, d = Math.asin( INLET.z / r ), lo = Y( inletY + INLET.y ), hi = Y( inletY - INLET.y );
      cylPatch( b, r, alpha, tc - d, y0, y1, sign, SEG ); cylPatch( b, r, tc + d, 2 * Math.PI - alpha, y0, y1, sign, SEG );
      cylPatch( b, r, tc - d, tc + d, y0, lo, sign, SEG ); cylPatch( b, r, tc - d, tc + d, hi, y1, sign, SEG );
    };
    const outer = new Builder();
    back( outer, R, Y( bottomY ), Y( rimY ), 1 );                                               // back and sides
    cylPatch( outer, R, -alpha, alpha, Y( winTop ), Y( rimY ), 1, SEG );                       // band above the window
    cylPatch( outer, R, -alpha, alpha, Y( bottomY ), Y( winBot ), 1, SEG );                    // band below the window
    ringPatch( outer, Rin, R, 0, 2 * Math.PI, Y( rimY ), 1, SEG );                              // rim
    ringPatch( outer, 0.001, R, 0, 2 * Math.PI, Y( bottomY ), -1, SEG );                        // underside
    // window frame: jambs and the lintel / sill faces through the wall thickness
    jamb( outer, alpha, Rin, R, Y( winBot ), Y( winTop ), -1 );
    jamb( outer, -alpha, Rin, R, Y( winBot ), Y( winTop ), 1 );
    ringPatch( outer, Rin, R, -alpha, alpha, Y( winTop ), -1, SEG );
    ringPatch( outer, Rin, R, -alpha, alpha, Y( winBot ), 1, SEG );
    mesh( outer.geometry(), mat.steel, canAxis );
    const inner = new Builder();
    back( inner, Rin, Y( floorY ), Y( rimY ), -1 );
    cylPatch( inner, Rin, -alpha, alpha, Y( winTop ), Y( rimY ), -1, SEG );
    cylPatch( inner, Rin, -alpha, alpha, Y( floorY ), Y( winBot ), -1, SEG );
    ringPatch( inner, 0.001, Rin, 0, 2 * Math.PI, Y( floorY ), 1, SEG );                         // floor (the model's y = 0)
    mesh( inner.geometry(), mat.steelInner, canAxis );
    // glass pane in the window (thin, transparent: it never takes a press and shows the atoms through it)
    const pane = new Builder();
    cylPatch( pane, R - WALL / 2, -alpha, alpha, Y( winBot ), Y( winTop ), 1, SEG );
    const glass = new Mesh( own( pane.geometry() ), mat.glass ); glass.renderOrder = 5; canAxis.add( glass );
    if ( inletY !== null ) {
      // the duct through the wall: four faces between the outer and the inner wall (it faces the viewer edge-on, at the can's side)
      const dct = new Builder(), yc = Y( inletY ), z = INLET.z, h = INLET.y;
      const xo = -Math.sqrt( R * R - z * z ), xi = -Math.sqrt( Rin * Rin - z * z );
      const V = ( x, y, zz ) => new Vector3( x, y, zz );
      dct.quad( V( xo, yc - h, z ), V( xi, yc - h, z ), V( xi, yc + h, z ), V( xo, yc + h, z ), new Vector3( 0, 0, -1 ) );
      dct.quad( V( xo, yc - h, -z ), V( xi, yc - h, -z ), V( xi, yc + h, -z ), V( xo, yc + h, -z ), new Vector3( 0, 0, 1 ) );
      dct.quad( V( xo, yc + h, -z ), V( xi, yc + h, -z ), V( xi, yc + h, z ), V( xo, yc + h, z ), new Vector3( 0, -1, 0 ) );
      dct.quad( V( xo, yc - h, -z ), V( xi, yc - h, -z ), V( xi, yc - h, z ), V( xo, yc - h, z ), new Vector3( 0, 1, 0 ) );
      mesh( dct.geometry(), mat.steelInner, canAxis );
    }
  }

  // ---- atoms: one instanced mesh, model positions through PhET's model-view transform -----------------------------------------
  const atomMat = own( new MeshStandardMaterial( { roughness: 0.22, metalness: 0.0, envMapIntensity: 1.0 } ) );
  let atomDetail = -1, atomGeo = null;
  const atoms = new InstancedMesh( new SphereGeometry( 1, 8, 6 ), atomMat, MAX_ATOMS );
  atoms.frustumCulled = false; atoms.count = 0; atoms.castShadow = true; atoms.receiveShadow = false;
  canStage.add( atoms );
  own( { dispose: () => { atoms.geometry.dispose(); atoms.dispose(); } } );
  const setAtomDetail = d => {
    const lvl = d > 0.75 ? 2 : d > 0.4 ? 1 : 0;
    if ( lvl === atomDetail ) { return; }
    atomDetail = lvl;
    const old = atoms.geometry;
    atomGeo = new SphereGeometry( 1, [ 10, 14, 20 ][ lvl ], [ 7, 10, 14 ][ lvl ] );
    atoms.geometry = atomGeo;
    if ( old ) { old.dispose(); }
  };
  setAtomDetail( kit.quality ? kit.quality.detail : 1 );
  const m4 = new Matrix4(), tint = new Color(), pxPerPm = Math.abs( mvt.sx );
  let atom0Radius = null;
  // the drawn atom centres (canStage coordinates) for the V13 list row atomSet (PhET paints the atoms on a canvas: no 2D node per atom)
  const atomPts = [];
  const atomSet = new Group(); atomSet.name = 'atomSet'; canStage.add( atomSet );
  const updateAtoms = list => {
    const n = Math.min( MAX_ATOMS, list ? list.length : 0 );
    atomPts.length = n;
    for ( let i = 0; i < n; i++ ) {
      const a = list[ i ];
      const r = atomDiscRadius( a.radius, pxPerPm );
      const x = mvt.tx + mvt.sx * a.position.x, y = mvt.ty + mvt.sy * a.position.y; // layout px (y down)
      m4.makeScale( r, r, r ).setPosition( x, -y, atomDepth( a, H_DZ ) );
      atoms.setMatrixAt( i, m4 );
      if ( atomPts[ i ] ) { atomPts[ i ].set( x, -y, atomDepth( a, H_DZ ) ); } else { atomPts[ i ] = new Vector3( x, -y, atomDepth( a, H_DZ ) ); }
      if ( a.color ) { tint.setRGB( a.color.r / 255, a.color.g / 255, a.color.b / 255, SRGBColorSpace ); atoms.setColorAt( i, tint ); }
      if ( i === 0 ) { atom0Radius = r; }
    }
    atoms.count = n;
    atoms.instanceMatrix.needsUpdate = true;
    if ( atoms.instanceColor ) { atoms.instanceColor.needsUpdate = true; }
  };

  // ---- lid ------------------------------------------------------------------------------------------------------------------
  const lidNode = kit.node( 'lidEllipse' );
  const lidRx = lidNode.localBounds.width / 2;        // the lid ellipse is drawn about (rx, 0) in its own frame
  const lidF = frame( 'lidEllipse' );
  const lidStage = shearGroup( lidF.flat, S );
  const lidLane = new Group(); lidStage.add( lidLane ); // (rx, S z, z): a depth lane that keeps the z-plane on PhET's ellipse
  const R_LID = Rin - 0.75;
  {
    mesh( new CylinderGeometry( R_LID, R_LID, LID_T, 128, 1 ), mat.lid, lidLane, { pos: new Vector3( 0, LID_LIFT + LID_T / 2, 0 ) } );
    // rolled edge so the plate does not read as a paper disc (its underside stays on the lid line)
    mesh( new TorusGeometry( R_LID - 1.1, 1, 8, 128 ), mat.steelBright, lidLane, { pos: new Vector3( 0, LID_LIFT + 1, 0 ) } ).rotation.x = Math.PI / 2;
  }
  let grip = null, handle = null, handleMark = null;
  if ( phase ) {
    // grip plate = PhET's handle-area ellipse (0.8 x the lid, the only part of the lid PhET drags)
    const gripNode = kit.node( 'gripArea' );
    const rg = gripNode.localBounds.width / 2 - 0.25;
    grip = new Group(); lidLane.add( grip );
    mesh( new CylinderGeometry( rg, rg, GRIP_T, 128, 1 ), mat.grip, grip, { pos: new Vector3( 0, LID_LIFT + LID_T + GRIP_T / 2, 0 ) } );
    // handle: PhET's HandleNode spans layout y -16 .. +5 around the lid line and x 123 .. 167; a U handle standing on the grip
    // plate at depth zh so that its foot shows 5 px below the line and its top 16 px above (shear S)
    const hb = kit.node( 'lidHandle' ).bounds;         // in the lid ellipse's frame (y down)
    const FOOT = LID_LIFT + LID_T + GRIP_T;
    const zh = ( hb.maxY + FOOT ) / S;                  // foot at Y = FOOT, shown at -hb.maxY: FOOT - S zh = -hb.maxY
    const hTop = -hb.minY + S * zh;                     // top of the grip bar (true Y)
    const hw = hb.width, post = 2.2, barR = 2.6;
    handle = new Group(); handle.position.set( hb.centerX - lidRx, 0, zh ); lidLane.add( handle );
    for ( const sx of [ -1, 1 ] ) {
      mesh( new CylinderGeometry( post, post * 1.3, hTop - barR - FOOT, 20 ), mat.steelBright, handle, { pos: new Vector3( sx * ( hw / 2 - barR - 1 ), FOOT + ( hTop - barR - FOOT ) / 2, 0 ) } );
    }
    const bar = mesh( new CylinderGeometry( barR, barR, hw - 2, 24 ), mat.rubber, handle, { pos: new Vector3( 0, hTop - barR, 0 ) } );
    bar.rotation.z = Math.PI / 2;
    handleMark = new Group(); handleMark.position.set( hb.centerX - lidRx, -( hb.centerY ), 0 ); lidLane.add( handleMark ); // V13 anchor (z = 0 plane)
  }

  // ---- heater / cooler bucket ----------------------------------------------------------------------------------------------
  const heaterNode = kit.node( 'heater' );
  const bucketNode = kit.node( 'bucket' ), rimNode = kit.node( 'heaterRim' );
  const hF = frame( 'heater' );
  const hStage = shearGroup( hF.flat, S_HEATER );
  const bucketTopW = rimNode.localBounds.width - 2;    // stroke 1 each side: 120
  const bTop = { x: bucketTopW / 2, y: 3, r: bucketTopW / 2 };          // HeaterCoolerFront: opening centre (60, 3), radius 60
  const bBot = { y: 104.5 - S_HEATER * ( bucketTopW / 2 - 12 ), r: bucketTopW / 2 - 12 }; // radius 48; its front edge shows at PhET's 104.5
  const LIP = 2.5, bMaxR = bTop.r + LIP * 0.4;
  // depth lane: PhET draws the heater over the can, flame and ice rising in front of the can's foot; in 3D the bucket stands in a
  // lane in front of the can (its back stays 8 px in front of the can's front), shown at the same place (shear compensated)
  const hScale = scaleOf( heaterNode ) / scaleOf( pc ) || 1;
  const zHeater = ( R + 8 ) / hScale + bTop.r + LIP;
  const heaterLane = new Group(); heaterLane.position.set( 0, S_HEATER * zHeater, zHeater ); hStage.add( heaterLane );
  const bucket = new Group(); bucket.position.set( bTop.x, 0, 0 ); heaterLane.add( bucket );
  {
    const t = 2.2, lip = LIP;
    const prof = [
      [ 0.001, -bBot.y ], [ bBot.r - 3, -bBot.y ], [ bBot.r, -bBot.y + 3 ], [ bTop.r, -bTop.y ], [ bTop.r + lip * 0.4, -bTop.y + lip * 0.4 ],
      [ bTop.r, -bTop.y + lip ], [ bTop.r - t, -bTop.y ], [ bBot.r - t, -bBot.y + t ], [ 0.001, -bBot.y + t ]
    ].map( ( [ r, y ] ) => new Vector2( r, y ) );
    mesh( new LatheGeometry( prof, 96 ), mat.steel, bucket );
    // burner grate at the bottom of the bowl
    const grate = mesh( new TorusGeometry( bBot.r * 0.55, 1.6, 10, 48 ), mat.rubber, bucket, { pos: new Vector3( 0, -bBot.y + t + 1.8, 0 ) } );
    grate.rotation.x = Math.PI / 2;
  }
  // flame: three tongues (core + mantle), base inside the bowl, tip height from the model (PhET: image top = 9 - heat x 84 x 0.85)
  const flame = new Group(); bucket.add( flame );
  const tongues = [];
  {
    const prof = [ [ 0.001, 0 ], [ 0.7, 0.05 ], [ 0.95, 0.3 ], [ 0.92, 0.5 ], [ 0.7, 0.72 ], [ 0.36, 0.9 ], [ 0.001, 1 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
    const geo = own( new LatheGeometry( prof, 28 ) );
    for ( const [ x, z, w, h ] of [ [ 0, 0, 24, 1 ], [ -20, 5, 17, 0.8 ], [ 20, -4, 17, 0.84 ], [ 8, 17, 14, 0.66 ], [ -9, -16, 14, 0.7 ], [ -26, -10, 11, 0.58 ], [ 26, 9, 11, 0.6 ] ] ) {
      const outer = new Mesh( geo, mat.flameOuter ), core = new Mesh( geo, mat.flameCore );
      outer.renderOrder = 6; core.renderOrder = 7;
      flame.add( outer, core );
      tongues.push( { outer, core, x, z, w, h } );
    }
  }
  // ice: a heap of cubes stacked like PhET's ice picture (a mound about 99 x 79 px of tilted blue cubes, three or four across and wide
  // up to near its top; the picture rises by heat x 79 x 0.85). Three layers: 3 x 2 at the bottom (z -13 and 13), 3 across on them
  // (z 0, each on the two below it), 2 on top (each on two of those); 22 px cubes 26 px apart across and 23 px apart up (a cube turned up
  // to 0.12 rad reaches 12.2 px across and 11.4 px up), so no cube cuts another and none floats; 74 px wide, inside the bowl at its
  // deepest (radius 48 at the bottom). The colour is the median of PhET's ice picture (kit.pictureColour: opaque, non-outline pixels),
  // read at run time, painted by ICE_PAINT.
  const ice = new Group(); bucket.add( ice );
  const iceNode = kit.node( 'ice' );
  {
    const iceColour = iceNode ? kit.pictureColour( iceNode, { stat: 'median' } ) : null; // null: unreadable picture, the glass colour stays
    if ( iceColour ) { mat.ice.color.copy( iceColour ).multiplyScalar( ICE_PAINT.gain ); }
    const CUBE = 22, DX = 26, DY = 23;
    const cube = own( new RoundedBoxGeometry( CUBE, CUBE, CUBE, 3, 3 ) );
    const heap = [];
    for ( const z of [ -13, 13 ] ) { for ( const x of [ -DX, 0, DX ] ) { heap.push( [ x, CUBE / 2, z ] ); } }
    for ( const x of [ -DX, 0, DX ] ) { heap.push( [ x, CUBE / 2 + DY, 0 ] ); }
    for ( const x of [ -DX / 2, DX / 2 ] ) { heap.push( [ x, CUBE / 2 + 2 * DY, 0 ] ); }
    heap.forEach( ( [ x, y, z ], i ) => {
      const ry = [ 0.1, -0.08, 0.12, -0.06, 0.09, -0.11 ][ i % 6 ];
      const c = new Mesh( cube, mat.ice ); c.position.set( x, y, z ); c.rotation.set( ry * 0.25, ry, ry * 0.2 ); c.castShadow = true; c.renderOrder = 4; ice.add( c );
    } );
  }
  const iceTopLocal = 22 / 2 + 2 * 23 + 11.4;          // heap height above its base (top cubes' corners)

  // ---- 상변화: gauge housing and pipe, pump, hose ---------------------------------------------------------------------------
  let gauge = null, pump = null;
  if ( phase ) {
    const gF = frame( 'gauge' );
    const gStage = shearGroup( gF.flat, S );
    const lane = new Group(); gStage.add( lane );
    const dial = kit.node( 'gaugeDial' ), conn = kit.node( 'gaugeConnector' ), ext = kit.node( 'gaugeExtension' ), collar = kit.node( 'gaugeCollar' );
    const dialR = dial.bounds.width / 2;               // 41 px (radius 80 x scale 0.5 + background line)
    const dialC = dial.bounds.center;
    const pipeR = 8;                                    // DialGaugeNode connector: 16 px thick
    const cT = conn.translation;                        // connector origin in the gauge frame
    const pipeX0 = cT.x, pipeY = cT.y + 3;              // horizontal pipe centre line (connector y -5 .. 11)
    const pipeX1 = cT.x + ext.rectX + ext.rectWidth / 2; // vertical pipe centre line (the extension rectangle's middle)
    // housing: a steel case behind the 2D dial face and a bezel ring just outside it
    const housing = new Group(); lane.add( housing );
    housing.position.set( dialC.x, -dialC.y, 0 );
    mesh( new CylinderGeometry( dialR + 1.5, dialR + 3, 12, 64 ), mat.steel, housing, { pos: new Vector3( 0, 0, -7 ) } ).rotation.x = Math.PI / 2;
    mesh( new TorusGeometry( dialR + 1.6, 2.4, 14, 72 ), mat.steelBright, housing, { pos: new Vector3( 0, 0, -0.5 ) } );
    // collar (PhET's grey sleeve) and the pipe, rebuilt when the elbow height changes
    const cb = collar.localBounds, ct = collar.translation;
    const sleeve = mesh( new CylinderGeometry( cb.height / 2, cb.height / 2, cb.width, 32 ), mat.steelBright, lane, { pos: new Vector3( ct.x + cb.centerX, -( ct.y + cb.centerY ), 0 ) } );
    sleeve.rotation.z = Math.PI / 2;
    const pipeMesh = new Mesh( new BufferGeometry(), mat.steel ); shadowed( pipeMesh ); lane.add( pipeMesh );
    own( { dispose: () => pipeMesh.geometry.dispose() } );
    let builtH = -1;
    const zg = { value: 0, front: 0 };
    gauge = {
      root: gF.root, lane, dialR, pipeR, dialC,
      update( exploded ) {
        const H = ext.rectHeight;                      // PhET's elbow height (follows the lid until the can explodes)
        if ( Math.abs( H - builtH ) > 0.05 ) {
          builtH = H;
          const yBottom = cT.y + ext.rectY + H;        // bottom of PhET's extension in the gauge frame (y down)
          const pts = [ new Vector3( pipeX0 - 2, -pipeY, 0 ), new Vector3( pipeX1, -pipeY, 0 ), new Vector3( pipeX1, -yBottom, 0 ) ];
          const g = new TubeGeometry( roundedPath( pts, 10 ), 48, pipeR, 20, false );
          const capGeo = new CircleGeometry( pipeR, 20 ); capGeo.rotateX( Math.PI / 2 ); capGeo.translate( pipeX1, -yBottom, 0 );
          const old = pipeMesh.geometry; pipeMesh.geometry = mergeGeometries( [ g.toNonIndexed(), capGeo.toNonIndexed() ] ); old.dispose(); g.dispose(); capGeo.dispose();
          gauge.top = -( pipeY - pipeR ); gauge.bottom = -yBottom;
        }
        // depth lane: the pipe foot sits on the lid surface. PhET keeps the extension's foot 4.25 px above the lid line, which
        // with the shear S is the lid surface at depth zg = -4.25 / S (behind the lid centre). Exploded: in front of everything.
        const z = exploded ? zg.front : zg.value;
        lane.position.set( 0, S * z, z );
      },
      zg
    };
    // the foot of the extension relative to the lid line (layout px, both nodes in the particle container's frame)
    const footY = kit.node( 'gauge' ).translation.y + cT.y + ext.rectY + ext.rectHeight;
    zg.value = Math.max( -60, Math.min( 0, ( footY - lidNode.translation.y ) / S ) ); // -28.3 (the foot is 4.25 px above the line)
    zg.front = R + 2 * R_LID + 60;                     // in front of the flying lid's lane

    // pump (BicyclePumpNode, frame origin at the base's bottom centre)
    const pF = frame( 'pump' );
    const pStage = shearGroup( pF.flat, S );
    const bodyN = kit.node( 'pumpBody' ), coneN = kit.node( 'pumpCone' ), baseN = kit.node( 'pumpBase' ), handleN = kit.node( 'pumpHandle' );
    const shaftN = kit.node( 'pumpShaft' ), hoseN = kit.node( 'hose' ), farN = kit.node( 'hoseFarConnector' ), nearN = kit.node( 'hoseNearConnector' );
    const ind = kit.node( 'pumpIndicator' );
    const bb = bodyN.bounds, cb2 = coneN.bounds, ba = baseN.bounds;
    const bodyR = bb.width / 2;
    {
      // base: rounded slab whose front-bottom edge is PhET's base bottom line
      const bw = ba.width, bh = 11, bd = 44;
      mesh( new RoundedBoxGeometry( bw, bh, bd, 4, 4 ), mat.steel, pStage, { pos: new Vector3( 0, S * bd / 2 + bh / 2, 0 ) } );
      // cone (PhET: top radius 1.2 x body/2, bottom 2 x body/2)
      const coneTop = -cb2.minY - 4, coneBot = S * bd / 2 + bh - 1;
      mesh( new CylinderGeometry( bodyR * 1.2, bodyR * 2, coneTop - coneBot, 40 ), mat.steel, pStage, { pos: new Vector3( 0, ( coneTop + coneBot ) / 2, 0 ) } );
      // red body (open top), from inside the cone to PhET's body top, and its dark top collar with the shaft hole
      const bodyTop = -bb.minY, bodyBot = coneTop - 6;
      mesh( new CylinderGeometry( bodyR, bodyR, bodyTop - bodyBot, 40, 1, true ), mat.paintRed, pStage, { pos: new Vector3( 0, ( bodyTop + bodyBot ) / 2, 0 ) } );
      const capProf = [ [ 2.4, bodyTop - 3 ], [ bodyR + 0.6, bodyTop - 3 ], [ bodyR + 0.8, bodyTop - 1.5 ], [ bodyR + 0.6, bodyTop ], [ 2.4, bodyTop ], [ 2.4, bodyTop - 3 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
      mesh( new LatheGeometry( capProf, 40 ), mat.rubber, pStage );
      // fittings (PhET's two hose connectors) and the hose (PhET's cubic, 4 px stroke)
      const fit = ( n, x0, x1 ) => { const y = -n.bounds.centerY, r = n.bounds.height / 2; const f = mesh( new CylinderGeometry( r, r, x1 - x0, 24 ), mat.steelBright, pStage, { pos: new Vector3( ( x0 + x1 ) / 2, y, 0 ) } ); f.rotation.z = Math.PI / 2; return f; };
      const near = nearN.bounds, far = farN.bounds;
      fit( nearN, 0, near.maxX );                      // from the body axis out to PhET's connector end
      const wallX = cx - kit.node( 'pump' ).translation.x - R; // the can's outer wall in the pump frame (x)
      fit( farN, far.minX, wallX );                    // ends on the can's outer wall, at the inlet bore
      const seg = hoseN.shape.subpaths[ 0 ].segments[ 0 ];   // PhET's hose: one cubic (start, control1, control2, end)
      const pt = k => seg[ k ] || seg[ `_${k}` ];
      const P = v => new Vector3( v.x, -v.y, 0 );
      const curve = new CubicBezierCurve3( P( pt( 'start' ) ), P( pt( 'control1' ) ), P( pt( 'control2' ) ), P( pt( 'end' ) ) );
      mesh( new TubeGeometry( curve, 64, 2.2, 12, false ), mat.hose, pStage );
    }
    // remaining-capacity bar: a dark curved window on the body, one lit segment per PhET segment (visibility and opacity copied)
    const indicator = new Group(); pStage.add( indicator );
    const segs = [];
    {
      const back = ind.children[ 0 ], it = ind.translation.plus( back.translation );
      const w = back.rectWidth, h = back.rectHeight;
      const half = Math.asin( Math.min( 0.95, ( w / 2 ) / ( bodyR + 0.3 ) ) );
      const zc = bodyR + 0.3;                          // curved window just proud of the body
      const win = new Builder(); cylPatch( win, bodyR + 0.3, -half, half, -( it.y + h ), -it.y, 1, 64 );
      mesh( win.geometry(), mat.darkGlass, indicator );
      indicator.position.set( it.x + w / 2, S * zc, 0 ); // compensate the shear so the window shows where PhET's bar is
      const segMat = own( new MeshStandardMaterial( { color: col.metal, roughness: 0.4, metalness: 0.2 } ) );
      for ( let k = 1; k < ind.children.length; k++ ) {
        const r = ind.children[ k ];
        const b = new Builder(); cylPatch( b, bodyR + 0.55, -half * 0.8, half * 0.8, -( it.y + r.y + r.rectY + r.rectHeight ), -( it.y + r.y + r.rectY ), 1, 48 );
        const m = new Mesh( own( b.geometry() ), own( segMat.clone() ) ); m.material.transparent = true; m.userData.noPick = true; indicator.add( m );
        segs.push( { m, node: r } );
      }
    }
    // handle (the draggable: PhET's grab rectangle = the handle's local bounds) and shaft (not grabbable in PhET, so not part of the
    // draggable's outline), both moved with PhET's handle; their opacity copies PhET's (0.45 while the pump is disabled: lid below
    // the injection point or the can burst), so a disabled handle looks faded and, being see-through, is not a press target
    const handleG = new Group(); pStage.add( handleG );
    const shaftG = new Group(); pStage.add( shaftG );
    const hb = handleN.bounds;                          // in the pump frame
    const hw = hb.width, hh = hb.height, hd = 14;
    const handleMetal = phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.25, transparent: true } );
    const handleRubber = phys( col.rubber, { metalness: 0, roughness: 0.62, clearcoat: 0.2, transparent: true } );
    const shaftMetal = phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.25, transparent: true } );
    {
      mesh( new RoundedBoxGeometry( hw * 0.34, hh, hd, 3, 3 ), handleMetal, handleG );
      for ( const sx of [ -1, 1 ] ) {
        const len = hw / 2 - hw * 0.17;              // from the hub to PhET's handle end
        const g = mesh( capsuleLike( hh / 2, len ), handleRubber, handleG, { pos: new Vector3( sx * ( hw / 2 - len / 2 ), 0, 0 ) } );
        g.rotation.z = Math.PI / 2;
      }
      const sh = shaftN.localBounds;
      mesh( new CylinderGeometry( sh.width / 2, sh.width / 2, sh.height, 16 ), shaftMetal, shaftG, { pos: new Vector3( 0, -hh / 2 - sh.height / 2, 0 ) } );
    }
    pump = {
      handleG, hb, segs, stage: pStage, bodyC: bb.centerY,
      update() {
        const b = handleN.bounds;                       // PhET moves the handle (and the shaft) with the drag
        handleG.position.set( b.centerX, -b.centerY, 0 );
        shaftG.position.copy( handleG.position );
        const op = handleN.opacity, sop = shaftN.opacity;
        handleMetal.opacity = handleRubber.opacity = op; shaftMetal.opacity = sop;
        for ( const s of segs ) {
          const on = s.node.visible && s.node.opacity > 0.01;
          s.m.visible = on;
          if ( on ) { const c = paintColor( s.node.fill ); if ( c ) { s.m.material.color.copy( c ); } s.m.material.opacity = s.node.opacity; }
        }
      }
    };
  }

  // ---- registrations (truth.json objects) -----------------------------------------------------------------------------------
  kit.register( 'container', canStage, { anchor: [ cx, -( rimY + bottomY + S * R ) / 2, 0 ] } );
  kit.register( 'containerWidth', canAxis, { anchor: [ 0, 0, 0 ], value: () => 2 * R * scaleOf( pc ) } );
  kit.register( 'lid', lidF.root, { anchor: [ lidRx, 0, 0 ] } ); // follows PhET's lid ellipse (moves with the container height, spins when it bursts)
  const bucketShownTop = bTop.y - LIP - S_HEATER * bMaxR, bucketShownBottom = bBot.y + S_HEATER * bBot.r;
  kit.register( 'heater', bucket, { anchor: [ 0, -( bucketShownTop + bucketShownBottom ) / 2, 0 ] } );
  kit.register( 'heaterWidth', hStage, { anchor: [ bTop.x, 0, 0 ], value: () => 2 * bMaxR * scaleOf( heaterNode ) } );
  kit.register( 'flame', flame, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'iceStack', ice, { anchor: [ 0, 0, 0 ] } );
  if ( pump ) { kit.register( 'pump', pump.stage, { anchor: [ 0, -pump.bodyC, 0 ] } ); }
  kit.register( 'atomSet', atomSet, { anchor: [ 0, 0, 0 ], points: () => atomPts } );
  kit.register( 'atoms', atoms, { anchor: [ cx, -( rimY + floorY ) / 2, 0 ], value: () => ( atom0Radius === null ? null : 2 * atom0Radius * scaleOf( pc ) ) } );
  if ( phase ) {
    kit.register( 'lidGrip', grip, { anchor: [ 0, 0, 0 ], draggable: true, node: 'gripArea' } );
    // width of the grip plate's box as scenery measures a node's bounds: the plate shows as an ellipse (rg, S rg), its 2rg x 2S rg box
    // turned by the lid's 2D rotation (it spins when the can bursts) and boxed again
    const gripShownWidth = () => { const e = lidF.root.matrixWorld.elements, phi = Math.atan2( e[ 1 ], e[ 0 ] ), rg = grip.children[ 0 ].geometry.parameters.radiusTop; return ( 2 * rg * Math.abs( Math.cos( phi ) ) + 2 * S * rg * Math.abs( Math.sin( phi ) ) ) * scaleOf( lidNode ); };
    kit.register( 'lidGripWidth', grip.children[ 0 ], { anchor: [ 0, 0, 0 ], value: gripShownWidth } );
    kit.register( 'lidHandle', handleMark, { anchor: [ 0, 0, 0 ] } ); // the handle meshes belong to the lid's registration
    kit.register( 'gauge', gauge.root, { anchor: [ 0, 0, 0 ] } );     // follows PhET's dial (spins and flies when the can bursts)
    kit.register( 'gaugeHousing', gauge.lane, { anchor: [ gauge.dialC.x, -gauge.dialC.y, 0 ] } ); // the depth lane, compensated for the shear
    kit.register( 'gaugePipe', gauge.lane.children[ 2 ], { anchor: [ 0, 0, 0 ], value: () => ( gauge.top - gauge.bottom ) * scaleOf( kit.node( 'gauge' ) ) } );
    kit.register( 'pumpHandle', pump.handleG, { anchor: [ 0, 0, 0 ], draggable: true, node: 'pumpHandle' } );
    kit.register( 'pumpHandleWidth', pump.handleG.children[ 0 ], { anchor: [ 0, 0, 0 ], value: () => pump.hb.width * scaleOf( kit.node( 'pump' ) ) } );
  }

  // flame / ice height: PhET's image top (layout px of the heater frame, y down) = 9 - |heat| x imageHeight x 0.85
  const fireImgH = kit.node( 'fire' ).localBounds.height, iceImgH = kit.node( 'ice' ).localBounds.height;
  const bowlBottom = -bBot.y + 4;

  return {
    update( k ) {
      env.update();
      setAtomDetail( k.quality ? k.quality.detail : 1 );
      updateAtoms( k.read( 'atoms' ) );
      const exploded = !!k.read( 'exploded' );
      // lid lane: inside the can normally; once the can has burst the spinning lid flies in front of it (PhET draws it behind the
      // can body; in 3D a spinning plate would cut the rim, so it moves to a lane in front, shown at the same place)
      const zl = exploded ? R + R_LID + 20 : 0;
      lidLane.position.set( lidRx, S * zl, zl );
      // heater: flame for heat > 0, ice for heat < 0, the model's amount (PhET HeaterCoolerBack)
      const heat = k.read( 'heat' ) || 0;
      flame.visible = heat > 0; ice.visible = heat < 0;
      if ( heat > 0 ) {
        const tip = -( 9 - heat * fireImgH * 0.85 );   // flat Y of the tallest tongue's tip = the top of PhET's flame image
        const hMax = Math.max( 4, tip - bowlBottom );
        for ( const t of tongues ) {
          const h = hMax * t.h, w = t.w * ( 0.55 + 0.45 * heat );
          t.outer.scale.set( w, h, w ); t.outer.position.set( t.x, bowlBottom, t.z );
          t.core.scale.set( w * 0.55, h * 0.7, w * 0.55 ); t.core.position.set( t.x, bowlBottom, t.z );
        }
        mat.flameOuter.opacity = 0.35 + 0.35 * heat; mat.flameCore.opacity = 0.5 + 0.4 * heat;
      }
      if ( heat < 0 ) {
        const top = -( 9 - ( -heat ) * iceImgH * 0.85 );
        ice.position.y = Math.max( bowlBottom, top - iceTopLocal );
      }
      if ( gauge ) { gauge.update( exploded ); }
      if ( pump ) { pump.update(); }
    },
    dispose() {
      env.dispose();
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}

/** A capsule-like rubber grip: a cylinder of radius r and length len with rounded (spherical) ends, along y. */
function capsuleLike( r, len ) {
  const body = new CylinderGeometry( r, r, Math.max( 0.1, len - 2 * r * 0.5 ), 24, 1, true );
  const top = new SphereGeometry( r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ); top.scale( 1, 0.5, 1 ); top.translate( 0, ( len - r ) / 2, 0 );
  const bot = new SphereGeometry( r, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2 ); bot.scale( 1, 0.5, 1 ); bot.translate( 0, -( len - r ) / 2, 0 );
  const g = mergeGeometries( [ body.toNonIndexed(), top.toNonIndexed(), bot.toNonIndexed() ] );
  body.dispose(); top.dispose(); bot.dispose();
  return g;
}

// =============================================================================================================================
// 상호작용: two atoms, push pin, force arrows (the atomic-interactions scene on this sim's 상호작용 screen)
// =============================================================================================================================
const GAP = 3;
const HEAD_R = ARROW.headWidth / 2;
const PIN = { rise: 22, len: 27, tilt: new Vector3( -15, 17, 16 ).normalize() };

function createInteractions( kit ) {
  const T = kit.tokens;
  const C = s => new Color( s );
  const col = {
    positive: C( T.physics.positive ), metal: C( T.scene.material.metal.color ), forceA: C( T.physics.forceA ), forceB: C( T.physics.forceB ),
    energy: C( T.physics.energy ), neutron: C( T.physics.neutron )
  };
  const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
  const disposables = [];
  const own = o => { disposables.push( o ); return o; };
  const env = studio( kit, own, () => { const c = paintColor( kit.node( 'xLabel' ).fill ); return c ? luminance( c ) > 0.5 : true; } );

  const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
  const ballMat = () => phys( col.neutron.clone(), { metalness: 0, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 } );
  const arrowMat = c => phys( c, { metalness: 0.05, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18, envMapIntensity: 0.8 } );
  const mat = {
    steel: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.2 } ),
    pinHead: phys( col.positive, { metalness: 0, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 } ),
    attractive: arrowMat( paintColor( kit.node( 'fixedAttr' ).fill ) || col.forceB.clone() ),
    repulsive: arrowMat( paintColor( kit.node( 'fixedRep' ).fill ) || col.energy.clone() ),
    total: arrowMat( paintColor( kit.node( 'fixedTotal' ).fill ) || col.forceA.clone() )
  };
  const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
  const frame = nodeId => { const root = new Group(); root.name = nodeId; kit.follow( root, nodeId ); const flat = new Group(); flat.scale.set( 1, -1, 1 ); root.add( flat ); return { root, flat }; };

  const sphereGeo = own( new SphereGeometry( 1, 72, 54 ) );
  const makeAtom = ( nodeId, circleId ) => {
    const f = frame( nodeId );
    const lane = new Group(); f.flat.add( lane );
    const m = ballMat();
    const ball = shadowed( new Mesh( sphereGeo, m ) ); ball.name = nodeId; lane.add( ball );
    return { ...f, lane, ball, m, node: kit.node( nodeId ), circle: kit.node( circleId ), fill: null, R: 1 };
  };
  const fixed = makeAtom( 'fixedAtom', 'fixedCircle' ), movable = makeAtom( 'movableAtom', 'movableCircle' );

  const pinMark = new Group(); fixed.flat.add( pinMark );
  const pin = new Group(); pinMark.add( pin );
  {
    const needle = shadowed( new Mesh( own( new CylinderGeometry( 0.65, 0.65, 13, 12 ) ), mat.steel ) ); needle.position.y = 2 + 6.5; pin.add( needle );
    const tip = shadowed( new Mesh( own( new ConeGeometry( 0.65, 2, 12 ) ), mat.steel ) ); tip.rotation.x = Math.PI; tip.position.y = 1; pin.add( tip );
    const prof = [ [ 0, 0 ], [ 4.2, 0 ], [ 4.6, 0.8 ], [ 3, 2.2 ], [ 2.5, 6.4 ], [ 4.9, 8.4 ], [ 5.2, 9.8 ], [ 4.7, 11 ], [ 2.5, 11.7 ], [ 0, 11.9 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
    const head = shadowed( new Mesh( own( new LatheGeometry( prof, 40 ) ), mat.pinHead ) ); head.position.y = 15; pin.add( head );
    pin.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), PIN.tilt );
  }

  const tailGeo = own( new CylinderGeometry( 1, 1, 1, 36, 1 ) ); tailGeo.rotateZ( -Math.PI / 2 ); tailGeo.translate( 0.5, 0, 0 );
  const headGeo = own( new ConeGeometry( 1, 1, 48, 1 ) ); headGeo.rotateZ( -Math.PI / 2 ); headGeo.translate( 0.5, 0, 0 );
  const makeArrow = ( parent, m, name ) => {
    const g = new Group(); g.name = name; parent.add( g );
    const tail = shadowed( new Mesh( tailGeo, m ) ), head = shadowed( new Mesh( headGeo, m ) );
    g.add( tail, head );
    const a = { g, tail, head, tip: 0 };
    a.set = ( shape, z ) => {
      a.tip = shape ? shape.tip : 0;
      tail.visible = head.visible = !!shape;
      if ( !shape ) { return; }
      const L = shape.length, hh = shape.headHeight, inset = Math.min( 0.5, hh / 2 );
      g.position.set( 0, 0, z ); g.scale.set( Math.sign( shape.tip ), 1, 1 );
      tail.scale.set( L - hh + inset, shape.tailWidth / 2, shape.tailWidth / 2 );
      head.position.x = L - hh; head.scale.set( hh, shape.headWidth / 2, shape.headWidth / 2 );
    };
    return a;
  };
  const arrowSet = nodeId => {
    const f = frame( nodeId );
    return { ...f, node: kit.node( nodeId ), attractive: makeArrow( f.flat, mat.attractive, 'attractive' ), repulsive: makeArrow( f.flat, mat.repulsive, 'repulsive' ), total: makeArrow( f.flat, mat.total, 'total' ) };
  };
  const arrows = { fixed: arrowSet( 'fixedAtom' ), movable: arrowSet( 'movableAtom' ) };

  kit.register( 'fixedAtom', fixed.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'fixedSize', fixed.ball, { anchor: [ 0, 0, 0 ], value: () => 2 * fixed.R * scaleOf( fixed.node ) } );
  kit.register( 'pushPin', pinMark, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'fixedArrows', arrows.fixed.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'movableArrows', arrows.movable.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'movableAtom', movable.root, { anchor: [ 0, 0, 0 ], draggable: true, node: 'movableAtom', value: () => kit.read( 'movablePos' ).x } );
  kit.register( 'movableSize', movable.ball, { anchor: [ 0, 0, 0 ], value: () => 2 * movable.R * scaleOf( movable.node ) } );
  for ( const atom of [ 'fixed', 'movable' ] ) {
    const set = arrows[ atom ], s = () => scaleOf( set.node );
    kit.register( `${atom}Attr`, set.attractive.g, { anchor: [ 0, 0, 0 ], value: () => Math.abs( set.attractive.tip ) * s() } );
    kit.register( `${atom}AttrOn`, set.attractive.g, { anchor: [ 0, 0, 0 ] } );
    kit.register( `${atom}Rep`, set.repulsive.g, { anchor: [ 0, 0, 0 ], value: () => Math.abs( set.repulsive.tip ) * s() } );
    kit.register( `${atom}RepOn`, set.repulsive.g, { anchor: [ 0, 0, 0 ] } );
    kit.register( `${atom}Total`, set.total.g, { anchor: [ 0, 0, 0 ], value: () => set.total.tip * s() } );
  }

  const pinNode = kit.node( 'pin' );
  const tint = a => {
    const f = a.circle.fill;
    if ( f !== a.fill ) { a.fill = f; const c = paintColor( f ); if ( c ) { a.m.color.copy( c ); } }
  };

  return {
    update( k ) {
      env.update();
      fixed.R = drawnAtomRadius( k.read( 'fixedRadius' ) ); movable.R = drawnAtomRadius( k.read( 'movableRadius' ) );
      fixed.ball.scale.setScalar( fixed.R ); movable.ball.scale.setScalar( movable.R );
      tint( fixed ); tint( movable );
      const zMovArrows = movable.R + HEAD_R + GAP, zFixArrows = -zMovArrows;
      const zFixed = zFixArrows - HEAD_R - GAP - PIN.rise - GAP - fixed.R;
      movable.lane.position.z = 0; fixed.lane.position.z = zFixed;
      const Rf = fixed.R, pb = pinNode.bounds, ft = fixed.node.translation;
      const cx = pb.maxX - ft.x, cy = -( pb.maxY - ft.y );
      const zs = zFixed + Math.sqrt( Math.max( 0, Rf * Rf - cx * cx - cy * cy ) );
      const nrm = new Vector3( cx, cy, zs - zFixed ).normalize();
      pinMark.position.set( pb.centerX - ft.x, -( pb.centerY - ft.y ), 0 );
      pin.position.set( cx, cy, zs ).addScaledVector( nrm, -2 ).sub( pinMark.position );
      const mode = k.read( 'forceMode' );
      const A = k.read( 'attractive' ) || 0, Rp = k.read( 'repulsive' ) || 0;
      for ( const atom of [ 'fixed', 'movable' ] ) {
        const sh = forceArrows( { attractive: A, repulsive: Rp, atom } ), set = arrows[ atom ], z = atom === 'fixed' ? zFixArrows : zMovArrows;
        set.attractive.set( sh.attractive, z ); set.repulsive.set( sh.repulsive, z ); set.total.set( sh.total, z );
        set.attractive.g.visible = set.repulsive.g.visible = mode === 'COMPONENTS';
        set.total.g.visible = mode === 'TOTAL';
      }
    },
    dispose() {
      env.dispose();
      for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
    }
  };
}

export default {
  create( kit ) {
    return kit.screenIndex === 2 ? createInteractions( kit ) : createContainerScreen( kit );
  }
};
