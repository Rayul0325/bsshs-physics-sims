// V14 independent reference for scenes/capacitor-lab-basics/derive.mjs. derive.mjs reproduces what the 2D sim draws (how many
// charge symbols and field lines, where, and the bulb glow). This file does not re-run those formulas: it checks them against the
// physics they stand for, computed here from first principles for an ideal parallel-plate capacitor:
//   C = eps0 A / d,  Q = C V,  sigma = Q / A,  E = V / d = sigma / eps0 (Gauss),  flux through a plate = E A = Q / eps0,  I = V / R,
// and against table values read from the pinned PhET source (capacitor-lab-basics 1.6.38: CLBConstants.js, BulbNode.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLB, effectiveField, plateChargeCount, chargeGridSize, chargeGrid, fieldLineSpacing, fieldLineGrid, bulbHalo } from '../../../scenes/capacitor-lab-basics/derive.mjs';

const EPS0 = 8.854e-12;                       // F/m, the sim's value (CLBConstants.EPSILON_0)
const W_MIN = 0.01, W_MAX = 0.02;             // plate width range (m), square plates
const D_MIN = 0.002, D_MAX = 0.01;            // separation range (m)
const V_MAX = 1.5;                            // battery range +-1.5 V
const Q_MAX = EPS0 * W_MAX * W_MAX * V_MAX / D_MIN; // the largest charge the sim can hold (CLBModel.getMaxPlateCharge)
const charge = ( w, d, v ) => EPS0 * w * w / d * v;   // Q = C V with C = eps0 A / d

const CONFIGS = [];
for ( const w of [ W_MIN, 0.0125, Math.sqrt( 200e-6 ), 0.017, W_MAX ] ) {
  for ( const d of [ D_MIN, 0.004, 0.006, D_MAX ] ) {
    for ( const v of [ -1.5, -0.4, 0.05, 0.75, 1.5 ] ) { CONFIGS.push( { w, d, v } ); }
  }
}

test( 'effectiveField is the uniform field of an ideal capacitor: V / d equals sigma / eps0 (Gauss) for the charge Q = eps0 A V / d', () => {
  for ( const { w, d, v } of CONFIGS ) {
    const q = charge( w, d, v ), sigma = q / ( w * w );
    if ( Math.abs( q ) < 0.01e-12 ) { assert.equal( effectiveField( v, q, d ), 0, 'below MIN_PLATE_CHARGE the sim draws no field' ); continue; }
    const e = effectiveField( v, q, d );
    assert.ok( Math.abs( e - sigma / EPS0 ) <= 1e-9 * Math.abs( sigma / EPS0 ), `w ${w} d ${d} v ${v}: ${e} vs ${sigma / EPS0}` );
  }
  assert.equal( effectiveField( 1e-3, 1e-15, 0.006 ), 0, 'below MIN_PLATE_CHARGE (0.01 pC) the sim draws no field' );
  assert.equal( effectiveField( 0, 0, 0.006 ), 0 );
} );

test( 'plateChargeCount is proportional to |Q| (625 symbols at the largest charge, at least one while charged)', () => {
  assert.ok( Math.abs( Q_MAX - 2.6562e-12 ) / Q_MAX < 1e-4, 'Q_max = eps0 A_max V_max / d_min, the value the live model reports' );
  assert.equal( plateChargeCount( Q_MAX, Q_MAX ), 625 );
  assert.equal( plateChargeCount( 0, Q_MAX ), 0 );
  assert.equal( plateChargeCount( 1e-17, Q_MAX ), 1 );
  for ( const { w, d, v } of CONFIGS ) {
    const q = charge( w, d, v ), n = plateChargeCount( q, Q_MAX );
    assert.ok( Math.abs( n - 625 * Math.abs( q ) / Q_MAX ) <= 0.5 + 1e-9 || n === 1, `w ${w} d ${d} v ${v}: ${n} symbols for ${q} C` );
    // doubling the voltage doubles the charge, so the number of symbols doubles (to the nearest symbol)
    if ( Math.abs( 2 * v ) <= V_MAX ) { const n2 = plateChargeCount( charge( w, d, 2 * v ), Q_MAX ); assert.ok( Math.abs( n2 - 2 * n ) <= 1, `${n} -> ${n2}` ); }
  }
  // the sim's default capacitor (200 mm^2, 6 mm, 1.5 V) holds 0.443 pC: one sixth of Q_max, 104 symbols
  assert.equal( plateChargeCount( charge( Math.sqrt( 200e-6 ), 0.006, 1.5 ), Q_MAX ), 104 );
} );

test( 'chargeGrid lays the symbols evenly over the plate face: as many as plateChargeCount, all on the plate, one uniform density', () => {
  for ( const { w, d, v } of CONFIGS ) {
    const n = plateChargeCount( charge( w, d, v ), Q_MAX );
    const pts = chargeGrid( n, w );
    const { columns, rows } = chargeGridSize( n, w, w - 2 * CLB.chargeSymbolPx / CLB.mvtScale );
    assert.equal( pts.length, columns * rows );
    assert.ok( Math.abs( pts.length - n ) <= Math.max( columns, rows ), `${n} symbols asked, ${pts.length} drawn (${columns} x ${rows})` );
    for ( const p of pts ) { assert.ok( Math.abs( p.x ) <= w / 2 && Math.abs( p.z ) <= w / 2, `symbol at ${p.x}, ${p.z} off a ${w} m plate` ); }
    if ( columns > 1 ) { // even spacing: neighbours in a row are the same distance apart (uniform surface charge density sigma)
      const dx = pts[ 1 ].x - pts[ 0 ].x;
      for ( let i = 1; i < columns; i++ ) { assert.ok( Math.abs( pts[ i ].x - pts[ i - 1 ].x - dx ) < 1e-12 ); }
    }
  }
  // surface density of symbols follows sigma = Q / A: at the same voltage and separation, a plate with 2x the area holds 2x the
  // charge (C ~ A) and 2x the symbols, so the symbols per m^2 stay the same
  const nA = plateChargeCount( charge( W_MIN, 0.004, 1.5 ), Q_MAX ), nB = plateChargeCount( charge( W_MIN * Math.SQRT2, 0.004, 1.5 ), Q_MAX );
  assert.ok( Math.abs( nB / nA - 2 ) < 0.02, `${nA} -> ${nB}` );
  assert.deepEqual( chargeGrid( 0, W_MIN ), [] );
} );

test( 'fieldLineSpacing: line density 1/s^2 is proportional to |E| (field-line rule)', () => {
  const k = 1 / ( 0.0258 * 0.0258 );
  for ( const e of [ 10, 75, 250, 750, 3000 ] ) {
    const s = fieldLineSpacing( e );
    assert.ok( Math.abs( 1 / ( s * s ) - k * e ) / ( k * e ) < 1e-12 );
    assert.equal( fieldLineSpacing( -e ), s, 'the spacing does not depend on the direction' );
  }
  assert.equal( fieldLineSpacing( 0 ), 0 );
} );

test( 'fieldLineGrid: the number of lines through a plate tracks the flux E A = Q / eps0 (Gauss), so at a fixed charge it does not depend on the plate area', () => {
  // charge the default capacitor, then (battery disconnected: Q fixed) change the plate: E = Q / (eps0 A)
  const q = charge( Math.sqrt( 200e-6 ), 0.006, 1.5 );
  const counts = [];
  for ( const w of [ W_MIN, 0.012, 0.014, 0.016, 0.018, W_MAX ] ) {
    const e = q / ( EPS0 * w * w );
    const lines = fieldLineGrid( e, w );
    for ( const p of lines ) { assert.ok( Math.abs( p.x ) <= w / 2 + 1e-12 && Math.abs( p.z ) <= w / 2 + 1e-12 ); }
    const s = fieldLineSpacing( e ), flux = e * w * w;
    // a square grid of spacing s over the plate: about A / s^2 lines (the edge rows make up to one row and column of difference)
    assert.ok( Math.abs( lines.length - w * w / ( s * s ) ) <= 4 * ( w / s ) + 4, `w ${w}: ${lines.length} vs ${w * w / ( s * s )}` );
    assert.ok( Math.abs( flux - q / EPS0 ) / ( q / EPS0 ) < 1e-12 );
    counts.push( w * w / ( s * s ) );
  }
  for ( const c of counts ) { assert.ok( Math.abs( c - counts[ 0 ] ) / counts[ 0 ] < 1e-9, 'A / s^2 = A |E| / 0.0258^2 = Q / (eps0 0.0258^2): same for every plate' ); }
  // twice the charge: twice the lines (within the edge rows)
  const w = 0.016, e1 = q / ( EPS0 * w * w );
  const n1 = fieldLineGrid( e1, w ).length, n2 = fieldLineGrid( 2 * e1, w ).length;
  assert.ok( Math.abs( n2 / n1 - 2 ) < 0.35, `${n1} -> ${n2}` );
  assert.deepEqual( fieldLineGrid( 0, w ), [] );
  // symmetric about the plate centre (uniform field)
  const g = fieldLineGrid( 400, w );
  const sx = g.reduce( ( a, p ) => a + p.x, 0 ), sz = g.reduce( ( a, p ) => a + p.z, 0 );
  assert.ok( Math.abs( sx ) < 1e-12 && Math.abs( sz ) < 1e-12 );
} );

test( 'bulbHalo: Ohm current I = V / R through the 5e12 ohm bulb, glow scale = the sim table (0 -> 0, 5e-13 A -> 300, clamped)', () => {
  const R = 5e12;
  assert.equal( CLB.bulbResistance, R );
  for ( const v of [ 1.5, 0.75, 0.1, -0.4 ] ) { assert.ok( Math.abs( bulbHalo( v ).current - v / R ) < 1e-24 ); }
  const table = [ [ 0, 0 ], [ 1.25e-13, 75 ], [ 2.5e-13, 150 ], [ 3e-13, 180 ], [ 5e-13, 300 ], [ 1e-12, 300 ] ];
  for ( const [ i, s ] of table ) { assert.ok( Math.abs( bulbHalo( i * R ).scale - s ) < 1e-9, `I ${i}: ${bulbHalo( i * R ).scale} vs ${s}` ); }
  assert.ok( Math.abs( bulbHalo( 1.5 ).diameterPx - 2 * 5 * 180 ) < 1e-9, 'outer halo circle radius 5 px at scale 1' );
  // hidden below scale 0.1: |I| < 1.667e-16 A, |V| < 0.83 mV (the sim stops the discharge at 1 mV)
  assert.equal( bulbHalo( 8e-4 ).visible, false );
  assert.equal( bulbHalo( 1e-3 ).visible, true );
} );
