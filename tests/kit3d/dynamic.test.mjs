// The kit round for objects created at run time (kit3d/AGENTS.md 「풀」, docs/verify.md): one test per fix, named "DYN n". Each test is
// the one that must fail when exactly that fix is broken (mutation check). Pure parts run without a browser; the rest on the real
// charges-and-fields build (2016 scenery, starts with no charges) with the fixture scene of tests/kit3d/fixtures/scenes/charges-and-fields.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor, themedBuild } from './helpers.mjs';
import { validateTruth, addProblems } from '../../kit3d/truth.mjs';
import { makePoolMatcher, makeHider } from '../../kit3d/runtime/sim.mjs';
import { comparePointSets } from '../../tools/lib/scene-core.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyState, probePools, poolProbeArg, rowsNow, comparePoolRowAt } from '../../tools/lib/scene-page.mjs';
import { checkSceneTruth } from '../../tools/check-scene-truth.mjs';
import { checkSceneDerive, sceneValueOf } from '../../tools/check-scene-derive.mjs';
import { checkSceneOps } from '../../tools/check-scene-ops.mjs';

const ID = 'charges-and-fields';
const SKIP = skipFor( ID );
const T = { timeout: 20 * 60 * 1000 };
let browser;

before( async () => {
  if ( SKIP ) { return; }
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );

const fixtureTruth = () => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, ID, 'truth.json' ), 'utf8' ) );
const pageOf = ( name, v ) => scenePage( name, ID, v ? makeScenes( name, ID, v ) : FIXTURE_SCENES );
const stateOf = name => fixtureTruth().states.find( s => s.name === name );
const kitNow = page => page.evaluate( () => { const k = window.__bsshsKit; const r = k.report(); return { state: k.state(), charges: r && r.charges, sensors: r && r.sensors }; } );
const listLengths = page => page.evaluate( () => { const m = window.phet.joist.sim.screens[ 0 ].model; return { charges: m.chargedParticles._array.length, sensors: m.electricFieldSensors._array.length }; } );
const charge = ( x, y, sign = 'Positive' ) => ( { factory: `add${sign}Charge`, tandem: 'chargedParticleGroupTandem', set: { positionProperty: { x, y }, isActiveProperty: true } } );
const sensor = ( x, y ) => ( { factory: 'addElectricFieldSensor', tandem: 'electricFieldSensorGroupTandem', set: { positionProperty: { x, y }, isActiveProperty: true } } );
/** Opens the fixture page (or a variant) on screen 0. */
async function open( file ) {
  const s = await openScenePage( browser, file );
  await goScreen( s.page, 0 );
  return s;
}

// ---- 1 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 1 states and hitbox poses may ADD model elements through a named factory (plain names only); a state that adds starts from the reset, so states stay independent', { skip: SKIP, ...T }, async () => {
  const t = fixtureTruth();
  assert.deepEqual( validateTruth( t, { id: ID, deriveExports: [ 'fieldAt' ] } ), [] );
  const bad = rows => addProblems( rows, 'st' ).join( '\n' );
  assert.equal( bad( [ charge( 0, 0 ) ] ), '' );
  assert.match( bad( [ { factory: 'chargedParticles[0].dispose' } ] ), /factory must be a plain dotted name/ );
  assert.match( bad( [ { factory: 'addPositiveCharge()' } ] ), /factory must be a plain dotted name/ );
  assert.match( bad( [ { factory: '__proto__.polluted' } ] ), /factory must be a plain dotted name/ );
  assert.match( bad( [ { factory: 'a.constructor' } ] ), /factory must be a plain dotted name/ );
  assert.match( bad( [ { factory: 'f', tandem: 'groups[1]' } ] ), /tandem must be a plain dotted name/ );
  assert.match( bad( [ { factory: 'f', args: [ { $ref: 'nope' } ] } ] ), /args/ );
  assert.equal( bad( [ { factory: 'f', as: 'v1', args: [ { $vector: [ 1, 2 ] } ] }, { factory: 'g', args: [ { $ref: 'v1' }, 3, 'x', true, null ] } ] ), '' );
  assert.match( bad( [ { factory: 'f', set: { 'a[0]': 1 } } ] ), /set must be an object/ );
  assert.match( bad( [ { factory: 'f', run: 'x' } ] ), /unknown key "run"/ );
  assert.match( bad( [] ), /non-empty list/ );
  const withState = st => { const u = fixtureTruth(); u.states = [ st ]; return validateTruth( u, { id: ID, deriveExports: [ 'fieldAt' ] } ).join( '\n' ); };
  assert.match( withState( { name: 'x' } ), /needs a name and a "set" object, an "add" list or a "case" name/ );
  assert.match( withState( { name: 'x', add: [ charge( 0, 0 ) ], case: 'c' } ), /"add" and "case" do not go together/ );
  assert.match( withState( { name: 'x', set: {}, reset: 'yes' } ), /reset must be a boolean/ );
  { const u = fixtureTruth(); u.operations.find( o => o.op === 'hitbox' ).poses[ 0 ].add[ 0 ].factory = 'x[0]'; assert.match( validateTruth( u, { id: ID, deriveExports: [ 'fieldAt' ] } ).join( '\n' ), /hitbox pose "pair"\.add\[0\]\.factory/ ); }

  const { page, context, errors } = await open( await pageOf( 'dyn1' ) );
  try {
    await applyState( page, 0, stateOf( 'pair' ) );
    assert.deepEqual( await listLengths( page ), { charges: 2, sensors: 1 }, 'the factories created live elements' );
    const first = await page.evaluate( () => { const c = window.phet.joist.sim.screens[ 0 ].model.chargedParticles._array[ 0 ]; return { x: c.positionProperty.value.x, y: c.positionProperty.value.y, active: c.isActiveProperty.value, charge: c.charge }; } );
    assert.deepEqual( first, { x: -1, y: 0.5, active: true, charge: 1 }, 'the set entries reached the new element' );
    await applyState( page, 0, stateOf( 'far' ) );
    assert.deepEqual( await listLengths( page ), { charges: 1, sensors: 1 }, 'the next adding state starts from the reset: nothing carried over' );
    await applyState( page, 0, { name: 'keep', set: {} } );
    assert.deepEqual( await listLengths( page ), { charges: 1, sensors: 1 }, 'a state without add (and without reset: true) continues from the one before, as before' );
    await applyState( page, 0, { name: 'clean', reset: true } );
    assert.deepEqual( await listLengths( page ), { charges: 0, sensors: 0 }, 'reset: true alone empties the screen' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 2 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 2 a pool pairs each model element with the child node that holds THAT element (not the child with the same index); V13 fails a scene that pairs by index', { skip: SKIP, ...T }, async () => {
  // pure: fake model list and layer, children in another order than the list and mixed with another kind
  const a = { name: 'a' }, b = { name: 'b' }, s = { name: 'sensor' };
  const nodeA = { modelElement: a, children: [] }, nodeB = { modelElement: b, children: [] }, nodeS = { modelElement: s, children: [] };
  const layer = { children: [ nodeB, nodeS, nodeA ] };
  const model = { charges: { _array: [ a, b ] }, plain: [ a ], gone: null };
  const m = makePoolMatcher( model, { list: 'charges', match: 'modelElement' }, layer );
  const first = m.scan();
  assert.deepEqual( first.map( x => [ x.index, x.node ] ), [ [ 0, nodeA ], [ 1, nodeB ] ], 'by element, through the ObservableArray _array' );
  layer.children = [ nodeA, nodeB, nodeS ]; // PhET moveToFront / a re-order
  model.charges._array = [ b, a ];
  const again = m.scan();
  assert.deepEqual( again.map( x => [ x.el, x.node ] ), [ [ b, nodeB ], [ a, nodeA ] ] );
  assert.equal( again.find( x => x.el === a ).key, first.find( x => x.el === a ).key, 'an element keeps its key through re-orders' );
  assert.equal( makePoolMatcher( model, { list: 'charges' }, layer ).scan().find( x => x.el === a ).node, nodeA, 'without match: any own field that holds the element' );
  assert.equal( makePoolMatcher( model, { list: 'plain', match: 'modelElement' }, { children: [] } ).scan()[ 0 ].node, null, 'no node yet: null (the instance is hidden until the view makes one)' );
  assert.equal( makePoolMatcher( model, { list: 'charges' }, layer ).state(), 'ok' );
  assert.equal( makePoolMatcher( model, { list: 'gone.list' }, layer ).state(), 'pending' );
  assert.equal( makePoolMatcher( model, { list: 'nothere' }, layer ).state(), 'lost' );
  assert.throws( () => makePoolMatcher( model, { list: 'a()' }, layer ), /not a plain property path/ );

  // browser: one state whose layer order is charge, sensor, charge (so this test does not lean on the reset between states):
  // the fixture holds, the index-pairing variant does not
  const onlyInterleaved = t => { t.states = t.states.filter( s => s.name === 'interleaved' ); };
  const good = await checkSceneTruth( { target: await pageOf( 'dyn2-good', { truth: onlyInterleaved } ), id: null, cases: null, quiet: true } );
  assert.equal( good.ok, true, JSON.stringify( { rows: good.rows, problems: good.problems } ) );
  const wrong = await checkSceneTruth( { target: await pageOf( 'dyn2-index', { scene: 'pool-by-index.scene.mjs', truth: onlyInterleaved } ), id: null, cases: null, quiet: true } );
  assert.equal( wrong.ok, false, 'pairing by child index must fail V13' );
  const row = wrong.rows.find( r => r.id === 'charges' );
  assert.equal( row.ok, false, JSON.stringify( wrong.rows ) );
  assert.match( row.detail, /worst \d+\.\d\d px at interleaved/, row.detail );
  assert.equal( wrong.rows.find( r => r.id === 'sensors' ).ok, true, 'only the wrongly paired pool fails' );

  // a real mouse drag in 「고정」 of the first charge: PhET moves its node to the front of the layer, the pairing must follow
  const entry = fixtureTruth().screens[ 0 ];
  const { page, context, errors } = await open( await pageOf( 'dyn2-drag' ) );
  try {
    await applyState( page, 0, stateOf( 'pair' ) );
    const probe = await page.evaluate( probePools, poolProbeArg( entry ) );
    const b = probe.pools.charges[ 0 ];
    const from = { x: ( b.minX + b.maxX ) / 2, y: ( b.minY + b.maxY ) / 2 };
    await page.mouse.move( from.x, from.y ); await page.mouse.down();
    for ( let i = 1; i <= 8; i++ ) { await page.mouse.move( from.x + i * 12, from.y + i * 6 ); }
    await page.mouse.up(); await page.waitForTimeout( 500 ); await frames( page );
    const after = await page.evaluate( () => { const m = window.phet.joist.sim.screens[ 0 ].model, v = window.phet.joist.sim.screens[ 0 ].view; const c = m.chargedParticles._array[ 0 ]; const layer = v.children[ 8 ]; return { x: c.positionProperty.value.x, front: layer.children[ layer.children.length - 1 ].modelElement === c }; } );
    assert.ok( after.x > -1 + 0.3, `the drag reached the hidden 2D charge and moved the model (x ${after.x})` );
    assert.equal( after.front, true, 'PhET put the dragged node in front: child order is no longer list order' );
    const rows = await rowsNow( page, entry, 'after drag' );
    assert.ok( rows.every( r => r.ok ), JSON.stringify( rows ) );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 3 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 3 pool lifecycle: nothing at the start (screen stays 3D), one object per element while it exists, the reset removes the objects', { skip: SKIP, ...T }, async () => {
  const { page, context, errors, warnings } = await open( await pageOf( 'dyn3' ) );
  try {
    let k = await kitNow( page );
    assert.equal( k.state.active, true, 'empty lists and a pending readPath (firstCharge) keep the screen in 3D' );
    assert.equal( k.state.fallback, null );
    assert.deepEqual( [ k.charges.instances, k.sensors.instances ], [ [], [] ] );
    await applyState( page, 0, stateOf( 'pair' ) );
    k = await kitNow( page );
    assert.equal( k.charges.instances.length, 2 ); assert.equal( k.sensors.instances.length, 1 );
    assert.equal( new Set( k.charges.instances.map( i => i.id ) ).size, 2, 'one id per element' );
    assert.deepEqual( k.charges.instances.map( i => i.index ).sort(), [ 0, 1 ] );
    await applyState( page, 0, { name: 'clean', reset: true } );
    k = await kitNow( page );
    assert.deepEqual( [ k.charges.instances.length, k.sensors.instances.length ], [ 0, 0 ], 'the reset removed the elements, the scene dropped their objects' );
    const left = await page.evaluate( () => window.__bsshsKit.snapshot().filter( r => r.owner === 'charges' || r.owner === 'sensors' ).length );
    assert.equal( left, 2, 'only the two (empty) pool containers are left under the scene root' );
    assert.deepEqual( errors, [] );
    assert.deepEqual( warnings.filter( w => w.includes( '[bsshs-kit]' ) ), [] );
  }
  finally { await context.close(); }
} );

// ---- 4 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 4 a pool whose model list is LOST (the build changed) drops the screen to 2D with one warning, unless the pool is optional; an empty list does not', { skip: SKIP, ...T }, async () => {
  const run = async ( name, edit ) => {
    const { page, context, warnings } = await open( await pageOf( name, { truth: t => edit( t.screens[ 0 ].pools[ 0 ] ) } ) );
    try { return { st: ( await kitNow( page ) ).state, warnings: warnings.filter( w => w.includes( '[bsshs-kit]' ) ) }; }
    finally { await context.close(); }
  };
  const lost = await run( 'dyn4-lost', p => { p.list = 'chargedParticlez._array'; } );
  assert.equal( lost.st.active, false );
  assert.equal( lost.warnings.length, 1 ); assert.match( lost.warnings[ 0 ], /pool charges: model list chargedParticlez\._array no longer resolves/ );
  const optional = await run( 'dyn4-optional', p => { p.list = 'chargedParticlez._array'; p.optional = true; } );
  assert.equal( optional.st.active, true, 'optional: the screen stays 3D' );
  const notList = await run( 'dyn4-notlist', p => { p.list = 'chargesAndSensorsEnclosureBounds'; } );
  assert.equal( notList.st.active, false, 'a value that is not a list is lost too' );
} );

// ---- 5 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 5 V13 points rows compare a SET of places: equal counts and every nearest distance within tol both ways, order-free (pool form and register({ points }) form)', { skip: SKIP, ...T }, async () => {
  const P = ( ...xy ) => xy.map( ( [ x, y ] ) => ( { x, y } ) );
  assert.equal( comparePointSets( P( [ 0, 0 ], [ 10, 0 ] ), P( [ 10, 1 ], [ 0, 1 ] ), 2 ).ok, true, 'order does not matter' );
  assert.equal( comparePointSets( P( [ 0, 0 ], [ 10, 0 ] ), P( [ 0, 0 ] ), 2 ).ok, false, 'count mismatch' );
  assert.equal( comparePointSets( P( [ 0, 0 ], [ 0, 1 ] ), P( [ 0, 0 ], [ 50, 0 ] ), 2 ).ok, false, 'two scene points on one 2D place cannot hide the other place' );
  assert.equal( comparePointSets( P( [ 0, 0 ] ), P( [ 3, 0 ] ), 2 ).ok, false, 'distance over tol' );
  assert.deepEqual( comparePointSets( [], [], 1 ), { ok: true, worst: 0, detail: '0 places, worst nearest distance 0.00 px (tol 1)' } );
  // pool points row: the scene's points against the visible nodes of the pool's elements
  const rep = { charges: { pool: true, instances: [], points: P( [ 5, 5 ] ) } };
  const node = { minX: 0, maxX: 10, minY: 0, maxY: 10, visible: true, ox: 5, oy: 5 };
  assert.deepEqual( comparePoolRowAt( { id: 's', pool: 'charges', prop: 'points', tol: 1 }, rep, { pools: { charges: [ node ] }, children: {} } ), { position: { dist: 0 } } );
  assert.match( comparePoolRowAt( { id: 's', pool: 'charges', prop: 'points', tol: 1 }, rep, { pools: { charges: [ node, node ] }, children: {} } ).problem, /1 places, the 2D node has 2/ );

  // browser: the plain form, kit.register( 'cloud', g, { points } ) against the children of the drag layer (states with charges only)
  const file = await pageOf( 'dyn5', { truth: t => {
    // states with charges only: a sensors row would compare nothing (V13 refuses that), so the sensors pool and its row go
    t.screens[ 0 ].pools = t.screens[ 0 ].pools.filter( p => p.id !== 'sensors' );
    t.screens[ 0 ].objects = t.screens[ 0 ].objects.filter( r => r.id !== 'sensors' ).concat( { id: 'cloud', prop: 'points', node: 'dragLayer', tol: 2 } );    t.states = [ { name: 'three', add: [ charge( -1, 0.5 ), charge( 1.2, -0.3, 'Negative' ), charge( 0.4, 1.1 ) ] } ]; // one state: no reset between states involved
  } } );
  const r = await checkSceneTruth( { target: file, id: null, cases: null, quiet: true } );
  assert.equal( r.ok, true, JSON.stringify( { rows: r.rows, problems: r.problems } ) );
  assert.match( r.rows.find( x => x.id === 'cloud' ).detail, /worst 0\.\d\d px/ );
} );

// ---- 6 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 6 hide mode art: every drawing below the node goes to opacity 0 except text, also inside nodes with listeners, nodes stay pickable, done again when children change, restored', { skip: SKIP, ...T }, async () => {
  // pure: fake scenery nodes (2016 Text: _text + _font)
  const N = ( o = {} ) => ( { opacity: 1, visible: true, children: [], _inputListeners: [], ...o } );
  const label = N( { _text: '8.4 V/m', _font: {} } ), circle = N( { _shape: {} } ), arrow = N( { _shape: {} } );
  const sensorNode = N( { children: [ arrow, circle, label ], _inputListeners: [ {} ] } );
  const plus = N( { _shape: {} } ), chargeNode = N( { children: [ N( { _shape: {} } ), plus ], _inputListeners: [ {} ] } );
  const layer = N( { children: [ chargeNode, sensorNode ] } );
  const h = makeHider( [ { node: layer, mode: 'art' } ] );
  h.apply();
  assert.deepEqual( [ label.opacity, circle.opacity, arrow.opacity, sensorNode.opacity ], [ 1, 0, 0, 1 ], 'text stays, art goes, the listener node itself stays (its text would go with it)' );
  assert.equal( chargeNode.opacity, 0, 'a node with no text under it goes as a whole' );
  assert.equal( layer.opacity, 1 );
  const late = N( { children: [ N( { _shape: {} } ) ] } );
  layer.children = [ ...layer.children, late ];
  h.apply();
  assert.equal( late.opacity, 0, 'a child added later is hidden on the next apply' );
  h.restore();
  assert.ok( [ label, circle, arrow, sensorNode, chargeNode, plus, late ].every( n => n.opacity === 1 ), 'restore puts every opacity back' );
  const layerMode = makeHider( [ { node: layer, mode: 'layer' } ] ); layerMode.apply();
  assert.equal( layer.opacity, 0, '(layer mode, for contrast, hides the labels too)' ); layerMode.restore();

  // browser: on the real sensor the value labels stay drawn, the circle does not, and the hidden charge is still pressed
  const { page, context } = await open( await pageOf( 'dyn6' ) );
  try {
    await applyState( page, 0, stateOf( 'pair' ) );
    const seen = await page.evaluate( () => {
      const v = window.phet.joist.sim.screens[ 0 ].view, layer = v.children[ 8 ];
      const eff = n => { let o = 1; for ( let a = n; a; a = a.parents[ 0 ] ) { o *= a.opacity; } return o; };
      const sensorNode = layer.children.find( c => c.modelElement && 'electricFieldProperty' in c.modelElement );
      const texts = [], art = [];
      const walk = n => { if ( typeof n._text === 'string' ) { texts.push( eff( n ) ); } else if ( !n.children.length ) { art.push( eff( n ) ); } n.children.forEach( walk ); };
      walk( sensorNode );
      const chargeNode = layer.children.find( c => c.modelElement && 'charge' in c.modelElement );
      const d = window.phet.joist.sim.display, g = chargeNode.localToGlobalPoint( new chargeNode.translation.constructor( 0, 0 ) );
      const trail = d.rootNode._picker.hitTest( g, true, false );
      return { texts, art, chargeHit: !!trail && trail.nodes.includes( chargeNode ) };
    } );
    assert.ok( seen.texts.length >= 2 && seen.texts.every( o => o === 1 ), `sensor labels drawn: ${seen.texts}` );
    assert.ok( seen.art.length >= 1 && seen.art.every( o => o === 0 ), `sensor art hidden: ${seen.art}` );
    assert.equal( seen.chargeHit, true, 'a press at the hidden charge still reaches it' );
  }
  finally { await context.close(); }
} );

// ---- 7 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 7 pickYield perChild: holes go into each overlapped child\'s own areas; the children stay pickable and draggable, the others keep PhET\'s areas, restored in 2D', { skip: SKIP, ...T }, async () => {
  const { page, context } = await open( await pageOf( 'dyn7' ) );
  try {
    // one charge half under the toolbox panel (its right half), one in the open
    await applyState( page, 0, { name: 'edge', add: [ charge( 3.4, -0.05 ), charge( -1, 0.5 ) ] } );
    const probeAt = () => page.evaluate( () => {
      const sim = window.phet.joist.sim, v = sim.screens[ 0 ].view, m = sim.screens[ 0 ].model, layer = v.children[ 8 ], toolbox = v.children[ 4 ];
      const [ edge, open ] = m.chargedParticles._array.map( el => layer.children.find( c => c.modelElement === el ) );
      const g = ( n, dx ) => n.localToGlobalPoint( new n.translation.constructor( dx, 0 ) );
      const pick = p => sim.display.rootNode._picker.hitTest( p, true, false );
      const hits = ( p, n ) => { const t = pick( p ); return !!t && t.nodes.includes( n ); };
      const t = pick( g( edge, 8 ) );
      return {
        edgeLeft: hits( g( edge, -8 ), edge ), edgeRightIsCharge: hits( g( edge, 8 ), edge ), edgeRightOver: !!t && t.nodes.includes( toolbox ) ? 'toolbox' : t ? 'other' : 'nothing',
        open: hits( g( open, 0 ), open ), openAreas: [ open.mouseArea, open.touchArea ].map( a => ( a ? 'set' : null ) ),
        edgeArea: !!edge.mouseArea, edgePickable: edge.pickable !== false, layerAreas: [ layer.mouseArea, layer.touchArea ].map( a => ( a ? 'set' : null ) ),
        kidsPickable: layer.children.map( c => c.pickable )
      };
    } );
    const fixed = await probeAt();
    assert.equal( fixed.edgeLeft, true, 'the visible part of the overlapped charge is still pressed' );
    assert.equal( fixed.edgeRightIsCharge, false, `the part under the toolbox gives way (the press goes to: ${fixed.edgeRightOver})` );
    assert.equal( fixed.open, true );
    assert.deepEqual( fixed.openAreas, [ null, 'set' ], 'a charge no control overlaps keeps exactly PhET\'s areas (mouse: its art, touch: its dilated bounds)' );
    assert.equal( fixed.edgeArea, true ); assert.equal( fixed.edgePickable, true );
    assert.deepEqual( fixed.layerAreas, [ null, null ], 'the layer itself is left alone' );
    assert.ok( fixed.kidsPickable.every( p => p !== false ), 'no child is made unpickable' );
    // and the overlapped charge can still be dragged by its visible part
    const from = await page.evaluate( () => { const sim = window.phet.joist.sim, layer = sim.screens[ 0 ].view.children[ 8 ]; const el = sim.screens[ 0 ].model.chargedParticles._array[ 0 ]; const n = layer.children.find( c => c.modelElement === el ); const p = n.localToGlobalPoint( new n.translation.constructor( -8, 0 ) ); const r = sim.display.domElement.getBoundingClientRect(); return { x: p.x + r.left, y: p.y + r.top }; } );
    await page.mouse.move( from.x, from.y ); await page.mouse.down();
    for ( let i = 1; i <= 8; i++ ) { await page.mouse.move( from.x - i * 20, from.y ); }
    await page.mouse.up(); await page.waitForTimeout( 400 );
    const x = await page.evaluate( () => window.phet.joist.sim.screens[ 0 ].model.chargedParticles._array[ 0 ].positionProperty.value.x );
    assert.ok( x < 3.4 - 0.5, `the drag moved the overlapped charge left (x ${x})` );
    // back on the panel edge, then 2D: PhET's own areas everywhere
    await applyState( page, 0, { name: 'edge-again', reset: true, add: [ charge( 3.4, -0.05 ), charge( -1, 0.5 ) ] } );
    assert.equal( ( await probeAt() ).edgeArea, true, 'holes again in 고정' );
    await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) ); await frames( page ); await page.waitForTimeout( 200 );
    const flat = await page.evaluate( () => { const layer = window.phet.joist.sim.screens[ 0 ].view.children[ 8 ]; return layer.children.map( c => [ c.mouseArea ? 'set' : null, c.touchArea ? 'set' : null ] ); } );
    assert.ok( flat.every( ( [ mouse, touch ] ) => mouse === null && touch === 'set' ), `2D: every charge has PhET's own areas back: ${JSON.stringify( flat )}` );
  }
  finally { await context.close(); }
} );

// ---- 8 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 8 V15 hitbox tries every pool instance: its grab area (the 2D node of its element, found by the check) against its 3D silhouette', { skip: SKIP, ...T }, async () => {
  const r = await checkSceneOps( { target: await pageOf( 'dyn8' ), plain: themedBuild( ID ), id: ID, quiet: true, only: [ 'hitbox' ] } );
  const op = r.operations.find( o => o.op === 'hitbox' );
  assert.equal( r.ok, true, JSON.stringify( op && op.detail ) );
  const ids = op.rows.map( x => x.where.split( ' ' )[ 2 ] );
  // the pose holds two charges only: with a sensor in the same layer, a wrong (index) pairing would fail here too, and that is DYN 2's job
  assert.equal( ids.filter( id => id.startsWith( 'charges#' ) ).length, 2, JSON.stringify( ids ) );
  assert.ok( op.rows.every( x => x.seenCells >= 6 && x.grabCells >= 6 ), `every instance really compared: ${JSON.stringify( op.rows.map( x => [ x.where, x.seenCells, x.grabCells ] ) )}` );
} );

// ---- 9 ------------------------------------------------------------------------------------------------------------------------------
test( 'DYN 9 V14 trends over states that add elements: the scene value of a pool instance is named <pool>[<list index>]', { skip: SKIP, ...T }, async () => {
  const rep = { sensors: { pool: true, instances: [ { index: 1, value: 7 }, { index: 0, value: 3 } ] }, magnet: { value: 2 } };
  assert.equal( sceneValueOf( rep, 'sensors[0]' ), 3 ); assert.equal( sceneValueOf( rep, 'sensors[1]' ), 7 );
  assert.equal( sceneValueOf( rep, 'sensors[2]' ), null ); assert.equal( sceneValueOf( rep, 'magnet' ), 2 ); assert.equal( sceneValueOf( null, 'magnet' ), null );
  const r = await checkSceneDerive( { target: await pageOf( 'dyn9' ), id: null, scenesDir: FIXTURE_SCENES, cases: null, quiet: true } );
  assert.equal( r.ok, true, JSON.stringify( r.rows ) );
  assert.match( r.rows[ 0 ].detail, /independent test .* passes; trend rank correlation 1 \(increasing\)/ );
} );

// ---- 10 -----------------------------------------------------------------------------------------------------------------------------
test( 'DYN 10 2016 scenery has no Node.hitTest: the kit\'s 「돌려 보기」 press and V15 no-cover use the node picker (a pool instance is grabbed, a control keeps its press)', { skip: SKIP, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( 'dyn10' ) );
  try {
    assert.equal( await page.evaluate( () => typeof window.phet.joist.sim.display.rootNode.hitTest ), 'undefined', 'this build really is the old generation' );
    await applyState( page, 0, stateOf( 'pair' ) );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
    await page.waitForTimeout( 1500 ); await frames( page );
    const d = await page.evaluate( () => {
      const k = window.__bsshsKit, r = k.report(), sim = window.phet.joist.sim, rect = sim.display.domElement.getBoundingClientRect();
      const b = sim.screens[ 0 ].view.children[ 6 ].globalBounds; // Reset All
      return { charge: k.decide( r.charges.instances[ 0 ].x, r.charges.instances[ 0 ].y ), control: k.decide( ( b.minX + b.maxX ) / 2 + rect.left, ( b.minY + b.maxY ) / 2 + rect.top ), id: r.charges.instances[ 0 ].id };
    } );
    assert.deepEqual( d.charge, { kind: 'object', id: d.id }, 'a press on the 3D charge grabs that instance' );
    assert.equal( d.control.kind, 'control', 'a press on Reset All stays with the sim' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  const file = await pageOf( 'dyn10-cover', { truth: t => { t.operations.find( o => o.op === 'no-cover' ).na = undefined; delete t.operations.find( o => o.op === 'no-cover' ).na; } } );
  const r = await checkSceneOps( { target: file, plain: themedBuild( ID ), id: ID, quiet: true, only: [ 'no-cover' ] } );
  assert.equal( r.ok, true, JSON.stringify( r.operations ) );
} );
