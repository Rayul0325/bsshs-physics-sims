// V14 independent reference for scenes/bsshs-photoelectric/derive.mjs. derive.mjs animates the photoelectrons with closed-form
// motion in the plates' field and a low-discrepancy batch of electron energies. This file checks it against things that share no code with it:
//   - Newton's equation integrated numerically (RK4) for the electron between the plates: turning point, transit time, energy balance;
//   - the class formulas h f = hc / lambda, K_max = h f - W, e V0 = K_max (the same expectations adapters/bsshs-photoelectric/cases.json
//     records) with the constants and work functions READ FROM THE SIM'S MODEL SOURCE, so a drift of a mirrored number is caught;
//   - the model's I(V) branches as written in its header comment (V >= 0: I_sat (1 - (1 - a0) exp(-V/Vc)); -V0 < V < 0: I_sat a0 (1 + V/V0); V <= -V0: 0)
//     and the I / I_sat that cases.json lists for the drawer's check cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  photonDrawRate, aimedFraction, emittedElectron, electronFate, electronStep, anodeShare, gaugeAngle,
  MODEL_MAX_PHOTON_RATE, PHOTON_DRAW_MAX, COLLECTION, SPEED_PER_SQRT_EV, ENSEMBLE
} from '../../../scenes/bsshs-photoelectric/derive.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../../..' );
const read = rel => readFileSync( path.join( ROOT, rel ), 'utf8' );

// ---- the model source, parsed (independent of derive.mjs) ----
const constantsSrc = read( 'sims/bsshs-photoelectric/js/model/PhotoelectricConstants.ts' );
const num = name => { const m = new RegExp( `${name}:\\s*([0-9.eE+-]+)` ).exec( constantsSrc ); assert.ok( m, `${name} not found in PhotoelectricConstants.ts` ); return Number( m[ 1 ] ); };
const H = num( 'PLANCK_CONSTANT' ), C = num( 'SPEED_OF_LIGHT' ), E = num( 'ELEMENTARY_CHARGE' );
const A0 = num( 'COLLECTION_AT_ZERO_VOLTAGE' ), VC = num( 'COLLECTION_VOLTAGE_SCALE' ), YIELD = num( 'QUANTUM_YIELD' ), MAX_RATE = num( 'MAX_PHOTON_RATE' );
const METALS = [ ...read( 'sims/bsshs-photoelectric/js/model/Metal.ts' ).matchAll( /new Metal\(\s*'([A-Za-z]+)',\s*([0-9.]+)\s*\)/g ) ].map( m => ( { symbol: m[ 1 ], W: Number( m[ 2 ] ) } ) );
const cases = JSON.parse( read( 'adapters/bsshs-photoelectric/cases.json' ) );

const GAP = 265; // px between the electron's start and its collection point (the scene's value is the plate gap less two electron radii)
/** hf - W in eV from the class formula, null at or below the threshold. */
const kMaxOf = ( lambdaNm, W ) => { const k = H * C / ( lambdaNm * 1e-9 ) / E - W; return k > 0 ? k : null; };
/** The model's I / I_sat from its header comment. */
const collected = ( V, V0 ) => ( V0 === null ? 0 : V >= 0 ? 1 - ( 1 - A0 ) * Math.exp( -V / VC ) : V <= -V0 ? 0 : A0 * ( 1 + V / V0 ) );

test( 'the mirrored model constants equal the model source (drift detector)', () => {
  assert.equal( METALS.length, 5 );
  assert.equal( MODEL_MAX_PHOTON_RATE, MAX_RATE );
  assert.equal( COLLECTION.atZero, A0 );
  assert.equal( COLLECTION.voltageScale, VC );
  assert.equal( COLLECTION.quantumYield, YIELD );
} );

test( 'photonDrawRate is proportional to the model photon rate, zero with the light off, PHOTON_DRAW_MAX at the model maximum', () => {
  assert.equal( photonDrawRate( 0 ), 0 );
  assert.equal( photonDrawRate( MAX_RATE ), PHOTON_DRAW_MAX );
  for ( const r of [ 1e11, 2.5e12, 5e12, 7.3e12, 1e13 ] ) { assert.ok( Math.abs( photonDrawRate( r ) / r - PHOTON_DRAW_MAX / MAX_RATE ) < 1e-20, `rate ${r}` ); }
  assert.ok( Math.abs( photonDrawRate( 8e12 ) / photonDrawRate( 4e12 ) - 2 ) < 1e-12, 'twice the photon count, twice the drawn photons' );
  // the cases' photon rates (intensity 0 / 50 / 100 %) give 0 / half / full
  const rates = cases.map( c => c.expect.photonRate.value );
  assert.ok( rates.includes( 0 ) && rates.includes( MAX_RATE ) && rates.includes( MAX_RATE / 2 ) );
} );

test( 'aimedFraction follows the model rule: a0 for V < 0, 1 - (1 - a0) e^(-V/Vc) for V >= 0, continuous and rising', () => {
  assert.equal( aimedFraction( -5 ), A0 );
  assert.equal( aimedFraction( -0.001 ), A0 );
  assert.ok( Math.abs( aimedFraction( 0 ) - A0 ) < 1e-15 );
  for ( const V of [ 0.1, 0.6, 1.2, 3, 10 ] ) { assert.ok( Math.abs( aimedFraction( V ) - ( 1 - ( 1 - A0 ) * Math.exp( -V / VC ) ) ) < 1e-15 ); }
  assert.ok( aimedFraction( 10 ) > 0.999999 && aimedFraction( 1 ) > aimedFraction( 0.5 ) );
} );

test( 'emittedElectron: energies spread evenly over (0, K_max), aimed share equals the probability, the two are independent', () => {
  for ( const [ kMax, p ] of [ [ 0.8196, 0.7 ], [ 1.5492, 0.85 ], [ 8.192, 1 ], [ 0.0114, 0.3 ] ] ) {
    const N = ENSEMBLE;
    let sum = 0, aimedN = 0, both = 0, above = 0;
    for ( let n = 0; n < N; n++ ) {
      const e = emittedElectron( n, kMax, p );
      assert.ok( e.energy > 0 && e.energy < kMax, 'energy inside (0, K_max)' );
      sum += e.energy; if ( e.aimed ) { aimedN++; } if ( e.energy > kMax / 4 ) { above++; if ( e.aimed ) { both++; } }
    }
    assert.ok( Math.abs( sum / N - kMax / 2 ) < 2e-3 * kMax, `mean energy ${sum / N} vs ${kMax / 2}` );
    assert.ok( Math.abs( aimedN / N - p ) < 0.01, `aimed share ${aimedN / N} vs ${p}` );
    assert.ok( Math.abs( above / N - 0.75 ) < 0.01, `share above K_max/4: ${above / N}` );
    assert.ok( Math.abs( both / N - 0.75 * p ) < 0.02, `joint share ${both / N} vs ${0.75 * p}` );
  }
} );

/** RK4 of the electron between the plates: x'' = a, a = c^2 V / (2 d), until it reaches the anode, returns to the cathode or runs out of time. */
function integrate( K0, V, gap = GAP, dt = 2e-5, tMax = 30 ) {
  const c = SPEED_PER_SQRT_EV, a = c * c * V / ( 2 * gap );
  let x = 0, v = c * Math.sqrt( K0 ), t = 0, xMax = 0;
  const f = ( _x, _v ) => [ _v, a ];
  while ( t < tMax ) {
    const k1 = f( x, v ), k2 = f( x + dt / 2 * k1[ 0 ], v + dt / 2 * k1[ 1 ] ), k3 = f( x + dt / 2 * k2[ 0 ], v + dt / 2 * k2[ 1 ] ), k4 = f( x + dt * k3[ 0 ], v + dt * k3[ 1 ] );
    x += dt / 6 * ( k1[ 0 ] + 2 * k2[ 0 ] + 2 * k3[ 0 ] + k4[ 0 ] ); v += dt / 6 * ( k1[ 1 ] + 2 * k2[ 1 ] + 2 * k3[ 1 ] + k4[ 1 ] ); t += dt;
    xMax = Math.max( xMax, x );
    if ( x >= gap ) { return { fate: 'anode', time: t, xMax }; }
    if ( x <= 0 && v < 0 ) { return { fate: 'cathode', time: t, xMax }; }
  }
  return { fate: 'stalled', time: Infinity, xMax };
}

test( 'electronFate equals a numerical integration of the electron in the field: fate, transit time and turning point', () => {
  const grid = [ [ 0.5, 3 ], [ 0.05, 3 ], [ 2, 0.2 ], [ 1.5, 10 ], [ 0.8, -0.4 ], [ 0.8, -0.79 ], [ 0.8, -0.81 ], [ 0.3, -0.6 ], [ 1.2, -0.1 ], [ 4, -3.9 ], [ 4, -4.1 ], [ 0.01, 0.01 ] ];
  for ( const [ K0, V ] of grid ) {
    const num = integrate( K0, V ), cf = electronFate( K0, true, V, GAP );
    assert.equal( cf.fate, num.fate, `fate for K0 ${K0} eV at ${V} V` );
    assert.ok( Math.abs( cf.time - num.time ) < 1e-3 + 1e-3 * num.time, `time ${cf.time} vs ${num.time} for K0 ${K0} eV at ${V} V` );
    if ( cf.fate === 'cathode' ) { // turning point from the energy balance: K0 + V x / d = 0
      assert.ok( Math.abs( num.xMax - GAP * K0 / -V ) < 0.01 * GAP, `turning point ${num.xMax} vs ${GAP * K0 / -V}` );
    }
  }
  assert.equal( electronFate( 1, false, 5, GAP ).fate, 'glass', 'an electron not aimed at the anode ends on the glass' );
  assert.equal( electronFate( 0, true, 0, GAP ).fate, 'stalled', 'no energy and no field: it stays where it is' );
} );

test( 'electronStep keeps the energy balance K(x) = K0 + V x / d and agrees with electronFate (stepped like the animation)', () => {
  const c = SPEED_PER_SQRT_EV;
  for ( const [ K0, V ] of [ [ 0.8, 3 ], [ 0.8, -0.5 ], [ 1.5, -1.0 ], [ 0.3, -0.6 ], [ 2, 0 ] ] ) {
    let s = { x: 0, v: c * Math.sqrt( K0 ) }, t = 0, r;
    const dt = 1 / 60;
    do {
      r = electronStep( s, V, dt, GAP ); t += dt;
      if ( r.fate === null ) { assert.ok( Math.abs( ( r.v / c ) ** 2 - V * r.x / GAP - K0 ) < 1e-9, `energy balance at x ${r.x}` ); }
      s = r;
    } while ( r.fate === null && t < 60 );
    const cf = electronFate( K0, true, V, GAP );
    assert.equal( r.fate, cf.fate, `stepped fate for K0 ${K0} eV at ${V} V` );
    assert.ok( Math.abs( t - cf.time ) <= dt + 1e-9, `stepped time ${t} vs ${cf.time}` );
  }
} );

test( 'stopping voltage: the fastest electron is stopped exactly at V = -K_max (e V0 = hf - W) for every metal and wavelength', () => {
  let checked = 0;
  for ( const { W } of METALS ) {
    for ( const lambda of [ 120, 180, 220, 280, 350, 400, 480, 550, 650 ] ) {
      const K = kMaxOf( lambda, W );
      if ( K === null ) { assert.equal( anodeShare( null, -1, GAP ), 0, 'below the threshold nothing is emitted' ); continue; }
      const V0 = K; // e V0 = K_max: with K in eV the voltage in volts is the same number
      assert.equal( electronFate( K * ( 1 - 1e-6 ), true, -V0 * ( 1 - 1e-4 ), GAP ).fate, 'anode', `fastest electron passes just above -V0 (${W} eV, ${lambda} nm)` );
      assert.notEqual( electronFate( K, true, -V0, GAP ).fate, 'anode', 'exactly at -V0 it stops at the anode and falls back' );
      assert.notEqual( electronFate( K, true, -V0 * ( 1 + 1e-4 ), GAP ).fate, 'anode', `fastest electron is turned back just below -V0 (${W} eV, ${lambda} nm)` );
      assert.equal( anodeShare( K, -V0 * 1.0001, GAP ), 0, 'no electron of the batch reaches the anode beyond the stopping voltage' );
      assert.ok( anodeShare( K, -V0 * 0.98, GAP ) > 0, 'some still reach it just before' );
      checked++;
    }
  }
  assert.ok( checked >= 20 );
} );

test( 'anodeShare equals the model I / I_sat (header formula) for every metal, wavelength and voltage', () => {
  let maxErr = 0, n = 0;
  for ( const { W } of METALS ) {
    for ( const lambda of [ 120, 200, 300, 400, 550 ] ) {
      const K = kMaxOf( lambda, W );
      for ( const V of [ -10, -3, -1.5, -0.8, -0.4, -0.1, 0, 0.1, 0.3, 0.6, 1.2, 3, 10 ] ) {
        const want = collected( V, K ), got = anodeShare( K, V, GAP );
        maxErr = Math.max( maxErr, Math.abs( got - want ) ); n++;
        assert.ok( Math.abs( got - want ) < 0.02, `${W} eV ${lambda} nm ${V} V: ${got} vs ${want}` );
      }
    }
  }
  assert.ok( n > 200 && maxErr < 0.02, `max error ${maxErr}` );
} );

test( 'anodeShare equals I / I_sat of the drawer check cases (class formulas computed independently of the sim)', () => {
  let used = 0;
  for ( const c of cases ) {
    const k = c.expect.kineticEnergyMax ? c.expect.kineticEnergyMax.value : null;
    const photocurrent = c.expect.photocurrent.value, sat = c.expect.electronRate.value * E * 1e6; // uA
    if ( !( sat > 0 ) ) { continue; }
    assert.ok( Math.abs( anodeShare( k, c.params.voltage, GAP ) - photocurrent / sat ) < 0.02, `${c.name}: ${anodeShare( k, c.params.voltage, GAP )} vs ${photocurrent / sat}` );
    used++;
  }
  assert.ok( used >= 12, `${used} cases compared` );
  // and the below-threshold cases give no electrons at all
  for ( const c of cases.filter( x => !x.expect.kineticEnergyMax ) ) { assert.equal( anodeShare( null, c.params.voltage, GAP ), 0 ); }
} );

test( 'gaugeAngle is linear and clamped: ends at +-sweep/2, middle at 0', () => {
  const S = Math.PI * 0.8;
  assert.equal( gaugeAngle( 0, 0, 2, S ), -S / 2 );
  assert.equal( gaugeAngle( 2, 0, 2, S ), S / 2 );
  assert.ok( Math.abs( gaugeAngle( 1, 0, 2, S ) ) < 1e-15 );
  assert.ok( Math.abs( gaugeAngle( 0.5, 0, 2, S ) - -S / 4 ) < 1e-15 );
  assert.equal( gaugeAngle( 9, 0, 2, S ), S / 2, 'clamped above' );
  assert.equal( gaugeAngle( -1, -10, 10, S ), gaugeAngle( -1, -10, 10, S ) );
  assert.ok( Math.abs( gaugeAngle( -10, -10, 10, S ) + S / 2 ) < 1e-15 && Math.abs( gaugeAngle( 0, -10, 10, S ) ) < 1e-15 );
  // the sim's ammeter range 0..2 uA holds the largest possible current (100 %, saturated) inside the scale
  const maxUA = MAX_RATE * YIELD * E * 1e6;
  assert.ok( maxUA < 2 && gaugeAngle( maxUA, 0, 2, S ) < S / 2 );
} );
