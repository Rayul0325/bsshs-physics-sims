// Pure functions of the bsshs-semiconductor 3D scene. Every number they turn into geometry comes from the model readout
// (kit.read of JunctionModel / RectifierModel Properties); the constants below are the sim view's drawing scales
// (sims/bsshs-semiconductor/js/view/JunctionCrystalNode.ts and BandDiagramNode.ts), so the 3D shapes sit exactly on the 2D ones.
// Independent tests: tests/scenes/bsshs-semiconductor/derive.test.mjs (depletion width against the textbook formula and charge
// neutrality, band bending against a numerical Poisson integration, oscilloscope traces against the analytic rectifier output).

/** Drawing scale of the junction crystal (JunctionCrystalNode.ts): bar 40..520 view px, junction at 280, 80 px per micrometre. */
export const CRYSTAL = Object.freeze( { barLeft: 40, barRight: 520, junctionX: 280, pxPerUm: 80, barTop: 96, barBottom: 172 } );

/** Drawing scale of the band diagram (BandDiagramNode.ts): 32 px per eV, p-side E_c at y = 46, filled bands 20 px deep. */
export const BAND = Object.freeze( { pxPerEv: 32, topEc: 46, thickness: 20 } );

/**
 * The depletion layer's edges in the crystal node's coordinates (view px), from the model's x_p and x_n (metres):
 * left = junction − x_p, right = junction + x_n, both kept inside the drawn bar (as the 2D rectangle is).
 * @param {number} xpM - depletion width on the p side, m (model depletionWidthPProperty)
 * @param {number} xnM - depletion width on the n side, m (model depletionWidthNProperty)
 * @returns {{ left: number, right: number }}
 */
export function depletionEdges( xpM, xnM ) {
  const c = CRYSTAL;
  const left = Math.max( c.barLeft, c.junctionX - xpM * 1e6 * c.pxPerUm );
  const right = Math.min( c.barRight, c.junctionX + xnM * 1e6 * c.pxPerUm );
  return { left, right: Math.max( left, right ) };
}

/**
 * Drop of the electron energy (eV, positive = lower energy, drawn further down) at x (micrometres from the metallurgical
 * junction) relative to the neutral p side, for an abrupt junction in the depletion approximation: zero for x ≤ −x_p, the
 * full barrier e(V_bi − V_D) for x ≥ x_n, and between them two parabolas that meet at x = 0 with the same slope. The share
 * of the drop on each side is x_p/W and x_n/W, which is what N_A x_p = N_D x_n gives.
 * @param {number} x - μm
 * @param {number} xp - μm (p-side depletion width)
 * @param {number} xn - μm (n-side depletion width)
 * @param {number} barrier - eV (model barrierHeightProperty, in volts = eV per electron)
 * @returns {number}
 */
export function bandEdgeDrop( x, xp, xn, barrier ) {
  const w = xp + xn;
  if ( w <= 0 ) { return x < 0 ? 0 : barrier; }
  if ( x <= -xp ) { return 0; }
  if ( x >= xn ) { return barrier; }
  const bp = barrier * xp / w;
  const bn = barrier * xn / w;
  return x <= 0 ? bp * ( ( x + xp ) / xp ) ** 2 : barrier - bn * ( ( xn - x ) / xn ) ** 2;
}

/** Linear interpolation of a one-period table (entries k = 0..N at phase k/N) at any phase in periods, as RectifierModel.interpolate. */
function tableAt( table, phase ) {
  const n = table.length - 1;
  const x = ( phase - Math.floor( phase ) ) * n;
  const k = Math.min( n - 1, Math.floor( x ) );
  const u = x - k;
  return table[ k ] * ( 1 - u ) + table[ k + 1 ] * u;
}

/**
 * The two oscilloscope traces over the window the sim shows (3 input periods): CH1 v_in = V_p sin(2πft), CH2 v_out read from
 * the model's periodic steady-state table (RectifierModel.solutionProperty.vOut, one period on N + 1 samples).
 * @param {{ vOut: ArrayLike<number>, amplitude: number, frequency: number, windowMs: number, points: number }} o
 * @returns {{ ms: Float64Array, vin: Float64Array, vout: Float64Array, peakOut: number }}
 */
export function scopeTraces( { vOut, amplitude, frequency, windowMs, points } ) {
  const ms = new Float64Array( points + 1 ), vin = new Float64Array( points + 1 ), vout = new Float64Array( points + 1 );
  let peakOut = -Infinity;
  for ( let i = 0; i <= points; i++ ) {
    const t = windowMs * i / points;
    ms[ i ] = t;
    vin[ i ] = amplitude * Math.sin( 2 * Math.PI * frequency * t / 1000 );
    vout[ i ] = tableAt( vOut, frequency * t / 1000 );
    if ( vout[ i ] > peakOut ) { peakOut = vout[ i ]; }
  }
  return { ms, vin, vout, peakOut };
}
