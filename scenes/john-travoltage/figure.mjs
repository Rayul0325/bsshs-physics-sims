// The jointed mannequin of the john-travoltage scene as plain geometry (no three.js): tapered capsules ("prims") in layout px
// (x right, y DOWN, z toward the viewer). Static parts are given in layout coordinates; the lower leg and the forearm are given in
// the local coordinates of PhET's leg and arm images, so they turn exactly as the 2D nodes do (PhET AppendageNode: translate to
// pivot - (dx, dy), then rotate by angle - offset around the pivot). Used by scene.mjs (meshes, electron depth, pick shapes) and
// by the tests (no part passes through another over the model's whole angle ranges).

/** PhET AppendageNode placement constants (ArmNode: armImage, 4, 45, -0.1; LegNode: legImage, 25, 28, PI/2*0.7). */
export const ARM_FRAME = Object.freeze( { dx: 4, dy: 45, offset: -0.1 } );
export const LEG_FRAME = Object.freeze( { dx: 25, dy: 28, offset: Math.PI / 2 * 0.7 } );

/** Natural depth lanes (layout px): the forearm reaches forward at the body's mid plane, the near leg steps at +20. */
export const ARM_LANE = 32;
export const LEG_LANE = 20;
/** Largest extra depth the solver may give a limb (the folded extremes of the model's ranges). */
export const ARM_LIFT_MAX = 70;
export const LEG_LIFT_MAX = 50;
/** Clearance the solver keeps between surfaces (px). */
export const GAP = 1.5;

const cap = ( id, a, b, ra, rb, o = {} ) => ( { id, a, b, ra, rb, ...o } );

// ---- static body (layout px) ------------------------------------------------------------------------------------------
// Shapes follow PhET's body outline (JohnTravoltageModel.bodyVertices): the electrons the model keeps inside that outline must
// land on the figure. The coat of the photo is wider than a body, so chest and pelvis are full-bodied.
export const HIP_NEAR = [ 352, 300, LEG_LANE ];
export const SHOULDER_NEAR = [ 378, 150, 46 ];
// the planted foot stands on the floor that the moving foot just reaches (floorY of the model's knee at y 335)
const FAR_SOLE = 464.6;
/** Back wall plane (layout px): the room stands behind every part of the figure (test: figure.test.mjs). */
export const Z_WALL = -78;
/** Front of the skirting board, window sill and door casing that stick out of the wall. */
export const WALL_FURNITURE_FRONT = Z_WALL + 18;
/** Top of the rug (layout px): at or below floorY( knee ) so the swinging foot never sinks into it, and where the planted foot stands. */
export const RUG_TOP = FAR_SOLE;
export const STATIC = Object.freeze( [
  cap( 'head', [ 421, 86, 0 ], [ 425, 112, 0 ], 24, 18 ),
  cap( 'neck', [ 386, 152, 0 ], [ 407, 124, 0 ], 13, 11 ),
  cap( 'chest', [ 350, 170, 0 ], [ 328, 238, 0 ], 46, 43 ),
  cap( 'back', [ 336, 160, 0 ], [ 322, 205, 0 ], 34, 37 ),
  cap( 'pelvis', [ 326, 266, 0 ], [ 338, 302, 0 ], 45, 36 ),
  cap( 'seat', [ 314, 300, 0 ], [ 318, 312, 0 ], 30, 27 ),
  // the coat of the photo is wider than chest and pelvis: the model keeps body electrons up to its front edge (under the arm, in
  // front of the belly) and up its high collar, so the trunk is fuller there (no body electron is drawn in the air beside it)
  cap( 'belly', [ 360, 205, 0 ], [ 364, 296, 0 ], 39, 44 ),
  cap( 'collar', [ 356, 146, -8 ], [ 396, 111, -18 ], 28, 13 ),
  // far side (z < 0): arm hanging along the back, leg planted behind
  cap( 'farShoulder', [ 360, 150, -57 ], [ 360, 150, -57 ], 18, 18, { joint: true } ),
  cap( 'farUpperArm', [ 360, 150, -60 ], [ 338, 232, -60 ], 13, 11 ),
  cap( 'farElbow', [ 338, 232, -60 ], [ 338, 232, -60 ], 11.5, 11.5, { joint: true } ),
  cap( 'farForearm', [ 338, 232, -60 ], [ 352, 296, -60 ], 10.5, 7.5 ),
  cap( 'farHand', [ 353, 300, -60 ], [ 356, 318, -60 ], 8.5, 7, { joint: true } ),
  cap( 'farHip', [ 342, 300, -20 ], [ 342, 300, -20 ], 19, 19, { joint: true } ),
  cap( 'farThigh', [ 342, 300, -20 ], [ 323, 398, -20 ], 20, 15 ),
  cap( 'farKnee', [ 323, 398, -20 ], [ 323, 398, -20 ], 15, 15, { joint: true } ),
  cap( 'farShin', [ 323, 398, -20 ], [ 302, 452, -20 ], 14.5, 11 ),
  cap( 'farAnkle', [ 302, 452, -20 ], [ 302, 452, -20 ], 9.5, 9.5, { joint: true } ),
  cap( 'farFoot', [ 296, FAR_SOLE - 9, -20 ], [ 344, FAR_SOLE - 7, -20 ], 9, 7 ),
  // near side: the joints the moving parts hang on
  cap( 'nearHip', HIP_NEAR, HIP_NEAR, 21, 21, { joint: true } ),
  cap( 'nearShoulder', SHOULDER_NEAR, SHOULDER_NEAR, 16, 16, { joint: true } )
] );
const SHOULDER_BALL = STATIC.find( p => p.id === 'nearShoulder' );

// ---- moving parts in their image's local px (x right, y down), z relative to the lane ------------------------------------
// Lower leg (legImage 130 x 157, knee = pivot at (25, 28)): knee ball, calf, ankle, foot with the heel where the model makes
// electrons (sole segment around local (76, 137)-(83, 128)).
export const LEG_LOCAL = Object.freeze( [
  cap( 'knee', [ 25, 28, 0 ], [ 25, 28, 0 ], 18.5, 18.5, { joint: true } ),
  cap( 'calf', [ 25, 28, 0 ], [ 40, 64, 0 ], 16.5, 15.5 ),
  cap( 'shin', [ 40, 64, 0 ], [ 60, 106, 0 ], 15.5, 9.5 ),
  cap( 'ankle', [ 60, 106, 0 ], [ 60, 106, 0 ], 10, 10, { joint: true } ),
  cap( 'heel', [ 60, 108, 0 ], [ 74, 130, 0 ], 10, 11 ),
  cap( 'foot', [ 74, 130, 0 ], [ 117, 108, 0 ], 11, 7.5 )
] );
// Forearm (armImage 112 x 68, elbow = pivot at (4, 45)) with a pointing hand whose index fingertip is the model's finger point
// (Arm.fingerVector turned by ARM_FRAME.offset, plus the pivot): local (111.8, 10.9).
export const FINGER_LOCAL = Object.freeze( [ 4 + 110.69 * Math.cos( -0.1 ) + 23.21 * Math.sin( -0.1 ), 45 + 110.69 * Math.sin( -0.1 ) - 23.21 * Math.cos( -0.1 ) ] );
const tipR = 3.1;
const tipDir = [ FINGER_LOCAL[ 0 ] - 93, FINGER_LOCAL[ 1 ] - 18 ];
const tipLen = Math.hypot( ...tipDir );
const tipCentre = [ FINGER_LOCAL[ 0 ] - tipDir[ 0 ] / tipLen * tipR, FINGER_LOCAL[ 1 ] - tipDir[ 1 ] / tipLen * tipR, 0 ];
export const ARM_LOCAL = Object.freeze( [
  cap( 'elbow', [ 4, 45, 0 ], [ 4, 45, 0 ], 14.5, 14.5, { joint: true } ),
  cap( 'forearm', [ 4, 45, 0 ], [ 70, 28, 0 ], 13, 7.5 ),
  cap( 'wrist', [ 70, 28, 0 ], [ 70, 28, 0 ], 7.5, 7.5, { joint: true } ),
  cap( 'palm', [ 72, 27, 0 ], [ 89, 21, 0 ], 8.5, 7.5 ),
  cap( 'fist', [ 90, 22, 0 ], [ 93, 28, 0 ], 5.5, 4.5 ),
  cap( 'thumb', [ 82, 25, 2 ], [ 93, 31, 4 ], 3.6, 3 ),
  cap( 'index', [ 89, 19, 0 ], tipCentre, 3.8, tipR )
] );

// ---- 2D affine helpers ---------------------------------------------------------------------------------------------------
/**
 * The image's local -> layout affine, as PhET builds it: x' = a x + c y + e, y' = b x + d y + f.
 * @param {{x:number,y:number}} pivot @param {number} angle - model angle (rad) @param {{dx:number,dy:number,offset:number}} frame
 * @returns {number[]} [a, b, c, d, e, f]
 */
export function limbAffine( pivot, angle, frame ) {
  const t = angle - frame.offset, cs = Math.cos( t ), sn = Math.sin( t );
  // local p -> pivot + R(t) (p - (dx, dy))
  return [ cs, sn, -sn, cs, pivot.x - ( cs * frame.dx - sn * frame.dy ), pivot.y - ( sn * frame.dx + cs * frame.dy ) ];
}
export const applyAffine = ( m, x, y ) => [ m[ 0 ] * x + m[ 2 ] * y + m[ 4 ], m[ 1 ] * x + m[ 3 ] * y + m[ 5 ] ];

/**
 * Local prims -> layout prims at depth `lane`. `comp` (the 「고정」 camera: layout point under the camera axis and its distance) shrinks
 * the part toward the axis by (D - lane) / D, so that at its depth it covers exactly the 2D image's place on screen (a part nearer the
 * camera looks bigger): the press area of the hidden 2D image then matches what is drawn. The renderer applies the same transform.
 * @param {any[]} local @param {number[]} m @param {number} lane @param {{ cx: number, cy: number, D: number }|null} [comp]
 */
export function placePrims( local, m, lane, comp = null ) {
  const k = comp ? ( comp.D - lane ) / comp.D : 1;
  const xy = ( x, y ) => { const [ px, py ] = applyAffine( m, x, y ); return comp ? [ comp.cx + ( px - comp.cx ) * k, comp.cy + ( py - comp.cy ) * k ] : [ px, py ]; };
  return local.map( p => {
    const [ ax, ay ] = xy( p.a[ 0 ], p.a[ 1 ] ), [ bx, by ] = xy( p.b[ 0 ], p.b[ 1 ] );
    return { ...p, a: [ ax, ay, p.a[ 2 ] + lane ], b: [ bx, by, p.b[ 2 ] + lane ], ra: p.ra * k, rb: p.rb * k };
  } );
}

/** Scale factor of `placePrims` for a part at depth `lane`. */
export const compScale = ( lane, comp ) => ( comp ? ( comp.D - lane ) / comp.D : 1 );

// ---- distances ---------------------------------------------------------------------------------------------------------
const clamp01 = v => ( v < 0 ? 0 : v > 1 ? 1 : v );
/** Closest parameters (s, t) between 2D segments p0p1 and q0q1 (x, y only). */
function closest2D( p0, p1, q0, q1 ) {
  const ux = p1[ 0 ] - p0[ 0 ], uy = p1[ 1 ] - p0[ 1 ], vx = q1[ 0 ] - q0[ 0 ], vy = q1[ 1 ] - q0[ 1 ];
  const wx = p0[ 0 ] - q0[ 0 ], wy = p0[ 1 ] - q0[ 1 ];
  const a = ux * ux + uy * uy, b = ux * vx + uy * vy, c = vx * vx + vy * vy, d = ux * wx + uy * wy, e = vx * wx + vy * wy;
  const den = a * c - b * b;
  let s, t;
  if ( a < 1e-9 && c < 1e-9 ) { return [ 0, 0 ]; }
  if ( a < 1e-9 ) { return [ 0, clamp01( e / c ) ]; }
  if ( c < 1e-9 ) { return [ clamp01( -d / a ), 0 ]; }
  s = den > 1e-9 ? clamp01( ( b * e - c * d ) / den ) : 0;
  t = ( b * s + e ) / c;
  if ( t < 0 ) { t = 0; s = clamp01( -d / a ); }
  else if ( t > 1 ) { t = 1; s = clamp01( ( b - d ) / a ); }
  return [ s, t ];
}
const at = ( p, s ) => [ p.a[ 0 ] + ( p.b[ 0 ] - p.a[ 0 ] ) * s, p.a[ 1 ] + ( p.b[ 1 ] - p.a[ 1 ] ) * s, p.a[ 2 ] + ( p.b[ 2 ] - p.a[ 2 ] ) * s ];
const rAt = ( p, s ) => p.ra + ( p.rb - p.ra ) * s;

/**
 * Smallest extra depth `u` (toward the viewer) for prim P so it clears prim Q. The pair is judged at its closest point in the
 * screen plane, where the depths are compared; the tests check the result with dense 3D sampling.
 */
export function liftToClear( P, Q, gap = GAP ) {
  const [ s, t ] = closest2D( P.a, P.b, Q.a, Q.b );
  const p = at( P, s ), q = at( Q, t );
  const dxy = Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ] ), need = rAt( P, s ) + rAt( Q, t ) + gap;
  if ( dxy >= need ) { return 0; }
  const req = Math.sqrt( need * need - dxy * dxy ), dz = p[ 2 ] - q[ 2 ];
  return Math.abs( dz ) >= req ? 0 : req - dz; // clear on either side; otherwise P goes in front of Q
}

/**
 * Surface gap of two tapered capsules by dense sampling (negative = they pass through each other). Test helper and QA.
 * @returns {number}
 */
export function capsuleGap( P, Q, n = 24 ) {
  let best = Infinity;
  for ( let i = 0; i <= n; i++ ) {
    const s = i / n, p = at( P, s ), rp = rAt( P, s );
    // closest t on Q to p by projection, then a small local search
    const qa = Q.a, qb = Q.b, d = [ qb[ 0 ] - qa[ 0 ], qb[ 1 ] - qa[ 1 ], qb[ 2 ] - qa[ 2 ] ];
    const dd = d[ 0 ] * d[ 0 ] + d[ 1 ] * d[ 1 ] + d[ 2 ] * d[ 2 ];
    const t0 = dd < 1e-9 ? 0 : clamp01( ( ( p[ 0 ] - qa[ 0 ] ) * d[ 0 ] + ( p[ 1 ] - qa[ 1 ] ) * d[ 1 ] + ( p[ 2 ] - qa[ 2 ] ) * d[ 2 ] ) / dd );
    for ( const t of [ t0, clamp01( t0 - 0.05 ), clamp01( t0 + 0.05 ), clamp01( t0 - 0.15 ), clamp01( t0 + 0.15 ) ] ) {
      const q = at( Q, t );
      const g = Math.hypot( p[ 0 ] - q[ 0 ], p[ 1 ] - q[ 1 ], p[ 2 ] - q[ 2 ] ) - rp - rAt( Q, t );
      if ( g < best ) { best = g; }
    }
  }
  return best;
}

/** Trims a prim at the end that touches `joint` by `len` px (pairs that share a joint are judged outside the joint ball). */
export function trimAt( P, joint, len ) {
  const da = Math.hypot( P.a[ 0 ] - joint[ 0 ], P.a[ 1 ] - joint[ 1 ] ), db = Math.hypot( P.b[ 0 ] - joint[ 0 ], P.b[ 1 ] - joint[ 1 ] );
  const L = Math.hypot( P.b[ 0 ] - P.a[ 0 ], P.b[ 1 ] - P.a[ 1 ], P.b[ 2 ] - P.a[ 2 ] );
  if ( L <= len + 1e-6 ) { return null; }
  const f = len / L;
  if ( da <= db ) { return { ...P, a: at( P, f ), ra: rAt( P, f ) }; }
  return { ...P, b: at( P, 1 - f ), rb: rAt( P, 1 - f ) };
}

/** Pairs that share a joint (thigh and lower leg at the knee, upper arm and forearm at the elbow) are left out of the lift: PhET
 * lets both limbs fold flat onto their other half, and no depth keeps a hinge apart there (QA reports those fold contacts). */
const ATTACHED_TO_TORSO = new Set( [ 'chest', 'back', 'neck', 'belly', 'collar' ] );
const HAND_IDS = new Set( [ 'wrist', 'palm', 'fist', 'thumb', 'index' ] );

/**
 * Lift needed by a prim whose end `b` moves with the lift and whose end `a` stays (thigh, upper arm): the uniform need at the
 * closest point divided by how much of the lift reaches that point.
 */
export function liftHinged( P, Q ) {
  const need = liftToClear( P, Q );
  if ( need <= 0 ) { return 0; }
  const [ s ] = closest2D( P.a, P.b, Q.a, Q.b );
  return need / Math.max( s, 0.25 );
}

/** Thigh from the fixed hip to the (moving) knee; upper arm from the fixed shoulder to the (moving) elbow. */
export const thighTo = knee => cap( 'nearThigh', HIP_NEAR, knee.a, 21, 17.5 );
export const upperArmTo = elbow => cap( 'nearUpperArm', SHOULDER_NEAR, elbow.a, 14.5, 13.5 );

/**
 * Poses the whole figure for model angles: the lower leg and the forearm lifted toward the viewer just enough to clear every other
 * part they are not hinged to (PhET lets both turn through the body), the thigh and upper arm reaching from their fixed joint to
 * the moved one.
 * @param {{ armAngle: number, legAngle: number, armPivot: {x:number,y:number}, legPivot: {x:number,y:number} }} m
 * @param {{ cx: number, cy: number, D: number }|null} [comp] - see placePrims
 * @returns {{ prims: any[], armM: number[], legM: number[], uArm: number, uLeg: number }}
 */
export function poseFigure( m, comp = null ) {
  const legM = limbAffine( m.legPivot, m.legAngle, LEG_FRAME ), armM = limbAffine( m.armPivot, m.armAngle, ARM_FRAME );
  const legAt = u => placePrims( LEG_LOCAL, legM, LEG_LANE + u, comp ), armAt = u => placePrims( ARM_LOCAL, armM, ARM_LANE + u, comp );
  const legStatics = STATIC.filter( q => q.id !== 'nearHip' );
  const legNeed = u => {
    const leg = legAt( u ), thigh = thighTo( leg[ 0 ] ), thighFree = trimAt( thigh, HIP_NEAR, 21 ) || thigh;
    let need = 0;
    for ( const P of leg ) { for ( const Q of legStatics ) { need = Math.max( need, liftToClear( P, Q ) ); } }
    // the thigh swings out with the knee: clear of the far leg and the far hand (it grows out of the pelvis)
    for ( const Q of legStatics ) { if ( Q.id !== 'pelvis' && Q.id !== 'seat' && Q.id !== 'belly' ) { need = Math.max( need, liftHinged( thighFree, Q ) ); } }
    return need;
  };
  let uLeg = 0;
  for ( let k = 0; k < 8; k++ ) { const n = legNeed( uLeg ); if ( n <= 0.05 ) { break; } uLeg = Math.min( LEG_LIFT_MAX, uLeg + n ); }
  const leg = legAt( uLeg ), thigh = thighTo( leg[ 0 ] );
  const others = [ ...STATIC.filter( q => q.id !== 'nearShoulder' ), ...leg, thigh ];
  const armNeed = u => {
    const arm = armAt( u ), ua = upperArmTo( arm[ 0 ] ), uaFree = trimAt( ua, SHOULDER_NEAR, 16 + 20 ) || ua;
    let need = 0;
    for ( const P of arm ) {
      for ( const Q of others ) { need = Math.max( need, liftToClear( P, Q ) ); }
      // the hand is far from the elbow hinge: it passes in front of its own shoulder and upper arm when the arm folds
      if ( HAND_IDS.has( P.id ) ) { for ( const Q of [ ua, SHOULDER_BALL ] ) { need = Math.max( need, liftToClear( P, Q ) ); } }
    }
    for ( const Q of others ) { need = Math.max( need, liftHinged( ATTACHED_TO_TORSO.has( Q.id ) ? uaFree : ua, Q ) ); }
    return need;
  };
  let uArm = 0;
  for ( let k = 0; k < 8; k++ ) { const n = armNeed( uArm ); if ( n <= 0.05 ) { break; } uArm = Math.min( ARM_LIFT_MAX, uArm + n ); }
  const arm = armAt( uArm ), upperArm = upperArmTo( arm[ 0 ] );
  return { prims: [ ...STATIC, thigh, upperArm, ...leg.map( p => ( { ...p, group: 'leg' } ) ), ...arm.map( p => ( { ...p, group: 'arm' } ) ) ], armM, legM, uArm, uLeg };
}

/**
 * Front surface depth of the posed figure at layout point (x, y): the largest z of any part whose outline covers the point,
 * or, off the outline, the depth of the nearest part's axis with the group it belongs to.
 * @returns {{ z: number, group: string|null, inside: boolean }}
 */
export function surfaceAt( prims, x, y ) {
  let best = null, near = null, nearD = Infinity;
  for ( const p of prims ) {
    const s = closest2D( [ x, y ], [ x, y ], p.a, p.b )[ 1 ];
    const q = at( p, s ), r = rAt( p, s ), d = Math.hypot( x - q[ 0 ], y - q[ 1 ] );
    if ( d < r ) { const z = q[ 2 ] + Math.sqrt( r * r - d * d ); if ( !best || z > best.z ) { best = { z, group: p.group || null, inside: true }; } }
    else if ( d - r < nearD ) { nearD = d - r; near = { z: q[ 2 ], group: p.group || null, inside: false, off: d - r }; }
  }
  return best || near;
}

/**
 * Outline polygons of local prims in the screen plane (one closed loop per prim: the hull of its two end circles), for the
 * pick area of the hidden 2D image. `grow` widens every radius (touch).
 * @returns {number[][][]} list of polygons [[x, y], ...]
 */
export function primOutlines( prims, grow = 0, steps = 20 ) {
  const out = [];
  for ( const p of prims ) {
    const ax = p.a[ 0 ], ay = p.a[ 1 ], bx = p.b[ 0 ], by = p.b[ 1 ], ra = p.ra + grow, rb = p.rb + grow;
    const L = Math.hypot( bx - ax, by - ay );
    const pts = [];
    if ( L < 1e-6 || L <= Math.abs( ra - rb ) ) { // a ball (or one circle inside the other)
      const r = Math.max( ra, rb ), cx = ra >= rb ? ax : bx, cy = ra >= rb ? ay : by;
      for ( let i = 0; i < steps * 2; i++ ) { const t = i / ( steps * 2 ) * Math.PI * 2; pts.push( [ cx + r * Math.cos( t ), cy + r * Math.sin( t ) ] ); }
      out.push( pts ); continue;
    }
    const ux = ( bx - ax ) / L, uy = ( by - ay ) / L, base = Math.atan2( uy, ux ), al = Math.asin( ( ra - rb ) / L );
    // arc around b from -(90 - al) to +(90 - al) relative to the axis direction, then around a the other way
    const h = Math.PI / 2 + al;
    for ( let i = 0; i <= steps; i++ ) { const t = base - ( Math.PI - h ) + i / steps * 2 * ( Math.PI - h ); pts.push( [ bx + rb * Math.cos( t ), by + rb * Math.sin( t ) ] ); }
    for ( let i = 0; i <= steps; i++ ) { const t = base + ( Math.PI - h ) + i / steps * 2 * h; pts.push( [ ax + ra * Math.cos( t ), ay + ra * Math.sin( t ) ] ); }
    out.push( pts );
  }
  return out;
}

/** Floor height (layout px): the lowest any point of the lower leg reaches as it turns around the knee (no pose sinks below it). */
export function floorY( legPivot ) {
  let r = 0;
  for ( const p of LEG_LOCAL ) {
    for ( const [ e, rr ] of [ [ p.a, p.ra ], [ p.b, p.rb ] ] ) { r = Math.max( r, Math.hypot( e[ 0 ] - LEG_FRAME.dx, e[ 1 ] - LEG_FRAME.dy ) + rr ); }
  }
  return legPivot.y + r;
}
