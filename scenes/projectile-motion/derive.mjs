// Physics/view helpers of the projectile-motion 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs). Every number here is read from the pinned projectile-motion 1.0.33 source
// (ProjectileMotionConstants, ProjectileObjectViewFactory, ProjectileNode, CannonNode) or from the size of its images; the scene
// never computes a trajectory itself: positions, velocities and the trajectory points are model readouts.

/** ProjectileMotionScreenView: single-point inverted-y mapping, model (0, 0) at VIEW_ORIGIN, DEFAULT_SCALE view px per metre at zoom 1. */
export const MVT = Object.freeze( { originX: 100, originY: 510, scale: 30 } );

/** CannonNode: the barrel is CANNON_LENGTH metres from the pivot (the launch point) to the muzzle. */
export const CANNON_LENGTH = 4;

/**
 * Layout point (view px, y down) of a model point (metres, y up) for a given scale (view px per metre: 30 x zoom).
 * @param {{ x: number, y: number }} p @param {number} [scale] @param {{ x: number, y: number }} [origin]
 * @returns {{ x: number, y: number }}
 */
export function modelToLayout( p, scale = MVT.scale, origin = { x: MVT.originX, y: MVT.originY } ) {
  return { x: origin.x + p.x * scale, y: origin.y - p.y * scale };
}

/** Pixel size (w x h) of PhET's projectile images (projectile-motion 1.0.33 images/). */
export const IMAGE_PX = Object.freeze( {
  pumpkin: [ 383, 364 ], pumpkinLanded: [ 865, 269 ], baseball: [ 125, 125 ], car: [ 801, 239 ], carLanded: [ 439, 555 ],
  football: [ 209, 123 ], human: [ 829, 376 ], humanLanded: [ 258, 608 ], piano: [ 407, 408 ], pianoLanded: [ 505, 275 ], tankShell: [ 293, 124 ]
} );

/** ProjectileObjectViewFactory: which side of the image is fitted, and to how many diameters (flying, landed). */
const FIT = Object.freeze( {
  pumpkin: [ [ 'h', 0.95 ], [ 'h', 0.75 ] ], baseball: [ [ 'w', 1 ], [ 'w', 1 ] ], car: [ [ 'h', 0.75 ], [ 'h', 1.7 ] ],
  football: [ [ 'h', 1 ], [ 'h', 1 ] ], human: [ [ 'h', 1.9 ], [ 'w', 1.35 ] ], piano: [ [ 'w', 1.1 ], [ 'w', 1.3 ] ], tankShell: [ [ 'h', 1 ], [ 'h', 1 ] ]
} );

/**
 * Size (metres, along the flight direction w and across it h) at which PhET draws a projectile of type `benchmark` and model
 * diameter `diameter` (flying or landed). Balls drawn as circles (cannonball, golf ball) and custom shapes are `diameter` across.
 * @param {string|null} benchmark @param {number} diameter @param {boolean} [landed]
 * @returns {{ w: number, h: number }}
 */
export function projectileSize( benchmark, diameter, landed = false ) {
  const fit = FIT[ benchmark ];
  if ( !fit ) { return { w: diameter, h: diameter }; }
  const [ side, k ] = fit[ landed ? 1 : 0 ];
  const px = IMAGE_PX[ landed && IMAGE_PX[ `${benchmark}Landed` ] ? `${benchmark}Landed` : benchmark ];
  const aspect = px[ 0 ] / px[ 1 ];
  return side === 'h' ? { w: k * diameter * aspect, h: k * diameter } : { w: k * diameter, h: k * diameter / aspect };
}

/**
 * Outline of PhET's custom projectile (ProjectileObjectViewFactory.createCustom + ProjectileNode centring) in metres, relative to
 * the model position, x along the flight direction (ProjectileNode turns the view by the velocity angle, so +x is the nose), y
 * across. Drag coefficient 0.04 gives a teardrop (round nose, pointed tail), 0.47 a sphere, above 0.47 a sphere whose front is cut
 * by an ever flatter arc (a hemisphere with its flat face forward at 1.17). Returned as the upper half (y >= 0) from the tail to
 * the nose: turned about the x axis it is the 3D body.
 * @param {number} diameter @param {number} dragCoefficient @param {number} [n] samples per arc
 * @returns {{ x: number, y: number }[]}
 */
export function customProfile( diameter, dragCoefficient, n = 48 ) {
  const r = diameter / 2, cd = dragCoefficient;
  if ( cd <= 0.47 ) {
    // x = -cos(t) r, y = sin(t) sin(t/2)^m r (t from 0 to pi: the upper half), m = linear(0.04 -> 4, 0.47 -> 0), the closed shape
    // then scaled by k = r / (its half height) in x AND y. An invisible strut from the left edge to 1.5 W - 2r widens the bounds,
    // and the view is centred on those bounds: the shape moves by -(r k - r), so the nose sits r ahead of the model point.
    const m = 4 * ( 0.47 - cd ) / ( 0.47 - 0.04 );
    const raw = [];
    for ( let i = 0; i <= n; i++ ) { const t = Math.PI * i / n; raw.push( { x: -Math.cos( t ) * r, y: Math.sin( t ) * Math.pow( Math.sin( 0.5 * t ), m ) * r } ); }
    const k = r / Math.max( ...raw.map( p => p.y ) );
    const c = ( -r * k + Math.max( r * k, 3 * r * k - 2 * r ) ) / 2;    // centre of the bounds
    return raw.map( p => ( { x: p.x * k - c, y: Math.max( 0, p.y * k ) } ) );
  }
  // left half circle of radius r, then an arc of radius r / sin(a) centred at x = -r / tan(a), a = linear(0.47 -> pi/2, 1.17 -> 0);
  // the view is centred on the shape's bounds (x from -r to the arc's front)
  const a = ( Math.PI / 2 ) * ( 1.17 - cd ) / ( 1.17 - 0.47 );
  const R = r / Math.sin( a ), cx = -r / Math.tan( a ), front = cx + R;
  const c = ( front - r ) / 2;
  const out = [];
  for ( let i = 0; i <= n; i++ ) { const th = Math.PI - ( Math.PI / 2 ) * i / n; out.push( { x: r * Math.cos( th ) - c, y: r * Math.sin( th ) } ); }
  for ( let i = 1; i <= n; i++ ) { const t = a - a * i / n; out.push( { x: cx + R * Math.cos( t ) - c, y: Math.max( 0, R * Math.sin( t ) ) } ); }
  return out;
}

/** Length along the flight direction over the height across it of the custom shape (a slender teardrop is long, a cap short). */
export function customAspect( dragCoefficient ) {
  const p = customProfile( 1, dragCoefficient );
  const xs = p.map( q => q.x ), ys = p.map( q => q.y );
  return ( Math.max( ...xs ) - Math.min( ...xs ) ) / ( 2 * Math.max( ...ys ) );
}
