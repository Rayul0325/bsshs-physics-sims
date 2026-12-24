// scenes/bsshs-photoelectric/readout-callout.mjs: on a phone in 「돌려 보기」 the supply's printed 3D readout is ~4 px (QA round 8b), so
// the same PhET text goes on a plate beside the bench. The text must be the meter's own (never re-formatted), the plate must show only
// in portrait 「돌려 보기」 while the 3D digits are under 12 px, and it must stay off PhET's panels, the kit's buttons, the drawer button
// and the bench. Layout replayed on inputs recorded live (readout-frames.json) and on made-up ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readoutText, readoutNumber, glyphScreenPx, showReadout, freeSpans, placeReadout, leaderEnd, MIN_DIGIT_PX, PORTRAIT_RATIO } from '../../../scenes/bsshs-photoelectric/readout-callout.mjs';

const { frames } = JSON.parse( readFileSync( new URL( './readout-frames.json', import.meta.url ), 'utf8' ) );
const hit = ( a, b ) => Math.min( a.x1, b.x1 ) - Math.max( a.x0, b.x0 ) > 0.5 && Math.min( a.y1, b.y1 ) - Math.max( a.y0, b.y0 ) > 0.5;
const box = p => ( { x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y - p.h / 2, y1: p.y + p.h / 2 } );

test( 'readout text: the meter\'s own parts on one line, PhET\'s value string untouched (3.00 V, -1.25 V, 8.60 V)', () => {
  assert.equal( readoutText( [ '전원 장치', '3.00 V' ] ), '전원 장치 3.00 V' );
  assert.equal( readoutText( [ '전원 장치', '-1.25 V' ] ), '전원 장치 -1.25 V' );
  assert.equal( readoutText( [ '전원 장치', '8.60 V' ] ), '전원 장치 8.60 V' );
  assert.equal( readoutText( [ '전원  장치 ', ' 0.00 V' ] ), '전원 장치 0.00 V' ); // white space as the 3D label shows it, collapsed
} );

test( 'readout text: PhET\'s bidi marks around an embedded value are dropped (the plate shows no stray glyphs)', () => {
  assert.equal( readoutText( [ '전원 장치', '\u202a-1.25\u202c V' ] ), '전원 장치 -1.25 V' );
  assert.equal( readoutText( [ '\u2066전원 장치\u2069', '3.00 V' ] ), '전원 장치 3.00 V' );
} );

test( 'readout text: an empty part (a string not loaded yet) leaves no double space', () => {
  assert.equal( readoutText( [ '', '3.00 V' ] ), '3.00 V' );
  assert.equal( readoutText( [ '전원 장치', '' ] ), '전원 장치' );
  assert.equal( readoutText( [] ), '' );
} );

test( 'readout number: the signed value in the text (the checks compare it with the model and PhET\'s control readout)', () => {
  assert.equal( readoutNumber( '전원 장치 3.00 V' ), 3 );
  assert.equal( readoutNumber( '전원 장치 -1.25 V' ), -1.25 );
  assert.equal( readoutNumber( '전원 장치 \u22121.25 V' ), -1.25 );
  assert.equal( readoutNumber( '전원 장치' ), null );
} );

test( 'glyph height on screen: canvas glyph share of the sprite height over world units per px', () => {
  assert.equal( glyphScreenPx( 32, 128, 32, 2 ), 4 );      // 32/128 of a 32-unit sprite at 2 units/px
  assert.equal( glyphScreenPx( 32, 128, 32, 0.5 ), 16 );
  assert.equal( glyphScreenPx( 32, 0, 32, 1 ), 0 );
  assert.equal( glyphScreenPx( 32, 128, 32, 0 ), 0 );
} );

const tall = { mode: 'orbit', W: 390, H: 844, digitPx: 3.67, text: '전원 장치 3.00 V' };
test( 'show rule: portrait 「돌려 보기」 with 3D digits under 12 px shows the plate (recorded 390x844: 3.67 px; 390x740: 3.19 px)', () => {
  assert.equal( showReadout( tall ), true );
  assert.equal( showReadout( { ...tall, H: 740, digitPx: 3.19 } ), true );
} );
test( 'show rule guard 1: only in 「돌려 보기」 (고정 has the 2D readout on screen; 2D has no 3D)', () => {
  assert.equal( showReadout( { ...tall, mode: 'fixed' } ), false );
  assert.equal( showReadout( { ...tall, mode: 'flat' } ), false );
} );
test( 'show rule guard 2: only on a tall display (the kit\'s height > width x 1.15); 1280x800 orbit keeps the 3D label', () => {
  assert.equal( PORTRAIT_RATIO, 1.15 );
  assert.equal( showReadout( { ...tall, W: 1280, H: 800, digitPx: 6.34 } ), false );
  assert.equal( showReadout( { ...tall, W: 600, H: 690 } ), false );   // exactly 1.15: not tall
  assert.equal( showReadout( { ...tall, W: 600, H: 691 } ), true );
} );
test( 'show rule guard 3: only while the 3D digits are under 12 px (zoomed in far enough, the 3D label is readable itself)', () => {
  assert.equal( MIN_DIGIT_PX, 12 );
  assert.equal( showReadout( { ...tall, digitPx: 12 } ), false );
  assert.equal( showReadout( { ...tall, digitPx: 30 } ), false );
  assert.equal( showReadout( { ...tall, digitPx: 11.99 } ), true );
  assert.equal( showReadout( { ...tall, digitPx: NaN } ), false );
} );
test( 'show rule guard 4: no plate without a readout text', () => {
  assert.equal( showReadout( { ...tall, text: '' } ), false );
} );

test( 'recorded phone frames: the plate is placed, beside the bench on the anchor\'s side, off every blocked box and the bench, inside the view', () => {
  assert.equal( frames.length, 2 );
  for ( const f of frames ) {
    const r = placeReadout( { view: f.view, blocked: f.blocked, bench: f.bench, anchor: f.anchor, w: f.plate.w, h: f.plate.h } );
    assert.ok( r, `${f.name}: placed` );
    const b = box( r );
    for ( const q of f.blocked ) { assert.ok( !hit( b, q ), `${f.name}: under ${JSON.stringify( q )}` ); }
    assert.ok( !hit( b, f.bench ), `${f.name}: on the bench` );
    assert.ok( b.x0 >= f.view.x0 && b.x1 <= f.view.x1 && b.y0 >= f.view.y0 && b.y1 <= f.view.y1, `${f.name}: outside` );
    assert.equal( r.side, 'left', f.name );
    assert.ok( Math.abs( r.y - f.anchor.y ) < 10, `${f.name}: leader short (plate centre ${r.y}, anchor ${f.anchor.y})` );
  }
} );

const view = { x0: 0, y0: 0, x1: 390, y1: 844 }, bench = { x0: 200, y0: 60, x1: 380, y1: 260 };
test( 'placement guard: a column narrower than the plate is not used (the plate goes to the other side or nowhere)', () => {
  const narrow = { x0: 120, y0: 60, x1: 380, y1: 260 };
  assert.equal( placeReadout( { view, blocked: [], bench: narrow, anchor: { x: 150, y: 200 }, w: 140, h: 30 } ), null );
} );
test( 'placement guard: a free stretch shorter than the plate plus margins is not used', () => {
  // free at the anchor only between 170 and 200 (30 px < 30 + 2 x 4): the plate goes to the next stretch that fits (210..400)
  const blocked = [ { x0: 0, y0: 0, x1: 390, y1: 170 }, { x0: 0, y0: 200, x1: 390, y1: 210 }, { x0: 0, y0: 400, x1: 390, y1: 844 } ];
  const r = placeReadout( { view, blocked, bench, anchor: { x: 250, y: 185 }, w: 140, h: 30 } );
  assert.ok( r );
  assert.ok( r.y - 15 >= 214 && r.y + 15 <= 396, `y ${r.y}` );
} );
test( 'placement: of the stretches that fit, the nearest to the anchor wins, not the tallest (QA r8 bug: the plate jumped to the top)', () => {
  // the 2D supply box of 「고정」 used to block the anchor's height; a tall free stretch far above must not win over a near one
  const blocked = [ { x0: 0, y0: 60, x1: 390, y1: 157 }, { x0: 0, y0: 207, x1: 390, y1: 247 }, { x0: 0, y0: 290, x1: 390, y1: 844 } ];
  const r = placeReadout( { view, blocked, bench, anchor: { x: 280, y: 242 }, w: 140, h: 30 } );
  assert.ok( r );
  assert.equal( r.y, 247 + 4 + 15 ); // the 247..290 stretch (24 px off the anchor) beats 157..207 (54 px) and 0..60 (201 px)
} );
test( 'placement: the anchor\'s side first, the other side when that one has no room', () => {
  const left = placeReadout( { view, blocked: [], bench, anchor: { x: 250, y: 200 }, w: 140, h: 30 } );
  assert.equal( left.side, 'left' );
  assert.ok( left.x + left.w / 2 <= bench.x0 - 6 + 1e-9 );
  const mid = { x0: 150, y0: 60, x1: 230, y1: 260 }; // both columns wide enough; the left one is covered top to bottom (a PhET panel)
  const blocked = [ { x0: 0, y0: 0, x1: 144, y1: 844 } ];
  const right = placeReadout( { view, blocked, bench: mid, anchor: { x: 160, y: 200 }, w: 140, h: 30 } );
  assert.equal( right.side, 'right' );
  assert.ok( right.x - right.w / 2 >= mid.x1 + 6 - 1e-9 );
} );
test( 'free stretches: blocked boxes crossing the x range cut the view\'s height; boxes beside it do not', () => {
  const s = freeSpans( 100, 200, { x0: 0, y0: 0, x1: 300, y1: 500 }, [ { x0: 50, y0: 100, x1: 150, y1: 150 }, { x0: 210, y0: 0, x1: 300, y1: 500 }, { x0: 120, y0: 140, x1: 180, y1: 200 } ] );
  assert.deepEqual( s, [ { y0: 0, y1: 100 }, { y0: 200, y1: 500 } ] );
} );

// QA r10: the leader ended on the supply's printed 3D label (its dot sat on the digits); it now ends on the case's outline
test( 'leader end: the nearest point of the case outline to the plate edge (left plate → the case\'s left edge, at the plate\'s height)', () => {
  const quad = [ { x: 240, y: 200 }, { x: 300, y: 196 }, { x: 302, y: 226 }, { x: 238, y: 230 } ]; // face corners on screen: TL, TR, BR, BL
  const e = leaderEnd( { x: 200, y: 214 }, quad );
  assert.equal( e.i, 3 ); // edge BL → TL: the left edge
  assert.ok( Math.abs( e.x - 239 ) < 1.5 && Math.abs( e.y - 214 ) < 3, JSON.stringify( e ) );
  const r = leaderEnd( { x: 340, y: 210 }, quad ); assert.equal( r.i, 1 ); // a plate on the right ends at the right edge
} );

test( 'leader end guard: a plate above the case ends on its top edge, clamped to the corner when beyond it; the end is never inside the face', () => {
  const quad = [ { x: 240, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 230 }, { x: 240, y: 230 } ];
  const top = leaderEnd( { x: 270, y: 150 }, quad ); assert.equal( top.i, 0 ); assert.deepEqual( [ top.x, top.y ], [ 270, 200 ] );
  const corner = leaderEnd( { x: 180, y: 150 }, quad ); assert.deepEqual( [ corner.x, corner.y ], [ 240, 200 ] );
  // the label sits in the face's middle (x 270, y 215): the end is on the outline, at least the face's half height from it
  for ( const from of [ { x: 200, y: 215 }, { x: 350, y: 215 }, { x: 270, y: 100 } ] ) {
    const e = leaderEnd( from, quad ); assert.ok( Math.hypot( e.x - 270, e.y - 215 ) >= 15, JSON.stringify( e ) );
  }
  assert.equal( leaderEnd( { x: 0, y: 0 }, [] ), null );
} );
