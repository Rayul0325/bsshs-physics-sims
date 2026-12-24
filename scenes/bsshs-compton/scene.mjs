// bsshs-compton as a real-time 3D X-ray bench seen from above (the sim's stage is a plan view): an X-ray tube on saddles, a
// goniometer whose arm carries a lead-shielded scintillation detector along a graduated rail, the target electron, the incident
// and the scattered photon waves and the recoil electron. World units are the stage node's units (kit.follow), authored with y
// UP; the plate under the apparatus is the table, z (towards the viewer) is height above it, the beam runs at z = 0.
// 「고정」: top view with a slight oblique shear (z = 0 lies exactly on the 2D stage). 「돌려 보기」: the bench tilts to horizontal
// (a rotation about the beam's x axis through the target), so the camera looks at a lab table instead of a wall.
// Read-only: the scene never writes the model. Physics: every drawn quantity comes from the model readout (kit.read) through
// derive.mjs (waves: λ, λ′; recoil arrow: φ, |pₑ|, |p|); detector and arm follow the model's θ.
import {
  Group, Mesh, Color, Vector3, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3,
  LatheGeometry, BufferGeometry, BufferAttribute, LineSegments, LineBasicMaterial, DynamicDrawUsage, CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator,
  VSMShadowMap, PCFShadowMap, MathUtils, Sprite, SpriteMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, Shape, ExtrudeGeometry, Vector2, BoxGeometry,
  WebGLRenderTarget, Box3, LinearSRGBColorSpace
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { waveCurve, recoilArrow, STAGE } from './derive.mjs';
import { unitsPerPx, labelGrow } from './label-size.mjs';
import { layoutLabels, ease } from './label-place.mjs';
import { CODE, layoutCallouts, trackCallouts } from './callouts.mjs';

// ---- layout (stage units, the sim's ScatteringStageNode coordinates: y DOWN in the 2D, authored here with L() as y UP) ---------
const CX = STAGE.centerX, CY = STAGE.centerY, R = STAGE.detectorRadius;
const TABLE = -66;              // top of the plate (the beam runs 66 units above it)
const PLATE_T = 10, FLOOR = TABLE - PLATE_T;
const PLATE = { x0: -8, x1: 566, y0: -12, y1: 302 };
const SHEAR = { x: 0.1, y: -0.14 };                      // 「고정」: higher parts shift right-down a little (z = 0 stays on the 2D stage)
const ARM_Z0 = TABLE + 10, ARM_Z1 = TABLE + 16;          // goniometer arm (rotates with θ); the rail runs below it
const RAIL = { r0: 154, r1: 166, h: 8 };
// Depth lanes. The beam plane z = 0 holds the waves, the target electron and the recoil electron (|z| <= 9); the recoil arrow is a
// flat vector under them (z = -10..-8); the detector (lead shield z -20..18, PMT to 52) is the only thing the user moves; the arm,
// rail and goniometer stay at table level (z <= -34), so the detector passes over everything the model lets it reach.
const SHIELD = { cx: 6, r: 27, z0: -20, z1: 18, notchX: -13, notchY: 12, notchZ: 11 };
const PMT = { r: 11, z0: SHIELD.z1, z1: 44 };
const ARROW_Z = -9;
const RECOIL_Z = 9.5;                                    // the recoiling electron (r 6) flies 9.5 above the beam plane: it starts 12 from the target electron (r 9) and must not touch it
const WAVE_R = 1.5, GLOW_R = 3.4;
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const hex = c => `#${c.getHexString()}`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** the text of a 2D Text node without the bidi marks scenery wraps around translated strings */
const plainText = n => ( n && typeof n.string === 'string' ? n.string.replace( /[‪-‮⁦-⁩]/g, '' ) : '' );

/** Colour of a scenery paint (Color with r, g, b 0..255), or `fallback`. */
function paintColor( p, fallback ) {
  if ( p && typeof p === 'object' && [ p.r, p.g, p.b ].every( v => typeof v === 'number' ) ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

/**
 * The 2D wave's animation phase (view state, no physics): y = -A sin(2π (x - x0) / s - φ) sampled by the sim; φ from the two
 * quadrature sums over the untapered part. Returns null when the shape cannot be read.
 */
function phaseOf( shape, x0, x1, spacing ) {
  const sp = shape && shape.subpaths && shape.subpaths[ 0 ];
  const pts = sp && sp.points;
  if ( !pts || pts.length < 8 ) { return null; }
  let s = 0, c = 0;
  for ( const p of pts ) {
    if ( p.x < x0 + STAGE.waveTaper || p.x > x1 - STAGE.waveTaper ) { continue; }
    const k = 2 * Math.PI * ( p.x - x0 ) / spacing;
    s += p.y * Math.sin( k ); c += p.y * Math.cos( k );
  }
  return s === 0 && c === 0 ? null : Math.atan2( c, -s );
}

/**
 * A tube along a planar curve (the wave): fixed topology, positions and normals rewritten in place. The curve lies in the local
 * xy plane, the ring is spanned by the in-plane normal and +z.
 */
function planarTube( n, m, radius, material ) {
  const count = ( n + 1 ) * ( m + 1 );
  const pos = new BufferAttribute( new Float32Array( count * 3 ), 3 ), nor = new BufferAttribute( new Float32Array( count * 3 ), 3 );
  pos.setUsage( DynamicDrawUsage ); nor.setUsage( DynamicDrawUsage );
  const idx = [];
  for ( let i = 0; i < n; i++ ) { for ( let j = 0; j < m; j++ ) { const a = i * ( m + 1 ) + j, b = a + m + 1; idx.push( a, b, a + 1, b, b + 1, a + 1 ); } }
  const g = new BufferGeometry(); g.setAttribute( 'position', pos ); g.setAttribute( 'normal', nor ); g.setIndex( idx );
  const mesh = new Mesh( g, material );
  mesh.frustumCulled = false;
  const cosA = [], sinA = [];
  for ( let j = 0; j <= m; j++ ) { const a = 2 * Math.PI * j / m; cosA.push( Math.cos( a ) ); sinA.push( Math.sin( a ) ); }
  /** @param {Float64Array} xs @param {Float64Array} ys - authored coordinates (y up) */
  mesh.userData.set = ( xs, ys ) => {
    const P = pos.array, Nn = nor.array;
    for ( let i = 0; i <= n; i++ ) {
      const i0 = Math.max( 0, i - 1 ), i1 = Math.min( n, i + 1 );
      let tx = xs[ i1 ] - xs[ i0 ], ty = ys[ i1 ] - ys[ i0 ];
      const tl = Math.hypot( tx, ty ) || 1; tx /= tl; ty /= tl;
      const nx = -ty, ny = tx;
      for ( let j = 0; j <= m; j++ ) {
        const k = ( i * ( m + 1 ) + j ) * 3, ox = cosA[ j ] * nx, oy = cosA[ j ] * ny, oz = sinA[ j ];
        P[ k ] = xs[ i ] + radius * ox; P[ k + 1 ] = ys[ i ] + radius * oy; P[ k + 2 ] = radius * oz;
        Nn[ k ] = ox; Nn[ k + 1 ] = oy; Nn[ k + 2 ] = oz;
      }
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
    g.computeBoundingSphere();
  };
  return mesh;
}

/** Rounded polyline as a tube: corners replaced by quadratic arcs of radius r; both ends capped. */
function roundedTube( pts, r, tubeR, mat, own ) {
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
  const mesh = new Mesh( own( new TubeGeometry( path, Math.max( 32, pts.length * 24 ), tubeR, 12, false ) ), mat );
  mesh.castShadow = true; mesh.receiveShadow = true;
  for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( own( new SphereGeometry( tubeR, 14, 10 ) ), mat ); cap.position.copy( p ); cap.castShadow = true; mesh.add( cap ); }
  return mesh;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      copper: C( T.physics.copper ), electron: C( T.physics.electron ), energy: C( T.physics.energy ), conductor: C( T.physics.conductor ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      text: C( T.text ), surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const detail = kit.quality.detail;
    const seg = n => Math.max( 8, Math.round( n * ( 0.55 + 0.45 * detail ) ) );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment: reflections for metal and paint, the kit's light rig scaled for them (restored on dispose) ------------------
    let envTarget = null;
    { const pm = new PMREMGenerator( kit.renderer ); envTarget = pm.fromScene( new RoomEnvironment(), 0.04 ); pm.dispose(); }
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity, shadowTypeBefore = kit.renderer.shadowMap.type;
    kit.scene.environment = envTarget.texture; kit.scene.environmentIntensity = 0.5;
    kit.renderer.shadowMap.type = VSMShadowMap; kit.renderer.shadowMap.needsUpdate = true;
    const { ambient, key, fill } = kit.lights;
    const rig = [ [ ambient, ambient.intensity ], [ key, key.intensity, key.position.clone(), key.shadow.radius, key.shadow.blurSamples, key.shadow.bias ], [ fill, fill.intensity, fill.position.clone() ] ];
    ambient.intensity *= 0.32; key.intensity *= 0.95; fill.intensity *= 0.45;
    key.shadow.radius = 6; key.shadow.blurSamples = 12; key.shadow.bias = -0.0004;
    const KEY_DIR = new Vector3( -0.32, 0.42, 1 ).normalize(), FILL_DIR = new Vector3( 0.7, -0.3, 0.65 ).normalize(); // authored stage directions (z = up from the table)

    // ---- materials -----------------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const lead = col.rubber.clone().lerp( col.metal, 0.38 );
    const plateTone = col.metal.clone().lerp( col.plastic, 0.55 );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
      steel: phys( col.metal.clone().lerp( col.rubber, 0.3 ), { metalness: 1, roughness: 0.34, envMapIntensity: 1 } ),
      alu: phys( col.metal.clone().lerp( col.plastic, 0.25 ), { metalness: 0.85, roughness: 0.38, envMapIntensity: 0.9 } ),
      brass: phys( col.copper.clone().lerp( col.energy, 0.45 ), { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
      dark: phys( col.rubber, { metalness: 0.15, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      cable: phys( col.rubber, { roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 } ),
      lead: phys( lead, { metalness: 0.55, roughness: 0.62, envMapIntensity: 0.6 } ),
      graphite: phys( col.rubber.clone().lerp( col.text, 0.5 ), { metalness: 0.2, roughness: 0.7 } ),
      window: phys( col.rubber.clone().lerp( col.metal, 0.2 ), { metalness: 0.6, roughness: 0.25, clearcoat: 1 } ),
      tick: own( new MeshStandardMaterial( { color: col.text, roughness: 0.6 } ) ),
      electron: phys( col.electron, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: col.electron, emissiveIntensity: 0.35 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };
    /** lathe about the +x axis: `profile` points are (radius, axial position) */
    const latheX = ( profile, segments = 48 ) => { const g = new LatheGeometry( profile.map( ( [ r, a ] ) => new Vector2( r, a ) ), seg( segments ) ); g.rotateZ( -Math.PI / 2 ); return g; };
    const cylZ = ( r, z0, z1, m, parent, x, y, segments = 32, r2 = r ) => { const o = mesh( new CylinderGeometry( r2, r, z1 - z0, seg( segments ) ), m, parent, new Vector3( x, y, ( z0 + z1 ) / 2 ) ); o.rotation.x = Math.PI / 2; return o; };

    // ---- stage frame: follows the 2D stage node; y up, shear in 「고정」, tilt to a horizontal bench in 「돌려 보기」 ----------------------
    const root = new Group(); kit.follow( root, 'stage' );
    const S = new Group(); S.matrixAutoUpdate = false; root.add( S );
    const pivot = L( CX, CY, 0 );
    const mTilt = new Matrix4(), mTmp = new Matrix4(), mShear = new Matrix4();
    let tilt = 0;
    const applyView = t => {
      const s = 1 - t, a = -Math.PI / 2 * t;
      mShear.set( 1, 0, SHEAR.x * s, 0, 0, -1, -SHEAR.y * s, 0, 0, 0, 1, 0, 0, 0, 0, 1 );
      mTilt.makeTranslation( pivot.x, pivot.y, pivot.z ).multiply( mTmp.makeRotationX( a ) ).multiply( mTmp.makeTranslation( -pivot.x, -pivot.y, -pivot.z ) );
      S.matrix.multiplyMatrices( mShear, mTilt ); S.matrixWorldNeedsUpdate = true;
      // the light turns with the bench (authored direction -> world, y flips twice: stage frame and follow)
      const rot = v => new Vector3( v.x, v.y * Math.cos( a ) - v.z * Math.sin( a ), v.y * Math.sin( a ) + v.z * Math.cos( a ) );
      key.position.copy( rot( KEY_DIR ) ).multiplyScalar( 700 ); fill.position.copy( rot( FILL_DIR ) ).multiplyScalar( 700 );
    };

    // ---- studio: gradient sphere, contact shadows on an invisible floor, a pool of light under the bench ------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 4000, 3000 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.18 } ) ) );
    floor.position.copy( L( CX, CY, FLOOR ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 1700, 1100 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.position.copy( L( 280, 150, FLOOR + 0.5 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );

    // ---- the plate (an optical breadboard: anodised aluminium, a grid of tapped holes 25 units apart) ---------------------------------
    {
      const W = PLATE.x1 - PLATE.x0, H = PLATE.y1 - PLATE.y0, k = 2;
      const tex = canvasTexture( W * k, H * k, ( g, w, h ) => {
        g.fillStyle = hex( plateTone ); g.fillRect( 0, 0, w, h );
        const hole = col.rubber.clone().lerp( plateTone, 0.45 ), rim = plateTone.clone().lerp( col.surface, 0.5 );
        for ( let x = 12.5; x < W; x += 25 ) {
          for ( let y = 12.5; y < H; y += 25 ) {
            g.fillStyle = hex( rim ); g.beginPath(); g.arc( x * k, y * k, 3.4 * k, 0, Math.PI * 2 ); g.fill();
            g.fillStyle = hex( hole ); g.beginPath(); g.arc( x * k, y * k, 2.4 * k, 0, Math.PI * 2 ); g.fill();
          }
        }
      } );
      const top = phys( plateTone, { map: tex, metalness: 0.55, roughness: 0.5, envMapIntensity: 0.55 } );
      const side = phys( plateTone.clone().lerp( col.rubber, 0.15 ), { metalness: 0.6, roughness: 0.45 } );
      const g = own( new BoxGeometry( W, H, PLATE_T ) );
      const plate = new Mesh( g, [ side, side, side, side, top, side ] ); plate.receiveShadow = true; plate.castShadow = true;
      plate.position.copy( L( ( PLATE.x0 + PLATE.x1 ) / 2, ( PLATE.y0 + PLATE.y1 ) / 2, TABLE - PLATE_T / 2 ) ); plate.name = 'plate';
      S.add( plate );
    }

    // ---- X-ray tube: painted housing on two saddles, a collimator snout on the axis, HV cable off to the left ---------------------------
    const TUBE = { x0: 10, x1: 70, cx: 45, r: 22 }; // the 2D tube box is x 8..82, y 162..210 (48 = the housing diameter + the snout)
    const tube = new Group(); tube.name = 'tube'; tube.position.copy( L( TUBE.cx, CY ) ); S.add( tube );
    {
      const a0 = TUBE.x0 - TUBE.cx, a1 = TUBE.x1 - TUBE.cx, r = TUBE.r;
      mesh( latheX( [ [ 0, a0 ], [ r - 6, a0 ], [ r - 1.8, a0 + 1.8 ], [ r, a0 + 6 ], [ r, -4 ], [ r + 1.2, -3 ], [ r + 1.2, 3 ], [ r, 4 ], [ r, a1 - 6 ], [ r - 1.8, a1 - 1.8 ], [ r - 6, a1 ], [ 0, a1 ] ], 64 ), mat.dark, tube ).name = 'housing';
      mesh( latheX( [ [ 0, a1 - 0.2 ], [ 13, a1 - 0.2 ], [ 14, a1 + 0.8 ], [ 14, a1 + 3.2 ], [ 13, a1 + 4 ], [ 0, a1 + 4 ] ], 48 ), mat.chrome, tube ); // flange
      // snout: a hollow brass collimator to x = 82 (where the 2D wave starts), the beryllium window 2 units inside its mouth
      const s0 = a1 + 4, s1 = STAGE.sourceRight - TUBE.cx;
      mesh( latheX( [ [ 3.2, s1 ], [ 7, s1 ], [ 7, s0 ], [ 3.2, s0 ], [ 3.2, s1 ] ], 40 ), mat.brass, tube ).name = 'snout';
      const win = mesh( new CylinderGeometry( 3.3, 3.3, 0.6, seg( 24 ) ), mat.window, tube, new Vector3( s1 - 2.3, 0, 0 ) ); win.rotation.z = Math.PI / 2;
      mesh( latheX( [ [ 0, a0 - 6 ], [ 9, a0 - 6 ], [ 9, a0 + 0.2 ], [ 0, a0 + 0.2 ] ], 32 ), mat.chrome, tube ); // HV socket
      // saddles: blocks from the plate with a cylindrical seat; the profile (stage y, height) is extruded along x
      const toStage = new Matrix4().set( 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1 ); // (u, v, w) -> (x = w, y = u, z = v)
      for ( const sx of [ 22, 58 ] ) {
        const sh = new Shape(), seat = r + 1.2, half = 21, zTop = -12; // the bevel (0.8) brings the seat to 0.4 under the housing
        const ang = Math.asin( zTop / seat );
        sh.moveTo( -half, TABLE ); sh.lineTo( half, TABLE ); sh.lineTo( half, zTop ); sh.lineTo( seat * Math.cos( ang ), zTop );
        sh.absarc( 0, 0, seat, ang, -Math.PI - ang, true );
        sh.lineTo( -half, zTop ); sh.closePath();
        const g = new ExtrudeGeometry( sh, { depth: 8.4, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 2, curveSegments: seg( 32 ) } );
        g.translate( 0, 0, -4.2 ); g.applyMatrix4( toStage );
        mesh( g, mat.steel, tube, new Vector3( sx - TUBE.cx, 0, 0 ) ).name = 'saddle';
      }
      // HV cable: from the socket down past the plate's edge, along the floor out of the picture
      S.add( roundedTube( [ L( 4 - 6.5, CY, 0 ), L( -18, CY, 0 ), L( -26, CY, FLOOR + 5 ), L( -700, CY + 30, FLOOR + 5 ) ], 14, 4.6, mat.cable, own ) );
    }

    // ---- goniometer: base, turning table and arm, graduated rail, target --------------------------------------------------------------
    const gonioBase = cylZ( 46, TABLE, TABLE + 10, mat.steel, S, CX, -CY, 64 ); gonioBase.name = 'gonioBase';
    const gonioRing = mesh( new TorusGeometry( 45.4, 1, 8, seg( 64 ) ), mat.chrome, S, L( CX, CY, TABLE + 9.4 ) );
    let hub = null;
    const arm = new Group(); arm.name = 'arm'; arm.position.copy( pivot ); S.add( arm );
    {
      hub = cylZ( 40, ARM_Z0, ARM_Z1, mat.alu, arm, 0, 0, 64 );
      const armLen = 212 - 26;
      mesh( new RoundedBoxGeometry( armLen, 16, ARM_Z1 - ARM_Z0, 3, 2 ), mat.alu, arm, new Vector3( 26 + armLen / 2, 0, ( ARM_Z0 + ARM_Z1 ) / 2 ) ).name = 'armBar';
      mesh( new BoxGeometry( 16, 22, ARM_Z0 - ( TABLE + RAIL.h ) ), mat.dark, arm, new Vector3( R, 0, ( ARM_Z0 + TABLE + RAIL.h ) / 2 ) ).name = 'rider'; // shoe on the rail
      cylZ( 5, ARM_Z1, SHIELD.z0, mat.chrome, arm, R + SHIELD.cx, 0, 24 ).name = 'post'; // detector post (inside the shield's footprint)
      mesh( new RoundedBoxGeometry( 22, 22, 14, 3, 2.5 ), mat.dark, arm, new Vector3( 199, 0, ARM_Z1 + 7 ) ).name = 'preamp';
      cylZ( 3.2, ARM_Z1 + 14, ARM_Z1 + 18, mat.chrome, arm, 199, 0, 16 );
      // signal cable: from the PMT's side connector (z 32, below the 2D label's reach) out past the shield and down to the preamp
      arm.add( roundedTube( [ new Vector3( R + SHIELD.cx + PMT.r + 4, 0, 32 ), new Vector3( 199, 0, 32 ), new Vector3( 199, 0, ARM_Z1 + 18 ) ], 8, 2.2, mat.cable, own ) );
    }
    // rail: a 0..180° ring sector on the plate, engraved every 10° (long every 30°), stops at both ends
    {
      const sh = new Shape();
      sh.absarc( CX, -CY, RAIL.r1, 0, Math.PI, false ); sh.absarc( CX, -CY, RAIL.r0, Math.PI, 0, true ); sh.closePath();
      const g = new ExtrudeGeometry( sh, { depth: RAIL.h - 1, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 2, curveSegments: seg( 96 ) } );
      g.translate( 0, 0, TABLE + 0.5 );
      mesh( g, mat.steel, S ).name = 'rail';
      const ticks = [];
      for ( let d = 0; d <= 180; d += 10 ) {
        const major = d % 30 === 0, r0 = major ? RAIL.r0 + 1.5 : RAIL.r0 + 6, r1 = RAIL.r1 - 1, t = d * Math.PI / 180;
        const b = new BoxGeometry( r1 - r0, 0.9, 0.3 ); b.translate( ( r0 + r1 ) / 2, 0, 0 ); b.rotateZ( t ); b.translate( CX, -CY, TABLE + RAIL.h + 0.15 );
        ticks.push( b );
      }
      const tm = mesh( mergeGeometries( ticks ), mat.tick, S ); tm.castShadow = false; tm.name = 'ticks';
      ticks.forEach( b => b.dispose() );
      for ( const d of [ -7, 187 ] ) {
        const t = d * Math.PI / 180, rr = ( RAIL.r0 + RAIL.r1 ) / 2;
        const stop = mesh( new RoundedBoxGeometry( 14, 6, 8, 2, 1.5 ), mat.dark, S, new Vector3( CX + rr * Math.cos( t ), -CY + rr * Math.sin( t ), TABLE + 4 ) );
        stop.rotation.z = t; stop.name = 'stop';
      }
    }
    // target: graphite scatterer on a post at the turning axis, the electron at rest on the beam line above it
    const targetPost = cylZ( 3, ARM_Z1, -22, mat.chrome, S, CX, -CY, 16 ); targetPost.name = 'targetPost';
    const graphite = cylZ( 7.5, -22, -11.5, mat.graphite, S, CX, -CY, 32 ); graphite.name = 'graphite';
    const electron = mesh( new SphereGeometry( 9, seg( 32 ), seg( 22 ) ), mat.electron, S, L( CX, CY, 0 ) ); electron.name = 'electron';

    // ---- detector: lead-shielded scintillation counter, entrance notch facing the target, photomultiplier on top ------------------------
    const detector = new Group(); detector.name = 'detector'; S.add( detector );
    {
      const { cx, r, notchX, notchY, notchZ } = SHIELD;
      const xEdge = cx - Math.sqrt( r * r - notchY * notchY ), ang = Math.atan2( notchY, xEdge - cx );
      const notched = new Shape();
      notched.moveTo( xEdge, notchY ); notched.absarc( cx, 0, r, ang, -ang, true ); notched.lineTo( notchX, -notchY ); notched.lineTo( notchX, notchY ); notched.closePath();
      const round = new Shape(); round.absarc( cx, 0, r, 0, Math.PI * 2, false );
      const slab = ( shape, z0, z1 ) => { const g = new ExtrudeGeometry( shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: seg( 56 ) } ); g.translate( 0, 0, z0 ); return g; };
      const shield = mesh( mergeGeometries( [ slab( round, SHIELD.z0, -notchZ ), slab( notched, -notchZ, notchZ ), slab( round, notchZ, SHIELD.z1 ) ] ), mat.lead, detector ); shield.name = 'shield';
      mesh( new TorusGeometry( r - 0.4, 0.8, 8, seg( 64 ) ), mat.chrome, detector, new Vector3( cx, 0, SHIELD.z1 ) );
      mesh( new TorusGeometry( r - 0.4, 0.8, 8, seg( 64 ) ), mat.chrome, detector, new Vector3( cx, 0, SHIELD.z0 ) );
      const win = mesh( new CylinderGeometry( 10, 10, 0.6, seg( 32 ) ), mat.window, detector, new Vector3( notchX - 0.35, 0, 0 ) ); win.rotation.z = Math.PI / 2; win.name = 'window';
      cylZ( PMT.r, PMT.z0, PMT.z1, mat.alu, detector, cx, 0, 40 ).name = 'pmt';
      cylZ( PMT.r + 0.6, PMT.z1, PMT.z1 + 2.5, mat.dark, detector, cx, 0, 40 );
            mesh( new TorusGeometry( PMT.r + 0.3, 0.9, 8, seg( 40 ) ), mat.chrome, detector, new Vector3( cx, 0, PMT.z0 + 1.5 ) );
      const plug = mesh( new CylinderGeometry( 3.4, 3.4, 4.6, seg( 20 ) ), mat.chrome, detector, new Vector3( cx + PMT.r + 2.1, 0, 32 ) ); plug.rotation.z = Math.PI / 2; // side connector (the cable is on the arm)
    }

    // ---- photon waves (model λ, λ′ through derive.waveCurve; phase from the 2D picture) and the recoil electron ---------------------------
    const waveColor = paintColor( kit.node( 'incidentWave2d' ).stroke, col.energy );
    const scatterColor = paintColor( kit.node( 'scatteredWave2d' ).stroke, col.energy );
    const waveMat = c => own( new MeshStandardMaterial( { color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0 } ) );
    const glowMat = c => own( new MeshBasicMaterial( { color: c, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false } ) );
    const N_IN = Math.round( 480 * ( 0.6 + 0.4 * detail ) ), N_SC = Math.round( 300 * ( 0.6 + 0.4 * detail ) );
    const IN_X1 = CX - STAGE.incidentGap - STAGE.sourceRight, SC_X0 = STAGE.scatteredStart, SC_X1 = R - STAGE.scatteredEndGap;
    function waveRig( name, color, x0, x1, n ) {
      const g = new Group(); g.name = name;
      const core = planarTube( n, 10, WAVE_R, waveMat( color ) ), halo = planarTube( n, 10, GLOW_R, glowMat( color ) );
      own( core.geometry ); own( halo.geometry );
      halo.renderOrder = 4; halo.userData.noPick = true; core.userData.noPick = true;
      g.add( core, halo );
      for ( const x of [ x0, x1 ] ) {
        const c1 = new Mesh( own( new SphereGeometry( WAVE_R, 12, 8 ) ), core.material ); c1.position.set( x, 0, 0 ); c1.userData.noPick = true; g.add( c1 );
        const c2 = new Mesh( own( new SphereGeometry( GLOW_R, 12, 8 ) ), halo.material ); c2.position.set( x, 0, 0 ); c2.renderOrder = 4; c2.userData.noPick = true; g.add( c2 );
      }
      return { g, core, halo, x0, x1, n, key: '', anchor: [ ( x0 + x1 ) / 2, 0, 0 ], spacing: 0 };
    }
    const incident = waveRig( 'incidentWave', waveColor, 0, IN_X1, N_IN ); incident.g.position.copy( L( STAGE.sourceRight, CY ) ); S.add( incident.g );
    const scattered = waveRig( 'scatteredWave', scatterColor, SC_X0, SC_X1, N_SC ); scattered.g.position.copy( pivot ); S.add( scattered.g );
    const ys = new Float64Array( Math.max( N_IN, N_SC ) + 1 );
    function drawWave( w, lambdaPm, phase ) {
      const k = `${lambdaPm}|${phase}`;
      if ( k === w.key ) { return; }
      w.key = k;
      const c = waveCurve( w.x0, w.x1, lambdaPm, phase, w.n );
      let y0 = Infinity, y1 = -Infinity;
      for ( let i = 0; i <= w.n; i++ ) { ys[ i ] = -c.y[ i ]; y0 = Math.min( y0, ys[ i ] ); y1 = Math.max( y1, ys[ i ] ); } // 2D y down -> authored y up
      w.core.userData.set( c.x, ys ); w.halo.userData.set( c.x, ys );
      w.spacing = c.spacing;
      w.anchor[ 0 ] = ( w.x0 + w.x1 ) / 2; w.anchor[ 1 ] = ( y0 + y1 ) / 2; // centre of the drawn band (V13 compares it with the 2D path's bounds)
    }

    // recoil momentum arrow: a flat vector under the beam plane (the recoiling electron flies over it)
    const arrowColor = paintColor( kit.node( 'recoilArrow2d' ).fill, col.electron );
    const arrowMat = own( new MeshStandardMaterial( { color: arrowColor, roughness: 0.4, metalness: 0.1, emissive: arrowColor, emissiveIntensity: 0.25 } ) );
    const arrow = new Group(); arrow.name = 'recoilArrow'; arrow.position.copy( L( CX, CY, ARROW_Z ) ); S.add( arrow );
    const shaft = mesh( new BoxGeometry( 1, 4, 2 ), arrowMat, arrow ); shaft.castShadow = false;
    const headShape = new Shape(); headShape.moveTo( 0, -6.5 ); headShape.lineTo( 11, 0 ); headShape.lineTo( 0, 6.5 ); headShape.closePath();
    const headGeo = new ExtrudeGeometry( headShape, { depth: 2, bevelEnabled: false } ); headGeo.translate( 0, 0, -1 );
    const head = mesh( headGeo, arrowMat, arrow ); head.castShadow = false;
    const arrowAnchor = [ 0, 0, 0 ];
    let arrowValue = 0;
    const recoilE = mesh( new SphereGeometry( 6, seg( 24 ), seg( 16 ) ), own( mat.electron.clone() ), S ); recoilE.name = 'recoilElectron'; recoilE.castShadow = false;
    recoilE.material.transparent = true;

    // ---- labels for 「돌려 보기」 (the 2D text stays in 「고정」) ---------------------------------------------------------------------------
    const labels = [];
    function label( id, getText, parent, at, obj, scale = 0.5, size = 22 ) {
      const c = document.createElement( 'canvas' ); c.width = 512; c.height = 128;
      const tex = new CanvasTexture( c ); tex.colorSpace = SRGBColorSpace;
      const sp = new Sprite( own( new SpriteMaterial( { map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
      sp.position.copy( at ); sp.renderOrder = 30; sp.userData.noPick = true; sp.visible = false; sp.name = `label:${id}`; parent.add( sp );
      const e = { id, obj, sp, tex, c, text: null, getText, scale, size, empty: false, anchor: at.clone(), off: null };
      labels.push( e ); return e;
    }
    const drawLabel = e => {
      const t = e.getText();
      if ( t === e.text ) { return; }
      e.text = t; e.empty = t === ''; const g = e.c.getContext( '2d' ); g.clearRect( 0, 0, 512, 128 );
      g.font = `600 ${e.size * 2}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = Math.min( 500, g.measureText( t ).width + 28 ); e.plateW = w; e.sp.userData.plateW = w;
      g.fillStyle = withAlpha( col.surface, 0.9 ); g.beginPath(); g.roundRect( 256 - w / 2, 28, w, 72, 14 ); g.fill();
      g.strokeStyle = withAlpha( col.line, 1 ); g.lineWidth = 2; g.stroke();
      g.fillStyle = hex( col.text ); g.fillText( t, 256, 66 );
      e.tex.needsUpdate = true;
    };
    // a label's type keeps a readable size on screen (label-size.mjs): its em is e.size * e.scale stage units at the authored size,
    // times the stage's own scale on screen; the sprite grows (never shrinks) until that em covers MIN_EM_PX css px at its depth.
    // Two layouts. A wide display keeps the authored places (label-place.mjs, QA rounds 6-7 found them right at 1280). A phone held
    // upright (QA rounds 6-8: plates placed beside their objects frame by frame landed on the wrong object and jumped while the view
    // turned) shows screen-space callouts (callouts.mjs): each plate in a fixed screen slot, a thin grey leader line to an anchor point
    // on its object's visible pixels (judged on an id render of the objects from the real camera), the plate still while the student
    // turns the view and the leader following its object.
    const lp = new Vector3(), ls = new Vector3(), vp = new Vector2(), nd = new Vector3();
    const toScreen = ( v, W, H ) => ( { x: ( v.x + 1 ) / 2 * W, y: ( 1 - v.y ) / 2 * H } );
    // the plate is 72 of the canvas's 128 px tall and e.plateW of its 512 px wide
    const fitLabel = ( e, at, cam, H ) => {
      e.sp.parent.localToWorld( lp.copy( at ) ); e.sp.parent.getWorldScale( ls );
      const depth = -lp.clone().applyMatrix4( cam.matrixWorldInverse ).z, upp = unitsPerPx( cam, depth, H );
      const grow = labelGrow( e.size * e.scale * Math.abs( ls.y ), upp );
      e.grow = grow;
      e.sp.scale.set( 512 * e.scale * 0.5 * grow, 128 * e.scale * 0.5 * grow, 1 );
      if ( !( upp > 0 ) ) { return null; }
      nd.copy( lp ).project( cam );
      return { ndcZ: nd.z, at: { x: nd.x, y: nd.y }, upp, sx: Math.abs( ls.x ), hw: e.sp.scale.x * Math.abs( ls.x ) / upp * ( ( e.plateW || 512 ) / 512 ) / 2, hh: e.sp.scale.y * Math.abs( ls.y ) / upp * ( 72 / 128 ) / 2 };
    };
    // boxes drawn over the canvas, in canvas px (re-read at most every 250 ms: they move only with the layout)
    let blockedAt = -Infinity, blocked = [], blockedKey = '';
    const readBlocked = ( W, H, now ) => {
      const key = `${W}x${H}`;
      if ( now - blockedAt < 250 && key === blockedKey ) { return blocked; }
      blockedAt = now; blockedKey = key; blocked = [];
      const cr = kit.renderer.domElement.getBoundingClientRect();
      const add = ( l, t, r, b ) => { if ( r - l > 0.5 && b - t > 0.5 ) { blocked.push( { x0: l - cr.left, y0: t - cr.top, x1: r - cr.left, y1: b - cr.top } ); } };
      const addEl = el => { if ( el && el.getClientRects().length && getComputedStyle( el ).visibility !== 'hidden' ) { const q = el.getBoundingClientRect(); add( q.left, q.top, q.right, q.bottom ); } };
      for ( const el of document.querySelectorAll( '[data-bsshs-kit="ui"] > *' ) ) { addEl( el ); }
      const host = document.getElementById( 'bsshs-drawer-host' );
      if ( host && host.shadowRoot ) { for ( const el of host.shadowRoot.querySelectorAll( 'button' ) ) { addEl( el ); } }
      // PhET's own panels and buttons beside the stage (the note is hidden in 「돌려 보기」)
      const stage = kit.node( 'stage' ), note = kit.node( 'note' ), sv = stage && stage.parents && stage.parents[ 0 ];
      const disp = window.phet && window.phet.joist && window.phet.joist.sim && window.phet.joist.sim.display;
      const dr = disp && disp.domElement ? disp.domElement.getBoundingClientRect() : null;
      if ( sv && dr ) {
        for ( const c of sv.children ) {
          if ( c === stage || c === note || !c.visible || c.opacity === 0 ) { continue; }
          const g = c.globalBounds;
          if ( !g || ![ g.minX, g.minY, g.maxX, g.maxY ].every( Number.isFinite ) ) { continue; }
          if ( ( g.maxX - g.minX ) * ( g.maxY - g.minY ) > 0.5 * dr.width * dr.height ) { continue; } // a backdrop, not a panel
          add( dr.left + g.minX, dr.top + g.minY, dr.left + g.maxX, dr.top + g.maxY );
        }
      }
      return blocked;
    };
    // leader lines (one segment per plate that needs one) and a dot where each ends on its object: thin and grey, so that they are
    // never taken for the physics arrows
    const leaderPos = new Float32Array( 4 * 6 );
    const leaderGeo = own( new BufferGeometry() ); leaderGeo.setAttribute( 'position', new BufferAttribute( leaderPos, 3 ) );
    const leaderLines = new LineSegments( leaderGeo, own( new LineBasicMaterial( { color: col.text.clone(), transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    leaderLines.renderOrder = 31; leaderLines.frustumCulled = false; leaderLines.userData.noPick = true; leaderLines.visible = false; leaderLines.name = 'labelLeaders';
    root.add( leaderLines );
    const dotTexture = canvasTexture( 32, 32, ( g ) => { g.fillStyle = hex( col.text ); g.beginPath(); g.arc( 16, 16, 12, 0, Math.PI * 2 ); g.fill(); g.strokeStyle = hex( col.surface ); g.lineWidth = 4; g.stroke(); } );
    own( dotTexture );
    const dots = [ 0, 1, 2, 3 ].map( () => { const d = new Sprite( own( new SpriteMaterial( { map: dotTexture, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, toneMapped: false } ) ) ); d.renderOrder = 32; d.userData.noPick = true; d.visible = false; d.frustumCulled = false; root.add( d ); return d; } );
    const DOT_PX = 5;
    const tipW = new Vector3(), tailW = new Vector3(), tipN = new Vector3(), tailN = new Vector3(), sw = new Vector3(), lq = new Vector3(), rs = new Vector3();
    const HEAD_HALF = 6.5; // the arrow head's half width (stage units)
    let layoutState = null;
    // ---- a wide display: the authored places (label-place.mjs) ----------------------------------------------------------------------
    const placeLabels = ( shown, recoil, tailX, tipX, dt ) => {
      const cam = kit.camera; if ( !cam ) { return; }
      kit.renderer.getSize( vp ); const W = vp.x, H = vp.y; if ( !( W > 0 && H > 0 ) ) { return; }
      root.updateMatrixWorld( true );
      const frame = { view: { x0: 0, y0: 0, x1: W, y1: H }, blocked: readBlocked( W, H, performance.now() ), objects: [], labels: [], arrow: null, authored: true };
      const fits = new Map();
      for ( const e of shown ) {
        e.sp.material.opacity = 1;
        if ( e === recoil ) {
          const parent = e.sp.parent;
          tailW.set( tailX, 0, 0 ); parent.localToWorld( tailW ); tipW.set( tipX, 0, 0 ); parent.localToWorld( tipW );
          const f = fitLabel( e, new Vector3( tipX, 0, 0 ), cam, H ); if ( !f ) { continue; }
          tailN.copy( tailW ).project( cam ); tipN.copy( tipW ).project( cam );
          const tip = toScreen( tipN, W, H ), tail = toScreen( tailN, W, H );
          parent.getWorldScale( sw );
          fits.set( e, f );
          frame.arrow = { id: e.id, tip, dir: { x: tip.x - tail.x, y: tip.y - tail.y }, hw: f.hw, hh: f.hh, headPx: HEAD_HALF * Math.max( Math.abs( sw.x ), Math.abs( sw.y ) ) / f.upp };
        } else {
          const f = fitLabel( e, e.anchor, cam, H ); if ( !f ) { continue; }
          fits.set( e, f );
          frame.labels.push( { id: e.id, obj: e.obj, hw: f.hw, hh: f.hh, pref: toScreen( f.at, W, H ) } );
        }
      }
      const { places, state } = layoutLabels( frame, layoutState );
      layoutState = state;
      root.getWorldScale( rs ); const k = 1 / Math.max( 1e-9, Math.abs( rs.x ) );
      const toRoot = ( x, y, z ) => root.worldToLocal( lq.set( x / W * 2 - 1, 1 - y / H * 2, z ).unproject( cam ) );
      let n = 0;
      for ( const [ e, f ] of fits ) {
        const p = places[ e.id ]; if ( !p ) { continue; }
        // eased offset from the object's anchor: the plate moves rigidly with its object and glides between places
        const target = { x: p.x - p.ref.x, y: p.y - p.ref.y };
        e.off = e.off ? ease( e.off, target, dt ) : target;
        const x = p.ref.x + e.off.x, y = p.ref.y + e.off.y;
        lp.set( x / W * 2 - 1, 1 - y / H * 2, f.ndcZ ).unproject( cam );
        e.sp.position.copy( e.sp.parent.worldToLocal( lp ) );
        e.sp.userData.place = { x, y, tx: p.x, ty: p.y, hw: f.hw, hh: f.hh, clear: p.clear, slot: p.slot, why: p.why, leader: !!p.leader };
        if ( p.leader && n < dots.length ) {
          const box = { x0: x - f.hw, y0: y - f.hh, x1: x + f.hw, y1: y + f.hh }, a = p.ref;
          const ex = Math.max( box.x0, Math.min( box.x1, a.x ) ), ey = Math.max( box.y0, Math.min( box.y1, a.y ) );
          const s0 = toRoot( ex, ey, f.ndcZ ).clone(), s1 = toRoot( a.x, a.y, f.ndcZ ).clone();
          leaderPos.set( [ s0.x, s0.y, s0.z, s1.x, s1.y, s1.z ], n * 6 );
          const d = dots[ n ], upp = unitsPerPx( cam, -lp.applyMatrix4( cam.matrixWorldInverse ).z, H );
          d.visible = true; d.position.copy( s1 ); d.scale.set( DOT_PX * upp * k, DOT_PX * upp * k, 1 );
          n++;
        }
      }
      for ( let j = n; j < dots.length; j++ ) { dots[ j ].visible = false; }
      leaderGeo.setDrawRange( 0, n * 2 ); leaderGeo.attributes.position.needsUpdate = true;
      leaderLines.visible = n > 0;
      root.userData.labelLayout = { frame, places };
    };

    // ---- a phone held upright: callouts (callouts.mjs) ---------------------------------------------------------------------------
    // type size of a callout plate (css px per em; the plate is drawn with a 44 px em on its canvas): >= MIN_EM_PX
    const CALLOUT_EM = 12.5, EM_CANVAS = 44;
    // the id classes of the meshes: what the labels name and what plates and leaders keep off ('other': the bench plate, the rail and
    // the cables hide what is behind them but are no obstacle; the floor's shadow catcher and the light pool are not drawn)
    const idClass = new Map();
    const classify = ( name, ...objs ) => { for ( const r of objs ) { r.traverse( o => { if ( o.isMesh ) { idClass.set( o, CODE[ name ] ); } } ); } };
    classify( 'other', S ); idClass.delete( floor ); idClass.delete( pool );
    classify( 'arm', arm ); classify( 'stand', gonioBase, gonioRing, hub, targetPost, graphite );
    classify( 'tube', tube ); classify( 'detector', detector ); classify( 'electron', electron );
    classify( 'arrow', arrow, recoilE ); classify( 'wave', incident.g, scattered.g );
    // anchor candidates of a labelled object: 3D points inside its parts (each part's centre and points 35% and 70% of the way to its
    // vertices: inside a convex part they project inside its outline), followed every frame through the part's world matrix
    const candidatesOf = ( obj, perObject = 96 ) => {
      const meshes = []; obj.traverse( o => { if ( o.isMesh ) { meshes.push( o ); } } );
      const out = [], per = Math.max( 4, Math.floor( perObject / 2 / Math.max( 1, meshes.length ) ) );
      for ( const m of meshes ) {
        const g = m.geometry; if ( !g.boundingBox ) { g.computeBoundingBox(); }
        const c = g.boundingBox.getCenter( new Vector3() ), pa = g.attributes.position, seen = new Set(), vs = [];
        for ( let i = 0; i < pa.count; i++ ) { const k = `${pa.getX( i ).toFixed( 1 )},${pa.getY( i ).toFixed( 1 )},${pa.getZ( i ).toFixed( 1 )}`; if ( !seen.has( k ) ) { seen.add( k ); vs.push( i ); } }
        out.push( { mesh: m, p: c.clone() } );
        // and along the part's longest axis through its centre (a long thin part: the arrow's shaft, the tube's housing)
        const size = g.boundingBox.getSize( new Vector3() ), ax = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
        for ( let t = -0.4; t <= 0.401; t += 0.1 ) { if ( Math.abs( t ) > 1e-6 ) { const q = c.clone(); q[ ax ] += t * size[ ax ]; out.push( { mesh: m, p: q } ); } }
        const step = Math.max( 1, vs.length / per );
        for ( let j = 0; j < vs.length; j += step ) {
          const i = vs[ Math.floor( j ) ], v = new Vector3( pa.getX( i ), pa.getY( i ), pa.getZ( i ) );
          for ( const t of [ 0.35, 0.7 ] ) { out.push( { mesh: m, p: c.clone().lerp( v, t ) } ); }
        }
      }
      return out;
    };
    const anchorPts = { tube: candidatesOf( tube ), detector: candidatesOf( detector ), electron: candidatesOf( electron ), arrow: candidatesOf( arrow ) };
    const wv = new Vector3(), pv = new Vector3();
    /** the candidates on screen through camera `cam` ({ x, y, z: ndc depth, w: world point }; null behind the camera or hidden) */
    const projectCands = ( cam, W, H ) => {
      const out = {};
      for ( const [ id, list ] of Object.entries( anchorPts ) ) {
        out[ id ] = list.map( ( { mesh: m, p } ) => {
          for ( let o = m; o; o = o.parent ) { if ( !o.visible ) { return null; } }
          wv.copy( p ).applyMatrix4( m.matrixWorld ); pv.copy( wv ).project( cam );
          return pv.z < -1 || pv.z > 1 ? null : { x: ( pv.x + 1 ) / 2 * W, y: ( 1 - pv.y ) / 2 * H, z: pv.z, w: wv.clone() };
        } );
      }
      return out;
    };
    // the id render: every classed mesh in a flat colour (its class code in red), with depth, from the camera; read back only over the
    // objects' screen region
    const idRT = own( new WebGLRenderTarget( 1, 1, { depthBuffer: true } ) );
    const idMats = new Map();
    const idMat = ( code, side ) => {
      const key = `${code}|${side}`;
      if ( !idMats.has( key ) ) { idMats.set( key, own( new MeshBasicMaterial( { color: new Color().setRGB( code / 255, 0, 0, LinearSRGBColorSpace ), toneMapped: false, fog: false, side } ) ) ); }
      return idMats.get( key );
    };
    const regionOf = [ tube, detector, electron, gonioBase, gonioRing, targetPost, graphite, arm, arrow, recoilE, incident.g, scattered.g ];
    const bb = new Box3(), corner = new Vector3();
    let idBuf = new Uint8Array( 0 );
    const renderMask = ( cam, W, H ) => {
      for ( const w of [ incident, scattered ] ) { w.core.geometry.computeBoundingBox(); w.halo.geometry.computeBoundingBox(); }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for ( const o of regionOf ) {
        if ( !o.visible ) { continue; }
        bb.setFromObject( o );
        if ( bb.isEmpty() ) { continue; }
        for ( let c = 0; c < 8; c++ ) {
          corner.set( c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z ).project( cam );
          if ( corner.z < -1 || corner.z > 1 ) { x0 = 0; y0 = 0; x1 = W; y1 = H; break; }
          const s = toScreen( corner, W, H );
          x0 = Math.min( x0, s.x ); y0 = Math.min( y0, s.y ); x1 = Math.max( x1, s.x ); y1 = Math.max( y1, s.y );
        }
      }
      const rx0 = MathUtils.clamp( Math.floor( x0 ) - 4, 0, W ), ry0 = MathUtils.clamp( Math.floor( y0 ) - 4, 0, H );
      const rx1 = MathUtils.clamp( Math.ceil( x1 ) + 4, 0, W ), ry1 = MathUtils.clamp( Math.ceil( y1 ) + 4, 0, H );
      const w = rx1 - rx0, h = ry1 - ry0;
      if ( !( w > 0 && h > 0 ) ) { return { x0: 0, y0: 0, w: 0, h: 0, sx: 1, sy: 1, cls: new Uint8Array( 0 ) }; }
      // rendered at the drawing buffer's size (the pixels the student sees: the kit may draw below 1 px per css px), read as css px
      kit.renderer.getDrawingBufferSize( vp ); const BW = Math.max( 1, Math.round( vp.x ) ), BH = Math.max( 1, Math.round( vp.y ) ), fx = BW / W, fy = BH / H;
      if ( idRT.width !== BW || idRT.height !== BH ) { idRT.setSize( BW, BH ); }
      const bx0 = Math.floor( rx0 * fx ), bx1 = Math.min( BW, Math.ceil( rx1 * fx ) ), by0 = Math.floor( ry0 * fy ), by1 = Math.min( BH, Math.ceil( ry1 * fy ) ), bw = bx1 - bx0, bh = by1 - by0;
      const r = kit.renderer, sc = kit.scene, saved = [];
      sc.traverse( o => {
        const c = o.isMesh ? idClass.get( o ) : undefined;
        if ( c !== undefined ) { const m0 = Array.isArray( o.material ) ? o.material[ 0 ] : o.material; saved.push( [ o, o.material, o.visible ] ); o.material = idMat( c, m0.side ); }
        else if ( o.isMesh || o.isSprite || o.isLine || o.isPoints ) { saved.push( [ o, o.material, o.visible ] ); o.visible = false; }
      } );
      const prevRT = r.getRenderTarget(), clear = r.getClearColor( new Color() ), clearAlpha = r.getClearAlpha(), bg = sc.background, env = sc.environment;
      const au = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate;
      sc.background = null; sc.environment = null; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
      r.setClearColor( new Color().setRGB( 0, 0, 0, LinearSRGBColorSpace ), 1 );
      idRT.scissorTest = true; idRT.scissor.set( bx0, BH - by1, bw, bh );
      if ( idBuf.length < bw * bh * 4 ) { idBuf = new Uint8Array( bw * bh * 4 ); }
      try {
        r.setRenderTarget( idRT ); r.clear(); r.render( sc, cam );
        r.readRenderTargetPixels( idRT, bx0, BH - by1, bw, bh, idBuf );
      } finally {
        r.setRenderTarget( prevRT ); r.setClearColor( clear, clearAlpha ); sc.background = bg; sc.environment = env;
        r.shadowMap.autoUpdate = au; r.shadowMap.needsUpdate = nu;
        for ( const [ o, m, v ] of saved ) { o.material = m; o.visible = v; }
      }
      // buffer pixels, rows from the top (the target's rows run from the bottom)
      const cls = new Uint8Array( bw * bh );
      for ( let j = 0; j < bh; j++ ) { const row = ( bh - 1 - j ) * bw; for ( let i = 0; i < bw; i++ ) { cls[ j * bw + i ] = idBuf[ ( row + i ) * 4 ]; } }
      return { x0: bx0, y0: by0, w: bw, h: bh, sx: fx, sy: fy, cls };
    };
    // the callouts' life: they appear once 「돌려 보기」 has settled (the bench tilted, the camera still, or after SETTLE_MS) and keep
    // their slots. A fresh id render checks them every TURN_MS while the view turns, every REFRESH_MS while it stands (the waves and the
    // recoiling electron move while the sim runs), and at once when a frame between two id renders no longer holds
    const SETTLE_MS = 1500, REFRESH_MS = 400, TURN_MS = 90, FADE_MS = 150;
    const co = { stats: { passes: 0, between: 0, lastWhy: '' }, state: null, mask: null, passKey: '', lastKey: '', lastPass: -Infinity, enterAt: null, settled: false, still: 0, need: false, items: [], view: null, blocked: [], frame: null, shown: [], slotKey: new Map(), fadeAt: new Map() };
    const camKey = cam => { cam.updateMatrixWorld(); return `${cam.matrixWorld.elements.map( v => v.toFixed( 6 ) ).join( ',' )}|${cam.projectionMatrix.elements.map( v => v.toFixed( 6 ) ).join( ',' )}`; };
    const calloutItems = shown => {
      const s = CALLOUT_EM / EM_CANVAS;
      const order = [ 'tube', 'detector', 'rest', 'recoil' ];
      return shown.slice().sort( ( a, b ) => order.indexOf( a.id ) - order.indexOf( b.id ) ).map( e => ( { id: e.id, obj: e.obj, w: Math.ceil( ( e.plateW || 512 ) * s ), h: Math.ceil( 72 * s ) } ) );
    };
    const calloutUpdate = ( shown, now, settledView ) => {
      const cam = kit.camera; if ( !cam ) { return; }
      kit.renderer.getSize( vp ); const W = vp.x, H = vp.y; if ( !( W > 0 && H > 0 ) ) { return; }
      const key = camKey( cam );
      if ( co.enterAt === null ) { co.enterAt = now; }
      if ( !co.settled ) {
        co.still = settledView && key === co.lastKey ? co.still + 1 : 0; co.lastKey = key;
        if ( co.still >= 2 || now - co.enterAt > SETTLE_MS ) { co.settled = true; }
        else { for ( const e of shown ) { e.sp.visible = false; } return; }
      }
      co.lastKey = key;
      co.view = { x0: 0, y0: 0, x1: W, y1: H }; co.blocked = readBlocked( W, H, now ); co.items = calloutItems( shown ); co.shown = shown;
      const itemsKey = co.items.map( it => `${it.id}:${it.w}x${it.h}` ).join( ',' );
      if ( !co.state || co.need || itemsKey !== co.itemsKey || now - co.lastPass > ( key !== co.passKey ? TURN_MS : REFRESH_MS ) ) {
        root.updateMatrixWorld( true );
        const t0 = performance.now(), mask = renderMask( cam, W, H ), t1 = performance.now(), cands = projectCands( cam, W, H );
        const frame = { view: co.view, blocked: co.blocked, mask, items: co.items, cands };
        const prev = co.state, res = layoutCallouts( frame, prev );
        co.ms = { mask: t1 - t0, layout: performance.now() - t1 }; co.stats.passes++;
        co.state = res.state; co.mask = mask; co.passKey = key; co.lastPass = now; co.need = false; co.itemsKey = itemsKey;
        // the last id-render frame and the state it started from (scene-work records them into tests/scenes/bsshs-compton/callout-frames.json)
        root.userData.calloutFrame = { frame, prev, ms: co.ms };
      }
      for ( const e of shown ) { e.sp.visible = !!co.state.slots[ e.id ]; }
      co.drawPending = true;
    };
    // drawn right before the frame is rendered, with the camera of that frame (the kit places it after the scene's update): the plates
    // stay in their slots on screen and the leaders end on their anchors' 3D points, so nothing lags the turning view by a frame
    const calloutDraw = cam => {
      kit.renderer.getSize( vp ); const W = vp.x, H = vp.y;
      const cands = projectCands( cam, W, H ), f = { view: co.view, blocked: co.blocked, items: co.items, cands };
      // a plate that no longer holds keeps its slot and takes another anchor (judged on the last id render), or is left out of this
      // frame only; the next update lays it out again with a fresh id render
      let { ok, places, why } = trackCallouts( f, co.state );
      if ( !ok ) {
        co.need = true; co.stats.between++; co.stats.lastWhy = why;
        if ( co.mask ) { const res = layoutCallouts( { ...f, mask: co.mask }, co.state, { keepOnly: true, trusted: places } ); co.state = res.state; places = res.places; }
      }
      root.getWorldScale( rs ); const k = 1 / Math.max( 1e-9, Math.abs( rs.x ) );
      const now = performance.now(), s = CALLOUT_EM / EM_CANVAS, out = {};
      let n = 0;
      for ( const e of co.shown ) {
        const p = places[ e.id ];
        if ( !p ) { e.sp.visible = false; continue; }
        e.sp.visible = true;
        const a = cands[ e.obj ][ p.ai ], z = a.z;
        lp.set( p.x / W * 2 - 1, 1 - p.y / H * 2, z ).unproject( cam );
        const upp = unitsPerPx( cam, -lq.copy( a.w ).applyMatrix4( cam.matrixWorldInverse ).z, H );
        e.sp.parent.getWorldScale( ls );
        e.sp.position.copy( e.sp.parent.worldToLocal( lp ) );
        e.sp.scale.set( 512 * s * upp / Math.abs( ls.x ), 128 * s * upp / Math.abs( ls.y ), 1 );
        e.sp.updateMatrixWorld( true );
        // a plate that moved fades in at its new place
        const sk = `${p.x},${p.y}`;
        if ( co.slotKey.get( e.id ) !== sk ) { co.fadeAt.set( e.id, co.slotKey.has( e.id ) ? now : -Infinity ); co.slotKey.set( e.id, sk ); }
        e.sp.material.opacity = MathUtils.clamp( ( now - co.fadeAt.get( e.id ) ) / FADE_MS, 0, 1 );
        e.sp.userData.place = { x: p.x, y: p.y, tx: p.x, ty: p.y, hw: p.w / 2, hh: p.h / 2, clear: true, slot: sk, why: p.why, leader: true, em: CALLOUT_EM };
        out[ e.id ] = { x: p.x, y: p.y, hw: p.w / 2, hh: p.h / 2, ref: { x: a.x, y: a.y }, s: p.s, slot: sk, why: p.why, ai: p.ai, tier: p.tier };
        if ( n < dots.length ) {
          const s0 = root.worldToLocal( lq.set( p.s.x / W * 2 - 1, 1 - p.s.y / H * 2, z ).unproject( cam ) ).clone(), s1 = root.worldToLocal( a.w.clone() );
          leaderPos.set( [ s0.x, s0.y, s0.z, s1.x, s1.y, s1.z ], n * 6 );
          const d = dots[ n ]; d.visible = true; d.position.copy( s1 ); d.scale.set( DOT_PX * upp * k, DOT_PX * upp * k, 1 ); d.updateMatrixWorld( true );
          n++;
        }
      }
      for ( let j = n; j < dots.length; j++ ) { dots[ j ].visible = false; }
      leaderGeo.setDrawRange( 0, n * 2 ); leaderGeo.attributes.position.needsUpdate = true;
      leaderLines.visible = n > 0;
      root.userData.labelLayout = { frame: { view: co.view, blocked: co.blocked, objects: [] }, places: out, stats: co.stats };
    };
    let calloutsOn = false;
    const beforeRenderWas = kit.scene.onBeforeRender;
    kit.scene.onBeforeRender = function ( renderer, scene, camera, target ) {
      beforeRenderWas.call( this, renderer, scene, camera, target );
      // once per kit frame (the first render to the screen after update): a render someone else asks for (a check's own id render)
      // changes nothing here
      if ( calloutsOn && co.drawPending && target === null && co.state ) {
        co.drawPending = false;
        try { calloutDraw( camera ); } catch ( e ) { calloutsOn = false; console.warn( `[bsshs-compton] callouts: ${e.message}` ); }
      }
    };
    const resetCallouts = () => {
      calloutsOn = false; co.drawPending = false; co.state = null; co.mask = null; co.enterAt = null; co.settled = false; co.still = 0; co.need = false; co.slotKey.clear(); co.fadeAt.clear();
    };
    const hideLabels = () => { layoutState = null; leaderLines.visible = false; for ( const d of dots ) { d.visible = false; } for ( const l of labels ) { l.off = null; } resetCallouts(); };
    const textOf = id => () => plainText( kit.node( id ) );
    // order = priority when plates compete for room: the recoil plate (tied to the arrow), the electron, the detector, the tube
    const recoilLabel = label( 'recoil', textOf( 'recoilLabel' ), arrow, new Vector3( 40, 0, 12 ), 'arrow', 0.45 );
    label( 'rest', textOf( 'restLabel' ), S, L( CX - 30, CY + 20, 6 ), 'electron', 0.45 );
    label( 'detector', textOf( 'detectorLabel' ), detector, new Vector3( SHIELD.cx, 0, PMT.z1 + 26 ), 'detector' );
    label( 'tube', textOf( 'tubeLabel' ), tube, new Vector3( 0, 0, TUBE.r + 18 ), 'tube' );

    // ---- registration ---------------------------------------------------------------------------------------------------------------
    kit.register( 'detector', detector, { anchor: [ 10, 0, 0 ], draggable: true, node: 'detector' } ); // the 2D node's bounds centre (local x -15..35)
    kit.register( 'arm', arm, { anchor: [ R + 10, 0, 0 ] } );
    kit.register( 'tube', tube, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'electron', electron, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'incidentWave', incident.g, { anchor: incident.anchor, value: () => incident.spacing } );
    kit.register( 'scatteredWave', scattered.g, { anchor: scattered.anchor, value: () => scattered.spacing } );
    kit.register( 'recoilArrow', arrow, { anchor: arrowAnchor, value: () => arrowValue } );
    kit.register( 'recoilArrowOn', arrow, { anchor: arrowAnchor } );
    kit.register( 'recoilElectron', recoilE, { anchor: [ 0, 0, -RECOIL_Z ] } ); // the beam-plane point under it (where the 2D node is)
    kit.register( 'recoilElectronOn', recoilE, { anchor: [ 0, 0, -RECOIL_Z ] } );

    // The 2D moving electron re-styles itself (opacity on every animation step, visibility on every model change) inside the sim's own
    // frame: its hide row in truth.json has `enforce: true`, so the kit re-hides it the moment the sim writes its opacity (no flash).
    const moving2d = kit.node( 'movingElectron2d' );

    applyView( 0 );
    let last = performance.now();
    let phase = 0, shapeSeen = null;

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        // 「고정」 <-> 「돌려 보기」: shear out, bench tilts to horizontal
        const want = k.mode === 'orbit' ? 1 : 0;
        if ( Math.abs( want - tilt ) > 1e-3 ) { tilt += ( want - tilt ) * Math.min( 1, dt * 6 ); applyView( tilt ); } else if ( tilt !== want ) { tilt = want; applyView( tilt ); }

        const lam = k.read( 'lambda' ), lamPrime = k.read( 'lambdaPrime' ), theta = k.read( 'theta' );
        const phi = k.read( 'phi' ), pe = k.read( 'pe' ), p = k.read( 'p' );
        // animation phase of the 2D waves (only when their shape object changed)
        const sh = kit.node( 'incidentWave2d' ).shape;
        if ( sh !== shapeSeen ) { shapeSeen = sh; const ph = phaseOf( sh, 0, IN_X1, 1.1 * lam ); if ( ph !== null ) { phase = ph; } }
        drawWave( incident, lam, phase );
        drawWave( scattered, lamPrime, phase );
        const th = theta * Math.PI / 180;
        scattered.g.rotation.z = th;
        // detector on the rail at θ, arm turning with it
        detector.position.set( CX + R * Math.cos( th ), -CY + R * Math.sin( th ), 0 ); detector.rotation.z = th;
        arm.rotation.z = th;
        // recoil arrow (kept where it was while not drawn, as the 2D arrow is)
        const ra = recoilArrow( phi, pe, p );
        arrow.visible = ra.visible;
        if ( ra.visible ) {
          arrow.rotation.z = -ra.angle * Math.PI / 180;
          const len = ra.length, shaftLen = Math.max( 0.01, len - 11 );
          shaft.scale.x = shaftLen; shaft.position.x = STAGE.arrowTail + shaftLen / 2;
          head.position.x = STAGE.arrowTail + shaftLen;
          arrowAnchor[ 0 ] = STAGE.arrowTail + len / 2;
          arrowValue = ra.angle;
        }
        // recoiling electron: where the sim's own animation has it (view state of the 2D node, which the kit keeps hidden)
        const c2 = moving2d.center;
        recoilE.position.set( c2.x, -c2.y, RECOIL_Z );
        recoilE.visible = moving2d.visible;
        { const d = Math.hypot( c2.x - CX, c2.y - CY ), trip = ra.length > 0 ? MathUtils.clamp( ( d - STAGE.arrowTail ) / ra.length, 0, 1 ) : 0; recoilE.material.opacity = 0.85 * ( 1 - trip * 0.6 ); }
        // labels in 「돌려 보기」 only
        const shown = [];
        for ( const l of labels ) { const show = k.mode === 'orbit' && ( l !== recoilLabel || arrow.visible ); if ( show ) { drawLabel( l ); } l.sp.visible = show && !l.empty; if ( l.sp.visible ) { shown.push( l ); } }
        if ( shown.length ) {
          kit.renderer.getSize( vp );
          if ( vp.y > vp.x ) { layoutState = null; calloutsOn = true; calloutUpdate( shown, now, tilt === want ); }
          else { resetCallouts(); placeLabels( shown, recoilLabel, STAGE.arrowTail, STAGE.arrowTail + ra.length, dt ); }
        } else { hideLabels(); }
        for ( const l of labels ) { if ( !l.sp.visible ) { l.off = null; } }
      },
      dispose() {
        kit.scene.onBeforeRender = beforeRenderWas;
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        kit.renderer.shadowMap.type = shadowTypeBefore === undefined ? PCFShadowMap : shadowTypeBefore; kit.renderer.shadowMap.needsUpdate = true;
        for ( const [ l, v, pos, rad, blur, bias ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } if ( rad !== undefined ) { l.shadow.radius = rad; l.shadow.blurSamples = blur; l.shadow.bias = bias; } }
        envTarget.dispose();
        for ( const l of labels ) { l.tex.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
