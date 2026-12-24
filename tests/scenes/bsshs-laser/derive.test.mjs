// V14 independent reference for scenes/bsshs-laser/derive.mjs. Checks share no code with derive.mjs:
//   - the sim's own source (CavityNode.ts, LaserPhotonSystem.ts, LaserModel.ts) is parsed for every number derive.mjs mirrors
//     (medium geometry, packet size, λ/60 drawing scale, the beam opacity rule, the pump range), so a drift is caught;
//   - the output coupler: energy balance R + T = 1 of a lossless coating, and the model's own threshold formula
//     g_th = −ln(R·T_int)/(2L): the part of the round-trip loss that leaves through the output mirror is −ln(1 − T);
//   - the pump: the model's free population x₂ = Wτ/(1 + Wτ) is a function of W alone (at fixed τ), so a glow ∝ W is ∝ the pump flux;
//   - the beam: zero without output (cases.json boundary cases), increasing with the output power the cases list;
//   - the photon packets: zero crossings every λ_drawn/2 for an axial photon, twins (same direction and phase) crest on crest,
//     a phase shift of π mirrors the packet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mirrorTransmittance, pumpFlux, beamOpacity, packetPoints, CAVITY, PACKET, PUMP_RATE_MAX, BEAM_RULE
} from '../../../scenes/bsshs-laser/derive.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../../..' );
const read = rel => readFileSync( path.join( ROOT, rel ), 'utf8' );
const cavitySrc = read( 'sims/bsshs-laser/js/view/CavityNode.ts' );
const photonSrc = read( 'sims/bsshs-laser/js/model/LaserPhotonSystem.ts' );
const modelSrc = read( 'sims/bsshs-laser/js/model/LaserModel.ts' );
const cases = JSON.parse( read( 'adapters/bsshs-laser/cases.json' ) );
const constIn = ( src, name ) => { const m = new RegExp( `const ${name}\\s*=\\s*([0-9.eE+-]+)` ).exec( src ); assert.ok( m, `${name} not found` ); return Number( m[ 1 ] ); };
const close = ( a, b, tol = 1e-9 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );

test( 'mirrored drawing constants equal the sim source', () => {
  assert.equal( CAVITY.mediumLeft, constIn( cavitySrc, 'MEDIUM_LEFT' ) );
  assert.equal( CAVITY.mediumLength, constIn( cavitySrc, 'MEDIUM_LENGTH' ) );
  assert.equal( CAVITY.mediumTop, constIn( cavitySrc, 'MEDIUM_TOP' ) );
  assert.equal( CAVITY.aspect, constIn( photonSrc, 'ASPECT' ) );
  assert.equal( PACKET.length, constIn( cavitySrc, 'PACKET_LENGTH' ) );
  assert.equal( PACKET.amplitude, constIn( cavitySrc, 'PACKET_AMPLITUDE' ) );
  assert.match( cavitySrc, /const drawnWavelength = \( nm: number \) => nm \/ 60;/ );
  assert.equal( PACKET.nmPerPx, 60 );
  assert.match( cavitySrc, /i <= 16/, 'the 2D packet has 17 samples' );
  assert.equal( PACKET.samples, 17 );
  const range = /PUMP_RATE_RANGE = new Range\(\s*0,\s*([0-9]+)\s*\)/.exec( modelSrc );
  assert.ok( range ); assert.equal( PUMP_RATE_MAX, Number( range[ 1 ] ) );
  const rule = /beam\.opacity = p > 0 \? ([0-9.]+) \+ ([0-9.]+) \* p \/ \( p \+ ([0-9.]+) \) : 0/.exec( cavitySrc );
  assert.ok( rule, 'beam opacity rule not found in CavityNode.ts' );
  assert.deepEqual( [ BEAM_RULE.base, BEAM_RULE.span, BEAM_RULE.half ], rule.slice( 1 ).map( Number ) );
} );

test( 'mirrorTransmittance: lossless coating R + T = 1, and the threshold loss through the output mirror', () => {
  for ( const R of [ 50, 60, 90, 95, 99, 100 ] ) {
    const T = mirrorTransmittance( R );
    close( R / 100 + T, 1, 1e-12 );
    // round-trip loss in the model: −ln(R·T_int) = −ln R − ln T_int; the output-mirror part −ln R equals −ln(1 − T)
    const tInt = Number( /INTERNAL_TRANSMISSION = ([0-9.]+)/.exec( modelSrc )[ 1 ] );
    const L = Number( /CAVITY_LENGTH = ([0-9.]+)/.exec( modelSrc )[ 1 ] );
    const gth = -Math.log( R / 100 * tInt ) / ( 2 * L );
    close( 2 * L * gth + Math.log( tInt ), T >= 1 ? Infinity : -Math.log( 1 - T ), 1e-9 );
  }
  close( mirrorTransmittance( 95 ), 0.05, 1e-12 );
  assert.equal( mirrorTransmittance( 100 ), 0 );
  close( mirrorTransmittance( 50 ), 0.5, 1e-12 );
  // decreasing in R
  for ( let R = 50; R < 100; R += 0.5 ) { assert.ok( mirrorTransmittance( R + 0.5 ) < mirrorTransmittance( R ) ); }
} );

test( 'pumpFlux: proportional to the pump rate, zero when off, 1 at the model maximum', () => {
  assert.equal( pumpFlux( 0 ), 0 );
  close( pumpFlux( PUMP_RATE_MAX ), 1, 1e-12 );
  for ( const W of [ 300, 600, 1000, 2000, 3000 ] ) { close( pumpFlux( W ), W / 5000, 1e-12 ); }
  close( pumpFlux( 2000 ) / pumpFlux( 1000 ), 2, 1e-12 );
  // the model's free inversion depends on W only through W·τ: equal flux, equal pumping (τ fixed)
  const free = ( W, tauMs ) => { const wt = W * tauMs * 1e-3; return wt / ( 1 + wt ); };
  const byCase = cases.filter( c => c.params.upperLevelLifetime === 2 && c.params.mirrorReflectivity === 95 && c.expect.upperPopulation && c.params.pumpRate < 681 );
  for ( const c of byCase ) { close( free( pumpFlux( c.params.pumpRate ) * 5000, 2 ) * 100, c.expect.upperPopulation.value, 1e-6 ); }
} );

test( 'beamOpacity: zero without output, the 2D rule, increasing with the case output powers', () => {
  for ( const c of cases.filter( x => x.expect.outputPower && x.expect.outputPower.value === 0 ) ) { assert.equal( beamOpacity( c.expect.outputPower.value ), 0, c.name ); }
  const powers = cases.map( c => c.expect.outputPower && c.expect.outputPower.value ).filter( p => p > 0 ).sort( ( a, b ) => a - b );
  assert.ok( powers.length >= 5 );
  for ( let i = 1; i < powers.length; i++ ) { assert.ok( beamOpacity( powers[ i ] ) > beamOpacity( powers[ i - 1 ] ) ); }
  close( beamOpacity( 0.6 ), 0.25 + 0.75 / 2, 1e-12 );
  assert.ok( beamOpacity( 1e9 ) <= 1 && beamOpacity( 1e9 ) > 0.999 );
} );

test( 'packetPoints: drawn wavelength λ/60, twins crest on crest, phase π mirrors the packet', () => {
  const nm = 632.6, lam = nm / 60;
  // axial photon along +x: y offsets A sin(k x − φ); zero crossings every λ/2 along x
  const p = { x: 0.5, y: 0.5, direction: 0, phase: 0.3, axial: true };
  const pts = packetPoints( p, nm, 2001 );
  const cy = 74 + 0.5 * 340 / 4.6;
  const zeros = [];
  for ( let i = 1; i < pts.length; i++ ) {
    const a = pts[ i - 1 ][ 1 ] - cy, b = pts[ i ][ 1 ] - cy;
    if ( a === 0 || a * b < 0 ) { zeros.push( pts[ i - 1 ][ 0 ] + ( pts[ i ][ 0 ] - pts[ i - 1 ][ 0 ] ) * Math.abs( a ) / ( Math.abs( a ) + Math.abs( b ) ) ); }
  }
  assert.ok( zeros.length >= 3 );
  for ( let i = 1; i < zeros.length; i++ ) { close( zeros[ i ] - zeros[ i - 1 ], lam / 2, 1e-3 ); }
  // independent formula: y(x) = cy + A sin(2π x / λ − φ) with x the view position (direction 0, so y-offset = +A sin)
  for ( const [ x, y ] of pts.filter( ( _, i ) => i % 97 === 0 ) ) { close( y, cy + 4 * Math.sin( 2 * Math.PI * x / lam - 0.3 ), 1e-9 ); }
  // stimulated twin: same direction, phase and x, other row → same curve shifted by the row distance only
  const twin = { ...p, y: 0.125 };
  const tp = packetPoints( twin, nm );
  const pp = packetPoints( p, nm );
  const dy = ( 0.5 - 0.125 ) * 340 / 4.6;
  pp.forEach( ( q, i ) => { close( q[ 0 ], tp[ i ][ 0 ], 1e-9 ); close( q[ 1 ] - tp[ i ][ 1 ], dy, 1e-9 ); } );
  // a spontaneous photon with phase + π is the mirror image across its axis
  const s1 = packetPoints( { x: 0.3, y: 0.4, direction: 1.1, phase: 0.2, axial: false }, nm );
  const s2 = packetPoints( { x: 0.3, y: 0.4, direction: 1.1, phase: 0.2 + Math.PI, axial: false }, nm );
  const c0 = [ 40 + 0.3 * 340, 74 + 0.4 * 340 / 4.6 ];
  s1.forEach( ( q, i ) => { close( q[ 0 ] + s2[ i ][ 0 ], 2 * ( c0[ 0 ] + Math.cos( 1.1 ) * ( i / 16 - 0.5 ) * 22 ), 1e-9 ); } );
  // longer wavelength → longer drawn wavelength (proportional)
  const zerosFor = n => { const q = packetPoints( { x: 0.5, y: 0.5, direction: 0, phase: 0, axial: true }, n, 4001 ); let c = 0; for ( let i = 1; i < q.length; i++ ) { if ( ( q[ i - 1 ][ 1 ] - cy ) * ( q[ i ][ 1 ] - cy ) < 0 ) { c++; } } return c; };
  assert.ok( zerosFor( 400 ) > zerosFor( 750 ) );
} );
