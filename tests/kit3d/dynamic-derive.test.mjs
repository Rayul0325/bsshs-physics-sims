// Independent test of the charges-and-fields FIXTURE's derive.mjs (V14 runs it for the fixture page): the Coulomb field of
// fieldAt must equal minus the numerical gradient of the point-charge potential V = k q / r (central differences).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldAt, K_E } from './fixtures/scenes/charges-and-fields/derive.mjs';

const potential = ( charges, x, y ) => charges.reduce( ( s, c ) => s + ( c.isActiveProperty === false ? 0 : K_E * c.charge / Math.hypot( x - c.positionProperty.x, y - c.positionProperty.y ) ), 0 );

test( 'fixture fieldAt equals -grad V of the point charges (central differences), inactive charges count for nothing', () => {
  const charges = [
    { positionProperty: { x: -1, y: 0.5 }, charge: 1, isActiveProperty: true },
    { positionProperty: { x: 1.2, y: -0.3 }, charge: -1, isActiveProperty: true },
    { positionProperty: { x: 0.3, y: 2 }, charge: 1, isActiveProperty: false }
  ];
  const h = 1e-5;
  for ( const [ x, y ] of [ [ 0, 1 ], [ 0.4, -0.8 ], [ -2, 1.5 ], [ 2.5, 0.2 ] ] ) {
    const e = fieldAt( charges, x, y );
    const gx = -( potential( charges, x + h, y ) - potential( charges, x - h, y ) ) / ( 2 * h );
    const gy = -( potential( charges, x, y + h ) - potential( charges, x, y - h ) ) / ( 2 * h );
    assert.ok( Math.abs( e.x - gx ) < 1e-5 * Math.max( 1, Math.abs( gx ) ) && Math.abs( e.y - gy ) < 1e-5 * Math.max( 1, Math.abs( gy ) ), `at ${x},${y}: ${JSON.stringify( e )} vs ${gx},${gy}` );
  }
  assert.deepEqual( fieldAt( [], 0, 0 ), { x: 0, y: 0 } );
  assert.deepEqual( fieldAt( null, 0, 0 ), { x: 0, y: 0 } );
} );
