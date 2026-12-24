// Jointed mannequin of the balancing-act people (owner decision 2026-11-07: smooth figure, no face, no clothing pattern, one
// realistic material, pose and place from the model). Built from primitives (prims.mjs) so the same list gives the meshes and
// the front outline. Units: layout px, y up, origin at the model position of the person (on the plank: the seat point under the
// centre of mass; standing: between the feet), x toward the plank centre when seated (`facing`), z toward the viewer.
// Sizes: the whole figure is scaled so its top is at the model height (HumanMass standing / sitting height).

/** Body proportions in units of standing height (adult anthropometric fractions; children with a larger head). */
const BODY = {
  adult: { head: 0.125, neck: 0.04, torso: 0.29, hipW: 0.1, shoulderW: 0.19, thigh: 0.245, shin: 0.235, foot: 0.13, upperArm: 0.18, foreArm: 0.15, girth: 1 },
  child: { head: 0.165, neck: 0.035, torso: 0.28, hipW: 0.105, shoulderW: 0.19, thigh: 0.22, shin: 0.21, foot: 0.12, upperArm: 0.165, foreArm: 0.14, girth: 1.05 }
};

const add = ( a, b ) => [ a[ 0 ] + b[ 0 ], a[ 1 ] + b[ 1 ], a[ 2 ] + b[ 2 ] ];
const polar = ( len, deg, z = 0 ) => [ len * Math.cos( deg * Math.PI / 180 ), len * Math.sin( deg * Math.PI / 180 ), z ];

/**
 * @param {{ standing: number, height: number, child: boolean, sitting: boolean, facing: number, mat?: string, joint?: string }} o
 *   standing: standing height (px) of this person, height: the model's current height (px; sitting height when seated),
 *   facing: +1 = looks toward +x (seated on the left half), -1 = toward -x.
 * @returns {import('./prims.mjs').Prim[]}
 */
export function mannequin( o ) {
  const B = o.child ? BODY.child : BODY.adult;
  const M = o.mat || 'skin', J = o.joint || 'joint';
  const g = B.girth;
  const prims = [];
  const cap = ( a, b, ra, rb, joint = J ) => prims.push( { t: 'cap', a, b, ra: ra * g, rb: rb * g, mat: M, joint } );
  const shoulderZ = B.shoulderW / 2 - 0.028 * g, hipZ = B.hipW / 2;
  if ( o.sitting ) {
    // seated on the board, knees drawn up, forearms round the shins (PhET's sitting pictures), looking along +x
    const hip = [ -0.03, 0.075, 0 ];
    const lean = 98; // spine angle from +x (slightly backward)
    const neckBase = add( hip, polar( B.torso, lean ) );
    const headC = add( neckBase, polar( B.neck + B.head * 0.5, 94 ) );
    prims.push( { t: 'ell', c: add( hip, [ -0.005, 0.01, 0 ] ), rx: 0.072 * g, ry: 0.06, rz: hipZ + 0.03, mat: M } ); // pelvis
    prims.push( { t: 'ell', c: add( hip, polar( B.torso * 0.6, lean ) ), rx: 0.068 * g, ry: B.torso * 0.36, rz: shoulderZ + 0.012, rot: ( lean - 90 ) * Math.PI / 180, mat: M } ); // chest
    cap( neckBase, add( neckBase, polar( B.neck, 94 ) ), 0.028, 0.026, null );
    prims.push( { t: 'ell', c: headC, rx: B.head * 0.40, ry: B.head * 0.5, rz: B.head * 0.38, rot: 0.08, mat: M } ); // head
    for ( const side of [ -1, 1 ] ) {
      const hz = side * hipZ;
      const h = add( hip, [ 0.02, 0, hz ] );
      const knee = add( h, polar( B.thigh, 48, 0 ) );
      const ankle = add( knee, polar( B.shin, -76, 0 ) );
      ankle[ 1 ] = Math.max( ankle[ 1 ], 0.032 );
      const toe = [ ankle[ 0 ] + B.foot * 0.78, 0.02, hz ];
      cap( h, knee, 0.05, 0.037 );
      cap( knee, ankle, 0.035, 0.026 );
      cap( ankle, toe, 0.028, 0.02, null );
      const sh = add( neckBase, [ -0.005, -0.03, side * shoulderZ ] );
      const elbow = add( sh, polar( B.upperArm, -40, side * 0.004 ) );
      const hand = [ knee[ 0 ] + 0.045, knee[ 1 ] - 0.06, side * ( hipZ + 0.035 ) ]; // clasped on the outer front of the shin
      cap( sh, elbow, 0.031, 0.026 );
      cap( elbow, hand, 0.024, 0.02, null );
      prims.push( { t: 'sph', c: hand, r: 0.026 * g, mat: M } );
    }
  }
  else {
    // standing, facing the viewer, arms a little away from the body
    const legLen = B.thigh + B.shin + 0.04;
    const hipY = legLen;
    const neckBase = [ 0, hipY + B.torso, 0 ];
    prims.push( { t: 'ell', c: [ 0, hipY + 0.005, 0 ], rx: hipZ + 0.04, ry: 0.07, rz: 0.075 * g, mat: M } );
    prims.push( { t: 'ell', c: [ 0, hipY + B.torso * 0.6, 0 ], rx: shoulderZ + 0.015, ry: B.torso * 0.36, rz: 0.07 * g, mat: M } );
    cap( neckBase, [ 0, neckBase[ 1 ] + B.neck, 0 ], 0.028, 0.026, null );
    prims.push( { t: 'ell', c: [ 0, neckBase[ 1 ] + B.neck + B.head * 0.5, 0.005 ], rx: B.head * 0.38, ry: B.head * 0.5, rz: B.head * 0.4, mat: M } );
    for ( const side of [ -1, 1 ] ) {
      const h = [ side * hipZ, hipY, 0 ], knee = [ side * ( hipZ + 0.005 ), hipY - B.thigh, 0.012 ], ankle = [ side * ( hipZ + 0.01 ), 0.045, 0 ];
      cap( h, knee, 0.06, 0.045 );
      cap( knee, ankle, 0.043, 0.03 );
      cap( ankle, [ side * ( hipZ + 0.015 ), 0.022, B.foot * 0.75 ], 0.028, 0.021, null );
      const sh = [ side * shoulderZ, neckBase[ 1 ] - 0.03, 0 ];
      const elbow = add( sh, [ side * 0.04, -B.upperArm, 0.01 ] );
      const hand = add( elbow, [ side * 0.025, -B.foreArm, 0.02 ] );
      cap( sh, elbow, 0.036, 0.03 );
      cap( elbow, hand, 0.028, 0.024, null );
      prims.push( { t: 'sph', c: hand, r: 0.032 * g, mat: M } );
    }
  }
  return fit( prims, o );
}

/** Scales the unit pose so its top is at `o.height` and mirrors it to `o.facing`; px out. */
function fit( prims, o ) {
  let top = -Infinity;
  const ext = p => {
    if ( p.t === 'cap' ) { return Math.max( p.a[ 1 ] + p.ra, p.b[ 1 ] + p.rb ); }
    if ( p.t === 'sph' ) { return p.c[ 1 ] + p.r; }
    if ( p.t === 'ell' ) { const c = Math.cos( p.rot || 0 ), s = Math.sin( p.rot || 0 ); return p.c[ 1 ] + Math.hypot( p.rx * s, p.ry * c ); }
    return -Infinity;
  };
  for ( const p of prims ) { top = Math.max( top, ext( p ) ); }
  const k = o.height / top, f = o.sitting ? ( o.facing < 0 ? -1 : 1 ) : 1;
  const P = v => [ v[ 0 ] * k * f, v[ 1 ] * k, v[ 2 ] * k ];
  return prims.map( p => {
    if ( p.t === 'cap' ) { return { ...p, a: P( p.a ), b: P( p.b ), ra: p.ra * k, rb: p.rb * k }; }
    if ( p.t === 'sph' ) { return { ...p, c: P( p.c ), r: p.r * k }; }
    return { ...p, c: P( p.c ), rx: p.rx * k, ry: p.ry * k, rz: p.rz * k, rot: ( p.rot || 0 ) * f };
  } );
}
