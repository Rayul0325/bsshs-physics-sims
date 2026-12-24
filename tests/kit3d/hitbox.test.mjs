// V15 hitbox: the pure helpers (mask dilation and comparison, the verdict), the pick yield of the kit (a hidden 2D node gives way to
// the controls drawn over the canvas) and the truth.json rows that describe them. The browser run is in browser.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dilate, compareMasks, verdict, maskOf, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';
import { makePickYield } from '../../kit3d/runtime/sim.mjs';
import { validateTruth } from '../../kit3d/truth.mjs';
import { pickableMeshes } from '../../kit3d/runtime/input.mjs';

/** A cols x rows grid with a filled rectangle [x0, x1) x [y0, y1). */
const rect = ( cols, rows, x0, y0, x1, y1 ) => { const m = new Uint8Array( cols * rows ); for ( let j = y0; j < y1; j++ ) { for ( let i = x0; i < x1; i++ ) { m[ j * cols + i ] = 1; } } return m; };

test( 'dilate grows a mask by a Chebyshev radius and leaves r = 0 alone', () => {
  const m = rect( 9, 9, 4, 4, 5, 5 );
  assert.equal( dilate( m, 9, 9, 0 ), m );
  const d = dilate( m, 9, 9, 2 );
  assert.equal( d.reduce( ( a, b ) => a + b, 0 ), 25 );
  assert.equal( d[ 2 * 9 + 2 ], 1 ); assert.equal( d[ 1 * 9 + 1 ], 0 );
} );

test( 'compareMasks: identical shapes match, a shape off by less than the tolerance still matches, a shape off by more does not', () => {
  const n = 40, seen = rect( n, n, 10, 10, 30, 20 );
  const same = compareMasks( { seen, grab: seen, grabTouch: seen, cols: n, rows: n, cell: 4, tolPx: 4 } );
  assert.equal( same.missing + same.extra + same.touchMissing, 0 ); assert.equal( same.share, 0 );
  const near = compareMasks( { seen, grab: rect( n, n, 11, 10, 31, 20 ), cols: n, rows: n, cell: 4, tolPx: 4 } ); // one cell = 4 px off
  assert.equal( near.share, 0 );
  const far = compareMasks( { seen, grab: rect( n, n, 14, 10, 34, 20 ), cols: n, rows: n, cell: 4, tolPx: 4 } ); // four cells = 16 px off
  assert.ok( far.missing > 0 && far.extra > 0 && far.share > HITBOX_DEFAULTS.maxShare );
  assert.equal( far.missingPx, far.missing * 16 );
} );

test( 'compareMasks: a grab area with nothing seen under it is all "extra", a seen shape nobody can grab is all "missing"', () => {
  const n = 30, shape = rect( n, n, 5, 5, 15, 15 ), none = new Uint8Array( n * n );
  const phantom = compareMasks( { seen: none, grab: shape, cols: n, rows: n, cell: 8, tolPx: 4 } );
  assert.equal( phantom.extra, 100 ); assert.equal( phantom.missing, 0 ); assert.equal( phantom.share, 1 );
  const dead = compareMasks( { seen: shape, grab: none, grabTouch: none, cols: n, rows: n, cell: 8, tolPx: 4 } );
  assert.equal( dead.missing, 100 ); assert.equal( dead.touchMissing, 100 );
} );

test( 'touch is forgiving: a touch area wider than the picture is fine, a picture wider than the touch area is not', () => {
  const n = 40, seen = rect( n, n, 10, 10, 20, 20 );
  const wide = compareMasks( { seen, grab: seen, grabTouch: rect( n, n, 5, 5, 25, 25 ), cols: n, rows: n, cell: 4, tolPx: 4 } );
  assert.equal( wide.touchMissing, 0 );
  const narrow = compareMasks( { seen, grab: seen, grabTouch: rect( n, n, 14, 14, 16, 16 ), cols: n, rows: n, cell: 4, tolPx: 4 } );
  assert.ok( narrow.touchMissing > 0 );
} );

test( 'verdict: share against the limit, skipped when nothing is there, an object that is only seen (or only grabbable) fails', () => {
  const t = { maxShare: 0.04, minCells: 6 };
  assert.equal( verdict( { seenCells: 0, grabCells: 0, missing: 0, extra: 0, touchMissing: 0, share: 0 }, t ).skipped, true );
  assert.equal( verdict( { seenCells: 100, grabCells: 100, missing: 2, extra: 1, touchMissing: 0, share: 0.03 }, t ).ok, true );
  assert.equal( verdict( { seenCells: 100, grabCells: 100, missing: 6, extra: 1, touchMissing: 0, share: 0.07 }, t ).ok, false );
  assert.equal( verdict( { seenCells: 100, grabCells: 100, missing: 0, extra: 0, touchMissing: 50, share: 0 }, t ).ok, false, 'touch cannot grab what is seen' );
  assert.equal( verdict( { seenCells: 100, grabCells: 0, missing: 100, extra: 0, touchMissing: 100, share: 1 }, t ).ok, false );
  assert.equal( verdict( { seenCells: 0, grabCells: 100, missing: 0, extra: 100, touchMissing: 0, share: 1 }, t ).ok, false );
} );

test( 'maskOf turns the page strings back into masks', () => { assert.deepEqual( [ ...maskOf( '0110' ) ], [ 0, 1, 1, 0 ] ); } );

/** Fake scenery: a Bounds-like box, a Shape class that records rect() calls and a node with the methods makePickYield uses. */
// `containsPoint` is what scenery's picker asks (the kit's yield area overrides it on the instance); `contains( x, y )` is the tests' spelling
class FakeShape {
  constructor() { this.rects = []; } rect( x, y, w, h ) { this.rects.push( { x, y, w, h } ); return this; }
  containsPoint( p ) { return this.rects.some( r => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h ); }
  contains( px, py ) { return this.containsPoint( { x: px, y: py } ); }
  get bounds() { const r = this.rects; return { minX: Math.min( ...r.map( q => q.x ) ), minY: Math.min( ...r.map( q => q.y ) ), maxX: Math.max( ...r.map( q => q.x + q.w ) ), maxY: Math.max( ...r.map( q => q.y + q.h ) ) }; }
}
const box = ( minX, minY, maxX, maxY ) => ( { minX, minY, maxX, maxY } );
const fakeNode = ( b, { visible = true, withShape = false } = {} ) => ( {
  visible, localBounds: b, mouseArea: null, touchArea: null, pickable: null, children: withShape ? [ { _shape: new FakeShape(), children: [], pickable: null } ] : [],
  localToGlobalBounds: x => x, globalToLocalBounds: x => x
} );

test( 'makePickYield: no overlapping control leaves PhET\'s own areas, an overlap cuts the control out of both areas, restore puts them back', () => {
  const magnet = fakeNode( box( -70, -16, 74, 16 ), { withShape: true } );
  const far = fakeNode( box( 200, 200, 260, 240 ) ), near = fakeNode( box( 20, -40, 60, 0 ) );
  const y = makePickYield( [ { node: magnet, yieldTo: [ far ] } ] );
  y.apply();
  assert.equal( magnet.mouseArea, null ); assert.equal( magnet.touchArea, null );
  const y2 = makePickYield( [ { node: magnet, yieldTo: [ far, near ] } ] );
  y2.apply();
  assert.ok( magnet.mouseArea instanceof FakeShape );
  assert.equal( magnet.mouseArea.contains( 0, 0 ), true, 'free part of the magnet is still grabbable' );
  assert.equal( magnet.mouseArea.contains( 40, -10 ), false, 'the part under the control is not' );
  assert.equal( magnet.mouseArea.contains( 40, 10 ), true, 'below the control it is' );
  assert.equal( magnet.touchArea.contains( 40, -10 ), false, 'touch gives way as well' );
  assert.equal( magnet.touchArea.contains( 0, 24 ), true, 'the touch margin outside the picture stays' );
  assert.equal( magnet.children[ 0 ].pickable, false, 'scenery tests children first: the art must not pick while the areas are in force' );
  y2.restore();
  assert.equal( magnet.mouseArea, null ); assert.equal( magnet.touchArea, null ); assert.equal( magnet.children[ 0 ].pickable, null );
  near.visible = false; y2.apply();
  assert.equal( magnet.mouseArea, null, 'a hidden control takes nothing' );
} );

test( 'makePickYield: moving the control away gives the node its own areas back without restore()', () => {
  const magnet = fakeNode( box( 0, 0, 100, 30 ), { withShape: true } ), ctl = fakeNode( box( 40, 0, 60, 30 ) );
  const y = makePickYield( [ { node: magnet, yieldTo: [ ctl ] } ] );
  y.apply(); assert.ok( magnet.mouseArea );
  ctl.localBounds = box( 300, 0, 320, 30 ); y.apply();
  assert.equal( magnet.mouseArea, null ); assert.equal( magnet.touchArea, null ); assert.equal( magnet.children[ 0 ].pickable, null );
} );

test( 'pickableMeshes: solid, visible meshes only (no hidden, no noPick, no see-through, decals stay with their mesh)', () => {
  const mesh = ( o = {} ) => ( { isMesh: true, visible: true, userData: {}, children: [], material: { transparent: false, opacity: 1 }, ...o } );
  const solid = mesh(), hidden = mesh( { visible: false } ), flagged = mesh( { userData: { noPick: true } } );
  const glass = mesh( { material: { transparent: true, opacity: 0.3 } } ), decal = mesh( { material: { transparent: true, opacity: 1, map: {} } } );
  const hiddenParent = { visible: false, userData: {}, children: [ mesh() ] };
  const root = { visible: true, userData: {}, children: [ solid, hidden, flagged, glass, decal, hiddenParent ] };
  assert.deepEqual( pickableMeshes( root ), [ solid ] );
} );

test( 'truth.json: hitbox and pickYield rows are validated', () => {
  const base = JSON.parse( JSON.stringify( { schemaVersion: 1, simId: 'x', orbit: 'interactive', toggle: { corner: 'bottom-left' }, screens: [ { index: 0, readPaths: {}, nodes: { a: { path: [ 0 ] }, b: { path: [ 1 ] } }, objects: [], pickYield: [ { node: 'a', yieldTo: [ 'b' ] } ] } ],
    operations: [ 'drag', 'tab-order', 'focus-highlight', 'home-back', 'screens', 'reset-all', 'pause', 'zoom', 'resize', 'touch', 'pinch', 'view-switch', 'no-cover' ].map( op => ( { op, na: 'x' } ) ) } ) );
  assert.deepEqual( validateTruth( base ), [] );
  const withRow = row => { const t = JSON.parse( JSON.stringify( base ) ); t.operations.push( row ); return validateTruth( t ); };
  assert.deepEqual( withRow( { op: 'hitbox', tolPx: 4, maxShare: 0.04, step: 10, views: [ { mode: 'fixed' }, { mode: 'orbit', yaw: 0.5 } ], poses: [ { name: 'start' }, { name: 'p', set: { 'a.b': 1 } } ] } ), [] );
  assert.ok( withRow( { op: 'hitbox', maxShare: -1 } ).some( m => m.includes( 'maxShare' ) ) );
  assert.ok( withRow( { op: 'hitbox', views: [ { mode: 'sideways' } ] } ).some( m => m.includes( 'views' ) ) );
  assert.ok( withRow( { op: 'hitbox', poses: [ { set: {} } ] } ).some( m => m.includes( 'poses' ) ) );
  const bad = JSON.parse( JSON.stringify( base ) ); bad.screens[ 0 ].pickYield = [ { node: 'a', yieldTo: [ 'zzz' ] } ];
  assert.ok( validateTruth( bad ).some( m => m.includes( 'pickYield' ) ) );
  const empty = JSON.parse( JSON.stringify( base ) ); empty.screens[ 0 ].pickYield = [ { node: 'a', yieldTo: [] } ];
  assert.ok( validateTruth( empty ).some( m => m.includes( 'pickYield' ) ) );
} );
