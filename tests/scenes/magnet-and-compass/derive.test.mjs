// Independent test of scenes/magnet-and-compass/derive.mjs against a table of PhET values: the bar magnet's strength slider
// (strengthPercentProperty 0..100 % of FELConstants.MAGNET_STRENGTH_RANGE 0..300 G) and the opacity PhET's
// FieldInsideBarMagnetNode shows at that strength (measured in the built sim: 75 % -> strength 225 G -> opacity 0.75).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insideNeedleShare, STRENGTH_RANGE } from '../../../scenes/magnet-and-compass/derive.mjs';

test( 'insideNeedleShare: equals the strength as a share of the slider range (table of PhET slider positions)', () => {
  // [ slider percent, strength G, expected 2D opacity ]
  const table = [ [ 0, 0, 0 ], [ 25, 75, 0.25 ], [ 50, 150, 0.5 ], [ 75, 225, 0.75 ], [ 100, 300, 1 ] ];
  for ( const [ pct, g, op ] of table ) {
    assert.ok( Math.abs( g - pct / 100 * 300 ) < 1e-9, 'table is self-consistent' );
    assert.ok( Math.abs( insideNeedleShare( g ) - op ) < 1e-12, `${g} G -> ${op}` );
  }
  assert.equal( STRENGTH_RANGE.max, 300 );
} );

test( 'insideNeedleShare: increasing in strength, clamped to [0, 1], safe on bad input', () => {
  let prev = -1;
  for ( let s = 0; s <= 300; s += 7.5 ) { const v = insideNeedleShare( s ); assert.ok( v > prev ); prev = v; }
  assert.equal( insideNeedleShare( -10 ), 0 );
  assert.equal( insideNeedleShare( 400 ), 1 );
  assert.equal( insideNeedleShare( NaN ), 0 );
  assert.equal( insideNeedleShare( 100, 0 ), 0 );
  assert.ok( Math.abs( insideNeedleShare( 100, 200 ) - 0.5 ) < 1e-12 );
} );
