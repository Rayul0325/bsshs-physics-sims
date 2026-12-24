// The kit fixes of the batch-1 round (kit3d/AGENTS.md, docs/verify.md): one test per fix, named "FIX n". Each test is the one that
// must fail when exactly that fix is broken (mutation check). Pure parts run without a browser; the rest on the real faradays-law and
// wave-interference builds with the fixture scenes of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Color, SRGBColorSpace } from 'three';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor, themedBuild } from './helpers.mjs';
import { parseCssColor } from '../../kit3d/runtime/world.mjs';
import { injectScene, extractSceneData, sceneTokens } from '../../kit3d/inject.mjs';
import { loadTokens } from '../../theme/index.mjs';
import { validateTruth, screenOrbit, anyOrbit, conceptsFor, screenToggle } from '../../kit3d/truth.mjs';
import { makeReader } from '../../kit3d/runtime/sim.mjs';
import { pickOwners } from '../../kit3d/runtime/input.mjs';
import { unionNodes } from '../../tools/lib/scene-core.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, compareRowAt, rowNodeOf } from '../../tools/lib/scene-page.mjs';
import { probeHitboxes as probeHitboxesFn, maskOf, compareMasks, verdict, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';
import { checkSceneTruth } from '../../tools/check-scene-truth.mjs';
import { checkSceneOps } from '../../tools/check-scene-ops.mjs';
import { checkScenePerf } from '../../tools/check-scene-perf.mjs';

const SKIP_FL = skipFor( 'faradays-law' );
const SKIP_WI = skipFor( 'wave-interference' );
const T = { timeout: 15 * 60 * 1000 };
let browser;

before( async () => {
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );

/** A page of `id` with the fixture scene, optionally another scene.mjs and a truth edit. */
const pageOf = ( name, id, v ) => scenePage( name, id, v ? makeScenes( name, id, v ) : FIXTURE_SCENES );
const uiRect = page => page.evaluate( () => { const u = document.querySelector( '#bsshs-kit-ui' ).getBoundingClientRect(); const d = window.phet.joist.sim.display.domElement.getBoundingClientRect(); return { ui: { left: u.left, top: u.top, right: u.right, bottom: u.bottom }, display: { left: d.left, top: d.top, right: d.right, bottom: d.bottom } }; } );
const fixtureTruth = () => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, 'faradays-law', 'truth.json' ), 'utf8' ) );
const near = ( a, b, msg ) => assert.ok( Math.abs( a - b ) <= 0.51, `${msg}: ${a} vs ${b}` );

// ---- 1 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 1 parseCssColor reads a scenery Color (toCSS), a numeric r/g/b object and CSS text; anything else gives the fallback without a console warning', t => {
  const warn = t.mock.method( console, 'warn', () => {} );
  const fallback = new Color( 0.25, 0.5, 0.75 );
  // a scenery Color: toString() is "Color(r,g,b,a)", which is not CSS (three.js would warn "Unknown color" on every frame)
  const scenery = ( r, g, b ) => ( { r, g, b, a: 1, toCSS: () => `rgba(${r},${g},${b},1)`, toString: () => `Color(${r},${g},${b},1)` } );
  const want = new Color().setRGB( 10 / 255, 20 / 255, 30 / 255, SRGBColorSpace );
  assert.ok( parseCssColor( scenery( 10, 20, 30 ), fallback ).equals( want ), 'object with toCSS()' );
  assert.ok( parseCssColor( { r: 10, g: 20, b: 30 }, fallback ).equals( want ), 'object with numeric r, g, b' );
  assert.ok( parseCssColor( 'rgba(10, 20, 30, 0.5)', fallback ).equals( want ), 'CSS text still works' );
  assert.equal( parseCssColor( ['#', 'ff8800'].join( '' ), fallback ).getHexString(), 'ff8800', 'hex text still works' );
  for ( const junk of [ {}, null, undefined, 42, [], { toCSS: () => 7 }, { toCSS: () => 'not a colour!' }, 'definitely not a colour!', '###', { r: 1, g: 'x', b: 3 } ] ) {
    assert.equal( parseCssColor( junk, fallback ), fallback, `fallback for ${JSON.stringify( junk )}` );
  }
  for ( let i = 0; i < 60; i++ ) { parseCssColor( scenery( 1, 2, 3 ), fallback ); parseCssColor( {}, fallback ); } // a per-frame call
  assert.equal( warn.mock.callCount(), 0, `no console warning (got ${warn.mock.calls.map( c => c.arguments[ 0 ] ).slice( 0, 2 )})` );
} );

// ---- 2 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 2 the scene data carries every colour token of the sim group (canvasDark, textOnDark, control, ...), values from theme/tokens.json', async () => {
  const sim = loadTokens().sim;
  const data = extractSceneData( await injectScene( '<html><body></body></html>', { id: 'faradays-law', scenesDir: FIXTURE_SCENES } ) );
  for ( const [ k, v ] of Object.entries( sim ).filter( ( [ , x ] ) => typeof x === 'string' ) ) { assert.equal( data.tokens[ k ], v, `tokens.${k}` ); }
  assert.ok( data.tokens.canvasDark && data.tokens.textOnDark && data.tokens.control, 'the three that scenes asked for' );
  assert.deepEqual( data.tokens.scene, sim.scene ); assert.deepEqual( data.tokens.physics, sim.physics );
  assert.equal( data.tokens.check, undefined, 'the check thresholds are not scene tokens' );
  assert.deepEqual( Object.keys( sceneTokens( { a: 'x', b: 1, scene: {}, physics: {} }, 'f' ) ).sort(), [ 'a', 'fontStack', 'physics', 'scene' ], 'a colour added to the sim group later reaches the scenes too' );
} );

// ---- 3 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 3 per-screen orbit: truth screens[].orbit overrides truth.orbit; the 돌려 보기 button, the mode, V15 view-switch and pinch follow the screen', { skip: SKIP_FL || SKIP_WI, ...T }, async () => {
  // pure: validator and readers
  const base = fixtureTruth();
  const withOrbit = o => { const t = JSON.parse( JSON.stringify( base ) ); t.screens[ 0 ].orbit = o; return t; };
  assert.deepEqual( validateTruth( withOrbit( 'none' ), { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ), [] );
  assert.match( validateTruth( withOrbit( 'free' ), { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ).join( '\n' ), /screens\[0\]\.orbit must be one of/ );
  assert.equal( screenOrbit( base, base.screens[ 0 ] ), 'observe' ); assert.equal( screenOrbit( withOrbit( 'none' ), withOrbit( 'none' ).screens[ 0 ] ), 'none' );
  { const t = withOrbit( 'interactive' ); t.orbit = 'none'; assert.equal( anyOrbit( t ), true, 'a screen offers it although the top level says none' ); t.screens[ 0 ].orbit = 'none'; assert.equal( anyOrbit( t ), false ); }
  assert.deepEqual( screenToggle( base, { toggle: { corner: 'top-right' } } ), { corner: 'top-right' } );

  // browser, two screens (wave-interference fixture): screen 0 has no turning, screen 1 inherits observe
  const wi = await pageOf( 'fix3-wi', 'wave-interference', { truth: t => { t.screens[ 0 ].orbit = 'none'; } } );
  const { page, context, errors } = await openScenePage( browser, wi );
  try {
    const orbitBtn = () => page.locator( '#bsshs-kit-ui .seg button[data-m="orbit"]' ).isVisible();
    await goScreen( page, 1 );
    assert.equal( await orbitBtn(), true, 'screen 1 offers 돌려 보기' );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
    assert.equal( ( await page.evaluate( () => window.__bsshsKit.state() ) ).mode, 'orbit' );
    await goScreen( page, 0 );
    assert.equal( await orbitBtn(), false, 'screen 0 does not' );
    let st = await page.evaluate( () => window.__bsshsKit.state() );
    assert.deepEqual( [ st.mode, st.orbit ], [ 'fixed', 'none' ], 'the view falls back to 고정 on a screen that does not allow turning' );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
    assert.equal( ( await page.evaluate( () => window.__bsshsKit.state() ) ).mode, 'fixed', 'and cannot be turned there' );
    await goScreen( page, 1 );
    st = await page.evaluate( () => window.__bsshsKit.state() );
    assert.deepEqual( [ st.mode, st.orbit ], [ 'orbit', 'observe' ], 'back on a screen that allows it, the turned view returns' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }

  // V15 follows the screen: no turning on the first screen -> no button, the kit refuses; turning only per screen -> button, pinch works
  const none = await pageOf( 'fix3-none', 'faradays-law', { truth: t => { t.orbit = 'observe'; t.screens[ 0 ].orbit = 'none'; } } );
  const a = await checkSceneOps( { target: none, plain: themedBuild( 'faradays-law' ), id: 'faradays-law', quiet: true, only: [ 'view-switch' ] } );
  assert.equal( a.ok, true, JSON.stringify( a.operations.filter( o => !o.ok ) ) );
  const only = await pageOf( 'fix3-only', 'faradays-law', { truth: t => { t.orbit = 'none'; t.screens[ 0 ].orbit = 'observe'; } } );
  const b = await checkSceneOps( { target: only, plain: themedBuild( 'faradays-law' ), id: 'faradays-law', quiet: true, only: [ 'view-switch', 'pinch' ] } );
  assert.equal( b.ok, true, JSON.stringify( b.operations.filter( o => !o.ok ) ) );
  assert.deepEqual( b.operations.map( o => o.op ).sort(), [ 'pinch', 'view-switch' ] );
} );

// ---- 4 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 4 concept labels per screen: a derived row with screen shows its 「개념도」 only there, a row without it on every screen', { skip: SKIP_WI, ...T }, async () => {
  const truth = { derived: [ { export: 'a', concept: 'both' }, { export: 'b', concept: 'only-1', screen: 1 }, { export: 'c', screen: 0 }, { export: 'd', concept: 'only-0', screen: 0 } ] };
  assert.deepEqual( conceptsFor( truth, 0 ), [ 'both', 'only-0' ] ); assert.deepEqual( conceptsFor( truth, 1 ), [ 'both', 'only-1' ] ); assert.deepEqual( conceptsFor( {}, 0 ), [] );
  const file = await pageOf( 'fix4', 'wave-interference', { truth: t => { t.derived = [ { export: 'nothing', concept: 'both' }, { export: 'other', concept: 'only-1', screen: 1 } ]; } } );
  const { page, context } = await openScenePage( browser, file );
  try {
    const labels = () => page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].filter( e => e.offsetParent !== null ).map( e => e.textContent ) );
    await goScreen( page, 0 );
    assert.deepEqual( await labels(), [ '개념도 · both' ], 'screen 0: the row without screen only' );
    await goScreen( page, 1 );
    assert.deepEqual( await labels(), [ '개념도 · both', '개념도 · only-1' ], 'screen 1: both rows' );
    await goScreen( page, 0 );
    assert.deepEqual( await labels(), [ '개념도 · both' ], 'and gone again on screen 0' );
  }
  finally { await context.close(); }
} );

// ---- 5 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 5a truth object rows: node may be a list; V13 compares against the union of the nodes', { skip: SKIP_FL, ...T }, async () => {
  const fx = fixtureTruth();
  const withNode = node => { const t = JSON.parse( JSON.stringify( fx ) ); t.screens[ 0 ].objects[ 0 ].node = node; return validateTruth( t, { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ).join( '\n' ); };
  assert.equal( withNode( [ 'magnetBody', 'magnetGroup' ] ), '' ); assert.match( withNode( [ 'magnetBody', 'ghost' ] ), /unknown node "ghost"/ ); assert.match( withNode( [] ), /node list is empty/ );
  // the union: bounds of both boxes, the larger opacity, visible when any is
  const a = { minX: 0, maxX: 10, minY: 0, maxY: 20, opacity: 0.2, visible: false }, b = { minX: 30, maxX: 50, minY: 5, maxY: 8, opacity: 0.9, visible: true };
  assert.deepEqual( unionNodes( [ a, b ] ), { minX: 0, maxX: 50, minY: 0, maxY: 20, width: 50, height: 20, opacity: 0.9, visible: true } );
  const nodes = { a, b };
  assert.equal( rowNodeOf( { node: 'a' }, nodes ), a ); assert.equal( rowNodeOf( { node: [ 'a', 'zz' ] }, nodes ), null );
  const pos = compareRowAt( { id: 'x', node: [ 'a', 'b' ], ref: 'center', tol: 1 }, { x: 25, y: 10 }, rowNodeOf( { node: [ 'a', 'b' ] }, nodes ) );
  assert.equal( pos.position.dist, 0, 'the centre of the union box' );
  // in the browser: a row whose node is a list is compared like any row (the kit page itself is unchanged)
  const file = await pageOf( 'fix5a', 'faradays-law', { truth: t => { t.screens[ 0 ].objects[ 0 ].node = [ 'magnetBody', 'magnetBody' ]; } } );
  const r = await checkSceneTruth( { target: file, id: null, cases: null, quiet: true } );
  assert.deepEqual( r.problems, [] ); assert.equal( r.ok, true, JSON.stringify( r.rows ) );
} );

test( 'FIX 5b pick ownership: a draggable owns its whole object; a second register of it, or a register of a mesh below it, never takes it away (pickMap)', { skip: SKIP_FL, ...T }, async () => {
  // pure rule
  const node = ( name, parent = null ) => ( { name, parent } );
  const group = node( 'group' ), mesh = node( 'mesh', group ), cap = node( 'cap', group ), other = node( 'other' ), lone = node( 'lone' );
  const reg = ( ...rows ) => rows.map( ( [ id, object, draggable ] ) => [ id, { object, draggable } ] );
  assert.equal( pickOwners( reg( [ 'magnet', group, true ], [ 'value', group, false ] ) )( mesh ), 'magnet', 'a later plain registration of the same object' );
  assert.equal( pickOwners( reg( [ 'value', group, false ], [ 'magnet', group, true ] ) )( mesh ), 'magnet', 'an earlier one' );
  assert.equal( pickOwners( reg( [ 'magnet', group, true ], [ 'cap', cap, false ] ) )( cap ), 'magnet', 'a mesh registered plainly below a draggable' );
  assert.equal( pickOwners( reg( [ 'a', group, false ], [ 'b', cap, false ] ) )( cap ), 'b', 'without a draggable the nearest registration owns it' );
  assert.equal( pickOwners( reg( [ 'a', group, false ], [ 'b', group, false ] ) )( mesh ), 'b', 'plain registrations of one object: the later one (as before)' );
  assert.equal( pickOwners( reg( [ 'a', group, true ], [ 'b', cap, true ] ) )( cap ), 'b', 'draggable inside a draggable: the nearer one' );
  assert.equal( pickOwners( reg( [ 'magnet', group, true ] ) )( other ), null, 'an unregistered solid thing' ); assert.equal( pickOwners( [] )( lone ), null );
  // in the kit: the silhouette of the draggable still has all its cells
  const file = await pageOf( 'fix5b', 'faradays-law', { scene: 'register-nodes.scene.mjs', truth: t => { t.screens[ 0 ].registerTwice = true; } } );
  const { page, context, errors } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const cells = await page.evaluate( () => {
      const k = window.__bsshsKit, count = id => { const m = k.pickMap( 6, [ id ] ); return m.ids.filter( v => v === m.names.indexOf( id ) ).length; };
      return { magnet: count( 'magnet' ), magnetValue: count( 'magnetValue' ), cap: count( 'cap' ), all: k.pickMap( 6 ).ids.filter( v => v >= 0 ).length };
    } );
    assert.ok( cells.magnet > 20, `the draggable keeps its silhouette (${JSON.stringify( cells )})` );
    assert.equal( cells.magnetValue, 0, 'the second registration of the same group owns nothing' );
    assert.equal( cells.cap, 0, 'the mesh below the draggable owns nothing' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'FIX 5c V15 hitbox: the grab mask of an object drawn from several nodes is the union of theirs', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, nodes ) => {
    const file = await pageOf( name, 'faradays-law', { scene: 'register-nodes.scene.mjs', truth: t => { t.screens[ 0 ].registerNodes = nodes; } } );
    return checkSceneOps( { target: file, plain: themedBuild( 'faradays-law' ), id: 'faradays-law', quiet: true, only: [ 'hitbox' ] } );
  };
  const same = await run( 'fix5c-same', [ 'magnetBody', 'magnetBody' ] );
  assert.equal( same.ok, true, JSON.stringify( same.operations ) );
  const wide = await run( 'fix5c-wide', [ 'magnetBody', 'flipButton' ] ); // the flip button is grabbable in the union but nothing is seen there
  assert.equal( wide.ok, false, 'a second node that is not part of the picture makes the grab area bigger than what is seen' );
  assert.match( JSON.stringify( wide.operations ), /extra/ );
} );

// ---- 6 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 6 V15 hitbox: a hidden PhET node under a grabbable object does not count as covering it', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( 'fix6', 'faradays-law', { truth: t => { t.screens[ 0 ].hide.push( { node: 'flipButton', mode: 'opacity' } ); } } );
  const { page, context } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    // put the (hidden, still pickable) flip button under the magnet: below it in the PhET order, so the press still grabs the magnet
    const spec = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = ( sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen ) )[ 0 ].view;
      const magnet = view.children[ 7 ].children[ 1 ], flip = view.children[ 5 ].children[ 0 ];
      const V2 = sim.display.rootNode.translation.constructor;
      const g = n => n.localToGlobalBounds( n.localBounds ), m = g( magnet ), f = g( flip );
      const to = flip.parents[ 0 ].globalToLocalPoint( new V2( m.centerX, m.centerY ) ), from = flip.parents[ 0 ].globalToLocalPoint( new V2( f.centerX, f.centerY ) );
      flip.translation = flip.translation.plusXY( to.x - from.x, to.y - from.y );
      return { magnet: [ 7, 1 ] };
    } );
    await frames( page ); await page.waitForTimeout( 400 ); await frames( page );
    const probe = async () => {
      const r = await page.evaluate( probeHitboxesFn, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ spec.magnet ] } ], mode: 'fixed' } );
      const m = r.objects.magnet;
      return compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: maskOf( m.grabTouch ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: HITBOX_DEFAULTS.tolPx } );
    };
    const good = await probe();
    assert.equal( verdict( good, { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells } ).ok, true, JSON.stringify( good ) );
    assert.ok( good.seenCells > 100, 'the magnet is seen' );
    // control: if the invisible node counted as a drawn control, the same picture would fail (the scenario is real)
    await page.evaluate( () => { window.__bsshsKit.isHidden = () => false; } );
    const old = await probe();
    assert.equal( verdict( old, { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells } ).ok, false, `without the fix: ${JSON.stringify( old )}` );
  }
  finally { await context.close(); }
} );

// ---- 7 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 7 V16 autoQuality starts from the start level: a run whose quality was already lowered under load still passes', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( 'fix7', 'faradays-law' );
  const r = await checkScenePerf( { target: file, frames: 30, quiet: true, degradeFirst: true } );
  assert.equal( r.checks.autoQuality.ok, true, JSON.stringify( r.checks.autoQuality ) );
  assert.equal( r.checks.autoQuality.before.level, 0, 'reset to the start level before the forced-slow phase' );
  assert.ok( r.checks.autoQuality.after.level >= 2 );
} );

// ---- 8 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 8 readPaths: lists come out as detached copies; a null on the way or a short list is pending, not lost; optional paths do not drop the screen', { skip: SKIP_FL, ...T }, async () => {
  const prop = value => ( { value, link() {} } );
  const model = {
    drops: [ { x: 1, y: 2 }, { x: 3, y: 4 } ], lattice: new Float32Array( [ 0.5, 1.5, 2.5 ] ), nums: [ 1, NaN, 3 ],
    particles: [ { id: 7, positionProperty: prop( { x: 5, y: 6 } ), speedProperty: prop( 2 ), step() {}, get live() { return 9; }, name: 'p0' } ],
    empty: [], selected: prop( null ), obj: { deep: 1 }, magnet: { positionProperty: prop( { x: 1, y: 2 } ) }
  };
  const r = makeReader( model, { drops: 'drops', lat: 'lattice', nums: 'nums', parts: 'particles', empty: 'empty', first: 'empty[0].positionProperty.value', sel: 'selected.value.x', obj: 'obj', gone: 'missing.value', x: 'magnet.positionProperty.value.x', late: 'nums[5]' } );
  assert.deepEqual( r.read( 'drops' ), [ { x: 1, y: 2 }, { x: 3, y: 4 } ] );
  assert.deepEqual( [ ...r.read( 'lat' ) ], [ 0.5, 1.5, 2.5 ] ); assert.ok( r.read( 'lat' ) instanceof Float32Array );
  assert.deepEqual( r.read( 'nums' ), [ 1, null, 3 ], 'a non-finite number is null' );
  assert.deepEqual( r.read( 'parts' ), [ { id: 7, positionProperty: { x: 5, y: 6 }, speedProperty: 2, name: 'p0' } ], 'records: data fields, Properties as their value, no function, no accessor' );
  assert.deepEqual( r.read( 'empty' ), [] ); assert.equal( r.read( 'obj' ), null, 'a bare object stays null' ); assert.equal( r.read( 'x' ), 1 );
  // detached: writing to a copy never reaches the model
  const c = r.read( 'drops' ); c[ 0 ].x = 99; c.push( 1 ); r.read( 'lat' )[ 0 ] = 99; r.read( 'parts' )[ 0 ].id = 0;
  assert.equal( model.drops[ 0 ].x, 1 ); assert.equal( model.drops.length, 2 ); assert.equal( model.lattice[ 0 ], 0.5 ); assert.equal( model.particles[ 0 ].id, 7 );
  // pending vs lost
  assert.deepEqual( r.unresolved(), [ 'gone' ], 'only a property name that is not there is lost' );
  assert.deepEqual( r.pending().sort(), [ 'first', 'late', 'sel' ], 'an empty list, a short list and a null on the way are pending' );
  assert.equal( r.read( 'first' ), null ); assert.equal( r.read( 'sel' ), null );
  model.empty.push( { positionProperty: prop( { x: 8, y: 9 } ) });
  assert.deepEqual( r.read( 'first' ), { x: 8, y: 9 } ); assert.deepEqual( r.pending().sort(), [ 'late', 'sel' ] );
  assert.deepEqual( makeReader( model, { gone: 'missing.value' }, { optional: [ 'gone' ] } ).unresolved(), [], 'optional: may be lost' );
  assert.match( validateTruth( ( () => { const t = fixtureTruth(); t.screens[ 0 ].optional = [ 'nope' ]; return t; } )(), { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ).join( '\n' ), /optional must be a list of readPaths names/ );

  // browser: a path that is not there drops the screen to 2D unless it is listed optional
  const lost = await pageOf( 'fix8-lost', 'faradays-law', { truth: t => { t.screens[ 0 ].readPaths.ghost = 'ghost.positionProperty.value'; } } );
  const kept = await pageOf( 'fix8-opt', 'faradays-law', { truth: t => { t.screens[ 0 ].readPaths.ghost = 'ghost.positionProperty.value'; t.screens[ 0 ].optional = [ 'ghost' ]; } } );
  for ( const [ file, active ] of [ [ lost, false ], [ kept, true ] ] ) {
    const { page, context, warnings } = await openScenePage( browser, file );
    try {
      await goScreen( page, 0 );
      const st = await page.evaluate( () => window.__bsshsKit.state() );
      assert.equal( st.active, active, `active=${st.active} with ${file.includes( 'opt' ) ? 'optional' : 'lost'} path (warnings ${warnings.join( ' | ' )})` );
      if ( !active ) { assert.ok( warnings.some( w => /no longer resolves: ghost/.test( w ) ), 'the 2D fallback warns once with the name' ); }
    }
    finally { await context.close(); }
  }
} );

// ---- 9 ------------------------------------------------------------------------------------------------------------------------------
test( 'FIX 9 the view toggle sits in its corner of the PhET display rectangle (a drawer or sheet shrinks it), per screen; at the full window it is where it always was', { skip: SKIP_FL, ...T }, async () => {
  // default: top-left, margin 12, exactly the old window-anchored place
  const def = await openScenePage( browser, await pageOf( 'fix9-default', 'faradays-law' ) );
  try {
    await goScreen( def.page, 0 );
    const r = await uiRect( def.page );
    near( r.ui.left, 12, 'default left' ); near( r.ui.top, 12, 'default top' );
    assert.deepEqual( [ r.display.left, r.display.top, r.display.right, r.display.bottom ], [ 0, 0, 1280, 800 ], 'the display is the window without a drawer' );
  }
  finally { await def.context.close(); }
  // top-right with an offset; then the display shrinks (drawer side panel): the toggle stays in the display's corner
  const tr = await openScenePage( browser, await pageOf( 'fix9-tr', 'faradays-law', { truth: t => { t.toggle = { corner: 'top-right', dx: 5, dy: 7 }; } } ) );
  try {
    await goScreen( tr.page, 0 );
    let r = await uiRect( tr.page );
    near( r.ui.right, 1280 - 12 - 5, 'top-right dx 5' ); near( r.ui.top, 12 + 7, 'top-right dy 7' );
    await tr.page.evaluate( () => { const sim = window.phet.joist.sim; sim.resizeToWindow = function () {}; sim.resize( 900, 700 ); } );
    await frames( tr.page ); await tr.page.waitForTimeout( 400 ); await frames( tr.page );
    r = await uiRect( tr.page );
    assert.deepEqual( [ r.display.right, r.display.bottom ], [ 900, 700 ], 'the display shrank' );
    near( r.ui.right, 900 - 12 - 5, 'after the shrink the toggle is inside the display, not on the drawer' ); near( r.ui.top, 19, 'top unchanged' );
  }
  finally { await tr.context.close(); }
  // a screen entry's own toggle wins over the top-level one
  const br = await openScenePage( browser, await pageOf( 'fix9-screen', 'faradays-law', { truth: t => { t.screens[ 0 ].toggle = { corner: 'bottom-right', dx: 0, dy: 20 }; } } ) );
  try {
    await goScreen( br.page, 0 );
    const r = await uiRect( br.page );
    near( r.ui.right, 1280 - 12, 'per-screen corner right' ); near( r.ui.bottom, 800 - 12 - 20, 'per-screen offset bottom' );
  }
  finally { await br.context.close(); }
  assert.match( validateTruth( ( () => { const t = fixtureTruth(); t.screens[ 0 ].toggle = { corner: 'middle' }; return t; } )(), { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ).join( '\n' ), /screens\[0\]\.toggle\.corner must be one of/ );
} );

// ---- 10 -----------------------------------------------------------------------------------------------------------------------------
test( 'FIX 10 the orthographic camera branch sizes the shadow frustum too', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( 'fix10', 'faradays-law', { scene: 'helpers.scene.mjs', truth: t => { t.projection = 'ortho'; } } );
  const { page, context } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const r = await page.evaluate( () => {
      const w = window.__bsshsKit.world, c = w.lights.key.shadow.camera;
      return { camera: w.camera.type, W: w.view.W, H: w.view.H, left: c.left, right: c.right, top: c.top, bottom: c.bottom, map: w.lights.key.shadow.mapSize.x };
    } );
    assert.equal( r.camera, 'OrthographicCamera' );
    assert.deepEqual( [ r.left, r.right, r.top, r.bottom ], [ -r.W, r.W, r.H, -r.H ], 'the shadow frustum covers the display, as in the perspective branch' );
    assert.equal( r.map, loadTokens().sim.scene.quality.shadowMapSize );
  }
  finally { await context.close(); }
} );

// ---- nice to have -------------------------------------------------------------------------------------------------------------------
test( 'NICE kit.place( obj, node, { z } ), kit.lights / kit.renderer / kit.scene, orbitView.targetY and the precompile at boot', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( 'nice', 'faradays-law', { scene: 'place-and-lights.scene.mjs', truth: t => { t.orbitView = { targetY: 40 }; } } );
  const { page, context, errors } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const r = await page.evaluate( () => {
      const f = window.__fixtureKit; f.group.updateMatrixWorld( true );
      const k = window.__bsshsKit;
      return { z: f.group.matrixWorld.elements[ 14 ], lights: f.lights, key: f.key, renderer: f.renderer, scene: f.scene, active: k.state().active };
    } );
    assert.equal( r.z, 50, 'the node plane is the reference, z floats above it' );
    assert.deepEqual( r.lights, [ 'ambient', 'key', 'fill' ] ); assert.ok( r.key && r.renderer && r.scene );
    assert.equal( r.active, true );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
    await page.waitForTimeout( 1500 ); await frames( page );
    const y = await page.evaluate( () => window.__bsshsKit.world.view.targetY );
    assert.ok( y > 30 && y <= 40, `targetY eases in with the turn (${y})` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );
