// Pure physics of the geometric-optics 3D scene. The scene never recomputes what the PhET model already reads out (object and image
// positions, magnification, ray segments, the shape of the lens and mirror all come from the model); the one derived value it shows is the
// IMAGE POINTER on the optical bench, which marks where the image forms along the axis. It comes from the thin-lens / spherical-mirror
// equation in the class sign convention (the same one PhET uses: converging f > 0, real image b > 0, virtual image b < 0).

/**
 * Image distance b (cm) of an object at distance a (cm) from a thin lens or a spherical mirror of focal length f (cm):
 * 1/a + 1/b = 1/f, so b = f a / (a - f). Positive b = real image (right of a lens, left of a mirror), negative = virtual.
 * An object exactly at the focal point has its image at infinity (returned as Infinity, PhET stores 1e7 there).
 * @param {number} f focal length, cm (converging positive)
 * @param {number} a object distance, cm (positive for a real object)
 * @returns {number}
 */
export function imageDistance( f, a ) {
  if ( !Number.isFinite( f ) || !Number.isFinite( a ) ) { return NaN; }
  if ( a === f ) { return Infinity; }
  return ( f * a ) / ( a - f );
}
