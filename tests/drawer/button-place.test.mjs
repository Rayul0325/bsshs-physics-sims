// Where the closed 수업 서랍 open button goes (drawer/core.js placeButton): its CSS place when that covers nothing, else the first
// free whole-pixel place along the window edges in a fixed order (QA round 17/18: the tab covered sliders and radio buttons on short
// phones held sideways and at 1024x768). Pure: the runtime collects the obstacles (drawer/runtime.js buttonObstacles).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../drawer/core.js';

const C = globalThis.BsshsDrawerCore;
const R = ( left, top, right, bottom ) => ( { left, top, right, bottom } );
const side = ( obstacles, box = { x: 524, y: 138, w: 44, h: 44 } ) => C.placeButton( { width: 568, height: 320, mode: 'side', box, obstacles } );
const overlaps = ( p, box, r ) => Math.min( p.x + box.w, r.right ) - Math.max( p.x, r.left ) > 0 && Math.min( p.y + box.h, r.bottom ) - Math.max( p.y, r.top ) > 0;

test( 'BP1 a free CSS place is kept (preferred, on the right edge)', () => {
  assert.deepEqual( side( [ R( 0, 0, 100, 100 ) ] ), { x: 524, y: 138, edge: 'right', preferred: true } );
  // touching an obstacle edge is not covering it
  assert.equal( side( [ R( 400, 100, 524, 300 ), R( 524, 182, 568, 200 ) ] ).preferred, true );
} );

test( 'BP2 a covered CSS place moves along the right edge to the nearest free height (up before down at the same distance)', () => {
  // a slider panel over y 100..200 at the right edge: nearest free tops are 56 (up, distance 82) and 200 (down, distance 62)
  const p = side( [ R( 500, 100, 560, 200 ) ] );
  assert.deepEqual( p, { x: 524, y: 200, edge: 'right', preferred: false } );
  // symmetric gap: up wins
  assert.equal( side( [ R( 500, 130, 560, 190 ) ], { x: 524, y: 138, w: 44, h: 44 } ).y, 86 );
} );

test( 'BP3 a right edge full of controls: the top edge (right to left), then the left edge, then the bottom edge', () => {
  const rightColumn = R( 450, 0, 568, 320 );
  assert.deepEqual( side( [ rightColumn ] ), { x: 406, y: 0, edge: 'top', preferred: false } );
  const topRow = R( 0, 0, 568, 30 );
  const left = side( [ rightColumn, topRow ] );
  assert.equal( left.x, 0 ); assert.equal( left.edge, 'left' ); assert.equal( left.y, 138 );
  const leftColumn = R( 0, 0, 60, 320 );
  const bottom = side( [ rightColumn, R( 0, 0, 568, 200 ), leftColumn ] );
  assert.deepEqual( bottom, { x: 406, y: 276, edge: 'bottom', preferred: false } );
} );

test( 'BP4 no free place anywhere: null (the runtime keeps the CSS place)', () => {
  assert.equal( side( [ R( 0, 0, 568, 320 ) ] ), null );
  assert.equal( C.placeButton( { width: 30, height: 30, mode: 'side', box: { x: 0, y: 0, w: 44, h: 44 }, obstacles: [] } ), null );
} );

test( 'BP5 sheet (portrait phone): the top row first (right to left), then the right edge', () => {
  const box = { x: 286, y: 12, w: 104, h: 44 };
  const at = o => C.placeButton( { width: 390, height: 844, mode: 'sheet', box, obstacles: o } );
  assert.deepEqual( at( [] ), { x: 286, y: 12, edge: 'right', preferred: true } );
  assert.deepEqual( at( [ R( 330, 10, 390, 40 ) ] ), { x: 226, y: 12, edge: 'none', preferred: false } );
  const p = at( [ R( 0, 0, 390, 60 ) ] );
  assert.deepEqual( p, { x: 286, y: 60, edge: 'right', preferred: false } );
} );

test( 'BP6 the answer never overlaps an obstacle and depends only on the inputs', () => {
  const obstacles = [ R( 423, 111, 554, 133 ), R( 423, 197, 554, 219 ), R( 458, 131, 556, 156 ), R( 541, 267, 561, 287 ), R( 507, 297, 558, 318 ) ];
  const box = { x: 524, y: 109, w: 44, h: 44 };
  const p = side( obstacles, box );
  assert.ok( p );
  assert.deepEqual( obstacles.filter( r => overlaps( p, box, r ) ), [] );
  assert.deepEqual( side( obstacles, box ), p );
} );
