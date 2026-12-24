// The kit fixes of round 5 (the QA pass and the scene builders' requests after kit round 4; kit3d/AGENTS.md, docs/verify.md): one test
// per fix, named "KIT5 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on fake
// scenery nodes; the rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyState, listProbeArg, reportWithLists } from '../../tools/lib/scene-page.mjs';
import { validateTruth, conceptsFor, whenHolds, orbitViewFor } from '../../kit3d/truth.mjs';
import { checkSceneDerive } from '../../tools/check-scene-derive.mjs';
import { uiExtrasFit } from '../../tools/check-scene-ops.mjs';
import { probeHitboxes, maskOf, compareMasks, verdict, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';
import { makeHider } from '../../kit3d/runtime/sim.mjs';

const FL = 'faradays-law';
const SKIP_FL = skipFor( FL );
const T = { timeout: 15 * 60 * 1000 };
let browser;

before( async () => {
  if ( SKIP_FL ) { return; }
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
const count = m => m.reduce( ( a, v ) => a + v, 0 );
/** A cols x rows grid with a filled rectangle [x0, x1) x [y0, y1). */
const rect = ( cols, rows, x0, y0, x1, y1 ) => { const m = new Uint8Array( cols * rows ); for ( let j = y0; j < y1; j++ ) { for ( let i = x0; i < x1; i++ ) { m[ j * cols + i ] = 1; } } return m; };

// ---- 1 V15 hitbox: sub-cell bodies and the declared grab margin ---------------------------------------------------------------------------
test( 'KIT5 1a compareMasks: the declared grab margin is measured from the RAW silhouette (before covers), so a body covered by 2D art keeps its margin; without a margin the raw silhouette loosens nothing', () => {
  const cols = 30, rows = 30, t = { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells };
  // a 4x4 body, PhET grabs it 2 cells wider on every side (a 12 px margin at 6 px cells); a velocity ring covers the whole body
  const raw = rect( cols, rows, 12, 12, 16, 16 ), covered = new Uint8Array( cols * rows ), grab = rect( cols, rows, 10, 10, 18, 18 );
  const old = compareMasks( { seen: covered, grab, cols, rows, cell: 6, tolPx: 4, grabMarginPx: 12 } );
  assert.equal( old.extra, count( grab ), 'without the raw silhouette every grab cell is extra' );
  const fixed = compareMasks( { seen: covered, seenRaw: raw, grab, cols, rows, cell: 6, tolPx: 4, grabMarginPx: 12 } );
  assert.equal( fixed.extra, 0, 'the margin around the raw body is not extra' );
  assert.equal( fixed.missing, 0 );
  assert.equal( verdict( fixed, t ).ok, true );
  // no declared margin: the raw silhouette is not used (a press under a control that still grabs the hidden node stays extra)
  const plain = compareMasks( { seen: covered, seenRaw: raw, grab: raw, cols, rows, cell: 6, tolPx: 4 } );
  assert.equal( plain.extra, count( raw ), 'no grabMargin: judged from the covered seen cells as before' );
  // the margin never excuses what is seen but cannot be grabbed, raw or not
  const dead = compareMasks( { seen: raw, seenRaw: raw, grab: new Uint8Array( cols * rows ), cols, rows, cell: 6, tolPx: 4, grabMarginPx: 12 } );
  assert.equal( dead.missing, count( raw ) );
} );

test( 'KIT5 1b V15 hitbox on a real page: a body too small for one cell of the id buffer is seeded at its anchor cell (kit.report) when the kit shows it, so its small grab circle passes; the output names the seeding', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit5-1b' ) );
  try {
    await settle( page );
    // the 3D magnet shrinks to a sliver (no cell of the 6 px id buffer is rasterised) and PhET grabs the magnet node on an 8 px circle
    await page.evaluate( () => {
      const k = window.__bsshsKit;
      k.world.root.traverse( o => { if ( o.isMesh ) { o.scale.set( 0.01, 0.01, 0.01 ); } } );
      const sim = window.phet.joist.sim, m = sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ].children[ 1 ];
      const V = sim.display.rootNode.translation.constructor;
      const s = m.localToGlobalPoint( new V( 1, 0 ) ).minus( m.localToGlobalPoint( new V( 0, 0 ) ) ).magnitude;
      const c = m.localBounds.center, circle = window.phet.kite.Shape.circle( c.x, c.y, 8 / s );
      m.mouseArea = circle; m.touchArea = circle;
      m.children.forEach( ch => { ch.pickable = false; } ); // scenery tests children before the node's own area (as the kit's pick writer does)
    } );
    await settle( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ] } ], mode: 'fixed' } );
    const m = r.objects.magnet;
    assert.equal( m.seeded, true, 'the anchor cell was seeded' );
    assert.equal( count( maskOf( m.seen ) ), 1, 'exactly the anchor cell is seen' );
    assert.equal( m.seenRaw, m.seen, 'nothing covers the magnet: raw and covered silhouettes agree' );
    const grab = maskOf( m.grab );
    assert.ok( count( grab ) >= 2 && count( grab ) <= 9, `the 8 px circle grabs a few cells (${count( grab )})` );
    const c = compareMasks( { seen: maskOf( m.seen ), seenRaw: maskOf( m.seenRaw ), grab, grabTouch: maskOf( m.grabTouch ), seenTouch: maskOf( m.seenTouch ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: HITBOX_DEFAULTS.tolPx } );
    assert.equal( c.extra, 0, 'every grab cell is within the tolerance of the seeded cell' );
    assert.equal( c.missing, 0 );
    assert.equal( verdict( c, { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells } ).ok, true );
    // a hidden object is not seeded: nothing is shown, so nothing is seen
    await page.evaluate( () => { window.__bsshsKit.world.root.children.forEach( o => { o.visible = false; } ); } ); // the registered object itself
    await settle( page );
    const h = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ] } ], mode: 'fixed' } );
    assert.equal( h.objects.magnet.seeded, undefined );
    assert.equal( count( maskOf( h.objects.magnet.seen ) ), 0 );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT5 1c V15 hitbox "phet-dilation" is measured against what the node DRAWS: a transparent anti-artifact rectangle (GAO BodyNode label underlay) that widens localBounds does not hide the margin', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit5-1c' ) );
  try {
    await settle( page );
    const widened = await page.evaluate( () => {
      const sim = window.phet.joist.sim, m = sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ].children[ 1 ];
      const V = sim.display.rootNode.translation.constructor;
      const s = m.localToGlobalPoint( new V( 1, 0 ) ).minus( m.localToGlobalPoint( new V( 0, 0 ) ) ).magnitude;
      const drawn = m.localBounds.copy();
      // PhET's own areas 12 px past the drawing, then an unpainted rectangle 40 px around it (fill transparent paints nothing)
      m.touchArea = drawn.dilated( 12 / s ); m.mouseArea = drawn.dilated( 12 / s );
      const under = new window.phet.scenery.Rectangle( { fill: 'transparent' } );
      under.rectBounds = drawn.dilated( 40 / s );
      m.addChild( under );
      return m.localBounds.width > drawn.width + 70 / s;
    } );
    assert.equal( widened, true, 'the transparent rectangle did widen the node bounds' );
    await settle( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ], phetMargin: true } ], mode: 'fixed' } );
    assert.ok( Math.abs( r.objects.magnet.phetMarginPx - 12 ) < 0.5, `measured ${r.objects.magnet.phetMarginPx} px against the drawn magnet, not the widened bounds` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 2 concept labels: none in 2D, `when` per view --------------------------------------------------------------------------------------
test( 'KIT5 2a conceptsFor( truth, index, read ): a derived row with `when: { read | viewPath, equals }` is listed only while the value equals; validated against the screens\' readPaths / viewPaths', () => {
  const truth = { screens: [ { index: 0, readPaths: { model: 'm.value' }, viewPaths: { view: 'v.value' } }, { index: 1, readPaths: { model: 'm.value' } } ],
    derived: [ { export: 'a', concept: 'always' }, { export: 'b', concept: 'model-A', when: { read: 'model', equals: 'A' } }, { export: 'c', concept: 'view-2', when: { viewPath: 'view', equals: 2 }, screen: 0 }, { export: 'd', concept: 'at-origin', when: { read: 'model', equals: { x: 0, y: 0 } } } ] };
  const read = values => n => values[ n ];
  assert.deepEqual( conceptsFor( truth, 0, read( { model: 'A', view: 2 } ) ), [ 'always', 'model-A', 'view-2' ] );
  assert.deepEqual( conceptsFor( truth, 0, read( { model: 'B', view: 1 } ) ), [ 'always' ] );
  assert.deepEqual( conceptsFor( truth, 0, read( { model: { x: 0, y: 0 }, view: 2 } ) ), [ 'always', 'view-2', 'at-origin' ] );
  assert.deepEqual( conceptsFor( truth, 1, read( { model: 'A' } ) ), [ 'always', 'model-A' ], 'the screen-0 row stays on screen 0' );
  assert.deepEqual( conceptsFor( truth, 0 ), [ 'always' ], 'without a reader the conditional rows are left out' );
  assert.deepEqual( conceptsFor( truth, 0, () => { throw new Error( 'pending' ); } ), [ 'always' ] );
  assert.equal( whenHolds( { read: 'm', equals: null }, () => null ), true );
  // validation
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { read: 'magnetX', equals: 250 } } ];
  assert.equal( v( u ), '' );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { read: 'nope', equals: 250 } } ];
  assert.match( v( u ), /when: "nope" is not a readPaths name of screens\[0\]/ );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { viewPath: 'magnetX', equals: 250 } } ];
  assert.match( v( u ), /not a viewPaths name/ );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { read: 'magnetX', viewPath: 'magnetX', equals: 1 } } ];
  assert.match( v( u ), /when must be/ );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { read: 'magnetX' } } ];
  assert.match( v( u ), /when must be/ );
  u.derived = [ { export: 'fluxScale', concept: 'x', when: { read: 'magnetX', equals: [ 1 ] } } ];
  assert.match( v( u ), /when\.equals must be/ );
  u.derived = [ { export: 'fluxScale', test: 'tests/x.test.mjs', trend: { read: 'magnetX', scene: 'magnet', relation: 'increasing' }, when: { read: 'magnetX', equals: 1 } } ];
  assert.match( v( u ), /"when" goes with a "concept"/ );
} );

test( 'KIT5 2b on a real page: 「개념도」 labels are hidden in 2D and back in 「고정」; a `when` row appears only while the model value equals; V14 checks both (start, every state, 2D)', { skip: SKIP_FL, ...T }, async () => {
  const derive = 'export function fluxScale( a, b ) { return a * b; }\nexport function leftOnly( a ) { return a; }\n';
  const truth = t => { t.derived = [ { export: 'fluxScale', concept: 'fixture' }, { export: 'leftOnly', concept: '왼쪽', when: { read: 'magnetX', equals: 250 } } ]; };
  const dir = makeScenes( 'kit5-2b', FL, { derive, truth } );
  const file = await scenePage( 'kit5-2b', FL, dir );
  const { page, context, errors } = await open( file );
  const labels = () => page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].filter( e => e.offsetParent !== null ).map( e => e.textContent.replace( /^.*· /, '' ) ) );
  const mode = async m => { await page.evaluate( x => window.__bsshsKit.setMode( x, { persist: false } ), m ); await settle( page ); };
  try {
    await settle( page );
    assert.deepEqual( await labels(), [ 'fixture' ], 'at the start the magnet is not at x 250' );
    await applyState( page, 0, { name: 'left', set: { 'magnet.positionProperty': { x: 250, y: 200 } } } ); await settle( page );
    assert.deepEqual( await labels(), [ 'fixture', '왼쪽' ], 'the when row shows while magnetX equals 250' );
    await mode( 'flat' );
    assert.deepEqual( await labels(), [], 'no label in 2D' );
    await mode( 'fixed' );
    assert.deepEqual( await labels(), [ 'fixture', '왼쪽' ] );
    await applyState( page, 0, { name: 'right', set: { 'magnet.positionProperty': { x: 700, y: 330 } } } ); await settle( page );
    assert.deepEqual( await labels(), [ 'fixture' ], 'gone when the value differs' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  // V14 on the same page: start (hidden), magnet-left (shown), magnet-right (hidden), 2D (none)
  const r = await checkSceneDerive( { target: file, id: FL, scenesDir: dir, cases: null, quiet: true } );
  const row = r.rows.find( x => x.export === 'leftOnly' );
  assert.equal( r.ok, true, JSON.stringify( r.rows ) );
  assert.match( row.detail, /at magnet-left label shown \(when magnetX = 250 equals 250\)/ );
  assert.match( row.detail, /at magnet-right label hidden/ );
} );

// ---- 3 per-screen toggle place (anchor to a node, display fraction) and per-screen orbitView ----------------------------------------------
test( 'KIT5 3a truth: screens[].orbitView overrides the top-level orbitView field by field (portrait too); toggle `fraction` and a screen toggle `anchor` are validated', () => {
  const truth = { orbitView: { yaw: -0.5, pitch: 0.3, zoom: 1.2, targetX: 20, zoomMin: 0.8, portrait: { zoom: 0.9, targetY: 30 } } };
  const s = { index: 1, orbitView: { zoom: 1.7, targetY: -40, portrait: { zoom: 0.6 } } };
  assert.deepEqual( orbitViewFor( truth, false ), { yaw: -0.5, pitch: 0.3, zoom: 1.2, targetX: 20, targetY: 0, zoomMin: 0.8 } );
  assert.deepEqual( orbitViewFor( truth, false, s ), { yaw: -0.5, pitch: 0.3, zoom: 1.7, targetX: 20, targetY: -40, zoomMin: 0.8 }, 'the screen\'s zoom and targetY, the top level\'s rest' );
  assert.deepEqual( orbitViewFor( truth, true, s ), { yaw: -0.5, pitch: 0.3, zoom: 0.6, targetX: 20, targetY: 30, zoomMin: 0.8 }, 'portrait blocks merge too' );
  assert.deepEqual( orbitViewFor( truth, false, { index: 0 } ), orbitViewFor( truth, false ), 'a screen without its own view changes nothing' );
  assert.deepEqual( orbitViewFor( { }, true, { orbitView: { portraitZoom: 0.7 } } ).zoom, 0.7 );
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.screens[ 0 ].orbitView = { yaw: 0.9, zoom: 1.7, portrait: { zoom: 0.8 } };
  assert.equal( v( u ), '' );
  u.screens[ 0 ].orbitView = { zoom: 'far' };
  assert.match( v( u ), /screens\[0\]\.orbitView\.zoom must be a number/ );
  u.screens[ 0 ].orbitView = { zoomMin: 2, zoomMax: 1 };
  assert.match( v( u ), /screens\[0\]\.orbitView\.zoomMin \/ zoomMax/ );
  u.screens[ 0 ].orbitView = { tilt: 1 };
  assert.match( v( u ), /screens\[0\]\.orbitView: unknown key "tilt"/ );
  delete u.screens[ 0 ].orbitView;
  u.toggle = { corner: 'top-left', fraction: { x: 0.5, y: 0.1 } };
  assert.equal( v( u ), '' );
  u.toggle = { corner: 'top-left', fraction: { x: 1.5, y: 0 } };
  assert.match( v( u ), /toggle\.fraction must be/ );
  u.toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'left' } };
  assert.match( v( u ), /toggle\.anchor goes on a screen entry's toggle/ );
  u.toggle = { corner: 'top-left' };
  u.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: 8 } };
  assert.equal( v( u ), '' );
  u.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'nope', place: 'left' } };
  assert.match( v( u ), /screens\[0\]\.toggle\.anchor must be/ );
  u.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'under' } };
  assert.match( v( u ), /screens\[0\]\.toggle\.anchor must be/ );
  u.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'left' }, fraction: { x: 0, y: 0 } };
  assert.match( v( u ), /anchor and fraction do not go together/ );
} );

test( 'KIT5 3b on a real page: a screen toggle anchored to a node sits next to that node\'s box; a fraction toggle sits at that fraction of the display; a screen\'s own orbitView is the 「돌려 보기」 start on that screen', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit5-3b', { truth: t => {
    t.orbitView = { yaw: -0.5, pitch: 0.3, zoom: 1 };
    t.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: 8 } };
    t.screens[ 0 ].orbitView = { yaw: 0.9, zoom: 1.7 };
  } } );
  const { page, context, errors } = await open( file );
  const geom = () => page.evaluate( () => {
    const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view;
    const d = sim.display.domElement.getBoundingClientRect(), u = document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect(); // the toggle (kit round 12: not the whole box, whose stack flips above it here)
    const data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
    let n = view; for ( const i of data.truth.screens[ 0 ].nodes.resetAll.path ) { n = n.children[ i ]; }
    const b = n.localToGlobalBounds( n.localBounds );
    return { ui: { left: u.left, right: u.right, top: u.top, bottom: u.bottom }, node: { left: d.left + b.minX, top: d.top + b.minY }, display: { left: d.left, top: d.top, width: d.width, height: d.height } };
  } );
  try {
    await settle( page );
    const g = await geom();
    assert.ok( Math.abs( g.node.left - 8 - g.ui.right ) < 1.5, `the toggle's right edge is 8 px left of the reset button (${g.ui.right} vs ${g.node.left})` );
    assert.ok( Math.abs( g.ui.top - g.node.top ) < 1.5, `aligned with the button's top (${g.ui.top} vs ${g.node.top})` );
    // per-screen orbitView: the turn starts at the screen's own yaw / zoom
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) ); await settle( page );
    const t = await page.evaluate( () => ( { yaw: window.__bsshsKit.target.yaw, zoom: window.__bsshsKit.target.zoom, pitch: window.__bsshsKit.target.pitch } ) );
    assert.deepEqual( t, { yaw: 0.9, zoom: 1.7, pitch: 0.3 }, 'the screen\'s yaw and zoom, the top level\'s pitch' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  const frac = await pageOf( FL, 'kit5-3b-frac', { truth: t => { t.toggle = { corner: 'top-left', fraction: { x: 0.5, y: 0.1 }, dx: 4, dy: 0 }; } } );
  const F = await open( frac );
  try {
    await settle( F.page );
    const g = await F.page.evaluate( () => { const d = window.phet.joist.sim.display.domElement.getBoundingClientRect(), u = document.querySelector( '#bsshs-kit-ui' ).getBoundingClientRect(); return { dl: u.left - ( d.left + d.width / 2 ), dt: u.top - ( d.top + d.height * 0.1 ) }; } );
    assert.ok( Math.abs( g.dl - 4 ) < 1.5 && Math.abs( g.dt ) < 1.5, `at the display fraction (${g.dl}, ${g.dt})` );
    assert.deepEqual( F.errors, [] );
  }
  finally { await F.context.close(); }
} );

// ---- 4 screens[].flatWhen, kit.requestFlat, kit.onMode, deactivate on leaving 「돌려 보기」 for 2D -------------------------------------
test( 'KIT5 4a truth: screens[].flatWhen { read | viewPath, equals } is validated against that screen\'s readPaths / viewPaths', () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.screens[ 0 ].flatWhen = { read: 'magnetX', equals: 250 };
  assert.equal( v( u ), '' );
  u.screens[ 0 ].flatWhen = { viewPath: 'magnetX', equals: 250 };
  assert.match( v( u ), /flatWhen: "magnetX" is not a viewPaths name/ );
  u.screens[ 0 ].flatWhen = { read: 'magnetX' };
  assert.match( v( u ), /flatWhen must be/ );
  u.screens[ 0 ].flatWhen = { read: 'magnetX', equals: { x: 1 } };
  assert.match( v( u ), /flatWhen\.equals must be/ );
  u.screens[ 0 ].flatWhen = { read: 'magnetX', viewPath: 'a', equals: 1 };
  assert.match( v( u ), /flatWhen must be/ );
} );

test( 'KIT5 4b on a real page: flatWhen keeps the screen in 2D (canvas off, 2D art back, toggle away, state().flatWhen) while the value equals and gives the user\'s mode back; kit.requestFlat does the same from scene code; kit.onMode hears every change and kit.mode is the mode in force; kit.isHidden', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit5-4b', { scene: 'mode-hooks.scene.mjs', truth: t => { t.screens[ 0 ].flatWhen = { read: 'magnetX', equals: 250 }; } } );
  const { page, context, errors } = await open( file );
  const st = () => page.evaluate( () => { const k = window.__bsshsKit, s = k.state(); return { mode: s.mode, shown: s.shown, flatWhen: s.flatWhen, active: s.active, canvas: document.querySelector( '[data-bsshs-kit="canvas"]' ).style.display, attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), hidden: k.hidden(), toggle: !document.querySelector( '#bsshs-kit-ui' ).hidden, kitMode: window.__k5KitMode(), modes: window.__k5Modes.slice(), deact: window.__k5Deactivate, magnetHidden: window.__k5Hidden() }; } );
  const mode = async m => { await page.evaluate( x => window.__bsshsKit.setMode( x, { persist: false } ), m ); await settle( page ); };
  try {
    await settle( page );
    let s = await st();
    assert.deepEqual( [ s.shown, s.flatWhen, s.active, s.canvas, s.attr, s.toggle, s.kitMode, s.magnetHidden ], [ 'fixed', false, true, 'block', true, true, 'fixed', true ] );
    assert.deepEqual( s.modes, [ [ null, 'fixed' ] ], 'the first mode in force is announced' );
    // the value equals: 2D in force, the user's mode untouched
    await applyState( page, 0, { name: 'left', set: { 'magnet.positionProperty': { x: 250, y: 200 } } } ); await settle( page );
    s = await st();
    assert.deepEqual( [ s.mode, s.shown, s.flatWhen, s.active, s.canvas, s.attr, s.hidden, s.toggle, s.kitMode, s.magnetHidden ], [ 'fixed', 'flat', true, false, 'none', false, 0, false, 'flat', false ], JSON.stringify( s ) );
    assert.deepEqual( s.modes.at( -1 ), [ 'fixed', 'flat' ] );
    assert.equal( s.deact, 1, 'leaving 「고정」 for the forced 2D is a deactivate' );
    // the value differs: back to the user's mode
    await applyState( page, 0, { name: 'right', set: { 'magnet.positionProperty': { x: 700, y: 330 } } } ); await settle( page );
    s = await st();
    assert.deepEqual( [ s.shown, s.flatWhen, s.active, s.canvas, s.toggle, s.kitMode ], [ 'fixed', false, true, 'block', true, 'fixed' ] );
    assert.deepEqual( s.modes.at( -1 ), [ 'flat', 'fixed' ] );
    // 「돌려 보기」 then 2D: deactivate once more (round 5), the listener hears both
    await mode( 'orbit' ); await mode( 'flat' );
    s = await st();
    assert.deepEqual( s.modes.slice( -2 ), [ [ 'fixed', 'orbit' ], [ 'orbit', 'flat' ] ] );
    assert.equal( s.deact, 3, 'fixed to orbit, then orbit to 2D' );
    await mode( 'fixed' );
    // kit.requestFlat from scene code
    await page.evaluate( () => window.__k5RequestFlat( true ) ); await settle( page );
    s = await st();
    assert.deepEqual( [ s.mode, s.shown, s.flatWhen, s.active, s.toggle ], [ 'fixed', 'flat', true, false, false ] );
    await page.evaluate( () => window.__k5RequestFlat( false ) ); await settle( page );
    s = await st();
    assert.deepEqual( [ s.shown, s.flatWhen, s.active, s.toggle ], [ 'fixed', false, true, true ] );
    // unsubscribe: no more notifications
    const before = s.modes.length;
    await page.evaluate( () => window.__k5Unsubscribe() );
    await mode( 'orbit' ); await mode( 'fixed' );
    assert.equal( ( await st() ).modes.length, before );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 5 hider: children restore, match / fromChild rows, kit.isHidden --------------------------------------------------------------------
test( 'KIT5 5a makeHider: a `children` row hides again after restore() when the entry node itself was never zeroed (it keeps a listener); `fromChild` and `match` rows hide the named children every frame; validated', () => {
  const N = ( o = {} ) => ( { opacity: 1, visible: true, children: [], _inputListeners: [], ...o } );
  // a node with two art children and a text child: hideChildLevel zeroes the art, never the node itself (so it is not in `saved`)
  const art = () => N();
  const layer = N( { children: [ art(), art(), N( { _string: 'label' } ) ] } );
  const h = makeHider( [ { node: layer, mode: 'children' } ] );
  h.apply();
  assert.deepEqual( layer.children.map( c => c.opacity ), [ 0, 0, 1 ] ); assert.equal( layer.opacity, 1 ); assert.equal( h.hides( layer ), false );
  h.restore();
  assert.deepEqual( layer.children.map( c => c.opacity ), [ 1, 1, 1 ] );
  h.apply();
  assert.deepEqual( layer.children.map( c => c.opacity ), [ 0, 0, 1 ], 'back from 2D: the children are hidden again' );
  h.restore();
  // fromChild: the children from that index on, a child appended later too
  const row = N( { children: [ art(), art(), art() ] } );
  const f = makeHider( [ { node: row, mode: 'opacity', from: 1 } ] );
  f.apply(); assert.deepEqual( row.children.map( c => c.opacity ), [ 1, 0, 0 ] );
  row.children.push( art() ); f.apply(); assert.deepEqual( row.children.map( c => c.opacity ), [ 1, 0, 0, 0 ] );
  f.restore(); assert.deepEqual( row.children.map( c => c.opacity ), [ 1, 1, 1, 1 ] );
  // match: instances of a class below window.phet, wherever they sit among the children
  class CoinNode { constructor() { Object.assign( this, N() ); } }
  class Other { constructor() { Object.assign( this, N() ); } }
  const prev = globalThis.window;
  globalThis.window = { phet: { quantumMeasurement: { CoinNode }, scenery: { Other } } };
  try {
    const view = N( { children: [ new CoinNode(), new Other(), new CoinNode() ] } );
    const m = makeHider( [ { node: view, mode: 'opacity', match: 'CoinNode' } ] );
    m.apply(); assert.deepEqual( view.children.map( c => c.opacity ), [ 0, 1, 0 ] );
    view.children.reverse(); view.children.push( new CoinNode() );
    m.apply(); assert.deepEqual( view.children.map( c => c.opacity ), [ 0, 1, 0, 0 ], 'moved and added coins' );
    m.restore(); assert.deepEqual( view.children.map( c => c.opacity ), [ 1, 1, 1, 1 ] );
    const q = makeHider( [ { node: view, mode: 'opacity', match: 'quantumMeasurement.CoinNode' } ] );
    q.apply(); assert.deepEqual( view.children.map( c => c.opacity ), [ 0, 1, 0, 0 ], 'the dotted spelling' );
    q.restore();
    const none = makeHider( [ { node: view, mode: 'opacity', match: 'Nope' } ] );
    none.apply(); assert.deepEqual( view.children.map( c => c.opacity ), [ 1, 1, 1, 1 ], 'an unknown class hides nothing' );
  }
  finally { globalThis.window = prev; }
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.screens[ 0 ].hide = [ { node: 'magnetGroup', mode: 'opacity', fromChild: 1 }, { node: 'magnetGroup', mode: 'self', match: 'faradaysLaw.MagnetNode' } ];
  assert.equal( v( u ), '' );
  u.screens[ 0 ].hide = [ { node: 'magnetGroup', mode: 'opacity', fromChild: -1 } ];
  assert.match( v( u ), /fromChild must be an index/ );
  u.screens[ 0 ].hide = [ { node: 'magnetGroup', mode: 'children', fromChild: 1 } ];
  assert.match( v( u ), /fromChild must be an index/ );
  u.screens[ 0 ].hide = [ { node: 'magnetGroup', mode: 'opacity', match: 'Coin Node' } ];
  assert.match( v( u ), /match must be a class name/ );
  u.screens[ 0 ].hide = [ { node: 'magnetGroup', mode: 'opacity', match: 'CoinNode', fromChild: 0 } ];
  assert.match( v( u ), /match must be a class name/ );
} );

test( 'KIT5 5b on a real page: hide rows `fromChild` and `match` reach the kit (boot passes them through) and hide the named children of the magnet group; kit.isHidden says so; 2D gives them back', { skip: SKIP_FL, ...T }, async () => {
  let pick = null; // { cls, index }: a child of magnetGroup whose class (below window.phet, not a plain scenery Node) no sibling shares, found on the first page
  for ( const [ name, row ] of [ [ 'kit5-5b-from', () => ( { node: 'magnetGroup', mode: 'opacity', fromChild: 1 } ) ], [ 'kit5-5b-match', () => ( { node: 'magnetGroup', mode: 'opacity', match: pick.cls.split( '.' )[ 1 ] } ) ] ] ) {
    const file = await pageOf( FL, name, { scene: 'mode-hooks.scene.mjs', truth: t => { t.screens[ 0 ].hide = [ row() ]; } } );
    const { page, context, errors } = await open( file );
    const probe = () => page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, g = view.children[ 7 ];
      const clsOf = n => { for ( const [ ns, o ] of Object.entries( window.phet ) ) { if ( o && typeof o === 'object' ) { for ( const [ k, v ] of Object.entries( o ) ) { if ( v === n.constructor ) { return `${ns}.${k}`; } } } } return null; };
      const classes = g.children.map( clsOf );
      return { classes, kids: g.children.map( c => c.opacity ), kitHides: g.children.map( c => window.__bsshsKit.isHidden( c ) ), magnetHidden: window.__k5Hidden(), count: window.__bsshsKit.hidden() };
    } );
    try {
      await settle( page );
      let r = await probe();
      if ( !pick ) {
        const i = r.classes.findIndex( ( c, k ) => c && !c.startsWith( 'scenery.' ) && r.classes.indexOf( c ) === k && r.classes.lastIndexOf( c ) === k );
        assert.ok( i >= 0, `a child with a class of its own among ${JSON.stringify( r.classes )}` );
        pick = { cls: r.classes[ i ], index: i };
      }
      if ( name === 'kit5-5b-from' ) {
        assert.ok( r.kids[ 0 ] !== 0 && r.kids.slice( 1 ).every( o => o === 0 ), `from child 1 on (${JSON.stringify( r.kids )})` );
        assert.deepEqual( r.kitHides, r.kids.map( ( o, k ) => k >= 1 ), 'kit.isHidden for the children from 1 on' );
        assert.equal( r.magnetHidden, true, 'kit.isHidden( magnetBody ) from scene code' );
      }
      else {
        assert.equal( r.kitHides.filter( Boolean ).length, 1, `the kit hides one child (${JSON.stringify( r.kitHides )})` );
        assert.equal( r.kitHides[ pick.index ], true, `the ${pick.cls} child` ); assert.equal( r.kids[ pick.index ], 0 );
      }
      await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) ); await settle( page );
      r = await probe();
      assert.ok( r.kitHides.every( h => !h ), '2D: the kit holds nothing' ); assert.equal( r.count, 0 ); assert.equal( r.magnetHidden, false );
      if ( name === 'kit5-5b-from' ) { assert.equal( r.kids[ 1 ], 1, '2D: the magnet node back' ); } else { assert.equal( r.kids[ pick.index ], 1 ); }
      assert.deepEqual( errors, [] );
    }
    finally { await context.close(); }
  }
} );

// ---- 6 the all-black frame at a quality change ----------------------------------------------------------------------------------------
test( 'KIT5 6b a quality level change never leaves a cleared drawing buffer on screen: the renderer takes the new pixel ratio right before the next render, not after the frame it was decided in', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit5-6b' ) );
  try {
    await settle( page );
    const r = await page.evaluate( () => new Promise( resolve => {
      const k = window.__bsshsKit, R = k.world.renderer;
      const sp = R.setPixelRatio.bind( R ), rn = R.render.bind( R );
      let last = '', ratios = 0, badEnds = 0, frames = 0;
      const level0 = k.world.quality.level;
      R.setPixelRatio = v => { last = 'ratio'; ratios++; sp( v ); };
      R.render = ( s, c ) => { last = 'render'; rn( s, c ); };
      k.resetQuality(); last = '';
      k.forceSlow( 400 ); // every frame over budget: the level drops step by step
      const tick = () => { // runs after the kit's own frame callback (registered later): the state the browser is about to paint
        frames++;
        if ( last === 'ratio' ) { badEnds++; }
        if ( frames >= 40 || k.world.quality.level >= level0 + 2 && frames >= 12 ) { k.forceSlow( 0 ); R.setPixelRatio = sp; R.render = rn; resolve( { ratios, badEnds, frames, level: k.world.quality.level } ); return; }
        requestAnimationFrame( tick );
      };
      requestAnimationFrame( tick );
    } ) );
    assert.ok( r.ratios >= 1, `the level changed (${JSON.stringify( r )})` );
    assert.equal( r.badEnds, 0, `no frame ended with a cleared buffer after the render (${JSON.stringify( r )})` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 7 V13 list rows from viewPaths, kit.image, state click ----------------------------------------------------------------------------
test( 'KIT5 7a V13 list rows may name a viewPaths list (read below the screen view by the checker\'s own reader); validated', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL );
  u.screens[ 0 ].viewPaths = { pts: 'k5Pts' }; u.screens[ 0 ].optional = [ 'pts' ];
  u.screens[ 0 ].objects.push( { id: 'pts', list: 'pts', prop: 'points', transform: { sx: 1, sy: 1 }, tol: 2 } );
  assert.deepEqual( validateTruth( u, { id: FL } ), [] );
  const arg = listProbeArg( u.screens[ 0 ] );
  assert.deepEqual( arg.lists, [ { id: 'pts', path: 'k5Pts', root: 'view', transform: { sx: 1, sy: 1 } } ] );
  const m = truthOf( FL ); m.screens[ 0 ].objects.push( { id: 'x', list: 'magnetPos', prop: 'points', transform: { sx: 1, sy: 1 }, tol: 2 } );
  assert.equal( listProbeArg( m.screens[ 0 ] ).lists[ 0 ].root, undefined, 'a readPaths name stays a model read' );
  const { page, context, errors } = await open( await pageOf( FL, 'kit5-7a' ) );
  try {
    await settle( page );
    const r = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, V = sim.display.rootNode.translation.constructor;
      view.k5Pts = [ { x: 10, y: 20 }, { x: 30, y: 40 } ];
      const d = sim.display.domElement.getBoundingClientRect();
      return view.k5Pts.map( p => { const g = view.localToGlobalPoint( new V( p.x, p.y ) ); return { x: g.x + d.left, y: g.y + d.top }; } );
    } );
    const probe = await page.evaluate( reportWithLists, { index: 0, lists: [ { id: 'magnet', path: 'k5Pts', root: 'view', transform: { sx: 1, sy: 1 } } ] } );
    assert.deepEqual( probe.lists.magnet.points, r, 'the view-owned list mapped by the row\'s transform' );
    const asModel = await page.evaluate( reportWithLists, { index: 0, lists: [ { id: 'magnet', path: 'k5Pts', transform: { sx: 1, sy: 1 } } ] } );
    assert.match( asModel.lists.magnet.problem, /model list k5Pts is not a list/ );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT5 7b kit.image( viewPaths name ): a Sprite\'s image (imageProperty.value: image + offset), a SpriteImage or a bare canvas comes out as { image, width, height, offset }; a list gives its first; pending gives null; not a viewPaths name throws', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit5-7b', { scene: 'mode-hooks.scene.mjs', truth: t => { t.screens[ 0 ].viewPaths = { sprite: 'k5Sprite', spriteImg: 'k5SpriteImage', canvas: 'k5Canvas', sprites: 'k5Sprites', number: 'k5Number' }; t.screens[ 0 ].optional = [ 'sprite', 'spriteImg', 'canvas', 'sprites', 'number' ]; } } );
  const { page, context, errors } = await open( file );
  try {
    await settle( page );
    const r = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view;
      const before = window.__k5Image( 'sprite' );
      const c = document.createElement( 'canvas' ); c.width = 24; c.height = 16;
      view.k5SpriteImage = { image: c, offset: { x: 3, y: 4 } };
      view.k5Sprite = { imageProperty: { value: view.k5SpriteImage } };
      view.k5Canvas = c;
      view.k5Sprites = [ view.k5Sprite ];
      view.k5Number = 7;
      const out = {};
      for ( const n of [ 'sprite', 'spriteImg', 'canvas', 'sprites' ] ) { const i = window.__k5Image( n ); out[ n ] = i && { same: i.image === c, width: i.width, height: i.height, offset: i.offset }; }
      let threw = null; try { window.__k5Image( 'magnetX' ); } catch ( e ) { threw = e.message; }
      return { before, out, number: window.__k5Image( 'number' ), threw };
    } );
    assert.equal( r.before, null, 'pending: null' );
    const want = { same: true, width: 24, height: 16, offset: { x: 3, y: 4 } };
    assert.deepEqual( r.out.sprite, want ); assert.deepEqual( r.out.spriteImg, want ); assert.deepEqual( r.out.sprites, want, 'a list: its first' );
    assert.deepEqual( r.out.canvas, { same: true, width: 24, height: 16, offset: { x: 0, y: 0 } } );
    assert.equal( r.number, null, 'not an image: null' );
    assert.match( r.threw, /not a viewPaths name/ );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT5 7c state `click`: a node id the checks click at its centre (a view-only radio choice); validated; applyState clicks the flip button of faradays-law', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.states = [ { name: 'flip', click: 'flipButton' }, { name: 'both', click: [ 'flipButton', 'resetAll' ] } ];
  assert.equal( v( u ), '' );
  u.states = [ { name: 'flip', click: 'nope' } ];
  assert.match( v( u ), /click must name a node/ );
  u.states = [ { name: 'flip', click: [] } ];
  assert.match( v( u ), /click must name a node/ );
  const { page, context, errors } = await open( await pageOf( FL, 'kit5-7c' ) );
  try {
    await settle( page );
    const pole = () => page.evaluate( () => { const sim = window.phet.joist.sim; const m = sim.screens.find( s => s !== sim.homeScreen ).model.magnet; return m.orientationProperty ? String( m.orientationProperty.value ) : m.flippedProperty.value; } );
    const before = await pole();
    await applyState( page, 0, { name: 'flip', click: 'flipButton' }, { nodes: truthOf( FL ).screens[ 0 ].nodes } );
    assert.notEqual( await pole(), before, 'the flip button was clicked' );
    await assert.rejects( applyState( page, 0, { name: 'x', click: 'nope' }, { nodes: truthOf( FL ).screens[ 0 ].nodes } ), /unknown node/ );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT5 3c toggle `extras: "beside"` puts the caption / back button / concept labels in a row beside the toggle (into the display, clear of the navigation bar); `anchor: { nav: brand|screens|phet|home, place: left|right }` takes only the horizontal place from that navigation-bar part; validated', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'bottom-left', dy: 60, extras: 'beside', anchor: { nav: 'brand', place: 'right', gap: 8 } };
  assert.equal( v( u ), '' );
  u.toggle = { corner: 'bottom-left', extras: 'row' };
  assert.match( v( u ), /toggle\.extras must be/ );
  u.toggle = { corner: 'bottom-left', anchor: { nav: 'logo', place: 'right' } };
  assert.match( v( u ), /toggle\.anchor must be \{ nav/ );
  u.toggle = { corner: 'bottom-left', anchor: { nav: 'brand', place: 'above' } };
  assert.match( v( u ), /toggle\.anchor must be \{ nav/ );
  u.toggle = { corner: 'top-left', portrait: { corner: 'top-right', extras: 'beside', anchor: { nav: 'phet', place: 'left' } } };
  assert.equal( v( u ), '' );
  const file = await pageOf( FL, 'kit5-3c', { truth: t => { t.toggle = { corner: 'bottom-left', dy: 60, extras: 'beside', anchor: { nav: 'brand', place: 'right', gap: 8 } }; t.derived = [ { export: 'fluxScale', concept: '자기 선속의 크기(모델 단위의 상대값)' } ]; } } );
  const { page, context, errors } = await open( file );
  const geom = () => page.evaluate( () => {
    const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), nb = sim.navigationBar;
    const brand = nb.titleText.globalBounds, navB = nb.globalBounds;
    const ui = document.querySelector( '#bsshs-kit-ui' ), seg = ui.querySelector( '.seg' ).getBoundingClientRect();
    const extras = [ ...ui.querySelectorAll( '.caption, .back, .concept' ) ].filter( x => !x.hidden && x.offsetParent !== null ).map( x => { const r = x.getBoundingClientRect(); return { cls: x.className, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; } );
    const m = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent ).tokens.scene.view.toggleMargin;
    return { seg: { left: seg.left, right: seg.right, top: seg.top, bottom: seg.bottom }, brandRight: d.left + brand.maxX, navTop: d.top + navB.minY, cornerBottom: d.bottom - m - 60, extras, attr: ui.getAttribute( 'data-extras' ) };
  } );
  try {
    await settle( page );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) ); await settle( page );
    const g = await geom();
    assert.equal( g.attr, 'beside' );
    assert.ok( Math.abs( g.seg.left - ( g.brandRight + 8 ) ) < 1.5, `the toggle starts 8 px right of the brand text (${g.seg.left} vs ${g.brandRight})` );
    assert.ok( Math.abs( g.seg.bottom - g.cornerBottom ) < 1.5, `the vertical place is the corner's (margin + dy 60 above the display bottom: ${g.seg.bottom} vs ${g.cornerBottom}), not the brand's` );
    assert.ok( g.extras.length >= 2, `caption, back button and concept shown (${g.extras.length})` );
    for ( const x of g.extras ) {
      assert.ok( x.left >= g.seg.right + 4, `${x.cls} sits right of the toggle (${x.left} vs ${g.seg.right})` );
      assert.ok( x.bottom <= g.seg.bottom + 1 && x.bottom <= g.navTop + 0.5, `${x.cls} bottom-aligned with the toggle, off the navigation bar` );
    }
    assert.deepEqual( await page.evaluate( uiExtrasFit ), [], 'V15 no-cover: inside the display, off the navigation bar' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );
