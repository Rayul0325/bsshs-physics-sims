// Jointed mannequin geometry from a pose of poses.mjs (image px, y down). Output is in the image's px with y UP (z toward
// the viewer), merged into two geometries per pose: the smooth body segments and the darker ball joints, so one figure
// costs two draw calls. Geometries are cached per pose key by the caller.
import { SphereGeometry, CylinderGeometry, Matrix4, Vector3, Quaternion } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIMB } from './poses.mjs';

const UP = new Vector3( 0, 1, 0 );
const sphere = ( seg = 18 ) => new SphereGeometry( 1, seg, Math.round( seg * 0.7 ) );

/**
 * @param {any} pose - a pose of poses.mjs (possibly scaled / blended / mirrored)
 * @param {{ detail?: number }} [o]
 * @returns {{ body: import('three').BufferGeometry, joints: import('three').BufferGeometry, bottom: number }}
 */
export function buildFigure( pose, o = {} ) {
  const seg = o.detail !== undefined && o.detail < 0.5 ? 8 : 12;
  const S = pose.size;
  const body = [], joints = [];
  const prims = []; // the solid parts as primitives (for the interpenetration checks): capsules, spheres, ellipsoids
  const zArm = pose.chest.l * 0.92, zLeg = pose.pelvis.l * 0.55;
  const V = ( p, zDefault = 0 ) => new Vector3( p[ 0 ], -p[ 1 ], p.length === 3 ? p[ 2 ] : zDefault );

  // frame of the trunk: spine axis u (pelvis -> neck base), forward f, lateral = u x f
  const pel = V( pose.pelvis.c ), neckBase = V( pose.neck[ 0 ] ), neckTop = V( pose.neck[ 1 ] );
  const u = neckBase.clone().sub( pel ).normalize();
  let f;
  if ( pose.facing === 'front' ) { f = new Vector3( 0, 0, 1 ); }
  else { f = new Vector3( u.y, -u.x, 0 ); if ( ( pose.facing === 'right' ) !== ( f.x > 0 ) ) { f.negate(); } }
  const lat = new Vector3().crossVectors( u, f ).normalize();
  f.crossVectors( lat, u ).normalize();

  /** ellipsoid at c with semi-axes along (f, u, lat) */
  const ellipsoid = ( list, c, sf, su, sl, axes = [ f, u, lat ] ) => {
    const g = sphere( seg + 6 );
    const third = axes[ 2 ].clone().multiplyScalar( sl );
    if ( new Vector3().crossVectors( axes[ 0 ], axes[ 1 ] ).dot( axes[ 2 ] ) < 0 ) { third.negate(); } // keep the basis right-handed (front faces stay outside)
    const m = new Matrix4().makeBasis( axes[ 0 ].clone().multiplyScalar( sf ), axes[ 1 ].clone().multiplyScalar( su ), third );
    m.setPosition( c );
    g.applyMatrix4( m );
    list.push( g );
    prims.push( { t: 'e', c: c.toArray(), m: m.toArray() } );
  };
  const ball = ( list, c, r ) => { const g = sphere( seg ); g.applyMatrix4( new Matrix4().makeScale( r, r, r ).setPosition( c ) ); list.push( g ); prims.push( { t: 's', c: c.toArray(), r } ); };
  /** tapered rod from a (radius ra) to b (radius rb) */
  const rod = ( list, a, b, ra, rb ) => {
    const d = b.clone().sub( a ), len = d.length();
    if ( len < 1e-6 ) { return; }
    const g = new CylinderGeometry( rb, ra, len, seg, 1, true );
    const q = new Quaternion().setFromUnitVectors( UP, d.clone().divideScalar( len ) );
    g.applyMatrix4( new Matrix4().compose( a.clone().add( b ).multiplyScalar( 0.5 ), q, new Vector3( 1, 1, 1 ) ) );
    list.push( g );
    prims.push( { t: 'c', a: a.toArray(), b: b.toArray(), ra, rb } );
  };

  // head: an egg on the neck, long axis from the neck towards the head centre
  const hc = V( pose.head.c );
  const hu = hc.clone().sub( neckTop ).normalize();
  const hf = pose.facing === 'front' ? new Vector3( 0, 0, 1 ) : ( () => { const v = new Vector3( hu.y, -hu.x, 0 ); if ( ( pose.facing === 'right' ) !== ( v.x > 0 ) ) { v.negate(); } return v; } )();
  const hl = new Vector3().crossVectors( hu, hf ).normalize(); hf.crossVectors( hl, hu ).normalize();
  ellipsoid( body, hc, pose.head.b, pose.head.a, pose.head.b * 0.92, [ hf, hu, hl ] );
  // neck
  rod( body, neckBase, neckTop, S * LIMB.neck, S * LIMB.neck * 0.9 );
  ball( joints, neckBase, S * LIMB.neck * 1.25 );
  // chest and pelvis: ellipsoids, the waist a dark ball joint between them
  ellipsoid( body, V( pose.chest.c ), pose.chest.s, pose.chest.a, pose.chest.l );
  ellipsoid( body, pel, pose.pelvis.s, pose.pelvis.a, pose.pelvis.l );
  ball( joints, V( pose.waist ), Math.min( pose.pelvis.l, pose.pelvis.s ) * 0.78 );

  // arms: shoulder ball, upper arm, elbow ball, forearm, hand
  for ( const [ k, sgn ] of [ [ 'armN', 1 ], [ 'armF', -1 ] ] ) {
    const [ s, e, h ] = pose[ k ].map( p => V( p, sgn * zArm ) );
    const ru = S * LIMB.upperArm, rf = S * LIMB.forearm;
    ball( joints, s, ru * 1.2 ); rod( body, s, e, ru, ru * 0.88 );
    ball( joints, e, ru * 0.92 ); rod( body, e, h, rf, rf * 0.82 );
    ball( body, h, S * LIMB.hand );
  }
  // legs: hip ball, thigh, knee ball, shin, ankle ball, foot (heel to toe)
  for ( const [ k, sgn ] of [ [ 'legN', 1 ], [ 'legF', -1 ] ] ) {
    const [ hip, knee, ankle, heel, toe ] = pose[ k ].map( p => V( p, sgn * zLeg ) );
    const rt = S * LIMB.thigh, rs = S * LIMB.shin, rft = S * LIMB.foot;
    ball( joints, hip, rt * 1.05 ); rod( body, hip, knee, rt, rt * 0.78 );
    ball( joints, knee, rt * 0.8 ); rod( body, knee, ankle, rs, rs * 0.72 );
    ball( joints, ankle, rs * 0.78 );
    rod( body, heel, toe, rft * 1.05, rft * 0.85 ); ball( body, heel, rft * 1.05 ); ball( body, toe, rft * 0.85 );
  }
  const merge = list => { const m = mergeGeometries( list ); list.forEach( g => g.dispose() ); return m; };
  const out = { body: merge( body ), joints: merge( joints ) };
  out.body.computeBoundingBox(); out.joints.computeBoundingBox();
  out.body.userData.prims = prims;
  out.bottom = Math.min( out.body.boundingBox.min.y, out.joints.boundingBox.min.y );
  return out;
}
