// Parts of the Photons screen's optics bench, in the frame of the PhET testing area (stage units = layout px, y up, z toward
// the viewer; the model maps to the stage by x 640, PhotonTestingArea's modelViewTransform). The screen is read as a TOP VIEW of a
// tabletop bench: every device's top face is the z = 0 plane (where the 2D art, the push button and the count readouts are), the
// beam runs at z = BEAM_Z inside the devices, and the devices stand on posts on a stainless breadboard at z = TABLE_Z.
// In a top view the plane of incidence at the splitter is the table, so the s-polarised (vertical, perpendicular to the table)
// light is the reflected part and the p-polarised (horizontal) light passes: the same split as the model's
// P(reflect) = sin^2(theta), theta from the horizontal (PolarizingBeamSplitter.testForPhotonInteraction).
import {
  Group, Mesh, Shape, Path, ExtrudeGeometry, LatheGeometry, CylinderGeometry, BoxGeometry,
  SphereGeometry, Vector2, Matrix4, Color, MeshPhysicalMaterial, ShaderMaterial, InstancedBufferAttribute, DoubleSide
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { shadowed, canvasTexture, css } from './common.mjs';

export const MVT = 640;              // PhotonTestingArea: createSinglePointScaleInvertedYMapping( ZERO, ZERO, 640 )
export const PHOTON_R = 5;           // PhotonSprites.TARGET_PHOTON_VIEW_RADIUS (view px)
export const BEAM_Z = -24;           // height of the beam axis below the devices' top faces
export const TABLE_Z = -80;          // top of the breadboard
export const LASER = Object.freeze( { body: { w: 95, h: 55 }, nozzle: { w: 15, h: 45 } } ); // LaserNode LASER_BODY_SIZE, NOZZLE_SIZE
export const DETECTOR = Object.freeze( { w: 85, h: 50, corner: 10 } );                          // PhotonDetectorNode DETECTOR_BODY_SIZE, cornerRadius
export const PBS_SIZE = 0.07;        // PolarizingBeamSplitter size (model m, square)
export const MIRROR_OFFSET = 5;      // the mirror's silvered face stands one photon radius behind the model's reflection line

/**
 * Plate with round holes: a (a, b) outline extruded by `t`; `map` turns (a, b, e) into the scene axes.
 * @param {number} a0 @param {number} a1 @param {number} b0 @param {number} b1 @param {number} t
 * @param {{ a: number, b: number, r: number }[]} holes @param {Matrix4} map @param {number} [round]
 */
export function holePlate( a0, a1, b0, b1, t, holes, map, round = 0 ) {
  const sh = new Shape(), r = Math.min( round, ( a1 - a0 ) / 2, ( b1 - b0 ) / 2 );
  sh.moveTo( a0 + r, b0 ); sh.lineTo( a1 - r, b0 ); if ( r ) { sh.absarc( a1 - r, b0 + r, r, -Math.PI / 2, 0, false ); }
  sh.lineTo( a1, b1 - r ); if ( r ) { sh.absarc( a1 - r, b1 - r, r, 0, Math.PI / 2, false ); }
  sh.lineTo( a0 + r, b1 ); if ( r ) { sh.absarc( a0 + r, b1 - r, r, Math.PI / 2, Math.PI, false ); }
  sh.lineTo( a0, b0 + r ); if ( r ) { sh.absarc( a0 + r, b0 + r, r, Math.PI, Math.PI * 1.5, false ); }
  for ( const h of holes ) { const p = new Path(); p.absarc( h.a, h.b, h.r, 0, Math.PI * 2, true ); sh.holes.push( p ); }
  const g = new ExtrudeGeometry( sh, { depth: t, bevelEnabled: false, curveSegments: 28 } );
  g.applyMatrix4( map );
  return g;
}
/** (a, b, e) -> (x, y, z) = (e, a, b): a plate across the x axis, extruded toward +x. */
export const ACROSS_X = new Matrix4().set( 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1 );
/** (a, b, e) -> (x, y, z) = (a, -e, b): a plate across the y axis, extruded toward -y. */
export const ACROSS_Y = new Matrix4().set( 1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1 );

/** A tube along +y from 0 to `len` (outer r1, bore r0). */
export function tube( r0, r1, len ) {
  return new LatheGeometry( [ [ r0, 0 ], [ r1, 0 ], [ r1, len ], [ r0, len ], [ r0, 0 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) ), 48 );
}

/** A cylinder standing on the table along z, from z0 up to z1. */
export function zCylinder( r, z0, z1, segs = 28 ) {
  const g = new CylinderGeometry( r, r, z1 - z0, segs ); g.rotateX( Math.PI / 2 ); g.translate( 0, 0, ( z0 + z1 ) / 2 );
  return g;
}

/**
 * Post, post holder and clamping base from a device's bottom (z = top) down to the table, at (x, y) of the parent. `light`: holder and
 * base in light paint instead of black anodizing (devices whose 2D caption, black text, is drawn over them: the caption stays readable).
 * @param {any} parent @param {any} mats @param {(o: any) => any} own
 */
export function post( parent, mats, own, x, y, top, light = false ) {
  const g = new Group(); g.position.set( x, y, 0 ); parent.add( g );
  const add = ( geo, m ) => { const mesh = shadowed( new Mesh( own( geo ), m ) ); g.add( mesh ); return mesh; };
  add( zCylinder( 5, TABLE_Z + 18, top ), mats.steel );
  add( zCylinder( 8.5, TABLE_Z + 3, TABLE_Z + 20 ), light ? mats.plastic : mats.dark );
  add( new RoundedBoxGeometry( 22, 34, 3.2, 2, 1.2 ), light ? mats.plastic : mats.dark ).position.set( 0, 0, TABLE_Z + 1.6 );
  return g;
}

/**
 * The stainless breadboard: a plate whose top face carries a 25-px grid of tapped holes (a texture multiplied into the steel).
 * @param {{ x0: number, x1: number, y0: number, y1: number }} r - stage rectangle
 */
export function breadboard( parent, ctx, r ) {
  const { col, own } = ctx;
  const w = r.x1 - r.x0, h = r.y1 - r.y0, PITCH = 25, k = 3;
  const map = own( canvasTexture( Math.round( w * k ), Math.round( h * k ), ( g, W, H ) => {
    g.fillStyle = css( new Color( 1, 1, 1 ) ); g.fillRect( 0, 0, W, H );
    const ring = css( col.metal.clone().multiplyScalar( 0.55 ) ), hole = css( col.text );
    for ( let x = PITCH / 2; x < w; x += PITCH ) {
      for ( let y = PITCH / 2; y < h; y += PITCH ) {
        g.fillStyle = ring; g.beginPath(); g.arc( x * k, y * k, 3.4 * k, 0, Math.PI * 2 ); g.fill();
        g.fillStyle = hole; g.beginPath(); g.arc( x * k, y * k, 2.4 * k, 0, Math.PI * 2 ); g.fill();
      }
    }
  } ) );
  const top = own( new MeshPhysicalMaterial( { color: col.metal, map, metalness: 0.75, roughness: 0.48, envMapIntensity: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 } ) );
  const side = own( new MeshPhysicalMaterial( { color: col.metal, metalness: 0.85, roughness: 0.4, envMapIntensity: 0.8 } ) );
  const T = 12;
  const plate = shadowed( new Mesh( own( new BoxGeometry( w, h, T ) ), [ side, side, side, side, top, side ] ), false, true );
  plate.position.set( ( r.x0 + r.x1 ) / 2, ( r.y0 + r.y1 ) / 2, TABLE_Z - T / 2 );
  parent.add( plate );
  return plate;
}

/** Glass of the splitter cube (clear, faint tint from the glass token) and its diagonal dielectric coating. */
export function splitterMaterials( ctx ) {
  const { col, own } = ctx;
  return {
    cube: own( new MeshPhysicalMaterial( { color: col.glass, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.32, envMapIntensity: 1.1, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: DoubleSide } ) ),
    coating: own( new MeshPhysicalMaterial( { color: col.glass.clone().lerp( col.negative, 0.35 ), metalness: 0.3, roughness: 0.15, transparent: true, opacity: 0.45, envMapIntensity: 1.2, depthWrite: false, side: DoubleSide } ) ),
    edge: own( new MeshPhysicalMaterial( { color: col.glass.clone().lerp( col.text, 0.25 ), metalness: 0, roughness: 0.1, transparent: true, opacity: 0.55, depthWrite: false } ) )
  };
}

/** Front-surface mirror (a silvered substrate). */
export function mirrorMaterial( ctx ) {
  return ctx.own( new MeshPhysicalMaterial( { color: ctx.col.metal.clone().lerp( new Color( 1, 1, 1 ), 0.35 ), metalness: 1, roughness: 0.04, envMapIntensity: 1.5 } ) );
}

const PHOTON_VERTEX = `
  attribute float instanceAlpha;
  varying vec3 vN; varying vec3 vV; varying float vA;
  void main() {
    vec4 p = vec4( position, 1.0 );
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3( instanceMatrix ) * n;
    #endif
    vec4 mv = modelViewMatrix * p;
    vN = normalize( normalMatrix * n );
    vV = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( -mv.xyz );
    vA = instanceAlpha;
    gl_Position = projectionMatrix * mv;
  }`;

/**
 * The photons of the model: every possible motion state with probability > 0 is one sphere (PhotonSprites draws the same),
 * its fill opacity is the state's probability (PhotonSprites: interior alpha = probability) and an opaque rim outlines it
 * (PhotonSprites: outline alpha 1). Both are camera-facing in any view (rim = grazing normals).
 * @param {number} max - most states drawn
 */
export function buildPhotons( kit, ctx, parent, max ) {
  const { col, own } = ctx;
  const green = col.forceA;
  const coreGeo = own( new SphereGeometry( PHOTON_R * 0.86, 20, 14 ) );
  const alpha = new InstancedBufferAttribute( new Float32Array( max ), 1 );
  coreGeo.setAttribute( 'instanceAlpha', alpha );
  const rimGeo = own( new SphereGeometry( PHOTON_R, 24, 16 ) );
  rimGeo.setAttribute( 'instanceAlpha', new InstancedBufferAttribute( new Float32Array( max ).fill( 1 ), 1 ) );
  const core = kit.instances( coreGeo, own( new ShaderMaterial( {
    uniforms: { color: { value: green.clone() } },
    vertexShader: PHOTON_VERTEX,
    fragmentShader: `
      uniform vec3 color; varying vec3 vN; varying vec3 vV; varying float vA;
      void main() {
        float f = clamp( dot( normalize( vN ), normalize( vV ) ), 0.0, 1.0 );
        gl_FragColor = vec4( color * ( 0.7 + 0.45 * f ), vA );
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false
  } ) ), max );
  const rim = kit.instances( rimGeo, own( new ShaderMaterial( {
    uniforms: { color: { value: green.clone().multiplyScalar( 0.45 ) } },
    vertexShader: PHOTON_VERTEX,
    fragmentShader: `
      uniform vec3 color; varying vec3 vN; varying vec3 vV; varying float vA;
      void main() {
        float g = 1.0 - abs( dot( normalize( vN ), normalize( vV ) ) );
        float a = smoothstep( 0.36, 0.52, g );
        if ( a < 0.01 ) discard;
        gl_FragColor = vec4( color, a * vA );
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false
  } ) ), max );
  core.name = 'photon-fill'; rim.name = 'photon-rim';
  for ( const m of [ core, rim ] ) { m.userData.noPick = true; m.castShadow = m.receiveShadow = false; m.renderOrder = 8; parent.add( m ); }
  core.renderOrder = 9;
  const m4 = new Matrix4();
  return {
    core, rim,
    /** @param {{ x: number, y: number, p: number }[]} list - stage px and probability */
    set( list, z ) {
      const n = Math.min( list.length, max );
      for ( let i = 0; i < n; i++ ) {
        m4.makeTranslation( list[ i ].x, list[ i ].y, z );
        core.setMatrixAt( i, m4 ); rim.setMatrixAt( i, m4 ); alpha.setX( i, list[ i ].p );
      }
      core.count = rim.count = n;
      core.instanceMatrix.needsUpdate = rim.instanceMatrix.needsUpdate = alpha.needsUpdate = true;
    }
  };
}
