// V14 independent reference for scenes/forces-and-motion-basics/derive.mjs. rollAngle is checked against two facts of
// rolling without slipping that do not use its formula: (1) the material point at the contact has zero velocity (finite
// differences of the rim point's path), (2) a rim point traces a cycloid whose arch is 8 r long per turn (classical
// result, path length integrated numerically here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollAngle, surfaceTilt } from '../../../scenes/forces-and-motion-basics/derive.mjs';

/** Position of a rim point (it touched the ground at d = 0) after the centre rolled distance d. */
const rim = ( d, r ) => { const t = rollAngle( d, r ); return { x: d - r * Math.sin( t ), y: r - r * Math.cos( t ) }; };

test( 'rollAngle: the contact point is momentarily at rest (no slip)', () => {
  for ( const r of [ 17, 7.5, 0.4 ] ) {
    for ( const turns of [ 0, 1, 2, 5 ] ) {
      const d = 2 * Math.PI * r * turns, h = 1e-6 * r; // the marked point is back at the bottom after each full turn
      const a = rim( d - h, r ), b = rim( d + h, r );
      const v = Math.hypot( b.x - a.x, b.y - a.y ) / ( 2 * h );
      assert.ok( v < 1e-5, `r ${r}, ${turns} turns: contact speed ${v}` );
    }
  }
} );

test( 'rollAngle: one arch of the cycloid is 8 r long', () => {
  for ( const r of [ 17, 1, 3.2 ] ) {
    const n = 200000, D = 2 * Math.PI * r;
    let len = 0, p = rim( 0, r );
    for ( let i = 1; i <= n; i++ ) { const q = rim( D * i / n, r ); len += Math.hypot( q.x - p.x, q.y - p.y ); p = q; }
    assert.ok( Math.abs( len - 8 * r ) / ( 8 * r ) < 1e-6, `r ${r}: arch ${len} vs ${8 * r}` );
  }
} );

test( 'rollAngle: moving left turns the other way, a bad radius throws', () => {
  assert.equal( rollAngle( -34, 17 ), -2 );
  assert.throws( () => rollAngle( 1, 0 ) );
} );

test( 'surfaceTilt: level water is 0, a higher left side tilts down to the right', () => {
  assert.equal( surfaceTilt( { x: 0, y: 40 }, { x: 100, y: 40 } ).angle, 0 );
  const t = surfaceTilt( { x: 0, y: 30 }, { x: 100, y: 50 } );
  assert.ok( Math.abs( t.angle - Math.atan( 0.2 ) ) < 1e-12 );
  assert.equal( t.midY, 40 );
} );
