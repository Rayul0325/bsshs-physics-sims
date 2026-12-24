// Independent checks of scenes/hookes-law/derive.mjs against PhET's own 2D spring formulas (scenery-phet ParametricSpringNode
// computeCoilX / computeCoilY and the front/back split, hookes-law HookesLawSpringNode xScale and lineWidth), re-typed here from
// those sources, and against the geometry of a helix (turn spacing, so a drawn wire never passes through the next turn).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helixCoil, wireDiameter, PHET_SPRING } from '../../../scenes/hookes-law/derive.mjs';

// ---- PhET 2D reference (re-typed from scenery-phet/js/ParametricSpringNode.ts and hookes-law/js/common/view/HookesLawSpringNode.ts)
const P = { radius: 10, aspectRatio: 4, leftEndLength: 15, rightEndLength: 25, phase: Math.PI, deltaPhase: Math.PI / 2, pointsPerLoop: 40 };
const xScaleFor = ( lengthPx, loops ) => ( lengthPx - ( P.leftEndLength + P.rightEndLength ) ) / ( loops * P.radius );
const coilX = ( i, xScale ) => ( P.leftEndLength + P.radius ) + P.radius * Math.cos( 2 * Math.PI * i / P.pointsPerLoop + P.phase ) + xScale * ( i / P.pointsPerLoop ) * P.radius;
const coilY = i => P.aspectRatio * P.radius * Math.cos( 2 * Math.PI * i / P.pointsPerLoop + P.deltaPhase + P.phase );
const isFront = i => ( ( 2 * Math.PI * i / P.pointsPerLoop + P.phase + P.deltaPhase ) % ( 2 * Math.PI ) > Math.PI );
const lineWidthFor = ( k, kMin ) => 3 + 0.005 * ( k - kMin ); // HookesLawSpringNode minLineWidth 3, deltaLineWidth 0.005
const UNIT = 225; // HookesLawConstants.UNIT_DISPLACEMENT_X, px per m

test( 'helixCoil uses the PhET spring constants', () => {
  assert.deepEqual( { ...PHET_SPRING }, { radius: P.radius, aspectRatio: P.aspectRatio, leftEndLength: P.leftEndLength, rightEndLength: P.rightEndLength, phase: P.phase, deltaPhase: P.deltaPhase } );
} );

test( 'helixCoil in PhET\'s oblique projection is PhET\'s 2D spring (every point, three lengths, 12 and 8 loops)', () => {
  for ( const [ lengthM, loops ] of [ [ 1.5, 12 ], [ 0.5, 12 ], [ 2.5, 12 ], [ 0.75, 8 ], [ 0.25, 8 ], [ 1.25, 8 ] ] ) {
    const L = lengthM * UNIT, h = helixCoil( L, loops ), xs = xScaleFor( L, loops );
    for ( let i = 0; i <= loops * P.pointsPerLoop; i++ ) {
      const p = h.at( i / P.pointsPerLoop );
      const x2 = p.x - ( P.radius / h.R ) * p.z, y2 = -p.y; // oblique projection of the 3D point, y down
      assert.ok( Math.abs( x2 - coilX( i, xs ) ) < 1e-9, `x at ${i} (${lengthM} m, ${loops} loops)` );
      assert.ok( Math.abs( y2 - coilY( i ) ) < 1e-9, `y at ${i}` );
      if ( Math.abs( p.z ) > 1e-6 ) { assert.equal( p.z > 0, isFront( i ), `front/back at ${i}` ); }
    }
  }
} );

test( 'helixCoil length is the model length: PhET\'s right end lead ends at length * unit', () => {
  for ( const lengthM of [ 0.5, 1.0, 1.5, 1.9, 2.5 ] ) {
    const L = lengthM * UNIT, loops = 12, h = helixCoil( L, loops ), xs = xScaleFor( L, loops );
    const last = loops * P.pointsPerLoop;
    assert.ok( Math.abs( coilX( last, xs ) + P.rightEndLength - L ) < 1e-9 ); // PhET: last coil point + right end lead
    const end = h.at( loops );
    assert.ok( Math.abs( end.x - ( P.radius / h.R ) * end.z + P.rightEndLength - L ) < 1e-9 );
    assert.ok( Math.abs( h.pitch - ( L - 40 ) / loops ) < 1e-12 );
    assert.equal( h.R, 40 );
    assert.equal( h.length, L );
  }
} );

test( 'helixCoil turns: exactly `loops` full turns, both ends in front on the axis plane', () => {
  const h = helixCoil( 337.5, 12 );
  let crossings = 0;
  for ( let i = 1; i <= 12 * 400; i++ ) { const a = h.at( ( i - 1 ) / 400 ), b = h.at( i / 400 ); if ( a.y > 1e-9 && b.y <= 1e-9 ) { crossings++; } } // from above the axis to below it, once per turn
  assert.equal( crossings, 12 );
  for ( const t of [ 0, 12 ] ) { const p = h.at( t ); assert.ok( Math.abs( p.y ) < 1e-9 ); assert.ok( Math.abs( p.z - 40 ) < 1e-9 ); }
} );

test( 'helixCoil tangent is the unit derivative of the centre line', () => {
  const h = helixCoil( 280, 8 ), e = 1e-6;
  for ( const t of [ 0, 0.13, 2.5, 7.99 ] ) {
    const a = h.at( t - e ), b = h.at( t + e ), d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, n = Math.hypot( d.x, d.y, d.z ), g = h.tangent( t );
    assert.ok( Math.abs( g.x - d.x / n ) < 1e-6 && Math.abs( g.y - d.y / n ) < 1e-6 && Math.abs( g.z - d.z / n ) < 1e-6 );
  }
} );

test( 'wireDiameter is PhET\'s stroke width while the turns have room', () => {
  // intro screen (k 100..1000 N/m), applied force 0: the spring is 1.5 m long, pitch (337.5 - 40) / 12 = 24.8 px
  const pitch = helixCoil( 1.5 * UNIT, 12 ).pitch;
  for ( const k of [ 100, 200, 550, 1000 ] ) { assert.equal( wireDiameter( lineWidthFor( k, 100 ), pitch ), lineWidthFor( k, 100 ) ); }
  // stiffer spring, thicker wire (the trend V14 checks against the model)
  assert.ok( wireDiameter( lineWidthFor( 600, 100 ), pitch ) > wireDiameter( lineWidthFor( 200, 100 ), pitch ) );
} );

test( 'wireDiameter: neighbouring turns never pass through each other, at every pose the model allows', () => {
  // closest distance between the centre lines of neighbouring turns of a helix (from half a turn to one and a half turns along),
  // sampled; the wire must be thinner than that
  const minTurnGap = h => { let m = Infinity; for ( let i = 0; i <= 200; i++ ) { const a = h.at( 3 + i / 200 ); for ( let j = 0; j <= 200; j++ ) { const b = h.at( 3 + i / 200 + 0.5 + j / 200 ); m = Math.min( m, Math.hypot( a.x - b.x, a.y - b.y, a.z - b.z ) ); } } return m; };
  const cases = [
    // [ spring length m, loops, k, kMin ] — the shortest each screen allows: intro F = -100 N at k = 100 (x = -1 m); series spring
    // F = -100 N at k = 200 (x = -0.5 m of 0.75 m); parallel F = -100 N on k = 400 (x = -0.25 m); energy x = -1 m at k = 400
    [ 0.5, 12, 100, 100 ], [ 0.25, 8, 200, 200 ], [ 0.3, 8, 220, 200 ], [ 1.25, 8, 200, 200 ], [ 0.5, 12, 400, 100 ], [ 1.4, 12, 1000, 100 ]
  ];
  for ( const [ m, loops, k, kMin ] of cases ) {
    const h = helixCoil( m * UNIT, loops ), d = wireDiameter( lineWidthFor( k, kMin ), h.pitch );
    assert.ok( d > 0 && d < minTurnGap( h ), `${m} m, k ${k}: wire ${d} vs turn gap ${minTurnGap( h )}` );
    assert.ok( d <= lineWidthFor( k, kMin ) );
  }
  // series spring at its shortest: PhET's 3 px stroke would overlap the 2.03 px pitch, the 3D wire is limited to 90 % of it
  const s = helixCoil( 0.25 * UNIT, 8 );
  assert.ok( Math.abs( wireDiameter( 3, s.pitch ) - 0.9 * s.pitch ) < 1e-12 );
} );
