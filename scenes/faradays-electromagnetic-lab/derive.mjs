// Pure helpers of the faradays-electromagnetic-lab 3D scene (no DOM, no model access). Hashed into the physics content hash
// (drawer/hash.mjs). Units: layout px (the sim's model units). Coil-local frames: x along the coil axis, y DOWN (as the 2D nodes).
// Nothing here computes a magnetic field: the needle grid, the charges, the bulb brightness, the meter needle and the
// turbine angle are read from the PhET model (see scene.mjs); these functions only place model values in 3D.

/** PhET's pseudo-3D coil (Coil.createCoilSegments): a point of the loop at depth z (toward the viewer) is drawn shifted LEFT by SHEAR * z. */
export const SHEAR = 0.25;

/**
 * x of the centre of every loop of a coil, centred on the coil origin (Coil.createCoilSegments: xStart = -(spacing * (n - 1) / 2)).
 * @param {number} numberOfLoops @param {number} spacing - distance between loop centres (wire width + loop spacing)
 * @returns {number[]}
 */
export function coilLoopCenters( numberOfLoops, spacing ) {
  const xs = [];
  const xStart = -( spacing * ( numberOfLoops - 1 ) / 2 );
  for ( let i = 0; i < numberOfLoops; i++ ) { xs.push( xStart + i * spacing ); }
  return xs;
}

/**
 * Lifts a charge of the 2D coil picture onto the 3D wire. The model gives the charge's picture position (x, y) and its layer;
 * a loop is a circle of radius R around the coil axis, so the depth is z = +-sqrt(R^2 - y^2) (foreground = toward the viewer) and the
 * picture shifts x by -SHEAR * z, which is inverted here. Charges above the loop (y < -R) are on the wire ends, which lie in the
 * plane z = 0. The depth is a choice of the picture (the model is planar); x, y and the layer are the model's.
 * @param {{ x: number, y: number }} p - model position, coil-local, y down
 * @param {boolean} foreground @param {{ R: number, centers: number[] }} g
 * @returns {{ x: number, y: number, z: number, ny: number, nz: number }} wire point (y down) and the unit outward normal in the y-z plane
 */
export function electronOnWire( p, foreground, g ) {
  if ( p.y <= -g.R ) { return { x: p.x, y: p.y, z: 0, ny: 0, nz: 1 }; }
  const s = Math.sqrt( Math.max( 0, g.R * g.R - p.y * p.y ) );
  const z = foreground ? s : -s;
  let x = p.x + SHEAR * z;
  if ( foreground ) { // the front half of a loop lies in the plane of its loop: snap to the loop whose picture matches best
    let best = g.centers[ 0 ];
    for ( const c of g.centers ) { if ( Math.abs( c - x ) < Math.abs( best - x ) ) { best = c; } }
    x = best;
  }
  const n = Math.hypot( p.y, z ) || 1;
  return { x, y: p.y, z, ny: p.y / n, nz: z / n };
}

/** Presentation of a bulb that glows with the model's brightness (0..1): all three are proportional to it (a diagram of "how bright", not a photometric value). */
export const GLOW = Object.freeze( { emissive: 3.2, halo: 70, light: 2600 } );

/** @param {number} brightness - LightBulb.brightnessProperty, 0 (off) .. 1 (full) @returns {{ emissive: number, halo: number, light: number }} */
export function lampGlow( brightness ) {
  const b = Math.max( 0, Math.min( 1, brightness || 0 ) );
  return { emissive: GLOW.emissive * b, halo: GLOW.halo * b, light: GLOW.light * b };
}
