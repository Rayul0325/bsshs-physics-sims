// Independent checks of scenes/molecules-and-light/derive.mjs: photon energies against hc/λ computed here from the
// CODATA 2022 constants (h, c, e exact) and against published values, the drawing order of photonEnergyEV/packetLook,
// and the methane depth construction (3D distance equals the given bond, 2D offset unchanged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photonEnergyEV, packetLook, methaneDepth } from '../../../scenes/molecules-and-light/derive.mjs';

// CODATA 2022: hc = 1239.84198... eV nm (h, c, e are exact in the 2019 SI)
const HC_EV_NM = 1239.841984;
const SIM_WAVELENGTHS = { micro: 0.2, ir: 850e-9, visible: 580e-9, uv: 100e-9 }; // WavelengthConstants of the sim

test( 'photonEnergyEV equals hc/λ (CODATA 2022, 1239.84198 eV nm)', () => {
  for ( const nm of [ 100, 380, 580, 656.3, 850, 10000 ] ) {
    const e = photonEnergyEV( nm * 1e-9 );
    assert.ok( Math.abs( e - HC_EV_NM / nm ) / ( HC_EV_NM / nm ) < 1e-8, `${nm} nm -> ${e} eV` );
  }
  // published reference points: H-alpha 656.3 nm = 1.889 eV, 1 µm = 1.2398 eV
  assert.ok( Math.abs( photonEnergyEV( 656.3e-9 ) - 1.889 ) < 0.001 );
  assert.ok( Math.abs( photonEnergyEV( 1e-6 ) - 1.2398 ) < 1e-4 );
  // the sim's four bands
  assert.ok( Math.abs( photonEnergyEV( SIM_WAVELENGTHS.micro ) - 6.199e-6 ) < 1e-9 );
  assert.ok( Math.abs( photonEnergyEV( SIM_WAVELENGTHS.uv ) - 12.398 ) < 1e-3 );
  assert.ok( Number.isNaN( photonEnergyEV( 0 ) ) && Number.isNaN( photonEnergyEV( -1 ) ) && Number.isNaN( photonEnergyEV( undefined ) ) );
} );

test( 'packetLook: more energy -> shorter drawn wavelength, bounded; colours in the right order', () => {
  const order = [ SIM_WAVELENGTHS.micro, SIM_WAVELENGTHS.ir, SIM_WAVELENGTHS.visible, SIM_WAVELENGTHS.uv ].map( packetLook );
  for ( let i = 1; i < order.length; i++ ) {
    assert.ok( order[ i ].energyEV > order[ i - 1 ].energyEV );
    assert.ok( order[ i ].drawnWavelength < order[ i - 1 ].drawnWavelength );
  }
  for ( const p of order ) { assert.ok( p.drawnWavelength >= 3.5 && p.drawnWavelength <= 16 && p.length > 2 * p.drawnWavelength * 0.7 ); }
  assert.equal( order[ 0 ].rgb, null ); // microwave: no spectrum colour
  const [ , ir, vis, uv ] = order;
  assert.ok( ir.rgb[ 0 ] > 0.5 && ir.rgb[ 1 ] === 0 && ir.rgb[ 2 ] === 0, 'infrared drawn at the red end' );
  assert.ok( vis.rgb[ 0 ] === 1 && vis.rgb[ 1 ] > 0.9 && vis.rgb[ 2 ] === 0, '580 nm is yellow' );
  assert.ok( uv.rgb[ 2 ] > 0.5 && uv.rgb[ 0 ] > 0 && uv.rgb[ 1 ] === 0, 'ultraviolet drawn at the violet end' );
  // a few spectrum colours: 450 nm blue, 530 nm green, 620 nm orange-red
  assert.deepEqual( packetLook( 450e-9 ).rgb.map( v => Math.round( v * 100 ) / 100 ), [ 0, 0.2, 1 ] );
  assert.ok( packetLook( 530e-9 ).rgb[ 1 ] === 1 && packetLook( 530e-9 ).rgb[ 2 ] === 0 );
  assert.ok( packetLook( 620e-9 ).rgb[ 0 ] === 1 && packetLook( 620e-9 ).rgb[ 1 ] < 0.5 );
} );

test( 'methaneDepth: every hydrogen ends up at the bond distance in 3D, in front when marked, 2D offset kept', () => {
  // the model's methane at rest (CH4.js: 155 pm, bond angle 0.9 pi, perspective offset 30 pm)
  const L = 155, a = Math.PI * 0.9, h = L * Math.cos( a ), v = L * Math.sin( a ), P = 30;
  const offs = [ { x: 0, y: L, top: true }, { x: h, y: -v }, { x: -h, y: -v + P }, { x: P, y: -L + P, top: true } ];
  const z = methaneDepth( offs, L );
  offs.forEach( ( o, i ) => {
    assert.ok( Math.abs( Math.hypot( o.x, o.y, z[ i ] ) - L ) < 1e-9, `H${i + 1} 3D distance` );
    assert.ok( o.top ? z[ i ] >= 0 : z[ i ] <= 0, `H${i + 1} side` );
  } );
  assert.ok( z[ 3 ] > 80 && z[ 2 ] < -40 );
  // an offset longer than the bond (stretched by the vibration) stays in the plane instead of becoming NaN
  assert.deepEqual( methaneDepth( [ { x: 200, y: 0, top: true } ], L ), [ 0 ] );
} );
