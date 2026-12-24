// bsshs-laser as a real-time 3D optics bench: an optically pumped crystal rod between a fully reflecting back mirror and a partly
// transmitting output mirror (both in mirror mounts on optical posts), a linear pump lamp in a polished reflector, the output beam and a
// power-meter head with its console. World units are layout pixels of the cavity node (y up in the stage); everything follows the 2D
// cavity node (kit.follow). Read-only: the scene never writes the model.
// Physics: every atom state and photon (position, direction, phase, coherent or not, inside or outside the cavity) is the model's own
// photonSystem (kit.read copies); the light colours are the sim's VisibleColor fills; the mirror look, the lamp glow and the beam opacity
// come from derive.mjs (see its header). The energy-level diagram and the gain meter stay the sim's own 2D panels.
import {
  Group, Mesh, Color, Vector3, Vector2, Quaternion, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PointLight,
  CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, TubeGeometry, CircleGeometry, LatheGeometry, BoxGeometry, CurvePath, LineCurve3,
  QuadraticBezierCurve3, CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils,
  Sprite, SpriteMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mirrorTransmittance, pumpFlux, beamOpacity, packetPoints, CAVITY, PACKET } from './derive.mjs';
import { labelLayout } from './label-layout.mjs';

// ---- cavity geometry in the cavity node's coordinates (layout px, y DOWN); mirrors CavityNode.ts of the sim -------------------------------
const MED_H = CAVITY.mediumLength / CAVITY.aspect;                       // 73.9 px
const ROD = { x0: CAVITY.mediumLeft, x1: CAVITY.mediumLeft + CAVITY.mediumLength, cy: CAVITY.mediumTop + MED_H / 2, R: MED_H / 2 };
const MIRROR_R = ( MED_H + 24 ) / 2;                                       // the 2D mirrors are MED_H + 24 tall (side view of a disc)
const BACK = { x0: 29, x1: 38 };                                            // 2D back mirror: MEDIUM_LEFT − 9 − 2, 9 thick
const OUT = { x0: 382, x1: 388 };                                           // 2D output mirror: MEDIUM_LEFT + LENGTH + 2, 6 thick
const MOUNT_R = MIRROR_R + 6;                                               // mirror mount ring outer radius
const LAMP = { x0: 60, x1: 360, cy: 33, r: 7 };                             // 2D lamp: 300 × 14 rounded rectangle
const METER = { x0: 467, x1: 497, cx: 482, R: ( MED_H - 8 ) / 2 };          // 2D detector head: 30 × (MED_H − 8)
const SENSOR_R = 11;
const BEAM_R = 4;                                                           // 2D beam: 8 px high
const CLAMP_X = [ 82.5, 337.5 ];                                            // rod clamps sit between atom columns (column pitch 21.25 px)
const TABLE = 300;                                                          // room floor under the optical table: below the cavity panel, behind the next 2D panels in 「고정」
// optical table: the apparatus stands on it, right under the mirror mounts (mount bottom 166), so no post runs behind the 2D labels and legend (label row from y 164, legend to y ≈ 240):
// its pale top and front face are the clear background of those texts in 「고정」
const BENCH = { top: 168, x0: -4, x1: 498, z0: -100, z1: 44 };
const POST_R = 3.2, HOLDER_R = 5.6, BASE_R = 14;
const LAMP_STAND_Z = -62;                                                   // lamp brackets reach back behind the rod (rod back at z = −R)
const SHEAR = { x: 0.12, y: -0.16 };                                        // 「고정」: z = 0 stays on the 2D layout, depth shows as a slight oblique parallax
const CENTRE = { x: 270, y: 160 };                                          // apparatus centre (cavity layout px)
const ORBIT_SHIFT = { wide: { x: 0, y: 0 }, portrait: { x: 0, y: -46 } };      // 「돌려 보기」: where the apparatus centre shows, relative to its 「고정」 place (world px, y up)
const MAX_PHOTONS = 160, SEGS = PACKET.samples - 1, ATOMS = 64;
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** Solid parts a photon packet must not be drawn through (layout px at z = 0): [x0, x1, |y − cy| from, |y − cy| to]. */
const SOLIDS = [
  [ 13, ROD.x0 - 0.01, 0, MOUNT_R + 1 ],                                    // back mirror (opaque coating) and its mount
  [ OUT.x0 - 1.5, OUT.x1 + 3.5, MIRROR_R - 0.5, MOUNT_R + 1 ],              // output mount ring (the glass disc inside it transmits)
  [ METER.x0, 560, 0, METER.R + 2 ],                                        // power meter head
  [ CLAMP_X[ 0 ] - 3, CLAMP_X[ 0 ] + 3, ROD.R - 0.5, 999 ], [ CLAMP_X[ 1 ] - 3, CLAMP_X[ 1 ] + 3, ROD.R - 0.5, 999 ], // rod clamps and their posts
  [ 27, 40, MOUNT_R - 2, 999 ], [ OUT.x0 - 1, OUT.x1 + 4, MOUNT_R - 2, 999 ] // mirror posts
];
const inSolid = ( x, y ) => { const d = Math.abs( y - ROD.cy ); for ( const s of SOLIDS ) { if ( x >= s[ 0 ] && x <= s[ 1 ] && d >= s[ 2 ] && d <= s[ 3 ] ) { return true; } } return false; };

/** Rounded polyline as a tube: corners replaced by quadratic arcs of radius r. */
function roundedTube( pts, r, tubeR, mat ) {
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
  const mesh = new Mesh( new TubeGeometry( path, Math.max( 24, pts.length * 20 ), tubeR, 10, false ), mat );
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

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
const plainText = n => String( n.string ).replace( /[‪-‮⁦-⁩]/g, '' );
const textNodes = n => { const out = []; const walk = o => { if ( 'stringProperty' in o || '_string' in o ) { out.push( o ); } o.children.forEach( walk ); }; walk( n ); return out; };
/** A scenery fill (a Color, or a Property holding one) as a three.js colour; false when it is not a colour. */
const fillColor = ( f, out ) => {
  const c = f && typeof f === 'object' && 'value' in f && typeof f.link === 'function' ? f.value : f;
  if ( c && typeof c === 'object' && 'r' in c ) { out.setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ); return true; }
  return false;
};

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      light: C( T.physics.light ), conductor: C( T.physics.conductor ), glassP: C( T.physics.glass ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      text: C( T.text ), surface: C( T.surface ), line: C( T.line ), canvasDark: C( T.canvasDark ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const detail = kit.quality.detail;
    const seg = n => Math.max( 8, Math.round( n * ( 0.55 + 0.45 * detail ) ) );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment: reflections for metal and glass, and the kit's light rig scaled for them (restored on dispose) ------------------
    let envTarget = null;
    const rig = [];
    let keyShadow = null;
    if ( kit.renderer ) {
      const pm = new PMREMGenerator( kit.renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      kit.scene.environment = envTarget.texture;
      kit.scene.environmentIntensity = 0.5;
      pm.dispose();
      kit.renderer.shadowMap.type = VSMShadowMap;
      kit.renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = kit.lights;
      rig.push( [ ambient, ambient.intensity ], [ fill, fill.intensity ], [ key, key.intensity, key.position.clone() ] );
      ambient.intensity *= 0.3; fill.intensity *= 0.45; key.intensity *= 0.9;
      keyShadow = { radius: key.shadow.radius, blurSamples: key.shadow.blurSamples, bias: key.shadow.bias };
      key.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); key.shadow.radius = 6; key.shadow.blurSamples = 8; key.shadow.bias = -0.0004;
    }

    // ---- materials ---------------------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const darkAnod = col.rubber.clone().lerp( col.canvasDark, 0.35 );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.15 } ),
      steel: phys( col.metal.clone().lerp( col.rubber, 0.3 ), { metalness: 1, roughness: 0.34, envMapIntensity: 1 } ),
      anodized: phys( darkAnod, { metalness: 0.55, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.8 } ),
      rubber: phys( col.rubber, { metalness: 0, roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.5 } ),
      hr: phys( col.metal, { metalness: 1, roughness: 0.04, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.02 } ),
      coating: own( new MeshPhysicalMaterial( { color: col.metal, metalness: 1, roughness: 0.05, envMapIntensity: 1.5, transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide } ) ),
      substrate: phys( col.glass, { metalness: 0, roughness: 0.03, transparent: true, opacity: 0.16, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      rodGlass: phys( col.glassP.clone().lerp( col.glass, 0.6 ), { metalness: 0, roughness: 0.03, transparent: true, opacity: 0.2, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, side: DoubleSide } ),
      rodCore: own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.55, metalness: 0, side: BackSide, envMapIntensity: 0.25 } ) ),
      lampGlass: phys( col.glass, { metalness: 0, roughness: 0.02, transparent: true, opacity: 0.22, envMapIntensity: 1.6, clearcoat: 1, depthWrite: false } ),
      plasma: own( new MeshBasicMaterial( { color: col.glass, toneMapped: false } ) ),
      reflector: phys( col.metal, { metalness: 1, roughness: 0.12, envMapIntensity: 1.3, side: DoubleSide } ),
      absorber: own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.9, metalness: 0, emissive: col.light, emissiveIntensity: 0 } ) ),
      screen: own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.25, metalness: 0.1, emissive: col.light, emissiveIntensity: 0 } ) ),
      console: phys( col.plastic, { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.6 } ),
      bench: phys( col.surface.clone().lerp( col.line, 0.3 ), { metalness: 0, roughness: 0.8, envMapIntensity: 0.3 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos, name ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( name ) { o.name = name; } parent.add( o ); return o; };
    /** lathe about the +x axis: `profile` points are (radius, axial position) */
    const latheX = ( profile, segments = 64 ) => { const g = new LatheGeometry( profile.map( ( [ r, a ] ) => new Vector2( r, a ) ), seg( segments ) ); g.rotateZ( -Math.PI / 2 ); return g; };
    const LX = -Math.PI / 2; // userData.rotZ of such lathes (the QA tools' solid model of a lathe needs the turn applied to its geometry)
    const cylX = ( r, len, m, parent, pos, segments = 32 ) => { const o = mesh( new CylinderGeometry( r, r, len, seg( segments ) ), m, parent, pos ); o.rotation.z = Math.PI / 2; return o; };
    const cylZ = ( r, len, m, parent, pos, segments = 20 ) => { const o = mesh( new CylinderGeometry( r, r, len, seg( segments ) ), m, parent, pos ); o.rotation.x = Math.PI / 2; return o; };
    const cylY = ( r, y0, y1, m, parent, x, z, segments = 20 ) => mesh( new CylinderGeometry( r, r, y1 - y0, seg( segments ) ), m, parent, L( x, ( y0 + y1 ) / 2, z ) );

    // ---- stage: the cavity node's frame, y up; 「돌려 보기」 turns around the apparatus centre (kit.setOrbitTarget) and eases the oblique shear out --
    const root = new Group(); kit.follow( root, 'cavity' );
    const S = new Group(); S.matrixAutoUpdate = false; root.add( S );
    let shear = 1, centred = 0;
    const applyShear = k => { S.matrix.set( 1, 0, SHEAR.x * k, 0, 0, -1, -SHEAR.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); S.matrixWorldNeedsUpdate = true; };

    // ---- seamless studio: gradient sphere, contact shadows on an invisible floor, a pool of bench light -----------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3000, 1800 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 270, TABLE, -150 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    own( poolTexture );
    const pool = new Mesh( own( new PlaneGeometry( 1400, 800 ) ), own( new MeshBasicMaterial( { map: poolTexture, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 270, TABLE + 1, -60 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );
    const blobTexture = own( canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.text, 0.55 ) ); gr.addColorStop( 0.55, withAlpha( col.text, 0.2 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const blob = ( x, z, rx, rz, a = 1 ) => {
      const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
      m.rotation.x = -Math.PI / 2; m.position.copy( L( x, BENCH.top - 0.4, z ) ); m.renderOrder = -5; m.userData.noPick = true; S.add( m );
    };

    // optical table under the whole apparatus
    { const w = BENCH.x1 - BENCH.x0, h = TABLE - BENCH.top, d = BENCH.z1 - BENCH.z0;
      const t = mesh( new RoundedBoxGeometry( w, h, d, seg( 4 ), 3 ), mat.bench, S, L( ( BENCH.x0 + BENCH.x1 ) / 2, BENCH.top + h / 2, ( BENCH.z0 + BENCH.z1 ) / 2 ), 'bench' );
      t.userData.noPick = true; }

    /** optical post from `yTop` down to the table: steel rod, dark post holder and base plate when there is room for them, otherwise a short pedestal with a flange */
    const post = ( parent, x, yTop, z = 0 ) => {
      const T0 = BENCH.top;
      if ( T0 - yTop > 34 ) {
        cylY( POST_R, yTop, T0 - 21, mat.chrome, parent, x, z );
        cylY( HOLDER_R, T0 - 24, T0 - 4, mat.anodized, parent, x, z );
        mesh( new CylinderGeometry( HOLDER_R + 1.2, HOLDER_R + 1.2, 2.4, seg( 24 ) ), mat.steel, parent, L( x, T0 - 24.2, z ) ); // locking collar
        mesh( new CylinderGeometry( BASE_R, BASE_R + 1, 4, seg( 36 ) ), mat.anodized, parent, L( x, T0 - 2, z ) );
        blob( x, z, BASE_R + 12, BASE_R + 10, 0.85 );
      }
      else {
        cylY( POST_R, yTop, T0 - 1, mat.chrome, parent, x, z );
        mesh( new CylinderGeometry( HOLDER_R + 1, HOLDER_R + 2, 2.4, seg( 24 ) ), mat.steel, parent, L( x, T0 - 1.2, z ) ); // flange on the table
        blob( x, z, 16, 13, 0.4 );
      }
    };

    // ---- gain medium: a polished crystal rod (clear glass skin, dark interior so that the light of the atoms shows, as in the 2D) ----------
    const rod = new Group(); rod.name = 'rod'; rod.position.copy( L( ( ROD.x0 + ROD.x1 ) / 2, ROD.cy ) ); S.add( rod );
    {
      const h = ( ROD.x1 - ROD.x0 ) / 2, R = ROD.R, c = 0.9;
      const skin = mesh( latheX( [ [ 0, -h ], [ R - c, -h ], [ R, -h + c ], [ R, h - c ], [ R - c, h ], [ 0, h ] ], 72 ), mat.rodGlass, rod );
      skin.userData.rotZ = LX; skin.castShadow = false; skin.receiveShadow = false; skin.renderOrder = 2; skin.name = 'rodSkin';
      const core = mesh( new CylinderGeometry( R - 1.4, R - 1.4, 2 * h - 2, seg( 64 ), 1, false ), mat.rodCore, rod );
      core.rotation.z = Math.PI / 2; core.castShadow = false; core.name = 'rodCore';
    }
    // rod clamps: thin steel rings around the rod with a stem down to the post
    for ( const x of CLAMP_X ) {
      const g = new Group(); g.name = 'rodClamp'; S.add( g );
      const ring = mesh( new TorusGeometry( ROD.R + 2.2, 2.2, 12, seg( 64 ) ), mat.steel, g, L( x, ROD.cy ) ); ring.rotation.y = Math.PI / 2;
      mesh( new BoxGeometry( 5, 6, 8 ), mat.steel, g, L( x, ROD.cy + ROD.R + 6.2 ) );
      post( g, x, ROD.cy + ROD.R + 8 );
    }

    // ---- mirrors: the back mirror (fully reflecting coating, closed mount) and the output mirror (partly transmitting coating on glass) ----
    const backMirror = new Group(); backMirror.name = 'backMirror'; backMirror.position.copy( L( ( BACK.x0 + BACK.x1 ) / 2, ROD.cy ) ); S.add( backMirror );
    {
      const c = ( BACK.x0 + BACK.x1 ) / 2;
      const disc = cylX( MIRROR_R - 0.3, BACK.x1 - BACK.x0, mat.hr, backMirror, new Vector3( 0, 0, 0 ), 64 ); disc.name = 'backDisc';
      // mount: ring around the rim, back plate, two adjusters
      const ring = mesh( latheX( [ [ MIRROR_R, BACK.x0 - c ], [ MOUNT_R - 1, BACK.x0 - c ], [ MOUNT_R, BACK.x0 - c + 1 ], [ MOUNT_R, BACK.x1 + 1.2 - c - 1 ], [ MOUNT_R - 1, BACK.x1 + 1.2 - c ], [ MIRROR_R, BACK.x1 + 1.2 - c ], [ MIRROR_R, BACK.x0 - c ] ], 64 ), mat.anodized, backMirror );
      ring.userData.rotZ = LX; ring.name = 'backRing';
      const plate = mesh( latheX( [ [ 0, BACK.x0 - 7 - c ], [ MOUNT_R - 1.5, BACK.x0 - 7 - c ], [ MOUNT_R, BACK.x0 - 5.5 - c ], [ MOUNT_R, BACK.x0 - c - 0.01 ], [ 0, BACK.x0 - c - 0.01 ] ], 64 ), mat.anodized, backMirror );
      plate.userData.rotZ = LX; plate.name = 'backPlate';
      for ( const [ dy, dz ] of [ [ -0.62, 0.62 ], [ 0.62, -0.62 ] ] ) {
        const k = cylX( 3.6, 9, mat.chrome, backMirror, new Vector3( BACK.x0 - 7 - 4.5 - c + 0.2, dy * MIRROR_R, dz * MIRROR_R ), 18 ); k.name = 'adjuster';
        mesh( new CylinderGeometry( 5.2, 5.2, 3, seg( 18 ) ), mat.rubber, backMirror, new Vector3( BACK.x0 - 7 - 9 - c + 1.5, dy * MIRROR_R, dz * MIRROR_R ) ).rotation.z = Math.PI / 2;
      }
      post( S, c, ROD.cy + MOUNT_R - 1 );
    }
    const outputMirror = new Group(); outputMirror.name = 'outputMirror'; outputMirror.position.copy( L( ( OUT.x0 + OUT.x1 ) / 2, ROD.cy ) ); S.add( outputMirror );
    let coating;
    {
      const c = ( OUT.x0 + OUT.x1 ) / 2;
      const sub = cylX( MIRROR_R - 0.4, OUT.x1 - OUT.x0 - 0.4, mat.substrate, outputMirror, new Vector3( 0.2, 0, 0 ), 64 ); sub.castShadow = false; sub.renderOrder = 3; sub.name = 'outputSubstrate';
      coating = mesh( new CircleGeometry( MIRROR_R - 0.3, seg( 64 ) ), mat.coating, outputMirror, new Vector3( OUT.x0 - c, 0, 0 ) );
      coating.rotation.y = -Math.PI / 2; coating.castShadow = false; coating.renderOrder = 4; coating.name = 'outputCoating';
      const ring = mesh( latheX( [ [ MIRROR_R, OUT.x0 - 1 - c ], [ MOUNT_R - 1, OUT.x0 - 1 - c ], [ MOUNT_R, OUT.x0 - c ], [ MOUNT_R, OUT.x1 + 3 - c ], [ MOUNT_R - 1, OUT.x1 + 4 - c ], [ MIRROR_R - 3, OUT.x1 + 4 - c ], [ MIRROR_R - 3, OUT.x1 + 0.05 - c ], [ MIRROR_R, OUT.x1 + 0.05 - c ], [ MIRROR_R, OUT.x0 - 1 - c ] ], 64 ), mat.anodized, outputMirror );
      ring.userData.rotZ = LX; ring.name = 'outputRing';
      post( S, c + 1, ROD.cy + MOUNT_R - 1 );
    }

    // ---- pump lamp: a linear lamp (glass tube, glowing fill, electrode caps) in a polished half-pipe reflector, on brackets behind the rod ----
    const lamp = new Group(); lamp.name = 'lamp'; lamp.position.copy( L( ( LAMP.x0 + LAMP.x1 ) / 2, LAMP.cy ) ); S.add( lamp );
    const LH = ( LAMP.x1 - LAMP.x0 ) / 2;
    let plasma;
    {
      const tube = cylX( LAMP.r, 2 * LH - 4, mat.lampGlass, lamp, new Vector3( 0, 0, 0 ), 40 ); tube.castShadow = false; tube.renderOrder = 3; tube.name = 'lampTube';
      plasma = cylX( LAMP.r - 2.6, 2 * LH - 12, mat.plasma, lamp, new Vector3( 0, 0, 0 ), 28 ); plasma.castShadow = false; plasma.name = 'lampPlasma';
      for ( const s of [ -1, 1 ] ) {
        const cap = mesh( latheX( [ [ 0, -4.5 ], [ LAMP.r + 0.6, -4.5 ], [ LAMP.r + 1.6, -3.5 ], [ LAMP.r + 1.6, 3.5 ], [ LAMP.r + 0.6, 4.5 ], [ 0, 4.5 ] ], 32 ), mat.chrome, lamp, new Vector3( s * ( LH - 2.5 ), 0, 0 ) );
        cap.userData.rotZ = LX; cap.name = 'lampCap';
        // bracket from the cap straight back, then the post down to the floor
        const bx = s * ( LH - 2.5 );
        cylZ( 2.3, -LAMP_STAND_Z - 6, mat.chrome, lamp, new Vector3( bx, 0, ( LAMP_STAND_Z - 6 ) / 2 ) );
        mesh( new SphereGeometry( 4.2, seg( 16 ), seg( 12 ) ), mat.chrome, lamp, new Vector3( bx, 0, LAMP_STAND_Z ) );
        post( S, ( LAMP.x0 + LAMP.x1 ) / 2 + bx, LAMP.cy, LAMP_STAND_Z );
      }
      const refl = mesh( new CylinderGeometry( LAMP.r + 3.6, LAMP.r + 3.6, 2 * LH - 22, seg( 40 ), 1, true, Math.PI, Math.PI ), mat.reflector, lamp );
      refl.rotation.z = -Math.PI / 2; refl.name = 'reflector';
    }
    const lampLight = new PointLight( col.light, 0, 700, 1.6 ); lampLight.position.set( 0, -LAMP.r - 8, 6 ); lamp.add( lampLight );
    // the pump light falling on the rod: a faint sheet whose strength follows the pump flux (the 2D pump arrows stay on top)
    const sheetMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0, depthWrite: false, toneMapped: false } ) );
    const sheet = new Mesh( own( new BoxGeometry( 2 * LH - 40, ROD.cy - ROD.R - LAMP.cy - LAMP.r - 4, 2 * LAMP.r ) ), sheetMat );
    sheet.position.copy( L( ( LAMP.x0 + LAMP.x1 ) / 2, ( LAMP.cy + LAMP.r + ROD.cy - ROD.R ) / 2 ) ); sheet.renderOrder = 1; sheet.userData.noPick = true; S.add( sheet );

    // ---- output beam and the power meter head (thermopile disc in an anodized housing), its cable and console ----------------------------------
    const beam = new Group(); beam.name = 'beam'; beam.position.copy( L( ( OUT.x1 + METER.x0 ) / 2, ROD.cy ) ); S.add( beam );
    const beamLen = METER.x0 + 1.8 - OUT.x1;
    const beamMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0, depthWrite: false, toneMapped: false } ) );
    const haloMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0, depthWrite: false, toneMapped: false } ) );
    { const core = cylX( BEAM_R, beamLen, beamMat, beam, new Vector3( 0.9, 0, 0 ), 24 ); core.castShadow = false; core.receiveShadow = false; core.renderOrder = 6; core.userData.noPick = true;
      const halo = cylX( BEAM_R * 2.2, beamLen, haloMat, beam, new Vector3( 0.9, 0, 0 ), 24 ); halo.castShadow = false; halo.receiveShadow = false; halo.renderOrder = 7; halo.userData.noPick = true; }
    const meter = new Group(); meter.name = 'meter'; meter.position.copy( L( METER.cx, ROD.cy ) ); S.add( meter );
    let sensor;
    {
      const a0 = METER.x0 - METER.cx, a1 = METER.x1 - METER.cx, R = METER.R;
      const head = mesh( latheX( [ [ 0, a0 + 2.2 ], [ SENSOR_R + 1, a0 + 2.2 ], [ SENSOR_R + 2.5, a0 ], [ R - 2.5, a0 ], [ R, a0 + 2.5 ], [ R, a1 - 2.5 ], [ R - 2.5, a1 ], [ 0, a1 ] ], 64 ), mat.anodized, meter );
      head.userData.rotZ = LX; head.name = 'meterHead';
      sensor = mesh( new CircleGeometry( SENSOR_R + 1.2, seg( 40 ) ), mat.absorber, meter, new Vector3( a0 + 1.9, 0, 0 ) ); sensor.rotation.y = -Math.PI / 2; sensor.name = 'sensor';
      const bezel = mesh( new TorusGeometry( SENSOR_R + 2.6, 0.9, 10, seg( 48 ) ), mat.chrome, meter, new Vector3( a0 + 0.2, 0, 0 ) ); bezel.rotation.y = Math.PI / 2;
      post( S, METER.cx, ROD.cy + R - 1 );
      // cable from the underside of the head straight down to the table, then back to the console: nothing reaches past the head's right side, which is close to the edge at 390 px
      const cz = -70, cx = METER.cx - 4;
      S.add( roundedTube( [ L( METER.cx + 10, ROD.cy + R - 2, -8 ), L( METER.cx + 10, BENCH.top - 2.3, -8 ), L( METER.cx + 10, BENCH.top - 2.3, cz + 21.5 ) ], 8, 2.3, mat.rubber ) );
      const box = new Group(); box.name = 'console'; box.position.copy( L( cx, BENCH.top - 13, cz ) ); S.add( box );
      mesh( new RoundedBoxGeometry( 70, 26, 44, seg( 4 ), 4 ), mat.console, box );
      mesh( new PlaneGeometry( 44, 12 ), mat.screen, box, new Vector3( -6, 2, 22.1 ) ).castShadow = false;
      blob( cx, cz, 48, 32 );
    }
    const sensorLight = new PointLight( col.light, 0, 160, 1.6 ); sensorLight.position.set( METER.x0 - METER.cx - 10, 0, 0 ); meter.add( sensorLight );

    // ---- atoms and photons of the model's picture: instanced, positions and states read every frame -----------------------------------------
    const atomsGroup = new Group(); atomsGroup.name = 'atoms'; S.add( atomsGroup );
    const photonsGroup = new Group(); photonsGroup.name = 'photons'; S.add( photonsGroup );
    const ATOM_R = 5;
    const excitedMat = own( new MeshBasicMaterial( { color: col.light, toneMapped: false, transparent: true, opacity: 1 } ) );
    const groundMat = own( new MeshStandardMaterial( { color: col.conductor, roughness: 0.45, metalness: 0.2, transparent: true, opacity: 1 } ) );
    const glowMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false } ) );
    const pumpRingMat = own( new MeshBasicMaterial( { color: col.surface, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false } ) );
    const emitRingMat = own( new MeshBasicMaterial( { color: col.light, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false } ) );
    const excitedI = kit.instances( own( new SphereGeometry( 1, seg( 18 ), seg( 12 ) ) ), excitedMat, ATOMS );
    const groundI = kit.instances( own( new SphereGeometry( 1, seg( 18 ), seg( 12 ) ) ), groundMat, ATOMS );
    const glowI = kit.instances( own( new SphereGeometry( 1, seg( 14 ), seg( 10 ) ) ), glowMat, ATOMS );
    const pumpRingI = kit.instances( own( new TorusGeometry( ATOM_R + 3, 0.75, 6, seg( 28 ) ) ), pumpRingMat, ATOMS );
    const emitRingI = kit.instances( own( new TorusGeometry( ATOM_R + 3, 0.75, 6, seg( 28 ) ) ), emitRingMat, ATOMS );
    for ( const [ m, o ] of [ [ groundI, 5 ], [ excitedI, 5 ], [ glowI, 6 ], [ pumpRingI, 7 ], [ emitRingI, 7 ] ] ) { m.renderOrder = o; m.userData.noPick = true; m.castShadow = false; atomsGroup.add( m ); m.count = 0; }
    const packetMat = own( new MeshBasicMaterial( { color: col.light, toneMapped: false, transparent: true, opacity: 1 } ) );
    const packetI = kit.instances( own( new CylinderGeometry( 1, 1, 1, 6, 1, true ) ), packetMat, MAX_PHOTONS * SEGS );
    const jointI = kit.instances( own( new SphereGeometry( 1, 6, 4 ) ), packetMat, MAX_PHOTONS * ( SEGS + 1 ) );
    for ( const m of [ packetI, jointI ] ) { m.renderOrder = 8; m.userData.noPick = true; m.castShadow = false; m.count = 0; photonsGroup.add( m ); }
    const mtx = new Matrix4(), quat = new Quaternion(), pos3 = new Vector3(), scl = new Vector3(), yAxis = new Vector3( 0, 1, 0 ), dirV = new Vector3();

    // ---- labels for 「돌려 보기」 (in 「고정」 the 2D text is on screen; the 3D labels turn with the bench) ---------------------------------------
    const labels = [];
    function label( getText, at, scale = 0.5, size = 22 ) {
      const c = document.createElement( 'canvas' ); const L0 = labelLayout( 1, size ); c.width = L0.width; c.height = L0.height;
      const tex = new CanvasTexture( c ); tex.colorSpace = SRGBColorSpace;
      const sp = new Sprite( own( new SpriteMaterial( { map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
      sp.position.copy( at ); sp.renderOrder = 30; sp.userData.noPick = true; sp.visible = false; S.add( sp );
      const entry = { sp, tex, c, text: null, getText, scale, size, empty: false };
      labels.push( entry ); return entry;
    }
    const drawLabel = e => {
      const t = e.getText();
      if ( t === e.text ) { return; }
      e.text = t; e.empty = t === '';
      const lines = t.split( '\n' ), lay = labelLayout( lines.length, e.size );
      if ( lay.height !== e.c.height ) { // more or fewer lines: a canvas of the new height and a new texture (a texture keeps its first size)
        e.c.height = lay.height; e.tex.dispose();
        e.tex = new CanvasTexture( e.c ); e.tex.colorSpace = SRGBColorSpace; e.sp.material.map = e.tex; e.sp.material.needsUpdate = true;
      }
      const g = e.c.getContext( '2d' ); g.clearRect( 0, 0, lay.width, lay.height );
      g.font = `600 ${e.size * 2}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = Math.min( lay.width - 12, Math.max( ...lines.map( x => g.measureText( x ).width ) ) + 28 );
      g.fillStyle = withAlpha( col.surface, 0.9 ); g.beginPath(); g.roundRect( lay.width / 2 - w / 2, lay.boxTop, w, lay.boxH, 14 ); g.fill();
      g.strokeStyle = withAlpha( col.line, 1 ); g.lineWidth = 2; g.stroke();
      g.fillStyle = hex( col.text );
      lines.forEach( ( x, i ) => g.fillText( x, lay.width / 2, lay.lineY[ i ] ) );
      e.tex.needsUpdate = true;
      e.sp.scale.set( lay.width * e.scale * 0.5, lay.height * e.scale * 0.5, 1 );
    };
    const nodeText = id => () => textNodes( kit.node( id ) ).map( plainText ).join( '  ' );
    label( nodeText( 'lampLabel' ), L( 210, LAMP.cy - 26, 0 ), 0.75 );
    label( nodeText( 'backLabel' ), L( 58, ROD.cy + MOUNT_R + 20, 30 ), 0.75 ); // a little inside the mirror: at 390 px the turned bench reaches the left edge
    label( nodeText( 'mediumLabel' ), L( 210, ROD.cy + ROD.R + 26, 40 ), 0.75 );
    label( nodeText( 'outputLabel' ), L( 386, ROD.cy + MOUNT_R + 20, 30 ), 0.75 );
    label( () => textNodes( kit.node( 'meterReadout' ) ).map( plainText ).join( '\n' ), L( METER.cx - 6, ROD.cy + METER.R + 30, 30 ), 0.75 ); // name over value, as in the 2D: narrower, off the right edge

    // ---- values the checks read back (kit.register value) ----------------------------------------------------------------------------------
    let vT = 0, vCoat = 1, vPump = 0, vBeam = 0, vAtoms = 0, vLambda = 0;
    kit.register( 'rod', rod, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'backMirror', backMirror, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'outputMirror', outputMirror, { anchor: [ 0, 0, 0 ], value: () => vT } );
    kit.register( 'mirrorCoating', coating, { anchor: [ 0, 0, 0 ], value: () => vCoat } );
    kit.register( 'lamp', lamp, { anchor: [ 0, 0, 0 ], value: () => vPump } );
    kit.register( 'lampGlow', plasma, { anchor: [ 0, 0, 0 ], value: () => vPump } );
    kit.register( 'beam', beam, { anchor: [ 0, 0, 0 ], value: () => vBeam } );
    kit.register( 'meter', meter, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'atoms', atomsGroup, { anchor: [ 0, 0, 0 ], value: () => vAtoms } );
    kit.register( 'photons', photonsGroup, { anchor: [ 0, 0, 0 ], value: () => vLambda } );

    applyShear( 1 );
    const light = new Color( col.light ), pumpC = new Color( col.light ), dim = col.glass.clone().lerp( col.metal, 0.5 );
    const centreLocal = new Vector3( CENTRE.x, CENTRE.y, 0 ), centreWorld = new Vector3();
    let lastTime = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.05, ( now - lastTime ) / 1000 ); lastTime = now;
        const orbit = k.mode === 'orbit';
        const wantShear = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( wantShear - shear ) > 1e-3 ) { shear += ( wantShear - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== wantShear ) { shear = wantShear; applyShear( shear ); }
        // 「돌려 보기」: the sim's panels stay on screen (owner rule: readouts and controls are not hidden), so the turned apparatus must stay in the
        // cavity area they leave free. The camera looks at the turn centre T (kit.setOrbitTarget, world px, eased in by the kit); a point C at the
        // target's depth shows (C − T) / zoom from the display centre, so T = C − D·zoom puts the apparatus centre C at D = its own 「고정」 place
        // (plus ORBIT_SHIFT, the room left by the kit's caption stack). `centred` only fades the orbit-only parts (labels, pump light sheet) in and out.
        const wantC = orbit ? 1 : 0;
        centred = Math.abs( wantC - centred ) < 1e-3 ? wantC : centred + ( wantC - centred ) * Math.min( 1, dt * 7 );
        centreWorld.copy( centreLocal ).applyMatrix4( root.matrixWorld );
        { const z = k.view && k.view.zoom > 0 ? k.view.zoom : 1, sh = ORBIT_SHIFT[ k.camera && k.camera.aspect < 0.87 ? 'portrait' : 'wide' ];
          const dx = centreWorld.x + sh.x, dy = centreWorld.y + sh.y;
          k.setOrbitTarget( centreWorld.x - dx * z, centreWorld.y - dy * z ); }

        // colours: laser light and pump light are the sim's own (VisibleColor of the model wavelengths)
        fillColor( k.node( 'beam2d' ).fill, light );
        fillColor( k.node( 'lamp2d' ).fill, pumpC );
        const R = k.read( 'reflectivity' ), W = k.read( 'pumpRate' ) || 0, P = k.read( 'outputPower' ) || 0, nm = k.read( 'wavelength' ) || 632.6;

        // output mirror: coating alpha = R, so the background shows through with weight T = 1 − R
        vT = mirrorTransmittance( R === null ? 100 : R ); vCoat = 1 - vT;
        mat.coating.opacity = vCoat;
        // pump lamp: glow ∝ pump flux, colour of the pump light
        vPump = pumpFlux( W );
        mat.plasma.color.copy( dim ).lerp( pumpC, Math.min( 1, 0.35 + 0.65 * vPump ) );
        if ( vPump === 0 ) { mat.plasma.color.copy( dim ); }
        lampLight.color.copy( pumpC ); lampLight.intensity = 1600 * vPump;
        sheetMat.color.copy( pumpC ); sheetMat.opacity = 0.16 * vPump * centred; // only while the 2D pump arrows are hidden (돌려 보기)
        sheet.visible = sheetMat.opacity > 0.002;
        // output beam: the sim's own opacity rule on the model's output power
        vBeam = beamOpacity( P );
        beamMat.color.copy( light ); beamMat.opacity = vBeam; haloMat.color.copy( light ); haloMat.opacity = 0.22 * vBeam;
        beam.visible = vBeam > 0;
        const flash = k.read( 'meterFlash' ) || 0;
        mat.absorber.emissive.copy( light ); mat.absorber.emissiveIntensity = vBeam > 0 ? 0.25 + 0.5 * vBeam : 0;
        if ( flash > 0 ) { mat.absorber.emissiveIntensity += 1.2 * Math.min( 1, flash / 0.35 ); }
        sensorLight.color.copy( light ); sensorLight.intensity = 300 * vBeam;
        mat.screen.emissive.copy( light ); mat.screen.emissiveIntensity = vBeam > 0 ? 0.35 + 0.5 * vBeam : 0.05;

        // atoms: the model's 64 atoms, E₂ glowing in the laser colour, E₁ grey; rings just after pumping (white) or emitting (laser colour)
        excitedMat.color.copy( light ); glowMat.color.copy( light ); emitRingMat.color.copy( light ); packetMat.color.copy( light );
        const atoms = k.read( 'atoms' ) || [];
        let ne = 0, ng = 0, np = 0, nr = 0;
        for ( const a of atoms ) {
          const x = CAVITY.mediumLeft + a.x * CAVITY.mediumLength, y = -( CAVITY.mediumTop + a.y * MED_H );
          if ( a.excited ) { kit.setInstance( excitedI, ne, x, y, 0, ATOM_R ); kit.setInstance( glowI, ne, x, y, 0, ATOM_R * 1.65 ); ne++; }
          else { kit.setInstance( groundI, ng, x, y, 0, ATOM_R ); ng++; }
          if ( a.pumpFlash > 0 ) { kit.setInstance( pumpRingI, np, x, y, 0, 1 ); np++; }
          else if ( a.emitFlash > 0 ) { kit.setInstance( emitRingI, nr, x, y, 0, 1 ); nr++; }
        }
        excitedI.count = glowI.count = ne; groundI.count = ng; pumpRingI.count = np; emitRingI.count = nr;
        for ( const m of [ excitedI, glowI, groundI, pumpRingI, emitRingI ] ) { m.instanceMatrix.needsUpdate = true; }
        vAtoms = ne;

        // photons: the model's wave packets (derive.packetPoints, the sim's drawing rule), not drawn inside solid parts
        const photons = k.read( 'photons' ) || [];
        let ns = 0, nj = 0;
        for ( const p of photons ) {
          if ( ns >= MAX_PHOTONS * SEGS ) { break; }
          const pts = packetPoints( p, nm );
          const fade = p.axial ? 1 : Math.max( 0, 1 - p.age / 1.4 );
          if ( fade <= 0 ) { continue; }
          const r = ( p.coherent ? 1.1 : 0.8 ) * ( 0.45 + 0.55 * fade );
          const inside = p.axial && !p.outside; // bouncing between the mirrors: drawn only between the mirror faces (the 2D mirrors cover the rest)
          const ok = pts.map( ( [ x, y ] ) => !inSolid( x, y ) && !( inside && ( x < ROD.x0 || x > ROD.x1 ) ) );
          for ( let i = 0; i < pts.length; i++ ) {
            if ( !ok[ i ] ) { continue; }
            const [ x, y ] = pts[ i ];
            mtx.compose( pos3.set( x, -y, 0 ), quat.identity(), scl.setScalar( r ) ); jointI.setMatrixAt( nj++, mtx );
            if ( i + 1 < pts.length && ok[ i + 1 ] ) {
              const [ x2, y2 ] = pts[ i + 1 ];
              dirV.set( x2 - x, -( y2 - y ), 0 ); const len = dirV.length(); dirV.divideScalar( len );
              quat.setFromUnitVectors( yAxis, dirV );
              mtx.compose( pos3.set( ( x + x2 ) / 2, -( y + y2 ) / 2, 0 ), quat, scl.set( r, len, r ) ); packetI.setMatrixAt( ns++, mtx );
            }
          }
        }
        packetI.count = ns; jointI.count = nj;
        packetI.instanceMatrix.needsUpdate = jointI.instanceMatrix.needsUpdate = true;
        vLambda = nm / PACKET.nmPerPx;

        // labels in 「돌려 보기」 only
        for ( const l of labels ) { if ( orbit ) { drawLabel( l ); } l.sp.visible = orbit && !l.empty && centred > 0.5; }
      },
      dispose() {
        if ( kit.renderer ) {
          kit.renderer.shadowMap.type = PCFShadowMap; kit.scene.environment = null;
          for ( const [ l, v, p ] of rig ) { l.intensity = v; if ( p ) { l.position.copy( p ); } }
          if ( keyShadow ) { Object.assign( kit.lights.key.shadow, keyShadow ); }
        }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const l of labels ) { l.tex.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
