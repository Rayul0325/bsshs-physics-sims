// scenes/quantum-measurement/callouts.mjs: on a phone the photons bench's captions leave the board for columns beside it (QA round 6:
// ~8 px on the board, ~100 px free each side). The plates must stay off PhET's panels, the kit's buttons, the drawer button, the
// bench and each other, inside the display, in their devices' top-to-bottom order. Replayed on the layout inputs recorded live
// (callout-frames.json) and on made-up crowded columns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeSpan, stackColumn, layoutCallouts, wrapWords } from '../../../scenes/quantum-measurement/callouts.mjs';

const { frames } = JSON.parse( readFileSync( new URL( './callout-frames.json', import.meta.url ), 'utf8' ) );
const hit = ( a, b ) => Math.min( a.x1, b.x1 ) - Math.max( a.x0, b.x0 ) > 0.5 && Math.min( a.y1, b.y1 ) - Math.max( a.y0, b.y0 ) > 0.5;
const box = p => ( { x0: p.x - p.w / 2, x1: p.x + p.w / 2, y0: p.y - p.h / 2, y1: p.y + p.h / 2 } );

test( 'recorded phone frames: every caption placed, clear of blocked boxes, the bench and each other, inside the display, order kept', () => {
  assert.equal( frames.length, 3 );
  for ( const f of frames ) {
    const items = Object.entries( f.anchors ).map( ( [ id, a ] ) => ( { id, anchor: a } ) );
    const res = layoutCallouts( { view: f.view, blocked: f.blocked, bench: f.bench, items, size: id => f.sizes[ id ] } );
    assert.ok( res, `${f.name}: laid out` );
    const ids = Object.keys( f.anchors );
    assert.deepEqual( Object.keys( res ).sort(), ids.slice().sort(), f.name );
    const boxes = ids.map( id => ( { id, ...box( res[ id ] ) } ) );
    for ( let i = 0; i < boxes.length; i++ ) {
      const a = boxes[ i ];
      for ( let j = i + 1; j < boxes.length; j++ ) { assert.ok( !hit( a, boxes[ j ] ), `${f.name}: ${a.id} on ${boxes[ j ].id}` ); }
      for ( const b of f.blocked ) { assert.ok( !hit( a, b ), `${f.name}: ${a.id} under ${JSON.stringify( b )}` ); }
      assert.ok( !hit( a, f.bench ), `${f.name}: ${a.id} on the bench` );
      assert.ok( a.x0 >= f.view.x0 && a.x1 <= f.view.x1 && a.y0 >= f.view.y0 && a.y1 <= f.view.y1, `${f.name}: ${a.id} outside` );
    }
    for ( const side of [ 'left', 'right' ] ) { // leader lines do not cross: plates in a column follow their anchors' heights
      const col = ids.filter( id => res[ id ].side === side ).sort( ( p, q ) => f.anchors[ p ].y - f.anchors[ q ].y );
      for ( let i = 1; i < col.length; i++ ) { assert.ok( res[ col[ i ] ].y > res[ col[ i - 1 ] ].y, `${f.name} ${side}: order` ); }
    }
  }
} );

test( 'recorded phone frames: each caption sits in the column on its device\'s side of the bench (short leader lines)', () => {
  for ( const f of frames ) {
    const items = Object.entries( f.anchors ).map( ( [ id, a ] ) => ( { id, anchor: a } ) );
    const res = layoutCallouts( { view: f.view, blocked: f.blocked, bench: f.bench, items, size: id => f.sizes[ id ] } );
    const mid = ( f.bench.x0 + f.bench.x1 ) / 2;
    for ( const { id, anchor } of items ) { assert.equal( res[ id ].side, anchor.x < mid ? 'left' : 'right', `${f.name} ${id}` ); }
  }
} );

test( 'freeSpan: the free stretch around y between boxes crossing the column, or the tallest one', () => {
  const view = { x0: 0, y0: 0, x1: 390, y1: 844 };
  const blocked = [ { x0: 0, y0: 0, x1: 390, y1: 526 }, { x0: 300, y0: 600, x1: 390, y1: 640 }, { x0: 0, y0: 815, x1: 390, y1: 844 } ];
  assert.deepEqual( freeSpan( 0, 100, 650, view, blocked ), { y0: 526, y1: 815 } );
  assert.deepEqual( freeSpan( 290, 386, 700, view, blocked ), { y0: 640, y1: 815 } );
  assert.deepEqual( freeSpan( 290, 386, 300, view, blocked ), { y0: 640, y1: 815 } ); // y blocked: the tallest
  assert.equal( freeSpan( 0, 100, 10, view, [ { x0: 0, y0: 0, x1: 390, y1: 844 } ] ), null );
} );

test( 'stackColumn: crowded anchors spread without overlap inside the column, in order; too many do not fit', () => {
  const col = { x0: 280, x1: 386, y0: 530, y1: 810 };
  const items = [ 0, 1, 2, 3, 4 ].map( i => ( { id: `c${i}`, anchorY: 700 + i * 3, w: 80, h: 40 } ) );
  const at = stackColumn( items, col, 'right' );
  const ys = items.map( it => at[ it.id ].y );
  for ( let i = 1; i < ys.length; i++ ) { assert.ok( ys[ i ] - ys[ i - 1 ] >= 40 + 6 - 1e-9, `gap ${i}` ); }
  assert.ok( ys[ 0 ] - 20 >= col.y0 && ys[ 4 ] + 20 <= col.y1 );
  assert.ok( items.every( it => at[ it.id ].x - 40 === col.x0 ), 'hugs the bench side' );
  assert.equal( stackColumn( [ ...items, ...items.map( it => ( { ...it, id: it.id + 'b' } ) ) ], col, 'right' ), null );
  assert.equal( stackColumn( [ { id: 'w', anchorY: 600, w: 200, h: 20 } ], col, 'left' ), null );
} );

test( 'wrapWords: lines fit the width, words kept whole and in order', () => {
  const width = s => s.length * 10;
  assert.deepEqual( wrapWords( '수직의 편광 검출기', 70, width ), [ '수직의 편광', '검출기' ] );
  assert.deepEqual( wrapWords( '거울', 70, width ), [ '거울' ] );
  assert.deepEqual( wrapWords( '아주아주긴단어하나', 30, width ), [ '아주아주긴단어하나' ] );
} );

test( 'layoutCallouts: a column too short for its captions passes the one nearest the bench middle to the other side', () => {
  const view = { x0: 0, y0: 0, x1: 390, y1: 844 }, bench = { x0: 110, y0: 560, x1: 275, y1: 760 };
  const blocked = [ { x0: 0, y0: 0, x1: 390, y1: 600 }, { x0: 0, y0: 720, x1: 390, y1: 844 } ]; // 120 px free: three 40 px plates do not fit
  const items = [ 120, 130, 180 ].map( ( x, i ) => ( { id: `d${i}`, anchor: { x, y: 640 + i * 20 } } ) );
  const res = layoutCallouts( { view, blocked, bench, items, size: () => ( { w: 90, h: 40 } ) } );
  assert.ok( res );
  assert.equal( res.d2.side, 'right' ); // nearest the middle (192.5)
  assert.equal( res.d0.side, 'left' ); assert.equal( res.d1.side, 'left' );
} );
