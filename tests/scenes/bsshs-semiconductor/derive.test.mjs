// V14 independent reference for scenes/bsshs-semiconductor/derive.mjs. Nothing here shares code with it:
//   - depletionEdges: the abrupt-junction width W = √(2ε(V_bi − V)/e · (1/N_A + 1/N_D)) with V_bi = (kT/e) ln(N_A N_D / n_i²), computed
//     from CODATA constants and the textbook silicon / germanium parameters, against the 3D edges; charge neutrality N_A x_p = N_D x_n;
//     the W that adapters/bsshs-semiconductor/cases.json records for the drawer's check cases; the drawing scales READ FROM THE SIM'S VIEW
//     SOURCE (JunctionCrystalNode.ts), so a drift of a mirrored number is caught;
//   - bandEdgeDrop: Poisson's equation d²φ/dx² = −ρ/ε for the abrupt junction (ρ = −eN_A on −x_p..0, +eN_D on 0..x_n) integrated
//     numerically (trapezoid rule, 40 000 steps), electron energy −eφ, against the parabolas the scene draws;
//   - scopeTraces: the analytic rectifier outputs without a capacitor (half wave: max(0, V_p sin ωt − V_on); bridge: max(0, V_p|sin ωt| − 2V_on))
//     sampled into a one-period table the way RectifierModel stores it, against the traces read back at times between the samples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { depletionEdges, bandEdgeDrop, scopeTraces, CRYSTAL, BAND } from '../../../scenes/bsshs-semiconductor/derive.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../../..' );
const read = rel => readFileSync( path.join( ROOT, rel ), 'utf8' );
const viewConst = ( file, name ) => {
  const m = new RegExp( `(?:export )?const ${name} = ([0-9.]+);` ).exec( read( `sims/bsshs-semiconductor/js/view/${file}` ) );
  assert.ok( m, `${name} not found in ${file}` );
  return Number( m[ 1 ] );
};

// CODATA 2018 and room-temperature textbook values (Sze, Physics of Semiconductor Devices, appendix tables)
const K = 1.380649e-23, Q = 1.602176634e-19, EPS0 = 8.8541878188e-12;
const SI = { eps: 11.7, ni: 1.0e10 }, GE = { eps: 16.0, ni: 2.0e13 };

/** Depletion widths (m) of an abrupt junction at 300 K with applied junction voltage v (V). Doping in cm⁻³. */
function textbookWidths( mat, na, nd, v ) {
  const vt = K * 300 / Q;
  const vbi = vt * Math.log( na * nd / ( mat.ni * mat.ni ) );
  const w = Math.sqrt( 2 * mat.eps * EPS0 * Math.max( 0, vbi - v ) / Q * ( 1 / ( na * 1e6 ) + 1 / ( nd * 1e6 ) ) );
  return { vbi, w, xp: w * nd / ( na + nd ), xn: w * na / ( na + nd ) };
}

test( 'the drawing scales mirror the sim view source', () => {
  assert.equal( CRYSTAL.barLeft, viewConst( 'JunctionCrystalNode.ts', 'BAR_LEFT' ) );
  assert.equal( CRYSTAL.barRight, viewConst( 'JunctionCrystalNode.ts', 'BAR_RIGHT' ) );
  assert.equal( CRYSTAL.pxPerUm, viewConst( 'JunctionCrystalNode.ts', 'PX_PER_UM' ) );
  assert.equal( CRYSTAL.barTop, viewConst( 'JunctionCrystalNode.ts', 'BAR_TOP' ) );
  assert.equal( CRYSTAL.barBottom, viewConst( 'JunctionCrystalNode.ts', 'BAR_BOTTOM' ) );
  assert.equal( CRYSTAL.junctionX, ( CRYSTAL.barLeft + CRYSTAL.barRight ) / 2 );
  assert.equal( BAND.pxPerEv, viewConst( 'BandDiagramNode.ts', 'PX_PER_EV' ) );
  assert.equal( BAND.topEc, viewConst( 'BandDiagramNode.ts', 'TOP_EC' ) );
  assert.equal( BAND.thickness, viewConst( 'BandDiagramNode.ts', 'BAND_THICKNESS' ) );
} );

test( 'depletionEdges: silicon 10^16 / 10^16 at equilibrium spans the textbook W ≈ 0.43 μm, centred on the junction', () => {
  const t = textbookWidths( SI, 1e16, 1e16, 0 );
  assert.ok( Math.abs( t.w - 0.43e-6 ) < 0.005e-6, `textbook W ${t.w}` );
  const e = depletionEdges( t.xp, t.xn );
  assert.ok( Math.abs( ( e.right - e.left ) - t.w * 1e6 * 80 ) < 1e-9 );
  assert.ok( Math.abs( ( e.left + e.right ) / 2 - 280 ) < 1e-9 );
} );

test( 'depletionEdges: charge neutrality N_A x_p = N_D x_n and wider under reverse bias, narrower under forward bias', () => {
  for ( const [ mat, na, nd ] of [ [ SI, 1e15, 1e17 ], [ SI, 1e17, 1e16 ], [ GE, 1e16, 1e16 ] ] ) {
    let last = Infinity;
    for ( const v of [ -3, -1, 0, 0.2, 0.4 ] ) {
      const t = textbookWidths( mat, na, nd, v );
      const e = depletionEdges( t.xp, t.xn );
      const xpPx = 280 - e.left, xnPx = e.right - 280;
      if ( e.left > 40 && e.right < 520 ) { assert.ok( Math.abs( na * xpPx - nd * xnPx ) <= 1e-9 * na * xpPx, `neutrality ${na} ${nd} ${v}` ); }
      const width = e.right - e.left;
      assert.ok( width < last, `W shrinks as V rises (${v} V)` );
      last = width;
    }
  }
} );

test( 'depletionEdges: matches the W the drawer cases record, and is clipped to the drawn bar', () => {
  const cases = JSON.parse( read( 'adapters/bsshs-semiconductor/cases.json' ) ).filter( c => c.params.screen === 'junction' && c.expect.depletionWidth );
  assert.ok( cases.length >= 5 );
  for ( const c of cases ) {
    const p = c.params, mat = p.material === 'germanium' ? GE : SI;
    if ( p.temperature !== 300 || p.idealityFactor !== 1 ) { continue; }
    // the case records W in μm; split it by neutrality and compare the drawn width
    const w = c.expect.depletionWidth.value * 1e-6, na = p.acceptorDensity, nd = p.donorDensity;
    const e = depletionEdges( w * nd / ( na + nd ), w * na / ( na + nd ) );
    assert.ok( Math.abs( ( e.right - e.left ) - Math.min( 480, w * 1e6 * 80 ) ) < 1e-6, c.name );
    if ( p.sourceVoltage === 0 ) { const t = textbookWidths( mat, na, nd, 0 ); assert.ok( Math.abs( t.w - w ) / t.w < 2e-3, `${c.name}: case W ${w} vs textbook ${t.w}` ); }
  }
  const huge = depletionEdges( 10e-6, 10e-6 );
  assert.deepEqual( huge, { left: 40, right: 520 } );
  assert.deepEqual( depletionEdges( 0, 0 ), { left: 280, right: 280 } );
} );

test( 'bandEdgeDrop: the abrupt-junction parabolas equal a numerical Poisson integration', () => {
  for ( const [ mat, na, nd, v ] of [ [ SI, 1e16, 1e16, 0 ], [ SI, 1e15, 1e17, -3 ], [ SI, 1e17, 1e15, 0.3 ], [ GE, 3e16, 1e16, -1 ] ] ) {
    const t = textbookWidths( mat, na, nd, v );
    const eps = mat.eps * EPS0;
    // Poisson: E' = ρ/ε, φ' = −E, from E(−x_p) = 0 and φ(−x_p) = 0; the grid has a node at x = 0 where ρ jumps
    const half = 20000, n = 2 * half;
    const xs = [], phi = [];
    for ( let i = 0; i <= n; i++ ) { xs.push( i <= half ? -t.xp + t.xp * i / half : t.xn * ( i - half ) / half ); }
    const rho = ( a, b ) => ( ( a + b ) / 2 < 0 ? -Q * na * 1e6 : Q * nd * 1e6 );
    let field = 0, pot = 0;
    phi.push( 0 );
    for ( let i = 0; i < n; i++ ) {
      const h = xs[ i + 1 ] - xs[ i ];
      const fieldB = field + h * rho( xs[ i ], xs[ i + 1 ] ) / eps;
      pot -= h * ( field + fieldB ) / 2;
      field = fieldB;
      phi.push( pot );
    }
    // the potential rises toward the n side, so the electron energy −eφ falls: the downward drop in eV is φ itself
    const total = phi[ n ];
    assert.ok( Math.abs( total - ( t.vbi - v ) ) / ( t.vbi - v ) < 1e-6, `Poisson total ${total} vs barrier ${t.vbi - v}` );
    let worst = 0;
    for ( let i = 0; i <= n; i += 400 ) {
      const want = phi[ i ];
      const got = bandEdgeDrop( xs[ i ] * 1e6, t.xp * 1e6, t.xn * 1e6, t.vbi - v );
      worst = Math.max( worst, Math.abs( got - want ) );
    }
    assert.ok( worst < 1e-6 * ( t.vbi - v ) + 1e-9, `worst ${worst} eV` );
    // flat outside the layer
    assert.equal( bandEdgeDrop( -t.xp * 1e6 - 1, t.xp * 1e6, t.xn * 1e6, 0.7 ), 0 );
    assert.equal( bandEdgeDrop( t.xn * 1e6 + 1, t.xp * 1e6, t.xn * 1e6, 0.7 ), 0.7 );
  }
  // W = 0 (V_D at or above V_bi): a step at the junction
  assert.equal( bandEdgeDrop( -0.1, 0, 0, 0 ), 0 );
  assert.equal( bandEdgeDrop( 0.1, 0, 0, 0 ), 0 );
} );

/** One period on SAMPLES + 1 points (RectifierModel.SAMPLES), as the model's table. */
function analyticTable( f, samples = 4000 ) {
  const t = new Float64Array( samples + 1 );
  for ( let k = 0; k <= samples; k++ ) { t[ k ] = f( 2 * Math.PI * k / samples ); }
  return t;
}

test( 'scopeTraces: half-wave and bridge outputs without a capacitor equal the analytic formulas between the samples', () => {
  const vp = 10, von = 0.7;
  const half = phase => Math.max( 0, vp * Math.sin( phase ) - von );
  const bridge = phase => Math.max( 0, vp * Math.abs( Math.sin( phase ) ) - 2 * von );
  for ( const [ fn, peak ] of [ [ half, vp - von ], [ bridge, vp - 2 * von ] ] ) {
    for ( const f of [ 10, 60, 120 ] ) {
      const windowMs = 1000 * 3 / f;
      const tr = scopeTraces( { vOut: analyticTable( fn ), amplitude: vp, frequency: f, windowMs, points: 997 } );
      let worst = 0, worstIn = 0;
      for ( let i = 0; i < tr.ms.length; i++ ) {
        const phase = 2 * Math.PI * f * tr.ms[ i ] / 1000;
        worst = Math.max( worst, Math.abs( tr.vout[ i ] - fn( phase ) ) );
        worstIn = Math.max( worstIn, Math.abs( tr.vin[ i ] - vp * Math.sin( phase ) ) );
      }
      assert.ok( worst < 2e-3, `vout off by ${worst} V at ${f} Hz` );
      assert.ok( worstIn < 1e-9 );
      assert.ok( Math.abs( tr.peakOut - peak ) < 2e-3, `peak ${tr.peakOut} vs ${peak}` );
      assert.ok( Math.abs( tr.ms[ tr.ms.length - 1 ] - windowMs ) < 1e-9 );
    }
  }
} );

test( 'scopeTraces: a periodic table repeats every period on the screen', () => {
  const table = analyticTable( phase => 5 + Math.cos( phase ) ); // any periodic function
  const f = 50, tr = scopeTraces( { vOut: table, amplitude: 1, frequency: f, windowMs: 60, points: 600 } );
  for ( let i = 0; i + 200 < tr.ms.length; i += 7 ) { assert.ok( Math.abs( tr.vout[ i ] - tr.vout[ i + 200 ] ) < 1e-9 ); }
} );
