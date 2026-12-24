// Parts of the masses-and-springs bench: a steel coil spring whose wire follows the model every frame (a tube rebuilt in place
// along PhET's coil, derive.mjs), a hooked slotted-style steel weight, the ceiling bar with its spring clamps and the wooden shelf.
// Coordinates: stage px, y up. Read-only: nothing here writes the model.
import {
  Group, Mesh, BufferGeometry, BufferAttribute, Vector3, Vector2, LatheGeometry, TorusGeometry, CylinderGeometry, SphereGeometry,
  PlaneGeometry, MeshBasicMaterial, RepeatWrapping, BoxGeometry, Color
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { coilPoint } from './derive.mjs';
import { canvasTexture, hex } from './studio.mjs';

/** Radius of the eye at the spring's bottom end and of the weight's hook ring (layout px): the two rings interlock like chain links. */
export const EYE = 5;
/** Coil points per turn of the 3D wire (PhET samples 40; 32 is smooth at these sizes). */
const PPL = 32;

const cubic = ( a, b, c, d, t ) => {
  const u = 1 - t;
  return new Vector3(
    u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
    u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
    u * u * u * a.z + 3 * u * u * t * b.z + 3 * u * t * t * c.z + t * t * t * d.z );
};

/**
 * Centreline of the whole spring wire in the spring's frame (origin: bottom end on the axis, which is where the model hangs the
 * weight's hook centre; y up; the top end at y = lengthPx is the spring's top on the ceiling bar). From the bottom: an eye in the
 * y-z plane whose lowest point is the bottom end, a bent arm out to the back of the coil, PhET's coil (derive.coilPoint), a bent arm
 * back to the axis and the straight top end.
 * @param {number} lengthPx @param {number} loops @returns {Vector3[]}
 */
export function springPath( lengthPx, loops ) {
  const pts = [];
  const K = 24;
  for ( let k = 0; k <= K; k++ ) { const f = 2 * Math.PI * k / K; pts.push( new Vector3( 0, EYE + EYE * Math.cos( f ), -EYE * Math.sin( f ) ) ); }
  const N = loops * PPL;
  const p0 = coilPoint( 0, loops, lengthPx, PPL ), p1 = coilPoint( N, loops, lengthPx, PPL );
  const P0 = new Vector3( p0.x, p0.y, p0.z ), P1 = new Vector3( p1.x, p1.y, p1.z );
  const top = new Vector3( 0, 2 * EYE, 0 );
  for ( let k = 1; k < 10; k++ ) { pts.push( cubic( top, new Vector3( 0, 2 * EYE, -10 ), new Vector3( -8, P0.y, P0.z ), P0, k / 10 ) ); }
  for ( let i = 0; i <= N; i++ ) { const q = coilPoint( i, loops, lengthPx, PPL ); pts.push( new Vector3( q.x, q.y, q.z ) ); }
  const C = new Vector3( 0, lengthPx - 14, 0 );
  for ( let k = 1; k <= 10; k++ ) { pts.push( cubic( P1, new Vector3( 8, P1.y, P1.z ), new Vector3( 0, lengthPx - 20, 0 ), C, k / 10 ) ); }
  for ( let k = 1; k <= 4; k++ ) { pts.push( new Vector3( 0, lengthPx - 14 + 14 * k / 4, 0 ) ); }
  return pts;
}

/**
 * A tube along a centreline that is rebuilt in place every frame (the coil stretches with the model; scaling a fixed mesh would
 * flatten the wire). Rotation-minimising frames by parallel transport. Returns the mesh and set( points, radius ).
 * @param {import('three').Material} material
 * @param {number} radial
 */
export function dynamicTube( material, radial = 8 ) {
  const geo = new BufferGeometry();
  const mesh = new Mesh( geo, material );
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  const capGeo = new SphereGeometry( 1, 12, 8 );
  const caps = [ new Mesh( capGeo, material ), new Mesh( capGeo, material ) ];
  for ( const c of caps ) { c.castShadow = true; mesh.add( c ); }
  let count = -1, pos = null, nor = null;
  const T = new Vector3(), Nn = new Vector3(), B = new Vector3(), prevT = new Vector3(), tmp = new Vector3();
  return {
    mesh, capGeo,
    set( pts, r ) {
      const M = pts.length;
      if ( M !== count ) {
        count = M;
        pos = new Float32Array( M * radial * 3 ); nor = new Float32Array( M * radial * 3 );
        const idx = [];
        for ( let i = 0; i < M - 1; i++ ) {
          for ( let j = 0; j < radial; j++ ) {
            const a = i * radial + j, b = i * radial + ( j + 1 ) % radial, c = ( i + 1 ) * radial + j, d = ( i + 1 ) * radial + ( j + 1 ) % radial;
            idx.push( a, c, b, b, c, d );
          }
        }
        geo.setIndex( idx );
        geo.setAttribute( 'position', new BufferAttribute( pos, 3 ) );
        geo.setAttribute( 'normal', new BufferAttribute( nor, 3 ) );
      }
      for ( let i = 0; i < M; i++ ) {
        const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( M - 1, i + 1 ) ];
        T.subVectors( b, a ).normalize();
        if ( i === 0 ) {
          tmp.set( Math.abs( T.x ) < 0.9 ? 1 : 0, Math.abs( T.x ) < 0.9 ? 0 : 1, 0 );
          Nn.crossVectors( T, tmp ).normalize();
        }
        else { // parallel transport of the previous normal
          Nn.addScaledVector( T, -Nn.dot( T ) );
          if ( Nn.lengthSq() < 1e-10 ) { tmp.set( 0, 0, 1 ); Nn.crossVectors( T, tmp ); }
          Nn.normalize();
        }
        B.crossVectors( T, Nn );
        prevT.copy( T );
        const p = pts[ i ];
        for ( let j = 0; j < radial; j++ ) {
          const ang = 2 * Math.PI * j / radial, cs = Math.cos( ang ), sn = Math.sin( ang );
          const nx = cs * Nn.x + sn * B.x, ny = cs * Nn.y + sn * B.y, nz = cs * Nn.z + sn * B.z;
          const k = ( i * radial + j ) * 3;
          nor[ k ] = nx; nor[ k + 1 ] = ny; nor[ k + 2 ] = nz;
          pos[ k ] = p.x + r * nx; pos[ k + 1 ] = p.y + r * ny; pos[ k + 2 ] = p.z + r * nz;
        }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
      caps[ 0 ].position.copy( pts[ 0 ] ); caps[ 1 ].position.copy( pts[ M - 1 ] );
      for ( const c of caps ) { c.scale.setScalar( r ); }
    },
    dispose() { geo.dispose(); capGeo.dispose(); }
  };
}

/** Unit lathe profile of a weight's body: radius 1, height 1 (y 0..1), small chamfers top and bottom. */
const BODY_PROFILE = [ [ 0, 0 ], [ 0.95, 0 ], [ 1, 0.03 ], [ 1, 0.97 ], [ 0.95, 1 ], [ 0.5, 1 ], [ 0, 1 ] ].map( ( [ x, y ] ) => new Vector2( x, y ) );

/**
 * One weight in its MassNode frame (origin: the model position, the top of the hook; y up in this group, so the 2D y-down
 * offsets are negated). Body: a cylinder exactly as wide and tall as PhET's rectangle (radius and cylinder height from the model),
 * standing `hookPx` below the origin; on top a short stem and an open hook ring centred where the model hangs the spring's end
 * (hook centre), in the x-y plane, gap at the lower right.
 * @param {any} st studio
 * @param {import('three').Material} bodyMat
 * @param {{ hookPx: number, hookCenterPx: number }} hook
 */
export function makeWeight( st, bodyMat, hook ) {
  const g = new Group(); g.name = 'weight';
  const body = st.mesh( new LatheGeometry( BODY_PROFILE, 48 ), bodyMat, g );
  const top = st.mesh( new CylinderGeometry( 2.8, 3.2, 1.6, 20 ), st.mat.steel, g, new Vector3( 0, -hook.hookPx + 0.8, 0 ) );
  const stemLen = hook.hookPx - ( hook.hookCenterPx + EYE ) + 0.6;
  st.mesh( new CylinderGeometry( 1.05, 1.05, stemLen, 12 ), st.mat.steel, g, new Vector3( 0, -hook.hookPx + stemLen / 2, 0 ) );
  const ring = st.mesh( new TorusGeometry( EYE, 1, 10, 40, Math.PI * 2 * 315 / 360 ), st.mat.steel, g, new Vector3( 0, -hook.hookCenterPx, 0 ) );
  ring.rotation.z = -15 * Math.PI / 180;
  for ( const a of [ 0, Math.PI * 2 * 315 / 360 ] ) { st.mesh( new SphereGeometry( 1, 10, 8 ), st.mat.steel, ring, new Vector3( EYE * Math.cos( a ), EYE * Math.sin( a ), 0 ) ); } // round wire ends
  return {
    group: g,
    /** body size in layout px (radius, cylinder height) */
    size( r, h ) { body.scale.set( r, h, r ); body.position.y = -hook.hookPx - h; top.visible = r > 4; }
  };
}

/** A wood-grain texture in the colour PhET's own shelf has (deterministic: no random numbers). */
export function woodTexture( st, base ) {
  const dark = base.clone().multiplyScalar( 0.86 ), light = base.clone().lerp( st.col.surface, 0.18 );
  const t = canvasTexture( 512, 128, ( g, w, h ) => {
    g.fillStyle = hex( base ); g.fillRect( 0, 0, w, h );
    for ( let i = 0; i < 46; i++ ) {
      const y0 = ( i * 37 ) % h, amp = 1.5 + ( i % 5 ), ph = i * 1.3;
      g.strokeStyle = hex( i % 3 ? dark : light ); g.globalAlpha = 0.18 + 0.12 * ( i % 4 ) / 3; g.lineWidth = 1 + ( i % 3 );
      g.beginPath();
      for ( let x = 0; x <= w; x += 8 ) { const y = y0 + amp * Math.sin( x / 60 + ph ); if ( x ) { g.lineTo( x, y ); } else { g.moveTo( x, y ); } }
      g.stroke();
    }
    g.globalAlpha = 1;
  } );
  t.wrapS = RepeatWrapping; t.wrapT = RepeatWrapping;
  return t;
}

/**
 * Ceiling bar: a painted steel bar whose front face is PhET's hanger rectangle (layout bounds `b`), `depth` deep and centred on the
 * spring plane, with the labels PhET writes on it (strings and places read from its text nodes) printed on the front, and a clamp
 * under it at every spring top (layout x list).
 */
export function makeHangerBar( st, b, depth, labels, clampXs, barColour ) {
  const g = new Group(); g.name = 'hangerBar';
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  const paint = st.phys( barColour, { metalness: 0.55, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.9 } );
  const bar = st.mesh( new RoundedBoxGeometry( w, h, depth, 4, Math.min( 4, h / 2 - 0.5 ) ), paint, g, new Vector3( ( b.minX + b.maxX ) / 2, -( b.minY + b.maxY ) / 2, 0 ) );
  bar.receiveShadow = true;
  if ( labels.length ) {
    const k = 4;
    const tex = canvasTexture( Math.ceil( w * k ), Math.ceil( h * k ), ( c, cw, ch ) => {
      c.clearRect( 0, 0, cw, ch );
      for ( const l of labels ) {
        c.fillStyle = hex( st.col.text ); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `700 ${Math.round( l.size * k )}px ${st.T.fontStack}`;
        c.fillText( l.text, ( l.cx - b.minX ) * k, ( l.cy - b.minY ) * k );
      }
    } );
    st.own( tex );
    const decal = new Mesh( st.own( new PlaneGeometry( w, h ) ), st.own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
    decal.position.set( ( b.minX + b.minX + w ) / 2, -( b.minY + b.maxY ) / 2, depth / 2 + 0.15 ); decal.renderOrder = 3; decal.name = 'barLabels'; decal.userData.noPick = true; g.add( decal );
  }
  for ( const x of clampXs ) {
    st.mesh( new RoundedBoxGeometry( 12, 7, 12, 2, 1.5 ), st.mat.darkSteel, g, new Vector3( x, -b.maxY - 2.5, 0 ) );
    st.mesh( new CylinderGeometry( 2.2, 2.2, 3, 12 ), st.mat.chrome, g, new Vector3( x, -b.maxY - 6.5, 0 ) );
  }
  return g;
}

/** The wooden shelf: its front face is PhET's shelf rectangle (layout bounds `b`), running back from z1 to z0. */
export function makeShelf( st, b, z0, z1, woodBase ) {
  const g = new Group(); g.name = 'shelf';
  const wood = woodTexture( st, woodBase ); st.own( wood ); wood.repeat.set( 3, 1 );
  const topMat = st.phys( new Color( st.col.surface ), { map: wood, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.5 } );
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  const board = st.mesh( new RoundedBoxGeometry( w, h, z1 - z0, 2, Math.min( 1.5, h / 2 - 0.2 ) ), topMat, g, new Vector3( ( b.minX + b.maxX ) / 2, -( b.minY + b.maxY ) / 2, ( z0 + z1 ) / 2 ) );
  board.userData.noPick = true;
  for ( const fx of [ 0.12, 0.88 ] ) { // steel brackets under the board, back to the wall
    st.mesh( new BoxGeometry( 4, 3, z1 - z0 - 20 ), st.mat.darkSteel, g, new Vector3( b.minX + w * fx, -b.maxY - 1.5, ( z0 + z1 ) / 2 - 8 ) ).userData.noPick = true;
  }
  return g;
}
