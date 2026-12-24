// Independent checks of railTicks (scenes/geometric-optics-basics/derive.mjs): the rail's ticks against a hand-worked table, the scale
// against PhET's own numbers (the sim's start state puts the pencil 170 cm left of the lens, i.e. at view x -340 in the scenes layer, and
// its image 151.1 cm right of it), the true minus sign on every negative label and the tick spacing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { railTicks, VIEW_PX_PER_CM, imageDistance } from '../../../scenes/geometric-optics-basics/derive.mjs';

test( 'a hand-worked rail: -100 .. 100 cm, ticks every 10, numbers every 50', () => {
  const t = railTicks( 100, 10, 50 );
  assert.equal( t.length, 21 );
  assert.deepEqual( t.filter( k => k.major ).map( k => k.label ), [ '−100', '−50', '0', '50', '100' ] );
  assert.deepEqual( t.find( k => k.cm === -150 ), undefined );
  assert.deepEqual( t.find( k => k.cm === -50 ), { cm: -50, x: -100, major: true, label: '−50' } );
  assert.deepEqual( t.find( k => k.cm === 30 ), { cm: 30, x: 60, major: false, label: null } );
} );

test( 'the scale is PhET\'s: 2 view px per cm, so the start-state pencil (170 cm) sits on the -170 tick and its image near +151', () => {
  assert.equal( VIEW_PX_PER_CM, 2 );
  const t = railTicks( 1500 );
  const at = x => t.reduce( ( best, k ) => ( Math.abs( k.x - x ) < Math.abs( best.x - x ) ? k : best ) );
  assert.equal( at( -170 * 2 ).cm, -170 );
  const b = imageDistance( 80, 170 ); // 151.11 cm
  assert.equal( at( b * 2 ).cm, 150 );
  assert.ok( Math.abs( at( b * 2 ).x - b * 2 ) <= 10 ); // within half a 10 cm step (10 px)
} );

test( 'every negative label carries U+2212 and reads back to its tick; no label without a major tick', () => {
  for ( const k of railTicks( 1500, 10, 50 ) ) {
    if ( !k.major ) { assert.equal( k.label, null ); continue; }
    assert.equal( Number( k.label.replace( '−', '-' ) ), k.cm );
    assert.equal( k.label.startsWith( '−' ), k.cm < 0 );
    assert.ok( !k.label.includes( '-' ) );
  }
} );

test( 'ticks are evenly spaced and symmetric about the optic; bad input gives no rail', () => {
  const t = railTicks( 300, 10, 50 );
  for ( let i = 1; i < t.length; i++ ) { assert.equal( t[ i ].x - t[ i - 1 ].x, 20 ); }
  assert.equal( t[ 0 ].cm, -t[ t.length - 1 ].cm );
  assert.deepEqual( railTicks( 100, 0 ), [] );
  assert.deepEqual( railTicks( NaN ), [] );
} );

// ---- segmentCrossesRect (geom.mjs): the rail tab vs ray test against cases whose answer is known by hand --------------------------
import { segmentCrossesRect } from '../../../scenes/geometric-optics-basics/geom.mjs';

test( 'a ray through a tab hides it: the framed-a200 case (a ray sloping down-right through the 「−150」 tab) and plain crossings', () => {
  // tab 「−150」: x -300 +- 15 (scaled), y 7.5 .. 19.5; a ray from the pencil tip (-200, 20) toward the lens centre crosses its left part
  assert.equal( segmentCrossesRect( -400, 40, 0, -40, -317, -283, 5.25, 21.75 ), true );
  assert.equal( segmentCrossesRect( 0, 0, 10, 10, 2, 8, 2, 8 ), true );   // diagonal through the middle
  assert.equal( segmentCrossesRect( -5, 5, 15, 5, 0, 10, 0, 10 ), true ); // horizontal across the whole box
  assert.equal( segmentCrossesRect( 5, -5, 5, 15, 0, 10, 0, 10 ), true ); // vertical across the whole box
  assert.equal( segmentCrossesRect( 2, 2, 3, 3, 0, 10, 0, 10 ), true );   // entirely inside
  assert.equal( segmentCrossesRect( -5, 0, 0, 5, 0, 10, 0, 10 ), true );  // touches the corner (edges inclusive)
} );

test( 'a ray beside, above or short of a tab leaves it shown', () => {
  assert.equal( segmentCrossesRect( 0, 11, 10, 11, 0, 10, 0, 10 ), false );  // just above
  assert.equal( segmentCrossesRect( 11, 0, 11, 10, 0, 10, 0, 10 ), false );  // just right of it
  assert.equal( segmentCrossesRect( -5, -5, -1, -1, 0, 10, 0, 10 ), false ); // short of the corner on the diagonal
  assert.equal( segmentCrossesRect( -5, 12, 15, 12, 0, 10, 0, 10 ), false ); // long horizontal above
  assert.equal( segmentCrossesRect( -400, 40, 0, -40, -317, -283, 40, 60 ), false ); // the a200 ray under a tab that sits higher
  assert.equal( segmentCrossesRect( 0, 0, NaN, 0, 0, 10, 0, 10 ), false ); // an unreadable segment never hides a tab
  assert.equal( segmentCrossesRect( 0, 0, 0, 0, 0, 10, 0, 10 ), true );    // a point inside (zero length)
  assert.equal( segmentCrossesRect( 20, 20, 20, 20, 0, 10, 0, 10 ), false ); // a point outside
} );

// ---- the tab rule since round 3 (geom.mjs inkBox / inkOnPlane / placeTab): a ray hides a number only by crossing its printed ink,
// and a number whose place above the axis is blocked moves below the ticks before it is taken away -----------------------------------
import { inkBox, inkOnPlane, placeTab } from '../../../scenes/geometric-optics-basics/geom.mjs';

/** an RGBA cell of plate colour `bg` with the listed pixels painted `ink` */
function cell( w, h, bg, ink, painted ) {
  const a = new Uint8ClampedArray( 4 * w * h );
  for ( let i = 0; i < w * h; i++ ) { a.set( [ ...bg, 255 ], 4 * i ); }
  for ( const [ x, y ] of painted ) { a.set( [ ...ink, 255 ], 4 * ( y * w + x ) ); }
  return a;
}

test( 'inkBox finds the painted pixels of a cell; faint antialias within tol is plate; an empty cell has no ink', () => {
  const bg = [ 200, 205, 210 ];
  assert.deepEqual( inkBox( cell( 10, 6, bg, [ 20, 20, 20 ], [ [ 3, 1 ], [ 6, 4 ], [ 4, 2 ] ] ), 10, 6, bg ), { x0: 3, x1: 6, y0: 1, y1: 4 } );
  assert.deepEqual( inkBox( cell( 10, 6, bg, [ 205, 210, 215 ], [ [ 3, 1 ] ] ), 10, 6, bg ), null ); // 5 levels off: under tol 8
  assert.deepEqual( inkBox( cell( 10, 6, bg, [ 190, 205, 210 ], [ [ 9, 5 ] ] ), 10, 6, bg ), { x0: 9, x1: 9, y0: 5, y1: 5 } ); // one channel 10 off
  assert.equal( inkBox( cell( 4, 4, bg, bg, [] ), 4, 4, bg ), null );
} );

test( 'inkOnPlane maps cell pixels onto the tab plane (origin bottom centre, y up), whole pixels included', () => {
  // the scene's numbers: 80 x 32 px cell on a 30 x 12 plane (0.375 units per px both ways); ink pixels 20..59 x 6..25 cover [20, 60) x [6, 26)
  assert.deepEqual( inkOnPlane( { x0: 20, x1: 59, y0: 6, y1: 25 }, 80, 32, 30, 12 ), { x0: -7.5, x1: 7.5, y0: 2.25, y1: 9.75 } );
  assert.deepEqual( inkOnPlane( { x0: 0, x1: 79, y0: 0, y1: 31 }, 80, 32, 30, 12 ), { x0: -15, x1: 15, y0: 0, y1: 12 } ); // full cell = plate
  assert.equal( inkOnPlane( null, 80, 32, 30, 12 ), null );
} );

// the scene's geometry: tab 30 x 12 at scale 1, above the axis from y 7.5, below the ticks with its top at -9.5; ink of a number like
// 「−150」: x -11.25 .. 11.25, y 2.25 .. 9.75 of the plate; ray radius 1.25
const TAB = { x: -300, ls: 1, ink: { x0: -11.25, x1: 11.25, y0: 2.25, y1: 9.75 }, w: 30, h: 12, upY: 7.5, downTop: -9.5, pad: 1.25 };

test( 'placeTab: nothing in the way -> above the axis; a ray across only the blank plate keeps it there', () => {
  assert.equal( placeTab( { ...TAB, covers: [], segs: [] } ), 'up' );
  // a horizontal ray half a unit above the plate's bottom edge (y 8): crosses the plate, 1.75 below the ink (from y 9.75) > radius 1.25
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 8, -200, 8 ] ] } ), 'up' );
  // a steep ray through the plate's left margin (x -314, ink starts at -311.25): 2.75 from the ink, more than the radius
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -314, -40, -314, 60 ] ] } ), 'up' );
} );

test( 'placeTab: a ray through the printed number (or within its drawn radius) moves the number below the ticks', () => {
  // the framed-a200 kind of ray: from the pencil tip down to the lens, through the 「−150」 ink
  // lowest over the ink (+ radius) at x -287.5: y 19.5, above the ink top 17.25 + 1.25 -> stays up
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 42, 0, -38 ] ] } ), 'up' );
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 33, 0, -47 ] ] } ), 'down' ); // y at -300 is 13: inside the ink band
  // a ray whose centre line passes 1 unit above the ink top (17.25 + 1): its drawn radius 1.25 still touches the ink
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 18.25, -200, 18.25 ] ] } ), 'down' );
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 18.6, -200, 18.6 ] ] } ), 'up' ); // 1.35 above: clear
} );

test( 'placeTab: something standing in front blocks the whole plate; both places blocked -> taken away (null)', () => {
  // an object card in front of the upper place only (y 5 .. 40) -> below
  assert.equal( placeTab( { ...TAB, covers: [ [ -320, -280, 5, 40 ] ], segs: [] } ), 'down' );
  // a post from the table up to y 30 covers both places -> none
  assert.equal( placeTab( { ...TAB, covers: [ [ -305, -295, -760, 30 ] ], segs: [] } ), null );
  // a ray through the upper ink and another through the lower ink (lower place y -21.5 .. -9.5, ink -19.25 .. -11.75) -> none
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 13, -200, 13 ], [ -400, -15, -200, -15 ] ] } ), null );
  // only the lower ink crossed: the upper place is clear -> stays up
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, -15, -200, -15 ] ] } ), 'up' );
} );

test( 'placeTab scales the plate and ink with the display (ls) and leaves an unreadable ray alone', () => {
  // ls 2: plate 60 x 24 from y 7.5, ink y 12 .. 27; a ray at y 25 crosses it (it would miss the ink at ls 1, whose top is 17.25)
  assert.equal( placeTab( { ...TAB, ls: 2, covers: [], segs: [ [ -400, 25, -200, 25 ] ] } ), 'down' );
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, 25, -200, 25 ] ] } ), 'up' );
  assert.equal( placeTab( { ...TAB, covers: [], segs: [ [ -400, NaN, -200, 13 ] ] } ), 'up' );
} );

// ---- railPlan (geom.mjs, round 5): on a small display at least 3 numbers read when the rays allow it ----------------------------------
import { railPlan, TAB_SHIFTS } from '../../../scenes/geometric-optics-basics/geom.mjs';

// a small display: ls 2 (plate 60 x 24), numbers every 50 cm at x = 2·cm (pitch 100), the display from x -450 to 450
const INK = { x0: -11.25, x1: 11.25, y0: 2.25, y1: 9.75 };
const SMALL = { ls: 2, w: 30, h: 12, upY: 7.5, downTop: -9.5, pad: 1.25, sparse: true, view: [ -450, 450 ],
  tabs: [ -200, -150, -100, -50, 0, 50, 100, 150, 200 ].map( cm => ( { x: 2 * cm, cm, ink: INK } ) ) };
const wall = x => [ x - 30, x + 30, -1000, 1000 ];   // something standing in front of both places of the number at x
const vray = x => [ x, -1000, x, 1000 ];             // a ray crossing both places
const shownCm = ( o, plan ) => plan.map( ( p, i ) => ( p.at ? o.tabs[ i ].cm : null ) ).filter( v => v !== null );

test( 'railPlan: enough every-100 numbers clear -> exactly those, at their ticks', () => {
  const o = { ...SMALL, covers: [ wall( 0 ) ], segs: [] };
  const plan = railPlan( o );
  assert.deepEqual( shownCm( o, plan ), [ -200, -100, 100, 200 ] );
  assert.ok( plan.every( p => p.shift === 0 ) );
} );

test( 'railPlan: only 2 would read -> a crossed every-100 number steps sideways off the ray (tick stays under its ink)', () => {
  // 0 and +200 cm blocked, -100 cm crossed by a ray at x -210 (its ink -222.5 .. -177.5): +0.15 and -0.15 steps still touch it, +0.3 clears
  const o = { ...SMALL, covers: [ wall( 0 ), wall( 400 ) ], segs: [ vray( -210 ) ] };
  const plan = railPlan( o );
  assert.deepEqual( shownCm( o, plan ), [ -200, -100, 100 ] );
  assert.deepEqual( plan[ 2 ], { at: 'up', shift: 0.3 } );
  for ( const s of TAB_SHIFTS ) { assert.ok( Math.abs( s ) * 30 < INK.x1 ); } // every step keeps the tick under the printed number
} );

test( 'railPlan: steps not enough -> the every-50 set when it fits and reads more', () => {
  const o = { ...SMALL, covers: [ wall( 0 ), wall( 400 ), wall( -400 ) ], segs: [ vray( -210 ) ] };
  const plan = railPlan( o );
  assert.deepEqual( shownCm( o, plan ), [ -150, -100, -50, 50, 100, 150 ] );
  // -100 cm steps +0.3 off the ray inside the every-50 set too; the plates (60 wide) never overlap: neighbours 100 apart, steps at most 0.3 x 60
  assert.deepEqual( plan[ 2 ], { at: 'up', shift: 0.3 } );
  const placed = plan.map( ( p, i ) => ( p.at ? { x: o.tabs[ i ].x + p.shift * 60, at: p.at } : null ) ).filter( Boolean );
  for ( let i = 1; i < placed.length; i++ ) { if ( placed[ i ].at === placed[ i - 1 ].at ) { assert.ok( placed[ i ].x - placed[ i - 1 ].x >= 60 ); } }
} );

test( 'railPlan: every-50 plates that would touch are not used; a large display never steps or switches', () => {
  const crowded = { ...SMALL, ls: 4, covers: [ wall( 0 ), wall( 400 ), wall( -400 ) ], segs: [ vray( -210 ) ] }; // plate 120 > pitch 100
  assert.ok( railPlan( crowded ).every( ( p, i ) => !p.at || crowded.tabs[ i ].cm % 100 === 0 ) );
  const large = { ...SMALL, ls: 1, sparse: false, covers: [ wall( 0 ), wall( 400 ), wall( -400 ) ], segs: [ vray( -210 ) ] };
  const plan = railPlan( large );
  assert.ok( plan.every( p => p.shift === 0 ) );
  assert.deepEqual( shownCm( large, plan ), [ -150, -50, 50, 100, 150 ] ); // -100 crossed (ink -211.25 .. -188.75 at ls 1), 0/±200 blocked
} );

test( 'railPlan clip: a plate the display edge would cut is left out (a cut 「−200」 would read 「200」); without clip it shows', () => {
  const o = { ...SMALL, sparse: false, ls: 1, view: [ -410, 450 ], covers: [], segs: [] }; // -200 cm: plate -415 .. -385
  assert.equal( railPlan( { ...o, clip: true } )[ 0 ].at, null );
  assert.equal( railPlan( o )[ 0 ].at, 'up' );
  assert.equal( railPlan( { ...o, clip: true } )[ 1 ].at, 'up' ); // -150 cm: plate -315 .. -285, inside
} );

// QA round 5, the mirror screen at 390 px: only 「100」 and 「200」 read (the hundreds left of the mirror crossed or under the move handle,
// 「50」 crossed at its tick). A number of the every-50 set may step sideways too, never closer than 1.1 plate widths to a shown plate
// on the same side of the axis.
test( 'railPlan: still short of 3 -> an every-50 number steps off its ray when its plate keeps clear of the shown plates', () => {
  const left = [ -400, -300, -200, -100, 0 ].map( wall );
  const o = { ...SMALL, covers: [ ...left, wall( 300 ) ], segs: [ vray( 110 ) ] }; // 50 cm (x 100): ink 77.5 .. 122.5 crossed at its tick
  const plan = railPlan( o );
  assert.deepEqual( shownCm( o, plan ), [ 50, 100, 200 ] );
  assert.deepEqual( plan[ 5 ], { at: 'up', shift: -0.3 } ); // +0.3 and ±0.15 still touch the ray; -0.3 clears it
  const x50 = 100 - 0.3 * 60;
  assert.ok( 200 - x50 >= 1.1 * 60, 'its plate stays clear of 「100」' );
  assert.ok( Math.abs( -0.3 ) * 60 < INK.x1 * 2, 'the tick stays under the printed number' );
} );

test( 'railPlan: the every-50 step that would crowd a shown plate is refused (fewer numbers rather than touching plates)', () => {
  // ls 2.5: plate 75, every-50 plates fit (82.5 <= 100) but steps do not (105 > 100). 50 cm clears its ray only at +0.3 (x 122.5),
  // 77.5 from 「100」 (x 200, same side) < 82.5 -> not shown
  const left = [ -400, -300, -200, -100, 0 ].map( x => [ x - 40, x + 40, -1000, 1000 ] );
  const o = { ...SMALL, ls: 2.5, covers: [ ...left, [ 260, 340, -1000, 1000 ] ], segs: [ vray( 88 ) ] };
  const plan = railPlan( o );
  assert.deepEqual( shownCm( o, plan ), [ 100, 200 ] );
  assert.equal( plan[ 5 ].at, null );
} );
