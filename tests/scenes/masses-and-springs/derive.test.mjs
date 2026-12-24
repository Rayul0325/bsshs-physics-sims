// Independent checks for scenes/masses-and-springs/derive.mjs against PhET's own 2D spring (masses-and-springs 1.0,
// scenery-phet ParametricSpringNode at the pinned SHA): the loop count is OscillatingSpringNode's LinearFunction( 0.1, 0.5, 2, 12 )
// rounded symmetrically (values read from the built sim: 0.1 m -> 2, 0.25 m -> 6, 0.5 m -> 12 turns), and the coil, seen in the
// 「고정」 oblique view (depth z moves the picture down by z / 4), must land on PhET's parametric curve
//   X(i) = (left + r) + r cos(2 pi i / n + phase) + xScale (i / n) r,   Y(i) = a r cos(2 pi i / n + deltaPhase + phase)
// with left = -15, r = 6.5, a = 4, phase = pi, deltaPhase = 3 pi / 2, xScale = (-(lengthPx) + 30) / (loops r), drawn in a node
// rotated by pi / 2 whose origin is the spring's bottom end (screen x = -Y, screen y down = X).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coilLoops, coilPoint, PHET_SPRING } from '../../../scenes/masses-and-springs/derive.mjs';

test( 'coilLoops matches the turns PhET draws for a natural length', () => {
  const measured = [ [ 0.1, 2 ], [ 0.25, 6 ], [ 0.5, 12 ] ]; // read from the built sim (OscillatingSpringNode.loopsProperty)
  for ( const [ L, n ] of measured ) { assert.equal( coilLoops( L ), n, `L = ${L}` ); }
  // LinearFunction(0.1, 0.5, 2, 12) = 2 + 25 (L - 0.1); roundSymmetric(x.5) rounds away from zero
  assert.equal( coilLoops( 0.3 ), 7 );
  assert.equal( coilLoops( 0.12 + 1e-9 ), 3 ); // just above 2.5 turns -> 3
  assert.equal( coilLoops( 0.12 - 1e-9 ), 2 );
  assert.equal( coilLoops( 0.18 ), 4 ); // 4.0
  for ( let L = 0.1; L <= 0.5 + 1e-9; L += 0.01 ) { const n = coilLoops( L ); assert.ok( n >= 2 && n <= 12 && Number.isInteger( n ) ); }
} );

test( 'the 3D coil seen obliquely is PhET\'s 2D spring curve', () => {
  const r = 6.5, a = 4, left = -15, phase = Math.PI, deltaPhase = 3 * Math.PI / 2, n = 40;
  for ( const [ loops, lengthPx ] of [ [ 12, 198.5 ], [ 2, 39.7 ], [ 7, 310 ], [ 12, 67.8 ] ] ) {
    const xScale = ( -lengthPx + 30 ) / ( loops * r );
    for ( let i = 0; i <= loops * n; i++ ) {
      const ang = 2 * Math.PI * i / n;
      const X = ( left + r ) + r * Math.cos( ang + phase ) + xScale * ( i / n ) * r;
      const Y = a * r * Math.cos( ang + deltaPhase + phase );
      const screen = { x: -Y, yDown: X }; // node rotated by +pi/2, origin at the bottom end
      const p = coilPoint( i, loops, lengthPx );
      const proj = { x: p.x, yDown: -p.y + p.z / PHET_SPRING.aspectRatio };
      assert.ok( Math.abs( proj.x - screen.x ) < 1e-9, `x at i=${i} (${loops} turns, ${lengthPx} px): ${proj.x} vs ${screen.x}` );
      assert.ok( Math.abs( proj.yDown - screen.yDown ) < 1e-9, `y at i=${i} (${loops} turns, ${lengthPx} px): ${proj.yDown} vs ${screen.yDown}` );
    }
  }
} );

test( 'the coil is round with radius 26 px, starts and ends at the back, and its pictured ends sit 15 px from the spring ends', () => {
  for ( const [ loops, len ] of [ [ 12, 198.5 ], [ 4, 120 ] ] ) {
    const N = loops * 40;
    for ( let i = 0; i <= N; i += 7 ) { const p = coilPoint( i, loops, len ); assert.ok( Math.abs( Math.hypot( p.x, p.z ) - 26 ) < 1e-9 ); }
    const a = coilPoint( 0, loops, len ), b = coilPoint( N, loops, len );
    assert.ok( Math.abs( a.z + 26 ) < 1e-9 && Math.abs( b.z + 26 ) < 1e-9, 'both ends at the back' );
    assert.ok( Math.abs( ( a.y - a.z / 4 ) - 15 ) < 1e-9, 'bottom end pictured 15 px above the bottom' );
    assert.ok( Math.abs( ( b.y - b.z / 4 ) - ( len - 15 ) ) < 1e-9, 'top end pictured 15 px below the top' );
  }
} );
