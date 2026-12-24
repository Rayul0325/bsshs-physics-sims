// V14 independent reference for scenes/plinko-probability/derive.mjs (pegFacetAngle). The reference here does not reuse the
// formula: it builds the peg's flat face as two corner points of PhET's peg shape (an arc of 270 degrees closed by a chord,
// js/common/view/PegsNode.js 1.1.35: arc(0, 0, R, -0.75 pi, -0.25 pi, anticlockwise)), turns them with the canvas rotation
// (clockwise on screen, y down) and checks the geometry: the face is level at p = 1/2, it slopes down toward the side a
// ball is more likely to take, and its slope equals tan of a tilt that grows by 45 degrees per half of the probability range
// (PhET: pegAngle = -pi/4 + p pi/2). Table values at p = 0, 1/4, 1/2, 3/4, 1 are written out as numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pegFacetAngle, MAX_FACET_TILT } from '../../../scenes/plinko-probability/derive.mjs';

const R = 1;
// chord end points of the unrotated peg (canvas coordinates, y down): angles -0.75 pi and -0.25 pi
const LEFT = { x: R * Math.cos( -0.75 * Math.PI ), y: R * Math.sin( -0.75 * Math.PI ) };
const RIGHT = { x: R * Math.cos( -0.25 * Math.PI ), y: R * Math.sin( -0.25 * Math.PI ) };
/** canvas rotate(a): x' = x cos a - y sin a, y' = x sin a + y cos a (clockwise on screen for a > 0, since y points down) */
const rot = ( p, a ) => ( { x: p.x * Math.cos( a ) - p.y * Math.sin( a ), y: p.x * Math.sin( a ) + p.y * Math.cos( a ) } );
/** height drop (screen down = +y) from the left end of the face to the right end, per unit run */
const slopeDown = a => { const l = rot( LEFT, a ), r = rot( RIGHT, a ); return ( r.y - l.y ) / ( r.x - l.x ); };

test( 'pegFacetAngle: table values (degrees) at p = 0, 1/4, 1/2, 3/4, 1', () => {
  const table = [ [ 0, -45 ], [ 0.25, -22.5 ], [ 0.5, 0 ], [ 0.75, 22.5 ], [ 1, 45 ] ];
  for ( const [ p, deg ] of table ) { assert.ok( Math.abs( pegFacetAngle( p ) * 180 / Math.PI - deg ) < 1e-9, `p = ${p}` ); }
  assert.equal( MAX_FACET_TILT, Math.PI / 4 );
} );

test( 'pegFacetAngle: the flat face is level at p = 1/2 and slopes down toward the more likely side', () => {
  assert.ok( Math.abs( slopeDown( pegFacetAngle( 0.5 ) ) ) < 1e-12, 'level face at p = 1/2' );
  for ( let p = 0; p <= 1.0001; p += 0.05 ) {
    const s = slopeDown( pegFacetAngle( p ) );
    if ( p > 0.5 + 1e-9 ) { assert.ok( s > 0, `p = ${p}: face goes down to the right (ball more likely right), slope ${s}` ); }
    if ( p < 0.5 - 1e-9 ) { assert.ok( s < 0, `p = ${p}: face goes down to the left, slope ${s}` ); }
  }
} );

test( 'pegFacetAngle: slope of the turned face is tan(45 deg x (2p - 1)), never steeper than 45 degrees; out-of-range p is clamped', () => {
  for ( let p = 0; p <= 1.0001; p += 0.1 ) {
    const s = slopeDown( pegFacetAngle( p ) );
    assert.ok( Math.abs( s - Math.tan( Math.PI / 4 * ( 2 * p - 1 ) ) ) < 1e-9, `p = ${p}` );
    assert.ok( Math.abs( s ) <= 1 + 1e-12 );
  }
  assert.equal( pegFacetAngle( -0.3 ), pegFacetAngle( 0 ) );
  assert.equal( pegFacetAngle( 1.7 ), pegFacetAngle( 1 ) );
  assert.equal( pegFacetAngle( NaN ), 0 );
} );
