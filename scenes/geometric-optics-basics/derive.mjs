// Pure physics of the geometric-optics-basics 3D scene. The scene never recomputes what the PhET model already reads out (object and image
// positions, magnification, ray segments, the outline of the lens or mirror all come from the model); the one derived value it shows is the
// IMAGE POINTER on the optical axis, which marks where the image forms along the axis. It comes from the thin-lens / spherical-mirror
// equation in the class sign convention (the same one PhET uses: converging f > 0, real image b > 0, virtual image b < 0).

/**
 * Image distance b (cm) of an object at distance a (cm) from a thin lens or a spherical mirror of focal length f (cm):
 * 1/a + 1/b = 1/f, so b = f a / (a - f). Positive b = real image (right of a lens, left of a mirror), negative = virtual.
 * An object exactly at the focal point has its image at infinity (returned as Infinity).
 * @param {number} f focal length, cm (converging positive)
 * @param {number} a object distance, cm (positive for a real object)
 * @returns {number}
 */
export function imageDistance( f, a ) {
  if ( !Number.isFinite( f ) || !Number.isFinite( a ) ) { return NaN; }
  if ( a === f ) { return Infinity; }
  return ( f * a ) / ( a - f );
}

/** PhET's model-to-view scale on both screens: 1 cm of the model is 2 view px of the scenes layer (the frame the 3D follows). */
export const VIEW_PX_PER_CM = 2;

/**
 * The graduated bench rail: one tick every `stepCm` from -spanCm to +spanCm (cm from the optic, which PhET keeps at the model origin),
 * a number on every `majorCm`. x is the tick's place in the scenes layer (VIEW_PX_PER_CM per cm), label the printed number with a true
 * minus sign (U+2212) so a negative reading can never pass for a positive one; minor ticks have no label.
 * @param {number} spanCm half length of the rail, cm
 * @param {number} stepCm tick spacing, cm (> 0)
 * @param {number} majorCm numbered every this many cm (a multiple of stepCm)
 * @returns {{ cm: number, x: number, major: boolean, label: string|null }[]}
 */
export function railTicks( spanCm, stepCm = 10, majorCm = 50 ) {
  if ( !( stepCm > 0 ) || !( spanCm >= 0 ) || !Number.isFinite( spanCm ) ) { return []; }
  const out = [];
  const n = Math.floor( spanCm / stepCm + 1e-9 );
  for ( let i = -n; i <= n; i++ ) {
    const cm = i * stepCm;
    const major = Math.abs( cm / majorCm - Math.round( cm / majorCm ) ) < 1e-9;
    out.push( { cm, x: cm * VIEW_PX_PER_CM, major, label: major ? ( cm < 0 ? `−${-cm}` : String( cm ) ) : null } );
  }
  return out;
}
