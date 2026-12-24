// Geometry helpers of the energy-skate-park 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
//
// The only physics the 3D view draws is WHERE the track is: the riding line of every ramp is the model's own track
// curve. PhET stores a track as two cubic splines x(u), y(u) over the parameter u (numeric.js `spline` objects: knots
// `x`, values `yl`/`yr` and slopes `kl`/`kr` at the knots), and evaluates them with the cubic Hermite form copied from
// numeric.js (energy-skate-park 1.5 js/common/SplineEvaluation.ts). The scene reads those coefficients from the model
// (kit.read copies, never the live object) and evaluates them here with the same formula, so the ramp follows the
// model curve, not a redrawn approximation. Energies, speed and the graphs stay PhET 2D readouts.

/**
 * Model-view transform of every screen (EnergySkateParkScreenView.ts lines 230-238): model (0, 0) at the layout point
 * (layoutBounds.width / 2, layoutBounds.height - earthHeight) = (1024 / 2, 618 - 86), 61.40 layout px per metre, y up.
 */
export const MVT = Object.freeze( { originX: 512, originY: 532, scale: 61.4 } );

/** Model point (m) to layout point (px, y down). @param {{ x: number, y: number }} p */
export const toLayout = p => ( { x: MVT.originX + MVT.scale * p.x, y: MVT.originY - MVT.scale * p.y } );

/**
 * Value of a numeric.js cubic spline at parameter `u` (cubic Hermite interpolation between the knots that bracket u,
 * binary search for the interval; outside the knot range the end interval is extrapolated, as numeric.js does).
 * @param {{ x: ArrayLike<number>, yl: ArrayLike<number>, yr: ArrayLike<number>, kl: ArrayLike<number>, kr: ArrayLike<number> }} s
 * @param {number} u
 */
export function splineAt( s, u ) {
  const x = s.x, n = x.length;
  let p = 0, q = n - 1;
  while ( q - p > 1 ) {
    const mid = Math.floor( ( p + q ) / 2 );
    if ( x[ mid ] <= u ) { p = mid; } else { q = mid; }
  }
  const h = x[ p + 1 ] - x[ p ];
  const a = s.kl[ p ] * h - ( s.yr[ p + 1 ] - s.yl[ p ] );
  const b = -s.kr[ p + 1 ] * h + ( s.yr[ p + 1 ] - s.yl[ p ] );
  const t = ( u - x[ p ] ) / h, w = t * ( 1 - t );
  return ( 1 - t ) * s.yl[ p ] + t * s.yr[ p + 1 ] + a * w * ( 1 - t ) + b * w * t;
}

/**
 * The parameter range PhET draws for a track of `n` control points (TrackNode.updateTrackShape: the knots sit at
 * u = i / n, the curve runs from u = 0 to u = (n - 1) / n in 20 (n - 1) samples).
 * @param {number} n
 */
export function trackParameters( n ) {
  const count = Math.max( 2, 20 * ( n - 1 ) ), last = ( n - 1 ) / n, out = new Float64Array( count );
  for ( let i = 0; i < count; i++ ) { out[ i ] = last * i / ( count - 1 ); }
  return out;
}

/**
 * Riding line of one track in layout px (y down), the same samples as PhET's road: [{ x, y, u }].
 * @param {{ x: ArrayLike<number> }} xSpline @param {object} ySpline - numeric.js spline objects of the model track
 */
export function trackCenterline( xSpline, ySpline ) {
  const us = trackParameters( xSpline.x.length );
  return Array.from( us, u => ( { ...toLayout( { x: splineAt( xSpline, u ), y: splineAt( ySpline, u ) } ), u } ) );
}

// Which kind of character a PhET skater picture shows (people 180 px wide, the cat and the dog 240 px): shared with
// energy-skate-park-basics, whose skater mannequin this scene follows; the truth.json 「개념도」 row for the animals names it.
export { characterKind } from '../energy-skate-park-basics/derive.mjs';
