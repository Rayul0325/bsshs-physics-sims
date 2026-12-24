// Independent checks of scenes/quantum-measurement/label-place.mjs (QA round 4: in 「돌려 보기」 the board caption of the horizontal
// detector showed only 「수평의」, the rest hidden behind the detector body). Cases worked by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlaps, hiddenArea, placeLabel, placeAll, growPlacement, MIN_EM_PX } from '../../../scenes/quantum-measurement/label-place.mjs';

const BOARD = { x0: -300, x1: 300, y0: -200, y1: 200 };

test( 'overlaps: shared area counts, touching edges and separate boxes do not', () => {
  assert.equal( overlaps( { x0: 0, x1: 10, y0: 0, y1: 10 }, { x0: 5, x1: 15, y0: 5, y1: 15 } ), true );
  assert.equal( overlaps( { x0: 0, x1: 10, y0: 0, y1: 10 }, { x0: 10, x1: 20, y0: 0, y1: 10 } ), false );
  assert.equal( overlaps( { x0: 0, x1: 10, y0: 0, y1: 10 }, { x0: 0, x1: 10, y0: 11, y1: 20 } ), false );
} );

test( 'hiddenArea widens a footprint toward the side away from the camera, plus the margin on every side', () => {
  // the start view's shadow (+33.8, -22.1): the camera looks from the left and from above, a device hides the board right of and below it
  assert.deepEqual( hiddenArea( { x0: 0, x1: 85, y0: -50, y1: 0 }, { x: 33.8, y: -22.1 }, 4 ), { x0: -4, x1: 122.8, y0: -76.1, y1: 4 } );
  assert.deepEqual( hiddenArea( { x0: 0, x1: 10, y0: 0, y1: 10 }, { x: -5, y: 6 }, 0 ), { x0: -5, x1: 10, y0: 0, y1: 16 } );
} );

test( 'a caption clear of every device stays at the 2D caption place', () => {
  assert.deepEqual( placeLabel( { cx: -200, cy: 150, w: 100, h: 27 }, [ { x0: 0, x1: 100, y0: 0, y1: 50 } ], BOARD ), { cx: -200, cy: 150 } );
} );

test( 'a caption under a device moves to the nearest clear side; the board edge rules out sides that do not fit', () => {
  // detector body hidden area x -4 .. 122.8, y -76.1 .. 4; caption 120 x 27 centred under it at (42, -60)
  const det = hiddenArea( { x0: 0, x1: 85, y0: -50, y1: 0 }, { x: 33.8, y: -22.1 }, 4 );
  const label = { cx: 42, cy: -60, w: 120, h: 27 };
  // a deep board: just below the hidden area (cy -76.1 - 13.5 = -89.6) is nearest (29.6 away; left would be 106)
  assert.deepEqual( placeLabel( label, [ det ], BOARD ), { cx: 42, cy: -89.6 } );
  // the real bench: the board ends 44 below the body (y -94), too little for the shadow and the caption -> beside it, on the left
  // (the right side is past the board edge at 111, the top of this board is the body's top)
  assert.deepEqual( placeLabel( label, [ det ], { x0: -300, x1: 111, y0: -94, y1: 4 } ), { cx: -64, cy: -60 } );
} );

test( 'two devices side by side: a step beside the first that lands on the second is not taken; nothing clear -> null', () => {
  const a = { x0: 0, x1: 50, y0: 0, y1: 50 }, b = { x0: -130, x1: -1, y0: 0, y1: 50 };
  // a board strip as tall as the devices: caption 40 x 20 at (25, 25): left of a (cx -20) lands on b, left of b (cx -150) is 175 away;
  // right of a (cx 70) is clear and nearest
  assert.deepEqual( placeLabel( { cx: 25, cy: 25, w: 40, h: 20 }, [ a, b ], { x0: -300, x1: 300, y0: 0, y1: 50 } ), { cx: 70, cy: 25 } );
  // with room below, just under a (cy -10, 35 away) is nearer still
  assert.deepEqual( placeLabel( { cx: 25, cy: 25, w: 40, h: 20 }, [ a, b ], BOARD ), { cx: 25, cy: -10 } );
  // a board no bigger than the two devices: no clear place
  assert.equal( placeLabel( { cx: 25, cy: 25, w: 40, h: 20 }, [ a, b ], { x0: -130, x1: 50, y0: 0, y1: 50 } ), null );
} );

test( 'a caption a little wider than the board where it sits slides along the edge; a wider-than-board caption is not slid', () => {
  // the vertical detector's caption: 146 wide, centred so its right end sticks 4.5 past the board edge -> slid 4.5 left
  assert.deepEqual( placeLabel( { cx: 200, cy: 150, w: 146, h: 27 }, [], { x0: -300, x1: 268.5, y0: -200, y1: 200 } ), { cx: 195.5, cy: 150 } );
  assert.equal( placeLabel( { cx: 0, cy: 0, w: 700, h: 27 }, [], BOARD ), null );
} );

// QA round 5: on a phone the board captions were about 5 px tall. growPlacement grows every caption by one factor, as far as the board
// leaves room beside the devices and the other captions. Checked against the rectangles themselves (independent of the search).
const rectOf = ( c, w, h ) => ( { x0: c.cx - w / 2, x1: c.cx + w / 2, y0: c.cy - h / 2, y1: c.cy + h / 2 } );
const legal = ( items, blocked, board, g, places ) => {
  const rs = places.map( ( c, i ) => rectOf( c, items[ i ].w * g, items[ i ].h * g ) );
  rs.forEach( ( r, i ) => {
    assert.ok( r.x0 >= board.x0 - 1e-9 && r.x1 <= board.x1 + 1e-9 && r.y0 >= board.y0 - 1e-9 && r.y1 <= board.y1 + 1e-9, `caption ${i} inside the board` );
    for ( const b of blocked ) { assert.ok( !overlaps( r, b ), `caption ${i} clear of the devices` ); }
    for ( let j = 0; j < i; j++ ) { assert.ok( !overlaps( r, rs[ j ] ), `captions ${j} and ${i} apart` ); }
  } );
};
const DEVICES = [ { x0: -60, x1: 60, y0: -40, y1: 40 }, { x0: 150, x1: 250, y0: 80, y1: 160 } ];
const CAPS = [ { cx: 0, cy: 0, w: 90, h: 27 }, { cx: 200, cy: 60, w: 120, h: 27 }, { cx: -200, cy: -150, w: 60, h: 27 } ];

test( 'growPlacement: no growth needed gives exactly placeLabel\'s own places', () => {
  const r = growPlacement( CAPS, DEVICES, BOARD, 1 );
  assert.equal( r.g, 1 );
  assert.deepEqual( r.places, CAPS.map( c => placeLabel( c, DEVICES, BOARD ) ) );
  assert.deepEqual( placeAll( CAPS, DEVICES, BOARD, 0.5 ), r.places, 'g <= 1 is the authored layout' );
} );

test( 'growPlacement: on a roomy board the captions grow by the whole factor asked, clear of devices, each other and the edge', () => {
  const r = growPlacement( CAPS, DEVICES, BOARD, 1.8 );
  assert.equal( r.g, 1.8 );
  legal( CAPS, DEVICES, BOARD, r.g, r.places );
} );

test( 'growPlacement: a crowded board stops at the largest factor that still fits (one step more does not)', () => {
  const small = { x0: -150, x1: 150, y0: -110, y1: 110 };
  const r = growPlacement( CAPS.slice( 0, 2 ).map( c => ( { ...c, cx: c.cx / 2, cy: c.cy / 2 } ) ), [ DEVICES[ 0 ] ], small, 3 );
  assert.ok( r.g > 1 && r.g < 3, `g ${r.g}` );
  const items = CAPS.slice( 0, 2 ).map( c => ( { ...c, cx: c.cx / 2, cy: c.cy / 2 } ) );
  legal( items, [ DEVICES[ 0 ] ], small, r.g, r.places );
  assert.equal( placeAll( items, [ DEVICES[ 0 ] ], small, Math.round( ( r.g + 0.1 ) * 1000 ) / 1000 ), null );
} );

test( 'growPlacement: bad need never shrinks; MIN_EM_PX keeps Hangul glyphs >= 10 px', () => {
  for ( const bad of [ NaN, -2, 0, Infinity ] ) { assert.equal( growPlacement( CAPS, DEVICES, BOARD, bad ).g, 1 ); }
  assert.ok( MIN_EM_PX * 0.85 >= 10 );
} );
