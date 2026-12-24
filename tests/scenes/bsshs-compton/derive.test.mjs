// V14 independent reference for scenes/bsshs-compton/derive.mjs. derive.mjs turns the model readout (λ, λ′, φ, |pₑ|, |p|) into the
// drawn waves and the recoil arrow. This file checks it against things that share no code with it:
//   - the stage constants READ FROM THE SIM'S VIEW SOURCE (ScatteringStageNode.ts), so a drift of a mirrored number is caught;
//   - the Compton formula Δλ = (h / mₑc)(1 − cos θ) with SI 2019 / CODATA 2022 constants written here, and the table values that
//     adapters/bsshs-compton/cases.json records (λ′ for given λ, θ): the drawn crest spacings, measured from the samples by zero
//     crossings (not from the spacing the function reports), must differ by 1.1 x Δλ;
//   - momentum conservation by vectors, p⃗ = p⃗′ + p⃗ₑ, solved here component by component: the drawn arrow must point along
//     p⃗ − p⃗′ (below the axis, opposite side from the photon) with length 64 |p⃗ − p⃗′| / |p⃗|.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waveCurve, recoilArrow, STAGE } from '../../../scenes/bsshs-compton/derive.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../../..' );
const read = rel => readFileSync( path.join( ROOT, rel ), 'utf8' );

// ---- the sim's view source, parsed ----
const stageSrc = read( 'sims/bsshs-compton/js/view/ScatteringStageNode.ts' );
const srcNum = name => { const m = new RegExp( `const ${name} = ([0-9.]+);` ).exec( stageSrc ); assert.ok( m, `${name} not found in ScatteringStageNode.ts` ); return Number( m[ 1 ] ); };

// ---- physics constants (SI 2019 exact h, c, e; CODATA 2022 mₑ) ----
const h = 6.62607015e-34, c = 299792458, e = 1.602176634e-19, me = 9.1093837139e-31;
const LAMBDA_C = h / ( me * c ) * 1e12; // pm
const HC = h * c / ( e * 1e3 ) * 1e12; // keV·pm
const comptonShift = thetaDeg => LAMBDA_C * ( 1 - Math.cos( thetaDeg * Math.PI / 180 ) );

/** Crest spacing measured from samples: zero crossings (linear interpolation) in the part without taper. */
function measuredSpacing( { x, y } ) {
  const x0 = x[ 0 ] + STAGE.waveTaper + 1, x1 = x[ x.length - 1 ] - STAGE.waveTaper - 1, zs = [];
  for ( let i = 1; i < x.length; i++ ) {
    if ( x[ i - 1 ] < x0 || x[ i ] > x1 ) { continue; }
    if ( ( y[ i - 1 ] < 0 && y[ i ] >= 0 ) || ( y[ i - 1 ] > 0 && y[ i ] <= 0 ) ) { zs.push( x[ i - 1 ] + ( x[ i ] - x[ i - 1 ] ) * y[ i - 1 ] / ( y[ i - 1 ] - y[ i ] ) ); }
  }
  assert.ok( zs.length >= 3, 'not enough zero crossings to measure' );
  return 2 * ( zs[ zs.length - 1 ] - zs[ 0 ] ) / ( zs.length - 1 );
}

test( 'mirrored stage constants equal the sim view source', () => {
  assert.equal( STAGE.width, srcNum( 'WIDTH' ) );
  assert.equal( STAGE.height, srcNum( 'HEIGHT' ) );
  assert.equal( STAGE.centerX, srcNum( 'CENTER_X' ) );
  assert.equal( STAGE.centerY, srcNum( 'CENTER_Y' ) );
  assert.equal( STAGE.detectorRadius, srcNum( 'DETECTOR_RADIUS' ) );
  assert.equal( STAGE.sourceRight, srcNum( 'SOURCE_RIGHT' ) );
  assert.equal( STAGE.waveUnitsPerPm, srcNum( 'WAVE_UNITS_PER_PM' ) );
  assert.equal( STAGE.waveAmplitude, srcNum( 'WAVE_AMPLITUDE' ) );
  assert.equal( STAGE.arrowUnits, srcNum( 'ELECTRON_ARROW_UNITS' ) );
  // the wave ranges and the arrow tail as the view source writes them
  assert.match( stageSrc, /waveShape\( 0, CENTER_X - 14 - SOURCE_RIGHT,/ );
  assert.match( stageSrc, /waveShape\( 14, DETECTOR_RADIUS - 18,/ );
  assert.match( stageSrc, /CENTER_X \+ 12 \* Math\.cos\( phi \), CENTER_Y \+ 12 \* Math\.sin\( phi \)/ );
  assert.match( stageSrc, /Math\.min\( 1, \( x - x0 \) \/ 12, \( x1 - x \) \/ 12 \)/ );
} );

test( 'waveCurve: measured crest spacing is 1.1 x λ for the whole wavelength range (5 to 100 pm)', () => {
  for ( const lam of [ 5, 7.3, 12.398, 20, 50, 71, 100 ] ) {
    const w = waveCurve( 0, 222, lam, 0.7, 2400 );
    const s = measuredSpacing( w );
    assert.ok( Math.abs( s - 1.1 * lam ) / ( 1.1 * lam ) < 2e-3, `λ ${lam}: spacing ${s} vs ${1.1 * lam}` );
  }
} );

test( 'waveCurve: amplitude 9 in the middle, 0 at both ends, phase moves the crests by phase / 2π spacings', () => {
  const w = waveCurve( 14, 142, 71, 0, 1280 );
  assert.ok( Math.abs( w.y[ 0 ] ) < 1e-12 );
  assert.ok( Math.abs( w.y[ w.y.length - 1 ] ) < 1e-9 );
  const mid = w.y.filter( ( v, i ) => w.x[ i ] > 26 && w.x[ i ] < 130 );
  assert.ok( Math.abs( Math.max( ...mid.map( Math.abs ) ) - 9 ) < 0.01 );
  // y(x) = -9 sin(2π (x - x0) / s - φ): a shift of φ = π/2 equals a shift of the curve by s/4 along x
  const a = waveCurve( 0, 200, 50, 0, 4000 ), b = waveCurve( 0, 200, 50, Math.PI / 2, 4000 );
  const s = 1.1 * 50, k = Math.round( s / 4 / ( 200 / 4000 ) );
  for ( let i = 600; i < 3000; i += 97 ) { assert.ok( Math.abs( b.y[ i + k ] - a.y[ i ] ) < 1e-6, `sample ${i}` ); }
} );

test( 'waveCurve: drawn spacings of the incident and the scattered photon differ by 1.1 x (h/mₑc)(1 − cos θ) (cases.json table)', () => {
  const cases = JSON.parse( read( 'adapters/bsshs-compton/cases.json' ) );
  let n = 0;
  for ( const cs of cases ) {
    const lam = cs.params.incidentWavelength ?? HC / cs.params.photonEnergy, th = cs.params.scatteringAngle;
    const tableLamPrime = cs.expect.scatteredWavelength ? cs.expect.scatteredWavelength.value : null;
    const lamPrime = lam + comptonShift( th );
    if ( tableLamPrime !== null ) { assert.ok( Math.abs( lamPrime - tableLamPrime ) / tableLamPrime < 1e-6, `${cs.name}: λ′ formula ${lamPrime} vs table ${tableLamPrime}` ); }
    // measured on a long stretch (the drawn 128-unit scattered wave can hold less than one crest spacing at 100 pm)
    const inc = measuredSpacing( waveCurve( 0, 1200, lam, 0, 24000 ) );
    const sca = measuredSpacing( waveCurve( 14, 1214, lamPrime, 0, 24000 ) );
    const want = 1.1 * comptonShift( th );
    assert.ok( Math.abs( ( sca - inc ) - want ) < 0.004 * 1.1 * lamPrime + 1e-9, `${cs.name}: drawn difference ${sca - inc} vs ${want}` );
    n++;
  }
  assert.ok( n >= 6, 'cases.json table read' );
} );

test( 'recoilArrow points along p⃗ − p⃗′ with length 64 |p⃗ − p⃗′| / |p⃗| (momentum conservation by vectors)', () => {
  for ( const [ lam, th ] of [ [ 71, 60 ], [ 71, 90 ], [ 71, 180 ], [ 20, 45 ], [ 5, 180 ], [ 100, 120 ], [ 50, 30 ], [ 12.4, 150 ], [ 30, 5 ] ] ) {
    const lamPrime = lam + comptonShift( th );
    const p = HC / lam, pp = HC / lamPrime, t = th * Math.PI / 180;
    // photon goes to the side above the axis: in stage coordinates (y DOWN) p⃗′ = pp (cos θ, −sin θ); p⃗ = (p, 0)
    const ex = p - pp * Math.cos( t ), ey = 0 - ( -pp * Math.sin( t ) );
    const pe = Math.hypot( ex, ey );
    const phi = Math.atan2( ey, ex ) * 180 / Math.PI; // what the model's recoilAngleProperty must read
    const a = recoilArrow( phi, pe, p );
    const dx = a.tip.x - a.tail.x, dy = a.tip.y - a.tail.y;
    assert.ok( Math.abs( Math.atan2( dy, dx ) - Math.atan2( ey, ex ) ) < 1e-9, `λ ${lam} θ ${th}: direction` );
    assert.ok( dy >= 0, 'the electron leaves below the axis (opposite side from the photon)' );
    assert.ok( Math.abs( Math.hypot( dx, dy ) - 64 * pe / p ) < 1e-9, `λ ${lam} θ ${th}: length` );
    assert.ok( Math.abs( Math.hypot( a.tail.x - 318, a.tail.y - 186 ) - 12 ) < 1e-9 );
    assert.ok( pe / p < 2, 'arrow never longer than 2 x 64 (|p⃗ₑ| < |p⃗| + |p⃗′|)' );
  }
  // θ = 0: nothing transferred, no arrow
  assert.equal( recoilArrow( 90, 0, HC / 71 ).visible, false );
} );
