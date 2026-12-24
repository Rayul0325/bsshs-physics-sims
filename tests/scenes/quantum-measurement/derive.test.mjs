// Independent references for scenes/quantum-measurement/derive.mjs.
//  - blochVector: the Bloch vector of the pure spinor (cos(t/2), e^(ip) sin(t/2)) from the Pauli expectation values
//    <sigma_k> = psi^dagger sigma_k psi, computed with complex arithmetic (no trig of the vector components).
//  - blochToView: PhET's own 2D projection of the Bloch sphere (BlochSphereNode.pointOnTheSphere, pinned release source:
//    x = R sin(p + a) sin(t), y = R (-cos t + cos(p + a) sin(b) sin t), a = 20 deg, b = 10 deg) and the properties of a
//    rotation (orthonormal rows, determinant +1). PhET draws the +Z axis with full length (no cos b), so the vertical
//    component may differ by cos(t) (1 - cos b), at most 1.52 percent of the radius.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blochVector, blochToView, VIEW } from '../../../scenes/quantum-measurement/derive.mjs';

const cmul = ( a, b ) => ( { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re } );
const conj = a => ( { re: a.re, im: -a.im } );
/** <psi| sigma |psi> for the 2x2 matrix `m` (rows of complex numbers) and spinor [a, b]. */
function expectation( m, psi ) {
  let re = 0, im = 0;
  for ( let i = 0; i < 2; i++ ) {
    for ( let j = 0; j < 2; j++ ) { const t = cmul( conj( psi[ i ] ), cmul( m[ i ][ j ], psi[ j ] ) ); re += t.re; im += t.im; }
  }
  assert.ok( Math.abs( im ) < 1e-12, 'a Hermitian operator has a real expectation value' );
  return re;
}
const C = ( re, im = 0 ) => ( { re, im } );
const SX = [ [ C( 0 ), C( 1 ) ], [ C( 1 ), C( 0 ) ] ], SY = [ [ C( 0 ), C( 0, -1 ) ], [ C( 0, 1 ), C( 0 ) ] ], SZ = [ [ C( 1 ), C( 0 ) ], [ C( 0 ), C( -1 ) ] ];

test( 'blochVector equals the Pauli expectation values of the spinor (cos(t/2), e^(ip) sin(t/2))', () => {
  for ( let i = 0; i <= 12; i++ ) {
    for ( let j = 0; j < 16; j++ ) {
      const t = Math.PI * i / 12, p = 2 * Math.PI * j / 16;
      const psi = [ C( Math.cos( t / 2 ) ), C( Math.cos( p ) * Math.sin( t / 2 ), Math.sin( p ) * Math.sin( t / 2 ) ) ];
      const v = blochVector( t, p );
      assert.ok( Math.abs( v.x - expectation( SX, psi ) ) < 1e-12 && Math.abs( v.y - expectation( SY, psi ) ) < 1e-12 && Math.abs( v.z - expectation( SZ, psi ) ) < 1e-12, `t=${t} p=${p}` );
    }
  }
} );

test( 'blochVector: the six coordinate directions (+Z up state, +X and +Y equator states)', () => {
  const near = ( a, b ) => assert.ok( Math.abs( a.x - b[ 0 ] ) + Math.abs( a.y - b[ 1 ] ) + Math.abs( a.z - b[ 2 ] ) < 1e-12 );
  near( blochVector( 0, 0 ), [ 0, 0, 1 ] ); near( blochVector( Math.PI, 0 ), [ 0, 0, -1 ] );
  near( blochVector( Math.PI / 2, 0 ), [ 1, 0, 0 ] ); near( blochVector( Math.PI / 2, Math.PI / 2 ), [ 0, 1, 0 ] );
  near( blochVector( Math.PI / 2, Math.PI ), [ -1, 0, 0 ] ); near( blochVector( Math.PI / 2, 3 * Math.PI / 2 ), [ 0, -1, 0 ] );
} );

test( 'blochToView agrees with PhET\'s own projection of the Bloch sphere', () => {
  const a = 20 * Math.PI / 180, b = 10 * Math.PI / 180;
  assert.ok( Math.abs( VIEW.yaw - a ) < 1e-15 && Math.abs( VIEW.pitch - b ) < 1e-15 );
  for ( let i = 0; i <= 12; i++ ) {
    for ( let j = 0; j < 24; j++ ) {
      const t = Math.PI * i / 12, p = 2 * Math.PI * j / 24;
      const phetRight = Math.sin( p + a ) * Math.sin( t );
      const phetUp = -( -Math.cos( t ) + Math.cos( p + a ) * Math.sin( b ) * Math.sin( t ) );
      const v = blochToView( blochVector( t, p ) );
      assert.ok( Math.abs( v.right - phetRight ) < 1e-12, `right t=${t} p=${p}` );
      assert.ok( Math.abs( v.up - phetUp ) <= Math.abs( Math.cos( t ) ) * ( 1 - Math.cos( b ) ) + 1e-12, `up t=${t} p=${p}: ${v.up} vs ${phetUp}` );
    }
  }
} );

test( 'blochToView is a rotation: orthonormal axes, determinant +1, lengths kept', () => {
  const e = [ { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 } ].map( blochToView );
  const dot = ( p, q ) => p.right * q.right + p.up * q.up + p.toward * q.toward;
  for ( let i = 0; i < 3; i++ ) { for ( let j = 0; j < 3; j++ ) { assert.ok( Math.abs( dot( e[ i ], e[ j ] ) - ( i === j ? 1 : 0 ) ) < 1e-12 ); } }
  const [ x, y, z ] = e; // columns: determinant of the 3x3 matrix with these columns
  const det = x.right * ( y.up * z.toward - y.toward * z.up ) - y.right * ( x.up * z.toward - x.toward * z.up ) + z.right * ( x.up * y.toward - x.toward * y.up );
  assert.ok( Math.abs( det - 1 ) < 1e-12, `det ${det}` );
  // the +Y axis points right, +X toward the viewer and slightly right, +Z up (PhET's picture)
  assert.ok( y.right > 0.9 && x.toward > 0.9 && x.right > 0 && z.up > 0.9 );
} );

// ---- coinBlend: the cross-fade weights of a quantum coin are its Born probabilities. Reference: the state sqrt(p)|up> + sqrt(1-p)|down>
// (amplitudes), probabilities = squared moduli; a measurement of such a state has these probabilities (Born rule), and they sum to 1.
import { coinBlend } from '../../../scenes/quantum-measurement/derive.mjs';
test( 'coinBlend weights equal the squared amplitudes of sqrt(p)|up> + sqrt(1-p)|down> and sum to 1', () => {
  for ( let i = 0; i <= 20; i++ ) {
    const p = i / 20, alpha = Math.sqrt( p ), beta = Math.sqrt( 1 - p ), w = coinBlend( p );
    assert.ok( Math.abs( w.up - alpha * alpha ) < 1e-12 && Math.abs( w.down - beta * beta ) < 1e-12, `p=${p}` );
    assert.ok( Math.abs( w.up + w.down - 1 ) < 1e-12 );
  }
  assert.deepEqual( coinBlend( 1 ), { up: 1, down: 0 } ); assert.deepEqual( coinBlend( 0 ), { up: 0, down: 1 } );
  assert.deepEqual( coinBlend( 1.2 ), { up: 1, down: 0 }, 'a probability above 1 is clamped' );
} );
