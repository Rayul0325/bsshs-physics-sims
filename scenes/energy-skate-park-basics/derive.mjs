// The one value the energy-skate-park-basics scene computes with model meaning (truth.json `derived` row):
// where a track is. A PhET track is a pair of cubic splines x(u), y(u) over the parametric positions of its control points
// (Track.updateSplines: numeric.spline, natural end conditions). The model keeps each spline in numeric.js's Hermite form
// { x: knots, yl, yr: values left/right of each knot, kl, kr: slopes left/right }; the scene reads those arrays from the model
// (never recomputes the spline) and evaluates them here, exactly as the model does (energy-skate-park SplineEvaluation.ts, the
// numeric.js `Spline.at` formula, MIT). So the 3D deck lies on the same curve the skater rides, sample for sample.

/**
 * Value of a numeric.js spline at parameter t: the segment [x_p, x_p+1] holding t (binary search, t outside the knots uses the
 * end segment, as numeric.js does), then the cubic Hermite blend of the segment's end values and slopes.
 * @param {{ x: number[], yl: number[], yr: number[], kl: number[], kr: number[] }} s
 * @param {number} t
 * @returns {number}
 */
export function splineAt( s, t ) {
  const x = s.x, n = x.length;
  let p = 0, q = n - 1;
  while ( q - p > 1 ) { const mid = Math.floor( ( p + q ) / 2 ); if ( x[ mid ] <= t ) { p = mid; } else { q = mid; } }
  const dx = x[ p + 1 ] - x[ p ];
  const a = s.kl[ p ] * dx - ( s.yr[ p + 1 ] - s.yl[ p ] );
  const b = -s.kr[ p + 1 ] * dx + ( s.yr[ p + 1 ] - s.yl[ p ] );
  const u = ( t - x[ p ] ) / dx, w = u * ( 1 - u );
  return ( 1 - u ) * s.yl[ p ] + u * s.yr[ p + 1 ] + a * w * ( 1 - u ) + b * w * u;
}

/**
 * Which kind of character a PhET skater picture shows, from its width: the six people are 180 px wide (one 181), the cat and the dog
 * 240 px (energy-skate-park SkaterImages, measured on all eight pictures 2026-11-08). The 3D scene draws every character as the jointed
 * mannequin (owner decision), sized and coloured from the picture; for the two animals that figure is only a stand-in, so truth.json
 * shows a 「개념도」 label while the picture is 240 px wide (its `when` row reads the same width).
 * @param {number} pictureWidth - image px
 * @returns {'animal' | 'person'}
 */
export function characterKind( pictureWidth ) {
  return pictureWidth >= 210 ? 'animal' : 'person';
}
