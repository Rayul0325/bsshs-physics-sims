// Independent checks of the geometric-optics rail numbers (scenes/geometric-optics/geom.mjs, round 5). QA round 4 read 「150」「100」 left of
// the lens at 1280: the numbers were printed into the rail strip, so the 3D object frame and a ray could hide the minus sign alone. Now
// each number is its own tab: hidden only where a ray or something standing in front touches its printed digits INCLUDING the minus,
// moved below the ticks when only its upper place is blocked (the geometric-optics-basics rule, commit 41471fe).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { railNumbers, inkBox, inkOnPlane, placeTab, railPlan, segmentCrossesRect, TAB_SHIFTS } from '../../../scenes/geometric-optics/geom.mjs';

test( 'railNumbers: every 50 cm at 2 view px per cm, symmetric, true minus sign (U+2212) on every negative number', () => {
  const t = railNumbers( 200 );
  assert.deepEqual( t.map( k => k.cm ), [ -200, -150, -100, -50, 0, 50, 100, 150, 200 ] );
  assert.deepEqual( t.find( k => k.cm === -150 ), { cm: -150, x: -300, label: '−150' } );
  assert.deepEqual( t.find( k => k.cm === 100 ), { cm: 100, x: 200, label: '100' } );
  for ( const k of railNumbers( 1500 ) ) {
    assert.equal( k.label.startsWith( '−' ), k.cm < 0 );
    assert.ok( !k.label.includes( '-' ) ); // never a hyphen
    assert.equal( Number( k.label.replace( '−', '-' ) ), k.cm );
    assert.equal( k.x, 2 * k.cm );
  }
  assert.equal( railNumbers( 1500 ).length, 61 );
  assert.deepEqual( railNumbers( NaN ), [] );
  assert.deepEqual( railNumbers( 100, 0 ), [] );
} );

/** an RGBA cell of plate colour `bg` with the listed pixels painted `ink` */
function cell( w, h, bg, ink, painted ) {
  const a = new Uint8ClampedArray( 4 * w * h );
  for ( let i = 0; i < w * h; i++ ) { a.set( [ ...bg, 255 ], 4 * i ); }
  for ( const [ x, y ] of painted ) { a.set( [ ...ink, 255 ], 4 * ( y * w + x ) ); }
  return a;
}

test( 'the printed ink of 「−150」 starts at its minus sign: a minus alone left of the digits widens the ink box', () => {
  const bg = [ 200, 205, 210 ], ink = [ 20, 20, 20 ];
  const digits = [ [ 40, 10 ], [ 59, 22 ] ];               // the digits 「150」 only
  const withMinus = [ ...digits, [ 20, 16 ], [ 27, 16 ] ];  // a minus bar at mid-height, left of them
  assert.deepEqual( inkBox( cell( 80, 32, bg, ink, digits ), 80, 32, bg ), { x0: 40, x1: 59, y0: 10, y1: 22 } );
  assert.deepEqual( inkBox( cell( 80, 32, bg, ink, withMinus ), 80, 32, bg ), { x0: 20, x1: 59, y0: 10, y1: 22 } );
  // on the 30 x 12 tab plane (0.375 units per px): the minus moves the ink's left edge from 0 to -7.5
  assert.equal( inkOnPlane( { x0: 40, x1: 59, y0: 10, y1: 22 }, 80, 32, 30, 12 ).x0, 0 );
  assert.equal( inkOnPlane( { x0: 20, x1: 59, y0: 10, y1: 22 }, 80, 32, 30, 12 ).x0, -7.5 );
} );

// the scene's tab: 30 x 12 at scale 1, above the axis from y 7.5, below the ticks with its top at -9.5, ray radius 1.25; ink of
// 「−150」 at x -300: x -11.25 .. 11.25 (minus from -11.25 to about -6), y 2.25 .. 9.75 of the plate
const TAB = { x: -300, ls: 1, ink: { x0: -11.25, x1: 11.25, y0: 2.25, y1: 9.75 }, w: 30, h: 12, upY: 7.5, downTop: -9.5, pad: 1.25 };

test( 'QA round 4, 「−100」: a ray crossing only the minus sign hides the number at its place (it moves below the ticks)', () => {
  // a ray sloping down-right through the number's left end (the minus) that passes under the rest of the digits
  assert.equal( segmentCrossesRect( -330, 23, -290, 3, -312.5, -309, 9.75, 17.25 ), true );
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -330, 23, -290, 3 ] ] } ), 'down' );
  // the same ray 6 units further left misses the minus (with its radius): the number stays
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -336, 23, -316, 13 ] ] } ), 'up' );
} );

test( 'QA round 4, 「−150」: something standing in front of the minus sign alone (the object frame) moves or removes the number', () => {
  // the object picture's frame ends at x -310: it overlaps the minus end of the plate (-315 .. -285) only
  assert.equal( placeTab( { ...TAB, covers: [ [ -400, -310, -20, 200 ] ], segs: [] } ), null );   // the frame covers both places
  assert.equal( placeTab( { ...TAB, covers: [ [ -400, -310, 5, 200 ] ], segs: [] } ), 'down' );   // only the upper place
  assert.equal( placeTab( { ...TAB, covers: [ [ -400, -316, -20, 200 ] ], segs: [] } ), 'up' );   // ends left of the plate
} );

test( 'railPlan on a small display: at least 3 numbers when a crossed every-100 number can step sideways; never past the display edge', () => {
  const INK = TAB.ink, wall = x => [ x - 30, x + 30, -1000, 1000 ], vray = x => [ x, -1000, x, 1000 ];
  const tabs = railNumbers( 200 ).map( k => ( { x: k.x, cm: k.cm, ink: INK } ) );
  const o = { tabs, ls: 2, w: 30, h: 12, upY: 7.5, downTop: -9.5, pad: 1.25, sparse: true, view: [ -450, 450 ], covers: [ wall( 0 ), wall( 400 ) ], segs: [ vray( -210 ) ] };
  const plan = railPlan( o );
  const shown = plan.map( ( p, i ) => ( p.at ? tabs[ i ].cm : null ) ).filter( v => v !== null );
  assert.deepEqual( shown, [ -200, -100, 100 ] );
  assert.equal( plan[ 2 ].shift, 0.3 );
  assert.ok( TAB_SHIFTS.every( s => Math.abs( s ) * 30 < INK.x1 ) ); // the tick stays under the printed number
  // the 「고정」 display edge at x -410 would cut 「−200」 (plate -415 .. -385 at ls 1): left out with clip, shown without
  const edge = { ...o, ls: 1, sparse: false, covers: [], segs: [], view: [ -410, 450 ] };
  assert.equal( railPlan( { ...edge, clip: true } )[ 0 ].at, null );
  assert.equal( railPlan( edge )[ 0 ].at, 'up' );
} );
