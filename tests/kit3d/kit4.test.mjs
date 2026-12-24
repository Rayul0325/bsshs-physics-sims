// The kit fixes of round 4 (scene builders' requests after kit round 3; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT4 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on fake scenery nodes;
// the rest on the real faradays-law and charges-and-fields builds with the fixture scenes of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Group, Mesh, MeshBasicMaterial, BoxGeometry } from 'three';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor, themedBuild } from './helpers.mjs';
import { makePickYield, makePoolMatcher, makeHider, touchMargin } from '../../kit3d/runtime/sim.mjs';
import { pickableMeshes } from '../../kit3d/runtime/input.mjs';
import { validateTruth, callProblems, addProblems } from '../../kit3d/truth.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyModelAdd, applyModelCall, applyModelSet, applyWrites, probePools, poolProbeArg, compareListRowAt } from '../../tools/lib/scene-page.mjs';
import { probeHitboxes, maskOf, compareMasks, verdict, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';
import { checkSceneOps } from '../../tools/check-scene-ops.mjs';
import { checkSceneTruth } from '../../tools/check-scene-truth.mjs';
import { measureFrames, frameTimeCheck } from '../../tools/check-scene-perf.mjs';

const FL = 'faradays-law', CF = 'charges-and-fields';
const SKIP_FL = skipFor( FL ), SKIP_CF = skipFor( CF );
const T = { timeout: 15 * 60 * 1000 };
let browser;

before( async () => {
  if ( SKIP_FL && SKIP_CF ) { return; }
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );

const truthOf = id => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, id, 'truth.json' ), 'utf8' ) );
const pageOf = ( id, name, v ) => scenePage( name, id, v ? makeScenes( name, id, v ) : FIXTURE_SCENES );
async function open( file, screen = 0 ) {
  const s = await openScenePage( browser, file );
  await goScreen( s.page, screen );
  return s;
}
const settle = async page => { await frames( page ); await page.waitForTimeout( 300 ); await frames( page ); };
const setMode = async ( page, m ) => { await page.evaluate( x => window.__bsshsKit.setMode( x, { persist: false } ), m ); await settle( page ); };
const charge = ( x, y, sign = 'Positive' ) => ( { factory: `add${sign}Charge`, tandem: 'chargedParticleGroupTandem', set: { positionProperty: { x, y }, isActiveProperty: true } } );
/** charges-and-fields truth without the sensors pool and its rows (variants that only add charges). */
const chargesOnly = t => {
  const s = t.screens[ 0 ];
  s.pools = s.pools.filter( p => p.id !== 'sensors' );
  s.objects = s.objects.filter( r => r.pool !== 'sensors' );
  t.states = [ { name: 'two', add: [ charge( -1, 0.5 ), charge( 1.2, -0.3, 'Negative' ) ] } ];
  t.derived = t.derived.map( d => ( d.trend ? { export: d.export, concept: '전기장' } : d ) );
  for ( const op of t.operations ) { if ( op.op === 'hitbox' ) { op.poses = [ { name: 'two', add: t.states[ 0 ].add } ]; } }
};

// ---- fake scenery -------------------------------------------------------------------------------------------------------------------
/** A kite-like Shape: rect() records rectangles, containsPoint is what scenery's picker asks. */
class FakeShape {
  constructor() { this.rects = []; }
  rect( x, y, w, h ) { this.rects.push( { x, y, w, h } ); return this; }
  containsPoint( p ) { return this.rects.some( r => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h ); }
  get bounds() { const r = this.rects; return { minX: Math.min( ...r.map( q => q.x ) ), minY: Math.min( ...r.map( q => q.y ) ), maxX: Math.max( ...r.map( q => q.x + q.w ) ), maxY: Math.max( ...r.map( q => q.y + q.h ) ) }; }
}
const box = ( minX, minY, maxX, maxY ) => ( { minX, minY, maxX, maxY } );
const fakeNode = ( b, o = {} ) => ( { visible: true, localBounds: b, mouseArea: o.mouseArea ?? null, touchArea: o.touchArea ?? null, pickable: null, parents: [],
  children: o.withShape ? [ { _shape: new FakeShape(), children: [], pickable: null } ] : o.children || [], localToGlobalBounds: x => x, globalToLocalBounds: x => x } );
const at = ( a, x, y ) => a.containsPoint( { x, y } );
const disc = ( cx, cy, r ) => ( { box: box( cx - r, cy - r, cx + r, cy + r ), has: p => Math.hypot( p.x - cx, p.y - cy ) <= r } );

/** A scenery-like tree for the in-page checker functions run in node: nodes with children, parents, translation, global = local + offset. */
class V2 { constructor( x, y ) { this.x = x; this.y = y; } }
function fakeTree( spec, parent = null, off = { x: 0, y: 0 } ) {
  const o = { x: off.x + ( spec.x || 0 ), y: off.y + ( spec.y || 0 ) };
  const n = { ...( spec.fields || {} ), opacity: spec.opacity ?? 1, visible: spec.visible ?? true, parents: parent ? [ parent ] : [], translation: new V2( 0, 0 ), children: [],
    localBounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    localToGlobalBounds: b => ( { minX: b.minX + o.x, minY: b.minY + o.y, maxX: b.maxX + o.x, maxY: b.maxY + o.y, width: b.maxX - b.minX, height: b.maxY - b.minY } ),
    localToGlobalPoint: p => new V2( p.x + o.x, p.y + o.y ) };
  n.children = ( spec.children || [] ).map( c => fakeTree( c, n, o ) );
  return n;
}
/** Installs a fake `window.phet.joist.sim` with one screen ({ model, view }) for the in-page checker functions; returns an undo. */
function fakeSim( model, view, extra = {} ) {
  const prev = globalThis.window;
  globalThis.window = { phet: { joist: { sim: { simScreens: [ { model, view } ], display: { domElement: { getBoundingClientRect: () => ( { left: 0, top: 0 } ) }, rootNode: { translation: new V2( 0, 0 ) } } } }, ...extra } };
  return () => { globalThis.window = prev; };
}

// ---- 1 pickArea ---------------------------------------------------------------------------------------------------------------------
test( 'KIT4 1a pickArea in the pick writer: an area provider replaces the node\'s areas even with no hole, holes still cut, children unpickable, PhET\'s areas restored; a plain row cannot fight it; dynamic targets', () => {
  const n = fakeNode( box( 0, 0, 100, 200 ), { withShape: true } );
  const kid = n.children[ 0 ];
  const provider = () => ( { mouse: disc( 50, 100, 10 ), touch: disc( 50, 100, 15 ), key: 'outline' } );
  const y = makePickYield( [ { node: n, yieldTo: [], area: provider } ] );
  y.apply();
  assert.ok( n.mouseArea, 'replaced with no control anywhere near' );
  assert.equal( at( n.mouseArea, 50, 100 ), true, 'inside the outline' );
  assert.equal( at( n.mouseArea, 5, 5 ), false, 'inside PhET\'s picture rectangle but outside the drawn outline: not grabbed' );
  assert.equal( at( n.mouseArea, 50, 113 ), false );
  assert.equal( at( n.touchArea, 50, 113 ), true, 'the touch outline is the dilated one' );
  assert.equal( kid.pickable, false, 'children unpickable while the outline is in force' );
  const first = n.mouseArea;
  y.apply();
  assert.equal( n.mouseArea, first, 'same key: no new Shape' );
  y.restore();
  assert.equal( n.mouseArea, null ); assert.equal( n.touchArea, null ); assert.equal( kid.pickable, null, 'restore gives PhET\'s areas and pickable back' );

  // a control over the right half cuts a hole into the outline
  const n2 = fakeNode( box( 0, 0, 100, 200 ), { withShape: true } ), ctl = fakeNode( box( 52, 0, 100, 200 ) );
  const y2 = makePickYield( [ { node: n2, yieldTo: [ ctl ], area: provider } ] );
  y2.apply();
  assert.equal( at( n2.mouseArea, 45, 100 ), true ); assert.equal( at( n2.mouseArea, 56, 100 ), false, 'under the control: not grabbed' );
  // a plain pickYield row on the same node (any order) does not overwrite the outline
  for ( const order of [ 0, 1 ] ) {
    const n3 = fakeNode( box( 0, 0, 100, 200 ), { withShape: true } ), far = fakeNode( box( 0, 0, 20, 20 ) );
    const rows = [ { node: n3, yieldTo: [ far ], area: provider }, { node: n3, yieldTo: [ far ] } ];
    const y3 = makePickYield( order ? rows.reverse() : rows );
    y3.apply();
    assert.equal( at( n3.mouseArea, 50, 150 ), false, `order ${order}: still the outline, not PhET's rectangle with a hole` );
    assert.equal( at( n3.mouseArea, 50, 100 ), true );
  }
  // dynamic targets (pool instances with a pickArea): each target gets the outline, a target that leaves gets PhET's areas back
  const a = fakeNode( box( 0, 0, 100, 200 ), { withShape: true } ), b = fakeNode( box( 0, 0, 100, 200 ), { withShape: true } );
  let list = [ a, b ];
  const y4 = makePickYield( [ { targets: () => list, yieldTo: [], area: provider } ] );
  y4.apply();
  assert.ok( a.mouseArea && b.mouseArea );
  list = [ a ]; y4.apply();
  assert.equal( b.mouseArea, null, 'released' ); assert.ok( a.mouseArea );
  // PhET's touch margin: its own touch area past its mouse area (or bounds); none without a touch area
  assert.equal( touchMargin( fakeNode( box( 0, 0, 100, 200 ) ), null, box( -10, -10, 110, 210 ) ), 10 );
  assert.equal( touchMargin( fakeNode( box( 0, 0, 100, 200 ) ), null, null ), 0 );
} );

test( 'KIT4 1b kit.register( { pickArea: true } ): in 「고정」 the hidden 2D node takes presses on the 3D outline (a ball over a bar picture), PhET\'s areas in 2D and 「돌려 보기」; V15 hitbox passes', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit4-1b', { scene: 'pick-area.scene.mjs' } );
  const { page, context, errors } = await open( file );
  const probe = () => page.evaluate( () => {
    const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ];
    const V = sim.display.rootNode.translation.constructor, lb = magnet.localBounds;
    const hit = ( x, y, touch = false ) => { const g = magnet.localToGlobalPoint( new V( x, y ) ); const t = sim.display.rootNode.hitTest( g, !touch, touch ); return !!t && t.nodes.includes( magnet ); };
    return { centre: hit( lb.centerX, lb.centerY ), corner: hit( lb.minX + 3, lb.minY + 3 ), end: hit( lb.maxX - 4, lb.centerY ), touchCentre: hit( lb.centerX, lb.centerY, true ), outline: !!magnet.__bsshsYieldKey };
  } );
  try {
    await settle( page );
    const fixed = await probe();
    assert.deepEqual( fixed, { centre: true, corner: false, end: false, touchCentre: true, outline: true }, 'fixed: the ball takes the press, the rest of the bar picture does not' );
    await setMode( page, 'flat' );
    assert.deepEqual( await probe(), { centre: true, corner: true, end: true, touchCentre: true, outline: false }, '2D: PhET\'s own areas are back' );
    await setMode( page, 'orbit' );
    assert.equal( ( await probe() ).outline, false, '「돌려 보기」: PhET\'s areas (the kit takes the input there)' );
    await setMode( page, 'fixed' );
    assert.equal( ( await probe() ).corner, false, 'back in 「고정」: the outline again' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  const r = await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'hitbox' ] } );
  const h = r.operations.find( x => x.op === 'hitbox' );
  assert.equal( h.ok, true, h.detail );
  assert.ok( h.rows.some( x => x.where.includes( 'magnet fixed' ) && x.seenCells >= HITBOX_DEFAULTS.minCells ), 'the ball was measured' );
} );

test( 'KIT4 1c kit.pickArea( nodeId, fn ): the scene\'s own node-local outline (polygons) for the hidden 2D node in 「고정」, PhET\'s areas in 2D', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-1c', { scene: 'pick-shape.scene.mjs' } ) );
  const probe = () => page.evaluate( () => {
    const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ];
    const V = sim.display.rootNode.translation.constructor, lb = magnet.localBounds;
    const hit = ( x, y ) => { const t = sim.display.rootNode.hitTest( magnet.localToGlobalPoint( new V( x, y ) ), true, false ); return !!t && t.nodes.includes( magnet ); };
    return { left: hit( lb.minX + 4, lb.centerY ), right: hit( lb.maxX - 4, lb.centerY ), key: magnet.__bsshsYieldKey || null };
  } );
  try {
    await settle( page );
    const a = await probe();
    assert.equal( a.left, true, 'inside the triangle' ); assert.equal( a.right, false, 'outside it' );
    await settle( page );
    assert.equal( ( await probe() ).key, a.key, 'the same polygon list every frame: no new area' );
    await setMode( page, 'flat' );
    assert.deepEqual( await probe(), { left: true, right: true, key: null } );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 1d pool spec { draggable: true, pickArea: true }: every instance\'s 2D node takes presses on its own 3D outline in 「고정」 (2016 scenery too); V15 hitbox passes', { skip: SKIP_CF, ...T }, async () => {
  const file = await pageOf( CF, 'kit4-1d', { scene: 'pool-pick.scene.mjs', truth: chargesOnly } );
  const { page, context, errors } = await open( file );
  try {
    await page.evaluate( applyModelAdd, { index: 0, add: [ charge( -1, 0.5 ), charge( 1.2, -0.3, 'Negative' ) ], reset: true } );
    await settle( page );
    const probe = () => page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens[ 0 ].view, layer = view.children[ 8 ];
      const V = sim.display.rootNode.translation.constructor;
      const pick = g => ( sim.display.rootNode.hitTest ? sim.display.rootNode.hitTest( g, true, false ) : sim.display.rootNode._picker.hitTest( g, true, false ) );
      return layer.children.filter( c => c.modelElement ).map( c => { const o = c.localToGlobalPoint( new V( 0, 0 ) ); const on = g => { const t = pick( g ); return !!t && t.nodes.includes( c ); }; return { outline: !!c.__bsshsYieldKey, centre: on( o ), off9: on( new V( o.x + 9, o.y ) ) }; } );
    } );
    const fixed = await probe();
    assert.equal( fixed.length, 2 );
    for ( const c of fixed ) { assert.deepEqual( c, { outline: true, centre: true, off9: false }, 'a 6 px ball: 9 px off its centre is outside the outline (PhET\'s charge circle is larger)' ); }
    await setMode( page, 'flat' );
    for ( const c of await probe() ) { assert.deepEqual( c, { outline: false, centre: true, off9: true }, '2D: PhET\'s own circle' ); }
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  const r = await checkSceneOps( { target: file, plain: themedBuild( CF ), id: CF, quiet: true, only: [ 'hitbox' ] } );
  const h = r.operations.find( x => x.op === 'hitbox' );
  assert.equal( h.ok, true, h.detail );
} );

// ---- 2 V13 list rows --------------------------------------------------------------------------------------------------------------
test( 'KIT4 2a V13 list rows: validated (prop points, one mapping, known nodes) and compared order-free; `within` keeps only places inside a node on both sides', () => {
  const t = truthOf( CF );
  const ok = { id: 'cloud', list: 'charges', at: 'positionProperty', transform: { sx: 128, sy: -128, ox: 512, oy: 309 }, frame: 'dragLayer', prop: 'points', tol: 2 };
  const withRow = r => { const u = truthOf( CF ); u.screens[ 0 ].objects.push( r ); return validateTruth( u, { id: CF } ).join( '\n' ); };
  assert.equal( withRow( ok ), '' );
  assert.equal( withRow( { id: 'c2', list: 'chargedParticles._array', mvtNode: 'dragLayer', prop: 'points', tol: 2 } ), '', 'a model path and an mvtNode' );
  assert.match( withRow( { ...ok, prop: 'position' } ), /prop must be "points"/ );
  assert.match( withRow( { ...ok, mvtNode: 'dragLayer' } ), /exactly one of "transform"/ );
  assert.match( withRow( { ...ok, transform: { sx: 1 } } ), /transform must be/ );
  assert.match( withRow( { ...ok, frame: 'nope' } ), /frame must be a known node/ );
  assert.match( withRow( { ...ok, node: 'dragLayer' } ), /a list row has no "node"/ );
  assert.match( withRow( { ...ok, list: 'a()' } ), /list must be a readPaths name/ );
  assert.ok( t );
  const P = ( ...xy ) => xy.map( ( [ x, y ] ) => ( { x, y } ) );
  const rep = { cloud: { points: P( [ 10, 10 ], [ 50, 50 ], [ 500, 500 ] ) } };
  const row = { id: 'cloud', list: 'charges', prop: 'points', tol: 1 };
  assert.deepEqual( compareListRowAt( row, rep, { lists: { cloud: { points: P( [ 500, 500 ], [ 10, 10.5 ], [ 50, 50 ] ), within: null } } } ), { position: { dist: 0.5 } }, 'order-free' );
  assert.match( compareListRowAt( row, rep, { lists: { cloud: { points: P( [ 10, 10 ] ), within: null } } } ).problem, /3 places, the 2D node has 1/ );
  assert.deepEqual( compareListRowAt( row, rep, { lists: { cloud: { points: P( [ 10, 10 ], [ 50, 50 ], [ 900, 900 ] ), within: box( 0, 0, 100, 100 ) } } } ), { position: { dist: 0 } }, 'within: the far places on both sides are out' );
  assert.deepEqual( compareListRowAt( row, { cloud: { points: [] } }, { lists: { cloud: { points: [], within: null } } } ), { empty: true } );
  assert.match( compareListRowAt( row, { cloud: {} }, { lists: {} } ).problem, /reports no points/ );
  assert.match( compareListRowAt( row, rep, { lists: { cloud: { problem: 'model list x is not a list' } } } ).problem, /not a list/ );
} );

test( 'KIT4 2b V13 list row on a real page: the scene\'s points against the MODEL list mapped by the row\'s own transform (read in the same moment as the report) pass; a wrong transform fails', { skip: SKIP_CF, ...T }, async () => {
  const variant = ox => t => {
    chargesOnly( t );
    t.screens[ 0 ].objects.push( { id: 'cloud', list: 'charges', at: 'positionProperty', transform: { sx: 128, sy: -128, ox, oy: 309 }, frame: 'dragLayer', prop: 'points', tol: 2 } );
    t.states = [ { name: 'three', add: [ charge( -1, 0.5 ), charge( 1.2, -0.3, 'Negative' ), charge( 0.4, 1.1 ) ] } ];
  };
  const good = await checkSceneTruth( { target: await pageOf( CF, 'kit4-2b-good', { truth: variant( 512 ) } ), id: null, cases: null, quiet: true } );
  assert.equal( good.ok, true, JSON.stringify( { rows: good.rows, problems: good.problems } ) );
  assert.match( good.rows.find( x => x.id === 'cloud' ).detail, /worst 0\.\d\d px/ );
  const bad = await checkSceneTruth( { target: await pageOf( CF, 'kit4-2b-bad', { truth: variant( 542 ) } ), id: null, cases: null, quiet: true } );
  assert.equal( bad.ok, false );
  const worst = Number( /worst ([\d.]+) px/.exec( bad.rows.find( x => x.id === 'cloud' ).detail )[ 1 ] );
  assert.ok( worst > 20, `the 30 px shift shows (${worst} px)` );
} );

// ---- 3 pools ------------------------------------------------------------------------------------------------------------------------
const listModel = els => ( { list: els } );
const scan = m => m.scan().map( x => ( x.node ? x.node.tag : null ) );

test( 'KIT4 3a pools: `parent` may be a list of layers and `depth: 2` reaches grandchildren (kit matcher and the checker\'s own probePools)', () => {
  const e1 = { n: 1 }, e2 = { n: 2 }, e3 = { n: 3 };
  const A = { children: [ { tag: 'a0', particle: e1, children: [] } ] };
  const B = { children: [ { tag: 'b0', children: [ { tag: 'b00', particle: e2, children: [] } ] }, { tag: 'b1', particle: e3, children: [] } ] };
  assert.deepEqual( scan( makePoolMatcher( listModel( [ e1, e2, e3 ] ), { list: 'list', match: 'particle' }, [ A, B ] ) ), [ 'a0', null, 'b1' ], 'two layers, children only' );
  assert.deepEqual( scan( makePoolMatcher( listModel( [ e1, e2, e3 ] ), { list: 'list', match: 'particle', depth: 2 }, [ A, B ] ) ), [ 'a0', 'b00', 'b1' ], 'depth 2: the grandchild too' );
  assert.deepEqual( scan( makePoolMatcher( listModel( [ e1, e2, e3 ] ), { list: 'list', match: 'particle' }, A ) ), [ 'a0', null, null ], 'one parent as before' );
  // the checker's probePools, on a fake scenery tree
  const model = { list: [ e1, e2, e3 ] };
  const view = fakeTree( { children: [ { children: [ { fields: { particle: e1 }, x: 10 } ] }, { children: [ { children: [ { fields: { particle: e2 }, x: 20 } ] }, { fields: { particle: e3 }, x: 30 } ] } ] } );
  const undo = fakeSim( model, view );
  try {
    const run = depth => probePools( { index: 0, pools: [ { id: 'p', list: 'list', parents: [ [ 0 ], [ 1 ] ], match: 'particle', ...( depth ? { depth } : {} ) } ] } ).pools.p.map( b => ( b ? b.path.join( '.' ) : null ) );
    assert.deepEqual( run(), [ '0.0', null, '1.1' ] );
    assert.deepEqual( run( 2 ), [ '0.0', '1.0.0', '1.1' ], 'paths from the view (V15 grabs through them)' );
    const arg = poolProbeArg( { index: 0, nodes: { a: { path: [ 0 ] }, b: { path: [ 1 ] } }, pools: [ { id: 'p', list: 'list', parent: [ 'a', 'b' ], match: 'particle', depth: 2 } ], objects: [] } );
    assert.deepEqual( arg.pools[ 0 ].parents, [ [ 0 ], [ 1 ] ] ); assert.equal( arg.pools[ 0 ].depth, 2 );
  }
  finally { undo(); }
  const t = truthOf( CF ); t.screens[ 0 ].pools[ 0 ].parent = [ 'dragLayer', 'bin' ]; t.screens[ 0 ].pools[ 0 ].depth = 2;
  assert.deepEqual( validateTruth( t, { id: CF } ), [] );
  t.screens[ 0 ].pools[ 0 ].depth = 4; t.screens[ 0 ].pools[ 0 ].parent = [];
  const errs = validateTruth( t, { id: CF } ).join( '\n' );
  assert.match( errs, /depth must be 1, 2 or 3/ ); assert.match( errs, /parent must be a known node or a list/ );
} );

test( 'KIT4 3b pools: `matchMap` pairs through a Map of the screen view (balancing-act massesToNodesMap), no parent needed', () => {
  const e1 = { n: 1 }, e2 = { n: 2 }, nodeX = { tag: 'x', children: [] };
  const view = { translation: new V2( 0, 0 ), massesToNodesMap: new Map( [ [ e1, nodeX ] ] ) };
  assert.deepEqual( scan( makePoolMatcher( listModel( [ e1, e2 ] ), { list: 'list', matchMap: 'massesToNodesMap' }, [], { view } ) ), [ 'x', null ] );
  const model = { list: [ e1, e2 ] };
  const tree = fakeTree( { children: [ { children: [ { x: 5 } ] } ] } );
  tree.massesToNodesMap = new Map( [ [ e2, tree.children[ 0 ].children[ 0 ] ] ] );
  const undo = fakeSim( model, tree );
  try { assert.deepEqual( probePools( { index: 0, pools: [ { id: 'p', list: 'list', parents: [], matchMap: 'massesToNodesMap' } ] } ).pools.p.map( b => ( b ? b.path.join( '.' ) : null ) ), [ null, '0.0' ] ); }
  finally { undo(); }
  const t = truthOf( CF ); delete t.screens[ 0 ].pools[ 0 ].parent; delete t.screens[ 0 ].pools[ 0 ].match; t.screens[ 0 ].pools[ 0 ].matchMap = 'chargesToNodes';
  assert.deepEqual( validateTruth( t, { id: CF } ), [] );
  t.screens[ 0 ].pools[ 0 ].match = 'modelElement';
  assert.match( validateTruth( t, { id: CF } ).join( '\n' ), /at most one of match, matchMap/ );
} );

test( 'KIT4 3c pools without a model reference: `matchField` (equal field values, Properties unwrapped) and `matchNear` (nearest origin to the mapped position, each node once, maxPx)', () => {
  const prop = v => ( { value: v, link() {} } );
  const iron = { kind: prop( 'IRON' ) }, brick = { kind: prop( 'BRICK' ) };
  const layer = { children: [ { tag: 'b', blockType: 'BRICK', children: [] }, { tag: 'i', blockType: 'IRON', children: [] } ] };
  assert.deepEqual( scan( makePoolMatcher( listModel( [ iron, brick ] ), { list: 'list', matchField: { node: 'blockType', el: 'kind' } }, layer ) ), [ 'i', 'b' ] );
  // matchNear: model (x, y) -> view (100 + 10 x, 200 - 10 y); nodes at their origins
  const nodeAt = ( tag, x, y ) => ( { tag, children: [], localToGlobalPoint: () => new V2( x, y ) } );
  const view = { translation: new V2( 0, 0 ), localToGlobalPoint: p => new V2( p.x, p.y ) };
  const near = { at: 'position', transform: { sx: 10, sy: -10, ox: 100, oy: 200 } };
  const els = [ { position: prop( { x: 1, y: 1 } ) }, { position: prop( { x: 5, y: 0 } ) }, { position: prop( { x: 40, y: 40 } ) } ];
  const L = { children: [ nodeAt( 'far', 150, 199 ), nodeAt( 'near', 111, 189 ) ] };
  assert.deepEqual( scan( makePoolMatcher( listModel( els ), { list: 'list', matchNear: near }, L, { view, nodes: {} } ) ), [ 'near', 'far', null ], 'each node once, nearest pairs first' );
  assert.deepEqual( scan( makePoolMatcher( listModel( els ), { list: 'list', matchNear: { ...near, maxPx: 1.2 } }, L, { view, nodes: {} } ) ), [ null, 'far', null ], 'maxPx: the 1.41 px pair is too far' );
  // the checker's own probePools: the same two rules
  const model = { list: els, blocks: [ iron, brick ] };
  const tree = fakeTree( { children: [ { children: [ { x: 150, y: 199 }, { x: 111, y: 189 } ] }, { children: [ { fields: { blockType: 'BRICK' } }, { fields: { blockType: 'IRON' } } ] } ] } );
  const undo = fakeSim( model, tree );
  try {
    const paths = r => r.map( b => ( b ? b.path.join( '.' ) : null ) );
    const got = probePools( { index: 0, pools: [ { id: 'n', list: 'list', parents: [ [ 0 ] ], matchNear: { at: 'position', transform: near.transform } }, { id: 'f', list: 'blocks', parents: [ [ 1 ] ], matchField: { node: 'blockType', el: 'kind' } } ] } ).pools;
    assert.deepEqual( paths( got.n ), [ '0.1', '0.0', null ] );
    assert.deepEqual( paths( got.f ), [ '1.1', '1.0' ] );
  }
  finally { undo(); }
  const t = truthOf( CF ); const p = t.screens[ 0 ].pools[ 0 ]; delete p.match;
  p.matchNear = { at: 'positionProperty', mvtNode: 'dragLayer', maxPx: 20 };
  assert.deepEqual( validateTruth( t, { id: CF } ), [] );
  p.matchNear = { at: 'positionProperty' };
  assert.match( validateTruth( t, { id: CF } ).join( '\n' ), /exactly one of "transform"/ );
  delete p.matchNear; p.matchField = { node: 'a' };
  assert.match( validateTruth( t, { id: CF } ).join( '\n' ), /matchField must be/ );
} );

test( 'KIT4 3d pools: a per-element draggable( rec ) decides which instances are grabbable (only the positive charges here)', { skip: SKIP_CF, ...T }, async () => {
  const file = await pageOf( CF, 'kit4-3d', { scene: 'pool-pick.scene.mjs', truth: t => { chargesOnly( t ); t.screens[ 0 ].objects.push( { id: 'k4-dragfn', node: 'dragLayer', prop: 'visible', tol: 0 } ); } } );
  const { page, context, errors } = await open( file );
  try {
    await page.evaluate( applyModelAdd, { index: 0, add: [ charge( -1, 0.5 ), charge( 1.2, -0.3, 'Negative' ), charge( 0.3, 1 ) ], reset: true } );
    await settle( page );
    const d = await page.evaluate( () => window.__bsshsKit.draggables() );
    assert.deepEqual( d.map( x => x.index ).sort(), [ 0, 2 ], 'the positive charges (list 0 and 2)' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 3e pool update info carries the 2D node\'s opacity and visible flag as the SIM set them (the kit\'s own hide does not count)', { skip: SKIP_CF, ...T }, async () => {
  const file = await pageOf( CF, 'kit4-3e', { scene: 'pool-pick.scene.mjs', truth: t => { chargesOnly( t ); t.screens[ 0 ].objects.push( { id: 'k4-info', node: 'dragLayer', prop: 'visible', tol: 0 } ); } } );
  const { page, context, errors } = await open( file );
  try {
    await page.evaluate( applyModelAdd, { index: 0, add: [ charge( -1, 0.5 ) ], reset: true } );
    await settle( page );
    const read = () => page.evaluate( () => { const c = window.phet.joist.sim.screens[ 0 ].view.children[ 8 ].children.find( n => n.modelElement ); return { node: c.opacity, value: window.__bsshsKit.report().charges.instances[ 0 ].value }; } );
    const a = await read();
    assert.equal( a.node, 0, 'the kit holds the node at 0 (hide mode art)' );
    assert.equal( a.value, 1, 'info.opacity is the sim\'s 1' );
    await page.evaluate( () => { window.phet.joist.sim.screens[ 0 ].view.children[ 8 ].children.find( n => n.modelElement ).opacity = 0.4; } );
    await settle( page );
    assert.equal( ( await read() ).value, 0.4, 'a sim write after the kit\'s hide is the sim\'s value' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 4 states -----------------------------------------------------------------------------------------------------------------------
test( 'KIT4 4a state `call` on a list element: validated (plain names, indices as .0, one method name) and the checker calls it with JSON / $vector / $ref arguments', () => {
  assert.deepEqual( callProblems( { on: 'pullers.0', fn: 'dropAtKnot', args: [] }, 's' ), [] );
  assert.deepEqual( callProblems( [ { fn: 'step', args: [ 0.1 ] }, { on: 'track', fn: 'translate', args: [ { $vector: [ 1, 2 ] }, { $ref: 'knots.3' } ] } ], 's' ), [] );
  assert.match( callProblems( { on: 'pullers[0]', fn: 'x' }, 's' ).join( '\n' ), /on must be a plain model path/ );
  assert.match( callProblems( { on: 'a', fn: 'b.c' }, 's' ).join( '\n' ), /fn must be one plain method name/ );
  assert.match( callProblems( { on: '__proto__.x', fn: 'y' }, 's' ).join( '\n' ), /on must be/ );
  assert.match( callProblems( { on: 'a', fn: 'constructor' }, 's' ).join( '\n' ), /fn must be/ );
  assert.match( callProblems( { on: 'a', fn: 'b', args: [ () => 1 ] }, 's' ).join( '\n' ), /args/ );
  assert.match( callProblems( { on: 'a', fn: 'b', run: 1 }, 's' ).join( '\n' ), /unknown key "run"/ );
  const u = truthOf( CF ); u.states = [ { name: 'c', call: { on: 'chargedParticles._array.0', fn: 'reset' } } ];
  assert.deepEqual( validateTruth( u, { id: CF } ), [] );
  // in-page writer on a fake model: a plain list, an ObservableArray (_array), the screen model itself
  const calls = [];
  const knot = { k: 3 };
  const model = { pullers: [ { dropAtKnot( ...a ) { calls.push( [ 'drop', ...a ] ); } } ], group: { _array: [ { go( v ) { calls.push( [ 'go', v.x, v.y ] ); } } ] }, knots: [ 0, 1, 2, knot ], step( dt ) { calls.push( [ 'step', dt ] ); } };
  const undo = fakeSim( model, fakeTree( {} ) );
  try {
    applyModelCall( { index: 0, call: [ { on: 'pullers.0', fn: 'dropAtKnot', args: [ { $ref: 'knots.3' }, 2 ] }, { on: 'group.0', fn: 'go', args: [ { $vector: [ 4, 5 ] } ] }, { fn: 'step', args: [ 0.5 ] } ] } );
    assert.deepEqual( calls, [ [ 'drop', knot, 2 ], [ 'go', 4, 5 ], [ 'step', 0.5 ] ] );
    assert.throws( () => applyModelCall( { index: 0, call: { on: 'pullers.0', fn: 'nope' } } ), /is not a function/ );
  }
  finally { undo(); }
} );

test( 'KIT4 4b add row `new`: a constructor below window.phet (balancing-act people), `into` a list or a model function', () => {
  assert.equal( addProblems( [ { new: 'balancingAct.Boy', into: 'addMass' } ], 's' ).join( '\n' ), '' );
  assert.match( addProblems( [ { new: 'balancingAct.Boy', factory: 'f' } ], 's' ).join( '\n' ), /"factory" and "new" do not go together/ );
  assert.match( addProblems( [ { new: 'balancingAct.Boy()' } ], 's' ).join( '\n' ), /new must be a plain dotted name/ );
  class Boy { constructor( x ) { this.x = x; this.positionProperty = { value: new V2( 0, 0 ) }; } }
  const added = [], list = [];
  const model = { addMass( m ) { added.push( m ); }, people: { add( m ) { list.push( m ); } } };
  const undo = fakeSim( model, fakeTree( {} ), { balancingAct: { Boy } } );
  try {
    applyModelAdd( { index: 0, add: [ { new: 'balancingAct.Boy', args: [ 7 ], into: 'addMass', set: { positionProperty: { x: 1, y: 2 } } }, { new: 'balancingAct.Boy', into: 'people' } ] } );
    assert.equal( added.length, 1 ); assert.ok( added[ 0 ] instanceof Boy ); assert.equal( added[ 0 ].x, 7 );
    assert.deepEqual( [ added[ 0 ].positionProperty.value.x, added[ 0 ].positionProperty.value.y ], [ 1, 2 ] );
    assert.equal( list.length, 1, 'into a list: add()' );
    assert.throws( () => applyModelAdd( { index: 0, add: [ { new: 'balancingAct.Nope' } ] } ), /not a constructor below window\.phet/ );
  }
  finally { undo(); }
} );

test( 'KIT4 4c `viewSet` writes screen-view Properties (a test write) and `viewPaths` gives the scene read-only view values through kit.read', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL ); u.screens[ 0 ].viewPaths = { layoutW: 'layoutBounds.width' }; u.states = [ { name: 'v', viewSet: { 'a.b': 1 } } ];
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  u.screens[ 0 ].viewPaths = { magnetX: 'x' };
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /also a readPaths name/ );
  // viewSet: the writer's root is the screen view
  const view = fakeTree( {} ); view.electronModelProperty = { value: 'A' };
  const undo = fakeSim( {}, view );
  try { applyModelSet( { index: 0, set: { electronModelProperty: 'B' }, root: 'view' } ); assert.equal( view.electronModelProperty.value, 'B' ); }
  finally { undo(); }
  // viewPaths on a real page: the scene's value is kit.read( 'layoutW' ) of the view; viewSet through applyWrites on the real view
  const file = await pageOf( FL, 'kit4-4c', { scene: 'deactivate.scene.mjs', truth: t => { t.screens[ 0 ].viewPaths = { layoutW: 'layoutBounds.width' }; } } );
  const { page, context, errors } = await open( file );
  try {
    const r = await page.evaluate( () => { const sim = window.phet.joist.sim; return { value: window.__bsshsKit.report().magnet.value, width: sim.screens.find( s => s !== sim.homeScreen ).view.layoutBounds.width }; } );
    assert.equal( r.value, r.width );
    await page.evaluate( () => { const sim = window.phet.joist.sim; sim.screens.find( s => s !== sim.homeScreen ).view.k4Property = { value: 0 }; } );
    assert.equal( await applyWrites( page, 0, { viewSet: { k4Property: 5 } } ), true );
    assert.equal( await page.evaluate( () => { const sim = window.phet.joist.sim; return sim.screens.find( s => s !== sim.homeScreen ).view.k4Property.value; } ), 5 );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 5 hider ------------------------------------------------------------------------------------------------------------------------
test( 'KIT4 5a hide `each`: for every child of the node the descendants at these child paths are hidden, children added later too; restore gives each its own value back', () => {
  const N = ( o = {} ) => ( { opacity: 1, visible: true, children: [], ...o } );
  const traj = () => N( { children: [ N(), N( { opacity: 0.5 } ), N(), N() ] } );
  const layer = N( { children: [ traj(), traj() ] } );
  const h = makeHider( [ { node: layer, mode: 'opacity', each: [ [ 0 ], [ 1 ], [ 2 ] ] } ] );
  h.apply();
  for ( const t of layer.children ) { assert.deepEqual( t.children.map( c => c.opacity ), [ 0, 0, 0, 1 ], 'pictures, paths, dots hidden; arrows stay' ); }
  assert.equal( layer.opacity, 1 ); assert.equal( layer.children[ 0 ].opacity, 1 );
  const late = traj(); layer.children.push( late );
  h.apply();
  assert.deepEqual( late.children.map( c => c.opacity ), [ 0, 0, 0, 1 ], 'a trajectory added later' );
  h.restore();
  for ( const t of layer.children ) { assert.deepEqual( t.children.map( c => c.opacity ), [ 1, 0.5, 1, 1 ] ); }
  const u = truthOf( FL ); u.screens[ 0 ].hide.push( { node: 'magnetGroup', mode: 'opacity', each: [ [ 0 ], [ 1, 0 ] ] } );
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  u.screens[ 0 ].hide[ 1 ] = { node: 'magnetGroup', mode: 'art', each: [ [ 0 ] ] };
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /each goes with mode opacity, visible or self/ );
  u.screens[ 0 ].hide[ 1 ] = { node: 'magnetGroup', mode: 'opacity', each: [ [ -1 ] ] };
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /each must be a non-empty list of child-index paths/ );
} );

test( 'KIT4 5b orbitHide { node, fromChild }: in 「돌려 보기」 the children from that index on are hidden (readouts the sim appends at run time), restored in 「고정」', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL ); u.screens[ 0 ].orbitHide = [ { node: 'magnetGroup', fromChild: 2 } ];
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  u.screens[ 0 ].orbitHide = [ { node: 'magnetGroup', fromChild: -1 } ];
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /an object row is \{ node/ );
  const file = await pageOf( FL, 'kit4-5b', { truth: t => { t.screens[ 0 ].orbitHide = [ { node: 'magnetGroup', fromChild: 2 } ]; } } );
  const { page, context, errors } = await open( file );
  const ops = () => page.evaluate( () => { const sim = window.phet.joist.sim; return sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ].children.map( c => c.opacity ); } );
  try {
    const before = await ops();
    await page.evaluate( () => { const sim = window.phet.joist.sim; const g = sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ]; g.addChild( new window.phet.scenery.Node() ); } ); // a readout the sim appends at run time
    await setMode( page, 'orbit' );
    const turned = await ops();
    assert.equal( turned[ 0 ], before[ 0 ], 'child 0 untouched' );
    assert.ok( turned.slice( 2 ).every( v => v === 0 ), `children from 2 on hidden, the appended one too: ${turned}` );
    await setMode( page, 'fixed' );
    const back = await ops();
    assert.deepEqual( back.slice( 2, before.length ), before.slice( 2 ), 'restored' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 6 hitbox touch -----------------------------------------------------------------------------------------------------------------
test( 'KIT4 6 V15 hitbox: a cell where another sim node\'s own TOUCH area takes the finger (PointingHandNode\'s +10 px) is not touch-missing for the object (coveredTouch)', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-6' ) );
  try {
    await settle( page );
    // a touch-only node above everything over the left half of the magnet (a test write of view state): no drawing, no mouse area
    await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ];
      const g = magnet.globalBounds, B = g.constructor;
      const hand = new window.phet.scenery.Node( { pickable: true } );
      hand.addInputListener( { down() {} } ); // a handle with its own listener (PhET's lid grip), no drawing, no mouse area
      hand.touchArea = view.globalToLocalBounds( new B( g.minX - 20, g.minY - 20, g.centerX, g.maxY + 20 ) );
      view.addChild( hand );
    } );
    await settle( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ] } ], mode: 'fixed' } );
    const m = r.objects.magnet;
    const c = compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: maskOf( m.grabTouch ), seenTouch: maskOf( m.seenTouch ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: HITBOX_DEFAULTS.tolPx } );
    const seenTouch = maskOf( m.seenTouch ).reduce( ( a, v ) => a + v, 0 );
    assert.ok( seenTouch < c.seenCells * 0.7, `the hand's touch cells are out of the touch comparison (${seenTouch} of ${c.seenCells})` );
    assert.equal( verdict( c, { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells } ).ok, true, JSON.stringify( c ) );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 7 hooks ------------------------------------------------------------------------------------------------------------------------
test( 'KIT4 7a the scene\'s deactivate() runs once each time its screen leaves 「고정」 (to 「돌려 보기」 or 2D) and once when it leaves 「돌려 보기」 for 2D (round 5), not while it stays', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-7a', { scene: 'deactivate.scene.mjs' } ) );
  const n = () => page.evaluate( () => window.__k4Deactivate );
  try {
    await settle( page );
    assert.equal( await n(), 0 );
    await setMode( page, 'orbit' ); assert.equal( await n(), 1, 'left 「고정」 for 「돌려 보기」' );
    await setMode( page, 'flat' ); assert.equal( await n(), 2, 'left 「돌려 보기」 for 2D (round 5: the live 3D view ended)' );
    await setMode( page, 'fixed' ); await settle( page ); assert.equal( await n(), 2, 'staying in 「고정」 calls nothing' );
    await setMode( page, 'flat' ); assert.equal( await n(), 3, 'left 「고정」 for 2D' );
    await setMode( page, 'orbit' ); await setMode( page, 'fixed' ); assert.equal( await n(), 3, '2D to 「돌려 보기」 to 「고정」: nothing ended' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 7b userData.solidPick: a see-through mesh (or one below a flagged group) counts as solid for the press and the pick map', () => {
  const root = new Group();
  const glass = new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshBasicMaterial( { transparent: true, opacity: 0.4 } ) );
  const film = new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshBasicMaterial( { transparent: true, opacity: 0.3 } ) );
  const flagged = new Group(); flagged.userData.solidPick = true; flagged.add( film );
  const plain = new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshBasicMaterial( { transparent: true, opacity: 0.3 } ) );
  glass.userData.solidPick = true;
  root.add( glass, flagged, plain );
  const got = pickableMeshes( root );
  assert.ok( got.includes( glass ) && got.includes( film ), 'flagged: solid' );
  assert.ok( !got.includes( plain ), 'not flagged: see-through stays out' );
  const hidden = new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshBasicMaterial() ); hidden.userData.solidPick = true; hidden.visible = false; root.add( hidden );
  assert.ok( !pickableMeshes( root ).includes( hidden ), 'still only visible meshes' );
} );

// ---- 8 V16 ----------------------------------------------------------------------------------------------------------------------------
test( 'KIT4 8a V16 frame time counts only when the kit painted (at least 90% of) the measured frames', () => {
  assert.equal( frameTimeCheck( { active: true }, { mean: 5, max: 9, rendered: 30, frames: 30, synced: true }, 50 ).ok, true );
  const none = frameTimeCheck( { active: true }, { mean: 0.3, max: 1, rendered: 0, frames: 30, synced: true }, 50 );
  assert.equal( none.ok, false ); assert.match( none.detail, /painted 0 of 30/ );
  assert.equal( frameTimeCheck( { active: true }, { mean: 5, max: 9, rendered: 26, frames: 30, synced: true }, 50 ).ok, false, '26 < 27 = 90%' );
  assert.equal( frameTimeCheck( { active: false }, { mean: 5, max: 9, rendered: 30, frames: 30, synced: true }, 50 ).ok, false );
  assert.equal( frameTimeCheck( { active: true }, { mean: 60, max: 90, rendered: 30, frames: 30, synced: true }, 50 ).ok, false );
} );

test( 'KIT4 8b V16 measures frames the kit painted and waits for their GL work (readPixels sync): in 「고정」 every frame is painted, in 2D none', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-8b' ) );
  try {
    await settle( page );
    const fixed = await page.evaluate( measureFrames, 20 );
    assert.equal( fixed.synced, true, 'each frame ends with a GL sync on the kit\'s context' );
    assert.ok( fixed.rendered >= 18, `painted ${fixed.rendered} of ${fixed.frames}` );
    await setMode( page, 'flat' );
    const flat = await page.evaluate( measureFrames, 20 );
    assert.equal( flat.rendered, 0, 'the kit paints nothing in 2D: such a window is no frame time of the scene' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 9-11 (pendulum-lab requests) ---------------------------------------------------------------------------------------------------
test( 'KIT4 9 pickYield on a TURNED node: the hole is the control box\'s four corners mapped into the node (a quadrilateral), not their bounding box', () => {
  // a node turned by 45° about its origin: local -> global is a rotation; a thin control strip crosses it
  const c = Math.SQRT1_2;
  const node = fakeNode( box( -50, -50, 50, 50 ), { withShape: true } );
  node.translation = new V2( 0, 0 );
  node.globalToLocalPoint = p => new V2( c * p.x + c * p.y, -c * p.x + c * p.y ); // inverse of a +45° turn
  node.globalToLocalBounds = g => { const pts = [ [ g.minX, g.minY ], [ g.maxX, g.minY ], [ g.maxX, g.maxY ], [ g.minX, g.maxY ] ].map( ( [ x, y ] ) => node.globalToLocalPoint( { x, y } ) ); return { minX: Math.min( ...pts.map( q => q.x ) ), maxX: Math.max( ...pts.map( q => q.x ) ), minY: Math.min( ...pts.map( q => q.y ) ), maxY: Math.max( ...pts.map( q => q.y ) ) }; };
  const strip = fakeNode( box( -60, -2, 60, 2 ) ); // a thin horizontal control in global coordinates
  const y = makePickYield( [ { node, yieldTo: [ strip ] } ] );
  y.apply();
  const g2l = ( x, yy ) => node.globalToLocalPoint( { x, y: yy } );
  assert.equal( node.mouseArea.containsPoint( g2l( 10, 0 ) ), false, 'under the strip: given to the control' );
  assert.equal( node.mouseArea.containsPoint( g2l( 0, 20 ) ), true, 'well off the strip but inside the strip\'s diagonal bounding box: still the node\'s' );
  assert.equal( node.mouseArea.containsPoint( g2l( 20, -20 ) ), true );
  // an unturned node keeps the plain box (as before)
  const flat = fakeNode( box( 0, 0, 100, 100 ), { withShape: true } ); flat.translation = new V2( 0, 0 ); flat.globalToLocalPoint = p => new V2( p.x, p.y );
  const y2 = makePickYield( [ { node: flat, yieldTo: [ fakeNode( box( 40, 0, 60, 100 ) ) ] } ] );
  y2.apply();
  assert.equal( flat.mouseArea.containsPoint( { x: 50, y: 50 } ), false ); assert.equal( flat.mouseArea.containsPoint( { x: 30, y: 50 } ), true );
} );

test( 'KIT4 10 V15 hitbox: opaque filled 2D art that takes no press (a pickable:false panel background) covers the object: those cells leave the comparison', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-10' ) );
  try {
    await settle( page );
    const region = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ];
      const g = magnet.globalBounds, r = sim.display.domElement.getBoundingClientRect();
      const tl = view.globalToLocalPoint( g.center.copy().setXY( g.centerX, g.minY - 10 ) ), br = view.globalToLocalPoint( g.center.copy().setXY( g.maxX + 10, g.maxY + 10 ) );
      view.addChild( new window.phet.scenery.Rectangle( tl.x, tl.y, br.x - tl.x, br.y - tl.y, { fill: 'rgb(200,200,200)', pickable: false } ) ); // over the right half
      return { minX: g.centerX + r.left + 3, maxX: g.maxX + r.left - 3, minY: g.minY + r.top + 3, maxY: g.maxY + r.top - 3 };
    } );
    await settle( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ] } ], mode: 'fixed' } );
    const m = r.objects.magnet, seen = maskOf( m.seen ), grab = maskOf( m.grab );
    const rect = await page.evaluate( () => window.phet.joist.sim.display.domElement.getBoundingClientRect().toJSON() );
    let under = 0, seenUnder = 0, grabUnder = 0, seenElsewhere = 0;
    for ( let j = 0; j < r.rows; j++ ) {
      for ( let i = 0; i < r.cols; i++ ) {
        const x = rect.left + ( i + 0.5 ) * r.cw, y = rect.top + ( j + 0.5 ) * r.ch, k = j * r.cols + i;
        if ( x > region.minX && x < region.maxX && y > region.minY && y < region.maxY ) { under++; seenUnder += seen[ k ]; grabUnder += grab[ k ]; } else { seenElsewhere += seen[ k ]; }
      }
    }
    assert.ok( under > 6 && r.paintCells > 0, `the panel lies over the magnet (${under} cells, paint ${r.paintCells})` );
    assert.equal( seenUnder, 0, 'not seen under the panel' ); assert.equal( grabUnder, 0, 'and left out for the press too' );
    assert.ok( seenElsewhere > 6, 'the uncovered half is still compared' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 11 orbitView.zoomMin / zoomMax: the scene\'s own 「돌려 보기」 zoom range (a large scene keeps the camera outside itself)', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL ); u.orbitView = { zoomMin: 0.9, zoomMax: 1.5 };
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  u.orbitView = { zoomMin: 2, zoomMax: 1 };
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /zoomMin <= zoomMax/ );
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-11', { truth: t => { t.orbitView = { ...( t.orbitView || {} ), zoomMin: 0.9, zoomMax: 1.5 }; } } ) );
  try {
    await setMode( page, 'orbit' );
    const r = await page.evaluate( () => window.phet.joist.sim.display.domElement.getBoundingClientRect().toJSON() );
    await page.mouse.move( r.left + r.width / 2, r.top + r.height / 2 );
    for ( let i = 0; i < 6; i++ ) { await page.mouse.wheel( 0, -2000 ); }
    await settle( page );
    assert.equal( await page.evaluate( () => window.__bsshsKit.target.zoom ), 0.9, 'zoomed in no further than zoomMin' );
    for ( let i = 0; i < 6; i++ ) { await page.mouse.wheel( 0, 2000 ); }
    await settle( page );
    assert.equal( await page.evaluate( () => window.__bsshsKit.target.zoom ), 1.5, 'out no further than zoomMax' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- NICE ---------------------------------------------------------------------------------------------------------------------------
test( 'KIT4 12 kit.read( name, { fields } ): a list of records copies only the named fields of each element (Properties as values), still detached', async () => {
  const { makeReader } = await import( '../../kit3d/runtime/sim.mjs' );
  const prop = v => ( { value: v, link() {} } );
  const els = [ { positionProperty: prop( { x: 1, y: 2 } ), mass: 4, junk: { a: 1 }, spin: 3 }, { positionProperty: prop( { x: 5, y: 6 } ), mass: 7, junk: { a: 2 }, spin: 1 } ];
  const r = makeReader( { list: { _array: els } }, { atoms: 'list._array' } );
  assert.deepEqual( r.read( 'atoms', { fields: [ 'positionProperty', 'mass' ] } ), [ { positionProperty: { x: 1, y: 2 }, mass: 4 }, { positionProperty: { x: 5, y: 6 }, mass: 7 } ] );
  const full = r.read( 'atoms' );
  assert.ok( 'spin' in full[ 0 ] && 'junk' in full[ 0 ], 'without fields: the whole record as before' );
  const part = r.read( 'atoms', { fields: [ 'positionProperty' ] } );
  part[ 0 ].positionProperty.x = 99;
  assert.equal( els[ 0 ].positionProperty.value.x, 1, 'detached' );
} );

test( 'KIT4 13 the id pass (pickMap, pickArea outline) keeps each mesh\'s clipping planes: a clipped mesh is picked as drawn', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-13', { scene: 'clipped.scene.mjs' } ) );
  try {
    await settle( page );
    const r = await page.evaluate( () => {
      const kit = window.__bsshsKit, sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ];
      const g = magnet.globalBounds, rect = sim.display.domElement.getBoundingClientRect();
      const map = kit.pickMap( 4, [ 'magnet' ] ), want = map.names.indexOf( 'magnet' );
      let left = 0, right = 0;
      for ( let j = 0; j < map.rows; j++ ) {
        for ( let i = 0; i < map.cols; i++ ) {
          if ( map.ids[ j * map.cols + i ] !== want ) { continue; }
          const x = map.left + ( i + 0.5 ) * map.cw - rect.left;
          if ( x < g.centerX - 4 ) { left++; } else if ( x > g.centerX + 4 ) { right++; }
        }
      }
      return { left, right };
    } );
    assert.ok( r.left > 20, `the drawn left half is picked (${r.left} cells)` );
    assert.equal( r.right, 0, 'the clipped right half is not' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 14 V15 hitbox: a pickable target that paints nothing and takes no input (joist\'s root Rectangle, a full-screen scenery.Plane) covers nothing', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-14' ) );
  const probe = async ( at = 7 ) => { // the magnet's child index in the view (one more once a node is inserted below everything)
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ at, 1 ] ] } ], mode: 'fixed' } );
    const m = r.objects.magnet;
    return compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: maskOf( m.grabTouch ), seenTouch: maskOf( m.seenTouch ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: HITBOX_DEFAULTS.tolPx } );
  };
  const t = { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells };
  try {
    await settle( page );
    const before = await probe();
    // a full-size, unfilled, unstroked, fill-pickable Rectangle BELOW everything (as joist's root Rectangle of that generation)
    await page.evaluate( () => { const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, b = view.layoutBounds; view.insertChild( 0, new window.phet.scenery.Rectangle( b.minX - 500, b.minY - 500, b.width + 1000, b.height + 1000, { pickable: true } ) ); } );
    await settle( page );
    const rect = await probe( 8 );
    assert.equal( rect.seenCells, before.seenCells, `the empty Rectangle hides nothing (${JSON.stringify( rect )})` );
    assert.equal( verdict( rect, t ).ok, verdict( before, t ).ok, `the verdict is the one without the Rectangle (${JSON.stringify( { before, rect } )})` );
    // the same with a scenery.Plane
    await page.evaluate( () => { const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view; view.removeChildAt( 0 ); view.insertChild( 0, new window.phet.scenery.Plane( { pickable: true } ) ); } );
    await settle( page );
    const plane = await probe( 8 );
    assert.equal( plane.seenCells, before.seenCells, `the Plane hides nothing (${JSON.stringify( plane )})` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 15-16 (my-solar-system requests) -----------------------------------------------------------------------------------------------
/** A stroke that draws nothing: null, or the paint `transparent` hide `self` writes (tests/kit3d/self-stroke.test.mjs pins which). */
const blankStroke = v => v === null || v === 'transparent';
/** A scenery-like painted node: the fill / stroke setters go through setFill / setStroke (what the kit wraps). */
class PaintNode {
  constructor( fill, stroke ) { this._fill = fill; this._stroke = stroke; this.children = []; this.opacity = 1; this.visible = true; this.paints = 0; }
  get fill() { return this._fill; } set fill( v ) { this.setFill( v ); }
  get stroke() { return this._stroke; } set stroke( v ) { this.setStroke( v ); }
  setFill( v ) { this._fill = v; this.paints++; return this; }
  setStroke( v ) { this._stroke = v; this.paints++; return this; }
}

test( 'KIT4 15 hide `self`: a fill / stroke the SIM writes while the node is hidden stays blank at once and is what 2D gets back (a gradient rewritten on a radius change)', () => {
  const sphere = new PaintNode( 'gradient r=12', 'edge' );
  const h = makeHider( [ { node: sphere, mode: 'self' } ] );
  h.apply();
  assert.equal( sphere.fill, null ); assert.ok( blankStroke( sphere.stroke ), 'stroke blank' );
  sphere.fill = 'gradient r=18'; // the sim restyles while hidden
  assert.equal( sphere.fill, null, 'blank in the same moment (no one-frame flash)' );
  sphere.setStroke( 'edge 2' );
  assert.ok( blankStroke( sphere.stroke ) );
  h.apply();
  h.restore();
  assert.equal( sphere.fill, 'gradient r=18', 'restore gives the value the sim wrote last, not the stale one' );
  assert.equal( sphere.stroke, 'edge 2' );
  sphere.fill = 'after';
  assert.equal( sphere.fill, 'after', 'the wrapper is gone after restore' );
} );

test( 'KIT4 16 hide `visible` on a node whose visibleProperty forwards to a control\'s Property: never written (the checkbox stays ticked), hidden by opacity instead', () => {
  const box = { value: true };
  let writes = 0;
  const canvas = { children: [], opacity: 1, _visible: true, get visible() { return this._visible; }, set visible( v ) { writes++; this._visible = v; box.value = v; },
    visibleProperty: { targetProperty: box, ownedPhetioProperty: null, lazyLink() {}, unlink() {} } };
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  try {
    const h = makeHider( [ { node: canvas, mode: 'visible' } ] );
    h.apply(); h.apply();
    assert.equal( writes, 0, 'visible never written' ); assert.equal( box.value, true, 'the checkbox Property is untouched' );
    assert.equal( canvas.opacity, 0, 'hidden by opacity' ); assert.equal( warned, 1, 'one warning' );
    h.restore();
    assert.equal( canvas.opacity, 1 ); assert.equal( writes, 0 );
    // a node with its own visibleProperty is still hidden with visible=false as before
    const own = { children: [], opacity: 1, visible: true, visibleProperty: { targetProperty: null, lazyLink() {}, unlink() {} } };
    const h2 = makeHider( [ { node: own, mode: 'visible' } ] );
    h2.apply(); assert.equal( own.visible, false ); h2.restore(); assert.equal( own.visible, true );
  }
  finally { console.warn = warn; }
} );

// ---- 17-18 (gravity-and-orbits, ohms-law requests) ----------------------------------------------------------------------------------
test( 'KIT4 17 V15 hitbox grabMargin: a truth object\'s declared PhET grab margin (px or "phet-dilation", measured from its own areas) widens only what counts as extra', { skip: SKIP_FL, ...T }, async () => {
  // pure: a 3-cell disc seen, PhET grabs a square 2 cells wider on every side
  const cols = 20, rows = 20, seen = new Uint8Array( cols * rows ), grab = new Uint8Array( cols * rows );
  for ( let j = 8; j <= 11; j++ ) { for ( let i = 8; i <= 11; i++ ) { seen[ j * cols + i ] = 1; } }
  for ( let j = 6; j <= 13; j++ ) { for ( let i = 6; i <= 13; i++ ) { grab[ j * cols + i ] = 1; } }
  const t = { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells };
  const plain = compareMasks( { seen, grab, cols, rows, cell: 6, tolPx: 4 } );
  assert.ok( plain.extra > 0 ); assert.equal( verdict( plain, t ).ok, false );
  const wide = compareMasks( { seen, grab, cols, rows, cell: 6, tolPx: 4, grabMarginPx: 12 } );
  assert.equal( wide.extra, 0 ); assert.equal( wide.missing, 0 ); assert.equal( verdict( wide, t ).ok, true );
  const lost = compareMasks( { seen, grab: new Uint8Array( cols * rows ), cols, rows, cell: 6, tolPx: 4, grabMarginPx: 12 } );
  assert.equal( lost.missing, plain.seenCells, 'a margin never excuses a seen object nobody can grab' );
  const u = truthOf( FL ); u.screens[ 0 ].objects[ 0 ].grabMargin = 'phet-dilation';
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  u.screens[ 0 ].objects[ 0 ].grabMargin = 'lots';
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /grabMargin must be/ );
  // real: PhET's own mouse/touch area 12 px beyond the magnet's drawing is measured as the margin
  const { page, context, errors } = await open( await pageOf( FL, 'kit4-17' ) );
  try {
    await settle( page );
    await page.evaluate( () => { const sim = window.phet.joist.sim, m = sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ].children[ 1 ]; const V = sim.display.rootNode.translation.constructor; const k = m.localToGlobalPoint( new V( 1, 0 ) ).minus( m.localToGlobalPoint( new V( 0, 0 ) ) ).magnitude; m.touchArea = m.localBounds.dilated( 12 / k ); } );
    await settle( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ], phetMargin: true } ], mode: 'fixed' } );
    assert.ok( Math.abs( r.objects.magnet.phetMarginPx - 12 ) < 0.5, `measured ${r.objects.magnet.phetMarginPx} px` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT4 18 old-scenery Text (`_text` + `_font`, no `_string`) is text everywhere: hide `children` keeps it, and its sig kind is "text" (a recorded "node" still matches)', async () => {
  const { resolveNode } = await import( '../../kit3d/runtime/sim.mjs' );
  const N = ( o = {} ) => ( { opacity: 1, visible: true, children: [], _inputListeners: [], ...o } );
  const label = N( { _text: '1.5 V', _font: {} } ), art = N( { _shape: {} } );
  const battery = N( { children: [ art, label ] } );
  const h = makeHider( [ { node: battery, mode: 'children' } ] );
  h.apply();
  assert.equal( label.opacity, 1, 'the old-style label stays' ); assert.equal( art.opacity, 0, 'the art goes' );
  h.restore();
  const view = N( { children: [ label ] } );
  assert.equal( resolveNode( view, { path: [ 0 ], sig: { kind: 'text' } } ), label );
  assert.equal( resolveNode( view, { path: [ 0 ], sig: { kind: 'node' } } ), label, 'a sig recorded as "node" by the earlier rule still resolves' );
  assert.equal( resolveNode( view, { path: [ 0 ], sig: { kind: 'shape' } } ), null );
} );
