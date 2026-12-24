// Physics helpers of the bsshs-polarization 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
//
// Everything the scene draws that carries a number comes from the sim's model readout (kit.read): the beam stretches of the
// 「편광판」 screen (model segmentsProperty: intensity and polarization direction after every element), and θ₁, θ₂, Rₛ, Rₚ of the
// 「반사와 브루스터각」 screen. These functions only turn those readouts into 3D geometry:
//   - fieldVector: the transverse electric-field direction of a polarization direction (degrees from the vertical, turning
//     clockwise as the light sees it) and the field amplitude E ∝ √I, the same convention as the 2D field windows of the sim;
//   - rayGeometry: unit vectors of the incident, reflected and refracted rays in the plane of incidence from θ₁ and θ₂;
//   - rayFields: the power and the s / p field amplitudes of the three rays from the incoming polarization and Rₛ, Rₚ, as the
//     2D ray diagram of the sim draws them (marks sized by field amplitude, √ of the power fraction).
// The independent references are in tests/scenes/bsshs-polarization/derive.test.mjs (Malus's law as a projection, Snell's law,
// the law of reflection, Fresnel's equations written out from a textbook form, Brewster's angle).

const RAD = Math.PI / 180;

/** Field amplitude in the 3D drawings for the brightest source, layout px (the 2D field windows: radius 27 less 4). */
export const FIELD_MAX_PX = 23;

/** Below this intensity (W/m²) the sim treats the light as fully blocked (BenchNode ZERO). */
export const DARK_INTENSITY = 1e-9;

/**
 * The electric field of one beam stretch.
 * Frame: x along the beam (from the source to the detector), y up, z to the RIGHT of the light (what the light sees on its
 * right when it looks downstream; in the scene that is toward the viewer of the 「고정」 view). A direction d (degrees from the
 * vertical, clockwise as the light sees it, the sim's convention for polarizer axes and polarization directions) is the unit
 * vector (0, cos d, sin d). Unpolarized light (direction null) has no single direction: dir is null.
 * @param {number|null} direction - degrees, or null for unpolarized light
 * @param {number} intensity - W/m²
 * @param {number} maxIntensity - W/m² of the brightest source (the amplitude is relative to it)
 * @returns {{ dir: { x: number, y: number, z: number } | null, amp: number }} amp: E/E_max = √(I/I_max) (0 when dark)
 */
export function fieldVector( direction, intensity, maxIntensity ) {
  const amp = intensity < DARK_INTENSITY ? 0 : Math.sqrt( Math.max( 0, intensity ) / maxIntensity );
  if ( direction === null || direction === undefined ) { return { dir: null, amp }; }
  return { dir: { x: 0, y: Math.cos( direction * RAD ), z: Math.sin( direction * RAD ) }, amp };
}

/**
 * Directions of the three rays at the point of incidence, in the plane of incidence (x to the right, y UP, the surface is
 * y = 0, light comes in from the upper left). θ₁, θ₂ in degrees from the normal; θ₂ null (total reflection) is not possible in
 * this sim (n₁ = 1 ≤ n₂) and gives a refracted direction along the surface.
 * @param {number} theta1 @param {number|null} theta2
 * @returns {{ incident: {x:number,y:number}, reflected: {x:number,y:number}, refracted: {x:number,y:number} }}
 *   incident points from the lamp TOWARD the point of incidence; reflected and refracted point away from it.
 */
export function rayGeometry( theta1, theta2 ) {
  const t1 = theta1 * RAD, t2 = ( theta2 === null || theta2 === undefined ? 90 : theta2 ) * RAD;
  return {
    incident: { x: Math.sin( t1 ), y: -Math.cos( t1 ) },
    reflected: { x: Math.sin( t1 ), y: Math.cos( t1 ) },
    refracted: { x: Math.sin( t2 ), y: -Math.cos( t2 ) }
  };
}

/**
 * Power fractions and field amplitudes (s: perpendicular to the plane of incidence, p: in it) of the three rays, relative to a
 * fully s- or p-polarized incoming ray of unit power. Unpolarized light is half s, half p.
 * @param {'unpolarized'|'s'|'p'} light @param {number} Rs @param {number} Rp - model power reflectances
 * @returns {{ incident: R, reflected: R, refracted: R }} with R = { power, s, p }
 */
export function rayFields( light, Rs, Rp ) {
  const inS = light === 'p' ? 0 : light === 's' ? 1 : 0.5;
  const inP = 1 - inS;
  const ray = ( ps, pp ) => ( { power: ps + pp, s: Math.sqrt( Math.max( 0, ps ) ), p: Math.sqrt( Math.max( 0, pp ) ) } );
  return {
    incident: ray( inS, inP ),
    reflected: ray( inS * Rs, inP * Rp ),
    refracted: ray( inS * ( 1 - Rs ), inP * ( 1 - Rp ) )
  };
}
