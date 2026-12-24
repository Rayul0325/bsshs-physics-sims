// V14 independent reference for scenes/charges-and-fields/derive.mjs. The field and potential are checked against
// (1) Coulomb's law written out here for one charge, (2) a reading of the live sim (an E-field sensor value recorded with
// tools in ~/.cache/bsshs-physics-sims/scene-work/charges-and-fields/probe1.json, the sim's own ChargesAndFieldsModel.getElectricField),
// (3) E = -grad V by central differences (ties fieldAt and potentialAt to each other without sharing a formula), and
// (4) a zero circulation of E around closed loops in the plane (Simpson quadrature): the drawn field is conservative.
// The grid and arrow constants are table values read from the pinned charges-and-fields source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldAt, potentialAt, K_CONSTANT, FIELD_GRID_POINTS, FIELD_GRID, FIELD_ARROW, SENSOR_ARROW, MVT, POTENTIAL_MAP } from '../../../scenes/charges-and-fields/derive.mjs';

const q = ( x, y, charge, active = true ) => ( { positionProperty: { x, y }, charge, isActiveProperty: active } );
const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})` );

test( 'fieldAt of one charge is Coulomb: k q / r^2 along r_hat, sign by charge', () => {
  for ( const [ cx, cy, charge ] of [ [ 0, 0, 1 ], [ -1.2, 0.7, -1 ], [ 2, -1, 1 ] ] ) {
    for ( const [ x, y ] of [ [ 0.3, 0.4 ], [ -2, 1.5 ], [ 3, -2 ], [ 0.05, 0 ] ] ) {
      const dx = x - cx, dy = y - cy, r = Math.hypot( dx, dy );
      const e = fieldAt( [ q( cx, cy, charge ) ], x, y );
      close( Math.hypot( e.x, e.y ), 9 * 1 / ( r * r ), 1e-9 * 9 / ( r * r ), 'magnitude' );
      close( ( e.x * dx + e.y * dy ) / ( Math.hypot( e.x, e.y ) * r ), charge, 1e-12, 'radial, outward for +, inward for -' );
    }
  }
} );

test( 'the sim rounds k: 9 V m / nC against 1 / (4 pi eps0) = 8.98755 V m / nC (0.14 % high, a 참고 note, not an error of the scene)', () => {
  const eps0 = 8.8541878128e-12; // F/m (CODATA 2018)
  const kExact = 1 / ( 4 * Math.PI * eps0 ) * 1e-9; // V m per nC
  close( kExact, 8.98755, 1e-5, 'exact k' );
  assert.equal( K_CONSTANT, 9 );
  assert.ok( K_CONSTANT / kExact - 1 < 0.0014, 'within 0.14 %' );
} );

test( 'fieldAt reproduces the live sim reading: +1 nC at (-1, 0.5), -1 nC at (1.2, -0.3), sensor at (0, 1)', () => {
  // recorded from ElectricFieldSensor.electricFieldProperty of the running sim (probe1.json, 2026-11-07)
  const e = fieldAt( [ q( -1, 0.5, 1 ), q( 1.2, -0.3, -1 ) ], 0, 1 );
  close( e.x, 8.390201949192235, 1e-9, 'Ex' );
  close( e.y, 1.1070845324407859, 1e-9, 'Ey' );
} );

test( 'superposition, and inactive charges (still in the bin, dragged for the first time) do not count', () => {
  const a = q( -1, 0, 1 ), b = q( 1.5, 0.5, -1 );
  const s = fieldAt( [ a, b ], 0.2, 0.9 ), ea = fieldAt( [ a ], 0.2, 0.9 ), eb = fieldAt( [ b ], 0.2, 0.9 );
  close( s.x, ea.x + eb.x, 1e-12, 'x' ); close( s.y, ea.y + eb.y, 1e-12, 'y' );
  assert.deepEqual( fieldAt( [ q( 0, 0, 1, false ) ], 1, 1 ), { x: 0, y: 0 } );
  assert.equal( potentialAt( [ q( 0, 0, 1, false ) ], 1, 1 ), 0 );
} );

test( 'potentialAt: k q / r for one charge, zero on the bisector of a dipole', () => {
  close( potentialAt( [ q( 0, 0, 1 ) ], 0.3, 0.4 ), 9 / 0.5, 1e-12, 'V = 9 / 0.5' );
  close( potentialAt( [ q( -1, 0, 1 ), q( 1, 0, -1 ) ], 0, 2.7 ), 0, 1e-12, 'dipole bisector' );
} );

test( 'E = -grad V (central differences) at points around a three-charge set', () => {
  const set = [ q( -1, 0.2, 1 ), q( 1.1, -0.4, -1 ), q( 0.3, 1.4, 1 ) ];
  const h = 1e-5;
  for ( const [ x, y ] of [ [ 0, 0 ], [ -2, 1 ], [ 2.5, 2 ], [ 0.4, -1.3 ] ] ) {
    const gx = -( potentialAt( set, x + h, y ) - potentialAt( set, x - h, y ) ) / ( 2 * h );
    const gy = -( potentialAt( set, x, y + h ) - potentialAt( set, x, y - h ) ) / ( 2 * h );
    const e = fieldAt( set, x, y );
    close( e.x, gx, 1e-5 * ( 1 + Math.abs( gx ) ), `Ex at ${x},${y}` );
    close( e.y, gy, 1e-5 * ( 1 + Math.abs( gy ) ), `Ey at ${x},${y}` );
  }
} );

test( 'the field is conservative: circulation around closed loops in the plane is zero (Simpson, 2000 panels)', () => {
  const set = [ q( -0.5, 0.2, 1 ), q( 0.8, -0.1, -1 ) ];
  for ( const [ cx, cy, R ] of [ [ 0, 0, 2 ], [ -0.5, 0.2, 0.4 ], [ 1, 1, 0.5 ] ] ) { // one loop around both, one around one charge, one around none
    const n = 2000;
    let sum = 0, scale = 0;
    for ( let i = 0; i <= n; i++ ) {
      const t = 2 * Math.PI * i / n, w = i === 0 || i === n ? 1 : ( i % 2 ? 4 : 2 );
      const x = cx + R * Math.cos( t ), y = cy + R * Math.sin( t ), e = fieldAt( set, x, y );
      sum += w * ( e.x * -R * Math.sin( t ) + e.y * R * Math.cos( t ) );
      scale += w * Math.hypot( e.x, e.y ) * R;
    }
    assert.ok( Math.abs( sum ) <= 1e-8 * scale, `circulation ${sum} around (${cx},${cy}) r ${R}` );
  }
} );

test( 'arrow grid: 24 x 20 cell centres of the enlarged bounds, as ElectricFieldCanvasNode makes them', () => {
  assert.equal( FIELD_GRID_POINTS.length, 24 * 20 );
  assert.deepEqual( { ...FIELD_GRID_POINTS[ 0 ] }, { x: -5.75, y: -2.25 } );
  assert.deepEqual( { ...FIELD_GRID_POINTS[ 23 ] }, { x: 5.75, y: -2.25 } );
  assert.deepEqual( { ...FIELD_GRID_POINTS[ 479 ] }, { x: 5.75, y: 7.25 } );
  assert.equal( FIELD_GRID.spacing, 0.5 );
  // the layout mapping of the sim's view (model origin at the layout centre 512, 309; 1024 px for the 8 m wide model)
  assert.equal( MVT.scale, 1024 / 8 ); assert.equal( MVT.x0, 1024 / 2 ); assert.equal( MVT.y0, 618 / 2 );
} );

test( 'source table values: arrow shape, sensor arrow scale, colour-map saturation', () => {
  assert.deepEqual( { ...FIELD_ARROW }, { length: 40, tailRatio: 0.4, headHeight: 10, headWidth: 16, tailWidth: 8, pivotRadius: 2, saturation: 5, minVisible: 1e-9 } );
  assert.deepEqual( { ...SENSOR_ARROW }, { pxPerUnit: 15, headHeight: 10, headWidth: 10, tailWidth: 5, maxMagnitude: 1e6 } );
  assert.equal( POTENTIAL_MAP.saturation, 40 );
} );
