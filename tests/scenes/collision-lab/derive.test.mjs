// Independent check of scenes/collision-lab/derive.mjs ballRadius: the radius must be that of a uniform sphere of density
// 35 kg/m^3 (m = rho * 4/3 * pi * r^3, solved here the other way round), and 0.15 m in the constant-size mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ballRadius } from '../../../scenes/collision-lab/derive.mjs';

const RHO = 35; // kg/m^3, collision-lab CollisionLabConstants.BALL_DEFAULT_DENSITY
const sphereMass = r => RHO * 4 / 3 * Math.PI * r ** 3;

test( 'ballRadius gives a sphere of density 35 kg/m^3 for every mass the sim allows', () => {
  for ( const m of [ 0.1, 0.2, 0.5, 1, 1.5, 2, 2.5, 3 ] ) {
    const r = ballRadius( m );
    assert.ok( Math.abs( sphereMass( r ) - m ) < 1e-12, `m = ${m}: sphere of r = ${r} weighs ${sphereMass( r )}` );
  }
} );

test( 'ballRadius matches hand-computed radii (r = (3m / 4 pi rho)^(1/3))', () => {
  // m = 0.5 kg: 3 * 0.5 / (4 * pi * 35) = 0.0034104...; cube root 0.150524 m. m = 3 kg: 9 / 439.82 = 0.0204627...; cube root 0.273519 m
  assert.ok( Math.abs( ballRadius( 0.5 ) - 0.150524 ) < 1e-6 );
  assert.ok( Math.abs( ballRadius( 3 ) - 0.273519 ) < 1e-6 );
  // eight times the mass doubles the radius
  assert.ok( Math.abs( ballRadius( 2.4 ) / ballRadius( 0.3 ) - 2 ) < 1e-12 );
} );

test( 'ballRadius is 0.15 m for every mass with constant size, and grows with mass otherwise', () => {
  for ( const m of [ 0.1, 1, 3 ] ) { assert.equal( ballRadius( m, true ), 0.15 ); }
  let last = 0;
  for ( let m = 0.1; m <= 3; m += 0.1 ) { const r = ballRadius( m ); assert.ok( r > last ); last = r; }
} );
