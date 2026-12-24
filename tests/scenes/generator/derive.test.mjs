// V14 independent reference for scenes/generator/derive.mjs. The three functions map a model quantity to what the 3D scene draws; the
// references are (a) values MEASURED on the running PhET generator screen (2D scene graph of the pinned 1.0.6 build, read with
// localBounds / opacity after setting the model Property), and (b) a step-by-step re-implementation of PhET's ChargedParticle
// motion (a different formulation: stepping a position parameter and counting wire length, not a closed formula).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waterStreamWidth, bulbRays, electronDrift, WATER, BULB, ELECTRON } from '../../../scenes/generator/derive.mjs';

/** Width of the 2D WaterNode rectangle (layout px) at a faucet flow rate, measured on the generator screen. */
const MEASURED_WATER = [ [ 0, 0 ], [ 10, 6 ], [ 25, 15 ], [ 50, 30 ], [ 75, 45 ], [ 100, 60 ] ];

/** LightRaysNode local bounds width and LightBulbNode glow opacity at a lightBulb brightness, measured on the generator screen. */
const MEASURED_BULB = [
  { b: 0, raysW: 55, onVisible: false },
  { b: 0.05, raysW: 103.95, onVisible: true, onOpacity: 0.335 },
  { b: 0.1, raysW: 153.91, onVisible: true, onOpacity: 0.37 },
  { b: 0.25, raysW: 303.78, onVisible: true, onOpacity: 0.475 },
  { b: 0.5, raysW: 553.6, onVisible: true, onOpacity: 0.65 },
  { b: 0.75, raysW: 803.4, onVisible: true, onOpacity: 0.825 },
  { b: 1, raysW: 1053.18, onVisible: true, onOpacity: 1 }
];

test( 'waterStreamWidth equals the width of the 2D water node measured at six flow rates', () => {
  for ( const [ flow, w ] of MEASURED_WATER ) { assert.ok( Math.abs( waterStreamWidth( flow ) - w ) < 1e-9, `flow ${flow}: ${waterStreamWidth( flow )} vs ${w}` ); }
  assert.equal( WATER.maxWidth, 60 );
  assert.equal( waterStreamWidth( -5 ), 0, 'below the range clamps to 0' );
  assert.equal( waterStreamWidth( 250 ), 60, 'above the range clamps to 100 %' );
} );

test( 'bulbRays: ray count, glow visibility and opacity equal the 2D bulb; the horizontal reach equals the measured ray bounds', () => {
  for ( const m of MEASURED_BULB ) {
    const r = bulbRays( m.b );
    assert.equal( r.onVisible, m.onVisible, `brightness ${m.b}: glow visible` );
    if ( m.onVisible ) { assert.ok( Math.abs( r.onOpacity - m.onOpacity ) < 5e-4, `brightness ${m.b}: glow opacity ${r.onOpacity} vs ${m.onOpacity}` ); }
    // the measured bounds also contain the pen width (at most 1.5 px of a 2 px wide pen at the ray ends)
    const width = 2 * r.halfWidth;
    assert.ok( Math.abs( width - m.raysW ) < 2, `brightness ${m.b}: ray extent ${width} vs measured ${m.raysW}` );
  }
} );

test( 'bulbRays: brute-force angles and ray ends reproduce the closed-form reach', () => {
  for ( const b of [ 0.02, 0.3, 0.61, 0.97 ] ) {
    const r = bulbRays( b );
    assert.equal( r.rays, 20, 'the generator screen always draws 20 rays above zero brightness' );
    assert.equal( r.angles.length, 20 );
    assert.ok( Math.abs( r.angles[ 0 ] - 3 * Math.PI / 4 ) < 1e-12 && Math.abs( r.angles[ 19 ] - ( 3 * Math.PI / 4 + 3 * Math.PI / 2 ) ) < 1e-12, 'rays cover 270 degrees from 135 degrees' );
    let maxX = 0;
    for ( const a of r.angles ) { maxX = Math.max( maxX, Math.abs( Math.cos( a ) * ( BULB.radius + 500 * b ) ) ); }
    assert.ok( Math.abs( maxX - r.halfWidth ) < 1e-9 );
    assert.equal( r.length, 500 * b );
  }
  assert.equal( bulbRays( 0 ).rays, 0 );
  assert.equal( bulbRays( 0 ).halfWidth, 27, 'no rays: the bulb radius' );
} );

/** PhET ChargedParticle stepping on ONE straight segment of length `len` (position parameter 1 = start point, 0 = end point). */
function steppedDisplacement( normalizedCurrent, flow, seconds, len = 1000 ) {
  let t = 0.5; // parameter along the segment
  const sign = flow === 'electron' ? -1 : 1;
  const steps = Math.round( seconds * 25 );
  for ( let i = 0; i < steps; i++ ) {
    const speed = Math.abs( normalizedCurrent ) > 0.001 ? normalizedCurrent : 0; // linear map -1..1 -> -1..1
    t += sign * 0.15 * speed;
  }
  // t grows towards the START point; the wire runs start -> end from the left lead to the right lead, so rightwards = 1 - t
  return ( ( 1 - t ) - 0.5 ) * len;
}

test( 'electronDrift equals the stepped PhET ChargedParticle motion (direction by flow, linear in the current, dead band 0.001)', () => {
  for ( const flow of [ 'electron', 'conventional' ] ) {
    for ( const nc of [ -1, -0.6, -0.1, 0.05, 0.3, 0.9, 1 ] ) {
      const seconds = 0.2; // 5 steps stay inside one 1000-unit segment at these speeds
      const rightwards = steppedDisplacement( nc, flow, seconds ) / 1000 / seconds; // segment lengths per second
      assert.ok( Math.abs( electronDrift( nc, flow ) - rightwards ) < 1e-9, `${flow} ${nc}: ${electronDrift( nc, flow )} vs ${rightwards}` );
    }
    assert.equal( electronDrift( 0.001, flow ), 0, 'at the threshold the charges stand still' );
    assert.equal( electronDrift( -0.0005, flow ), 0 );
  }
  assert.equal( ELECTRON.positionDelta * ELECTRON.stepsPerSecond, 3.75, 'full current moves charges 3.75 segment lengths per second' );
  assert.ok( electronDrift( 0.5, 'electron' ) > 0 && electronDrift( 0.5, 'conventional' ) < 0, 'electrons and conventional charges drift in opposite directions' );
  assert.equal( electronDrift( 3, 'electron' ), electronDrift( 1, 'electron' ), 'the model current is bounded by 1' );
} );
