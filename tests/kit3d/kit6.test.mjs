// The kit fixes of round 6 (the scene fixers' requests after kit round 5; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT6 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on fake scenery nodes;
// the rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyModelCall, applyState } from '../../tools/lib/scene-page.mjs';
import { validateTruth, screenToggle, callProblems, CALL_TIMES_MAX } from '../../kit3d/truth.mjs';
import { themedBuild } from '../drawer/helpers.mjs';
import { checkSceneOps, uiCovers } from '../../tools/check-scene-ops.mjs';
import { makeHider, hiddenIn } from '../../kit3d/runtime/sim.mjs';
import { pixelColour, PICTURE_DEFAULTS } from '../../kit3d/runtime/picture.mjs';
import { probeHitboxes, maskOf, compareMasks, verdict, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';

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
async function open( file, o = {} ) {
  const s = await openScenePage( browser, file, o );
  await goScreen( s.page, 0 );
  return s;
}
const settle = async page => { await frames( page ); await page.waitForTimeout( 300 ); await frames( page ); };
/** In-page: the client rect of the kit's segmented toggle and the display. */
const segBox = () => {
  const d = window.phet.joist.sim.display.domElement.getBoundingClientRect(), s = document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect();
  return { seg: { left: s.left, top: s.top, right: s.right, bottom: s.bottom }, d: { left: d.left, top: d.top, right: d.right, bottom: d.bottom }, corner: document.querySelector( '#bsshs-kit-ui' ).getAttribute( 'data-corner' ) };
};

// ---- 1 a toggle place of its own while 「돌려 보기」 is active ---------------------------------------------------------------------------
test( 'KIT6 1a truth: `toggle.orbit` (top-level, a screen\'s toggle, inside portrait) is a whole place used in 「돌려 보기」; validated (no nesting, unknown keys refused)', () => {
  const truth = { toggle: { corner: 'top-left', dx: 4, orbit: { corner: 'bottom-right', dy: 30 }, portrait: { corner: 'top-right', orbit: { corner: 'bottom-left', dx: 2 } } } };
  assert.deepEqual( screenToggle( truth, null, false, 'fixed' ).corner, 'top-left' );
  assert.deepEqual( screenToggle( truth, null, false, 'orbit' ), { corner: 'bottom-right', dy: 30 }, 'the orbit place, not merged with the fixed one' );
  assert.deepEqual( screenToggle( truth, null, true, 'orbit' ), { corner: 'bottom-left', dx: 2 }, 'the portrait place\'s own orbit' );
  assert.equal( screenToggle( truth, null, true, 'flat' ).corner, 'top-right', '2D keeps the fixed place' );
  assert.equal( screenToggle( truth, null, false ).corner, 'top-left', 'no mode: the fixed place (old callers)' );
  // a portrait place without its own orbit is used in both modes (the landscape orbit place is not taken on a tall display)
  assert.equal( screenToggle( { toggle: { corner: 'top-left', orbit: { corner: 'bottom-right' }, portrait: { corner: 'top-right' } } }, null, true, 'orbit' ).corner, 'top-right' );
  // a screen's toggle replaces the top-level one with its orbit block
  assert.equal( screenToggle( truth, { toggle: { corner: 'bottom-left' } }, false, 'orbit' ).corner, 'bottom-left', 'a screen toggle without orbit: no top-level orbit leaks in' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'bottom-left', orbit: { corner: 'top-right' } } }, false, 'orbit' ).corner, 'top-right' );
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', orbit: { corner: 'bottom-right', dx: 3, extras: 'beside', anchor: { nav: 'brand', place: 'right' } }, portrait: { corner: 'top-right', orbit: { corner: 'bottom-left', fraction: { x: 0.5, y: 0.5 } } } };
  assert.equal( v( u ), '' );
  u.toggle = { corner: 'top-left', orbit: { dx: 3 } };
  assert.match( v( u ), /toggle\.orbit\.corner must be one of/ );
  u.toggle = { corner: 'top-left', orbit: { corner: 'top-right', orbit: { corner: 'top-left' } } };
  assert.match( v( u ), /toggle\.orbit\.orbit cannot nest/ );
  u.toggle = { corner: 'top-left', orbit: { corner: 'top-right', portrait: { corner: 'top-left' } } };
  assert.match( v( u ), /toggle\.orbit\.portrait cannot nest/ );
  u.toggle = { corner: 'top-left', orbit: { corner: 'top-right', anchor: { node: 'resetAll', place: 'left' } } };
  assert.match( v( u ), /toggle\.orbit\.anchor goes on a screen entry's toggle/ );
  u.toggle = { corner: 'top-left', orbits: { corner: 'top-right' } };
  assert.match( v( u ), /toggle: unknown key "orbits"/ );
  u.toggle = { corner: 'top-left' };
  u.screens[ 0 ].toggle = { corner: 'top-left', orbit: { corner: 'top-right', anchor: { node: 'resetAll', place: 'left', gap: 6 } } };
  assert.equal( v( u ), '', 'a screen toggle\'s orbit place may anchor to that screen\'s node' );
  u.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-right', anchor: { node: 'nope', place: 'left' } } } };
  assert.match( v( u ), /screens\[0\]\.toggle\.portrait\.orbit\.anchor must be/ );
} );

test( 'KIT6 1b on a real page: the toggle moves to its `orbit` place when 「돌려 보기」 is chosen and back to the fixed place on 「고정」 (corner attribute and position)', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit6-1b', { truth: t => { t.toggle = { corner: 'top-left', dx: 10, dy: 10, orbit: { corner: 'bottom-right', dx: 20, dy: 40 } }; } } );
  const { page, context, errors } = await open( file );
  try {
    await settle( page );
    const m = await page.evaluate( () => JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent ).tokens.scene.view.toggleMargin );
    const a = await page.evaluate( segBox );
    assert.equal( a.corner, 'top-left' );
    assert.ok( Math.abs( a.seg.left - ( a.d.left + m + 10 ) ) < 1.5 && Math.abs( a.seg.top - ( a.d.top + m + 10 ) ) < 1.5, `fixed place (${a.seg.left}, ${a.seg.top})` );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) ); await settle( page );
    const b = await page.evaluate( segBox );
    assert.equal( b.corner, 'bottom-right' );
    assert.ok( Math.abs( b.seg.right - ( b.d.right - m - 20 ) ) < 1.5 && Math.abs( b.seg.bottom - ( b.d.bottom - m - 40 ) ) < 1.5, `orbit place (${b.seg.right}, ${b.seg.bottom})` );
    await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) ); await settle( page );
    const c = await page.evaluate( segBox );
    assert.equal( c.corner, 'top-left' );
    assert.ok( Math.abs( c.seg.left - a.seg.left ) < 1.5 && Math.abs( c.seg.top - a.seg.top ) < 1.5, 'back at the fixed place' );
    // 2D keeps the fixed place too
    await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) ); await settle( page );
    assert.equal( ( await page.evaluate( segBox ) ).corner, 'top-left' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 2 V15 no-cover: the kit's boxes against the sim's controls and texts --------------------------------------------------------------
test( 'KIT6 2a uiCovers on a real page: a toggle over a PhET control is reported, one in a free corner is not; a scene object (listener node holding a kit-hidden node, with its letters) under the toggle covers nothing; an overlap under minPx does not count', { skip: SKIP_FL, ...T }, async () => {
  const at = gap => pageOf( FL, `kit6-2a-${gap}`, { truth: t => { t.screens[ 0 ].toggle = { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap } }; } } );
  const run = async ( file, fn = null ) => {
    const { page, context, errors } = await open( file );
    try {
      await settle( page );
      if ( fn ) { await page.evaluate( fn ); await settle( page ); }
      return { r: await page.evaluate( uiCovers, { minPx: 2 } ), r1: await page.evaluate( uiCovers, { minPx: 60 } ), errors };
    }
    finally { await context.close(); }
  };
  const over = await run( await at( -30 ) );
  assert.ok( over.r.some( x => /^seg \[.*\] covers PhET control /.test( x ) ), `the toggle 30 px into the reset button is reported: ${JSON.stringify( over.r )}` );
  assert.deepEqual( over.r1, [], 'a 30 px overlap is under minPx 60: not counted' );
  const beside = await run( await pageOf( FL, 'kit6-2a-clear', { truth: t => { t.toggle = { corner: 'top-left', dx: 0, dy: 0 }; } } ) );
  assert.deepEqual( beside.r, [], 'the toggle in the empty top-left corner covers nothing' );
  // a scene object: the magnet's drag listener sits on magnetBody and the kit hides only its art child here (a listener node holding a
  // kit-hidden node). Under the toggle it is not a cover: it moves, and V15 hitbox owns where it is grabbed
  const h = await run( await pageOf( FL, 'kit6-2a-hidden', { truth: t => {
    const s = t.screens[ 0 ];
    s.nodes.magnetArt = { path: [ ...s.nodes.magnetBody.path, 0 ] };
    s.hide = [ { node: 'magnetArt', mode: 'opacity' } ];
    s.toggle = { corner: 'top-left', anchor: { node: 'magnetBody', place: 'above', gap: -30 } };
  } } ) );
  assert.deepEqual( h.r, [], `nothing of the magnet is reported: ${JSON.stringify( h.r )}` );
  // a shown PhET text is covered too (the brand text of the navigation bar: a toggle pushed down onto it)
  const tx = await run( await pageOf( FL, 'kit6-2a-text', { truth: t => { t.toggle = { corner: 'bottom-left', dx: 10, dy: -30 }; } } ) );
  assert.ok( tx.r.some( x => /^seg \[.*\] covers PhET text "패러데이 법칙"/.test( x ) ), `the brand text under the toggle is reported: ${JSON.stringify( tx.r )}` );
  assert.deepEqual( over.errors, [] ); assert.deepEqual( beside.errors, [] ); assert.deepEqual( h.errors, [] ); assert.deepEqual( tx.errors, [] );
} );

test( 'KIT6 2b V15 no-cover runs the kit-box cover pass at 1280 and at BOTH phone heights: a portrait toggle over the reset button fails at 390x844 and 390x740 only; poses are measured too (pass count)', { skip: SKIP_FL, ...T }, async () => {
  const bad = await pageOf( FL, 'kit6-2b-bad', { truth: t => { t.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: -30 } } }; } } );
  const r = await checkSceneOps( { target: bad, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const op = r.operations.find( o => o.op === 'no-cover' );
  assert.equal( op.ok, false, 'the phone place covers the reset button' );
  assert.match( op.detail, /screen 0 fixed 390x844 @start: seg \[[^\]]*\] covers PhET control/ );
  assert.match( op.detail, /screen 0 fixed 390x740 @start: seg \[[^\]]*\] covers PhET control/ );
  assert.doesNotMatch( op.detail, /1280x800/, 'the landscape place is clear' );
  const good = await pageOf( FL, 'kit6-2b-good', { truth: t => { t.operations.find( o => o.op === 'no-cover' ).poses = [ { name: 'magnet-right', set: { 'magnet.positionProperty': { x: 700, y: 330 } } } ]; } } );
  const g = await checkSceneOps( { target: good, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const gop = g.operations.find( o => o.op === 'no-cover' );
  assert.equal( gop.ok, true, gop.detail );
  // 1 screen x (start + 1 pose) x (fixed + orbit) x (1280 + 390x844 + 390x740 + held sideways 844x390 + 740x360, kit round 9; + 375x667,
  // 667x375, 568x320 and the wide 1024x768, 1366x768, 1280x720, 1440x900, kit round 11; no drawer on this page)
  // and the order re-check (round 11): the start state again in reverse order, 5 wide + 7 phone sizes x 2 views
  assert.match( gop.detail, /\(48 screen x pose x mode x size passes, 24 order re-checks\)/ );
} );

test( 'KIT6 2c truth: no-cover rows take poses (name, screen, set, add, call, viewSet, click, reset), phones (heights) and minPx; each is validated', () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  const row = () => u.operations.find( o => o.op === 'no-cover' );
  Object.assign( row(), { poses: [ { name: 'more', screen: 0, click: 'flipButton', set: { 'magnet.positionProperty': { x: 1, y: 2 } } } ], phones: [ 844, 700 ], minPx: 3 } );
  assert.equal( v( u ), '' );
  row().poses = [ { name: 'start' } ];
  assert.match( v( u ), /poses\[\] rows need a name \(not "start"\)/ );
  row().poses = [ { name: 'x', click: 'nope' } ];
  assert.match( v( u ), /pose "x": click must name a node/ );
  row().poses = [ { name: 'x', screen: 4 } ];
  assert.match( v( u ), /pose "x": no screen 4/ );
  row().poses = [ { name: 'x', when: 1 } ];
  assert.match( v( u ), /pose "x": unknown key "when"/ );
  row().poses = [];
  row().phones = [ 200 ];
  assert.match( v( u ), /no-cover: phones must be/ );
  row().phones = [ 844 ];
  row().minPx = 0;
  assert.match( v( u ), /no-cover: minPx must be a positive number/ );
} );

// ---- 3 the kit's labels let a press through ------------------------------------------------------------------------------------------------
test( 'KIT6 3 the caption, the concept labels and the gaps of the kit box let a press through to the sim (pointer-events none); the toggle buttons and the back button still take it', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit6-3' );
  const { page, context, errors } = await open( file );
  try {
    await settle( page );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) ); await settle( page );
    const r = await page.evaluate( () => {
      const ui = document.querySelector( '#bsshs-kit-ui' );
      const hit = el => { const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, top = document.elementFromPoint( x, y ); return !!top && !!top.closest( '[data-bsshs-kit]' ); };
      const shown = sel => [ ...ui.querySelectorAll( sel ) ].filter( x => !x.hidden && x.offsetParent !== null );
      // a point in the 6 px gap between the toggle and the next box of the stack
      const seg = ui.querySelector( '.seg' ).getBoundingClientRect(), next = shown( '.back, .caption, .concept' ).map( x => x.getBoundingClientRect() ).sort( ( a, b ) => Math.abs( a.top - seg.bottom ) - Math.abs( b.top - seg.bottom ) )[ 0 ];
      const gy = next.top >= seg.bottom ? ( seg.bottom + next.top ) / 2 : ( next.bottom + seg.top ) / 2, gx = Math.max( seg.left, next.left ) + 4;
      const gapTop = document.elementFromPoint( gx, gy );
      return {
        caption: shown( '.caption' ).map( hit ), concept: shown( '.concept' ).map( hit ), back: shown( '.back' ).map( hit ), buttons: shown( '.seg button' ).map( hit ),
        gap: !!gapTop && !!gapTop.closest( '[data-bsshs-kit]' )
      };
    } );
    assert.ok( r.caption.length === 1 && r.concept.length >= 1 && r.back.length === 1, `orbit shows caption, concept, back (${JSON.stringify( r )})` );
    assert.deepEqual( [ ...r.caption, ...r.concept ], r.caption.concat( r.concept ).map( () => false ), 'a press on the caption / concept label reaches the sim' );
    assert.equal( r.gap, false, 'a press in the gap of the kit box reaches the sim' );
    assert.deepEqual( r.back, [ true ], 'the back button takes its press' );
    assert.ok( r.buttons.length >= 2 && r.buttons.every( Boolean ), 'the toggle buttons take their press' );
    // and the back button still works by pointer
    const b = await page.evaluate( () => { const q = document.querySelector( '#bsshs-kit-ui .back' ).getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; } );
    await page.mouse.click( b.x, b.y ); await settle( page );
    assert.equal( await page.evaluate( () => window.__bsshsKit.mode ), 'fixed' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 4 hider: inherited hiding, a matched node after reparenting, the sim's opacity --------------------------------------------------------
/** A fake scenery node with parent links (children set through `kids`). */
const N = ( o = {} ) => { const n = { opacity: 1, visible: true, children: [], parents: [], _inputListeners: [], ...o }; return n; };
const kids = ( p, ...cs ) => { for ( const c of cs ) { p.children.push( c ); c.parents = [ p ]; } return p; };

test( 'KIT6 4a hiddenIn( hiders, n, { inherited } ): a descendant of a node a row zeroed (its own opacity untouched) is hidden only when inherited is asked; a node outside never', () => {
  const grand = N(), art = kids( N(), grand ), label = N( { _string: 'x' } );
  const layer = kids( N(), art, label );
  const outside = N();
  const h = makeHider( [ { node: art, mode: 'opacity' } ] );
  h.apply();
  assert.equal( art.opacity, 0 ); assert.equal( grand.opacity, 1, 'the grandchild\'s own opacity is untouched (drawn at 0 through its parent)' );
  assert.equal( hiddenIn( [ h ], art ), true );
  assert.equal( hiddenIn( [ h ], grand ), false, 'not hidden by itself' );
  assert.equal( hiddenIn( [ h ], grand, { inherited: true } ), true, 'hidden through its zeroed parent' );
  assert.equal( hiddenIn( [ h ], label, { inherited: true } ), false, 'a sibling is not hidden' );
  assert.equal( hiddenIn( [ h ], layer, { inherited: true } ), false, 'nor the parent' );
  assert.equal( hiddenIn( [ makeHider( [] ), h ], grand, { inherited: true } ), true, 'any of the hiders (hide, orbitHide)' );
  assert.equal( hiddenIn( [ h ], outside, { inherited: true } ), false );
  h.restore();
  assert.equal( hiddenIn( [ h ], grand, { inherited: true } ), false, 'after restore nothing is hidden' );
} );

test( 'KIT6 4b on a real page: __bsshsKit.isHidden( child of the hidden magnet ) is false, with { inherited: true } true; hiddenOpacity gives the sim\'s opacity (1) while the kit holds the node at 0', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit6-4b' ) );
  try {
    await settle( page );
    const r = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, k = window.__bsshsKit;
      const data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
      let m = view; for ( const i of data.truth.screens[ 0 ].nodes.magnetBody.path ) { m = m.children[ i ]; }
      const c = m.children[ 0 ];
      return { own: k.isHidden( m ), child: k.isHidden( c ), inherited: k.isHidden( c, { inherited: true } ), opacity: m.opacity, simOpacity: k.hiddenOpacity( m ), childOpacity: k.hiddenOpacity( c ) };
    } );
    assert.deepEqual( r, { own: true, child: false, inherited: true, opacity: 0, simOpacity: 1, childOpacity: 1 } );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT6 4c makeHider (pin): a node a `match` row hid stays hidden after the sim reparents it out of the row\'s node (quantum CoinNode), and restore() gives it its opacity back', () => {
  class CoinNode { constructor() { Object.assign( this, N( { opacity: 0.8 } ) ); } }
  const prev = globalThis.window;
  globalThis.window = { phet: { quantumMeasurement: { CoinNode } } };
  try {
    const coin = new CoinNode(), view = kids( N(), coin ), other = N();
    const h = makeHider( [ { node: view, mode: 'opacity', match: 'CoinNode' } ] );
    h.apply();
    assert.equal( coin.opacity, 0 );
    view.children.splice( 0, 1 ); kids( other, coin ); // the sim moves the coin to another layer
    h.apply(); h.apply();
    assert.equal( coin.opacity, 0, 'still hidden after the move' );
    assert.equal( h.hides( coin ), true );
    h.restore();
    assert.equal( coin.opacity, 0.8, 'the sim\'s opacity back in 2D' );
    h.apply();
    assert.equal( coin.opacity, 0.8, 'once restored and out of the row\'s node, a reparented coin is no longer matched (scenes hide its new layer)' );
  }
  finally { globalThis.window = prev; }
} );

// ---- 5 kit.reveal and V15 hitbox: an object's own 2D art drawn on top --------------------------------------------------------------------
test( 'KIT6 5a makeHider.reveal( n, on ): the node and its subtree get the sim\'s values back at once, no row hides them while revealed (hides false), and the rows hide them again after reveal off', () => {
  const a = N( { opacity: 0.7 } ), b = N(), gauge = kids( N(), a, b ), other = N();
  const panel = kids( N(), gauge, other );
  const h = makeHider( [ { node: panel, mode: 'art' } ] );
  h.apply();
  assert.deepEqual( [ a.opacity, b.opacity, other.opacity ], [ 0, 0, 0 ] );
  h.reveal( gauge, true );
  assert.deepEqual( [ a.opacity, b.opacity, other.opacity ], [ 0.7, 1, 0 ], 'the gauge\'s parts back at the sim\'s opacity, the rest still hidden' );
  assert.equal( h.hides( a ), false ); assert.equal( h.revealed( b ), true );
  h.apply(); h.apply();
  assert.deepEqual( [ a.opacity, b.opacity ], [ 0.7, 1 ], 'apply() leaves a revealed subtree alone' );
  h.reveal( gauge, false );
  h.apply();
  assert.deepEqual( [ a.opacity, b.opacity ], [ 0, 0 ], 'hidden again after reveal off' );
  h.restore();
  assert.deepEqual( [ a.opacity, b.opacity, other.opacity ], [ 0.7, 1, 1 ] );
  // a `visible` row and an enforce guard respect a reveal too
  const v = N(), w = makeHider( [ { node: v, mode: 'visible' } ] );
  w.apply(); assert.equal( v.visible, false );
  w.reveal( v, true ); assert.equal( v.visible, true ); w.apply(); assert.equal( v.visible, true );
} );

test( 'KIT6 5b V15 hitbox on a real page: where the object\'s OWN 2D node is drawn on top (kit.reveal) and a press grabs it, the cell counts as seen, so a 3D body that is not drawn there is not "extra"', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit6-5b' ) );
  try {
    await settle( page );
    // the 3D magnet shrinks to nothing and the scene shows PhET's own magnet art on top (kit.reveal)
    await page.evaluate( () => {
      const k = window.__bsshsKit;
      k.world.root.traverse( o => { if ( o.isMesh ) { o.scale.set( 0.01, 0.01, 0.01 ); } } );
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view;
      const data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
      let m = view; for ( const i of data.truth.screens[ 0 ].nodes.magnetBody.path ) { m = m.children[ i ]; }
      k.reveal( m, true );
      window.__magnet = m;
    } );
    await settle( page );
    assert.deepEqual( await page.evaluate( () => [ window.__bsshsKit.isHidden( window.__magnet ), window.__magnet.opacity ] ), [ false, 1 ], 'revealed: shown, not hidden' );
    const path = await page.evaluate( () => JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent ).truth.screens[ 0 ].nodes.magnetBody.path );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ path ] } ], mode: 'fixed' } );
    const m = r.objects.magnet;
    assert.ok( m.ownArt > 50, `the magnet's own art is counted as seen (${m.ownArt} cells)` );
    const c = compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: maskOf( m.grabTouch ), seenTouch: maskOf( m.seenTouch ), seenRaw: maskOf( m.seenRaw ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: 4 } );
    assert.equal( verdict( c, { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells } ).ok, true, JSON.stringify( c ) );
    // reveal off: the art is hidden again in the next frame
    await page.evaluate( () => window.__bsshsKit.reveal( window.__magnet, false ) ); await settle( page );
    assert.deepEqual( await page.evaluate( () => [ window.__bsshsKit.isHidden( window.__magnet ), window.__magnet.opacity ] ), [ true, 0 ] );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 6 state rows: a call repeated `times` -------------------------------------------------------------------------------------------------
test( 'KIT6 6 a state / pose `call` row with `times: n` is made n times in a row (N x stepInTime( 0.02 ), not one stepInTime( 0.02 N )); validated', { skip: SKIP_FL, ...T }, async () => {
  assert.deepEqual( callProblems( { fn: 'stepInTime', args: [ 0.02 ], times: 50 }, 'states "warm"' ), [] );
  assert.match( callProblems( { fn: 'stepInTime', times: 0 }, 'w' ).join( '\n' ), /times must be a whole number from 1 to/ );
  assert.match( callProblems( { fn: 'stepInTime', times: 2.5 }, 'w' ).join( '\n' ), /times must be a whole number/ );
  assert.match( callProblems( { fn: 'stepInTime', times: CALL_TIMES_MAX + 1 }, 'w' ).join( '\n' ), /times must be a whole number/ );
  const { page, context, errors } = await open( await pageOf( FL, 'kit6-6' ) );
  try {
    await settle( page );
    await page.evaluate( () => {
      const sim = window.phet.joist.sim, m = sim.screens.find( s => s !== sim.homeScreen ).model;
      m.__steps = []; m.__bump = function( dt ) { this.__steps.push( dt ); };
    } );
    await page.evaluate( applyModelCall, { index: 0, call: [ { fn: '__bump', args: [ 0.02 ], times: 7 }, { fn: '__bump', args: [ 1 ] } ] } );
    // and through a state row, the way V13 / V15 drive it
    await applyState( page, 0, { name: 'warm', call: { fn: '__bump', args: [ 0.5 ], times: 3 } } );
    const steps = await page.evaluate( () => { const sim = window.phet.joist.sim; return sim.screens.find( s => s !== sim.homeScreen ).model.__steps; } );
    assert.deepEqual( steps, [ 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 1, 0.5, 0.5, 0.5 ] );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 7 the shared colour-from-picture helper -------------------------------------------------------------------------------------------
/** RGBA bytes of a list of [r, g, b, a] pixels. */
const px = list => Uint8ClampedArray.from( list.flat() );
const near = ( c, r, g, b, eps = 1 / 255 + 1e-9 ) => !!c && Math.abs( c.r - r / 255 ) <= eps && Math.abs( c.g - g / 255 ) <= eps && Math.abs( c.b - b / 255 ) <= eps;

test( 'KIT6 7a pixelColour: opaque pixels only (alpha >= 200), no outline ink (luma >= 40), optional white cut, median (default) / mean / darkHalf, minCount', () => {
  assert.deepEqual( [ PICTURE_DEFAULTS.minAlpha, PICTURE_DEFAULTS.minLuma, PICTURE_DEFAULTS.whiteCut, PICTURE_DEFAULTS.stat ], [ 200, 40, null, 'median' ] );
  const body = [ [ 200, 40, 40, 255 ], [ 210, 50, 50, 255 ], [ 220, 60, 60, 255 ] ];
  const edge = [ 0, 255, 0, 199 ], ink = [ 20, 20, 20, 255 ], white = [ 250, 250, 250, 255 ];
  assert.ok( near( pixelColour( px( [ ...body, edge, ink ] ) ), 210, 50, 50 ), 'the median of the body; the antialiased edge and the ink are left out' );
  assert.equal( pixelColour( px( [ ...body, edge, ink ] ) ).count, 3 );
  assert.ok( near( pixelColour( px( [ [ 200, 0, 0, 200 ] ] ), { minLuma: 0 } ), 200, 0, 0 ), 'alpha 200 is kept (>=)' );
  // the white cut: off by default (a white garment stays), on with whiteCut
  assert.equal( pixelColour( px( [ ...body, white, white, white, white ] ) ).count, 7 );
  assert.ok( near( pixelColour( px( [ ...body, white, white, white, white ] ), { whiteCut: 215 } ), 210, 50, 50 ) );
  assert.ok( near( pixelColour( px( [ [ 100, 100, 100, 255 ], [ 200, 200, 200, 255 ] ] ), { stat: 'mean' } ), 150, 150, 150 ) );
  // darkHalf: the darker half by luma (shading highlights out)
  assert.ok( near( pixelColour( px( [ [ 60, 60, 60, 255 ], [ 80, 80, 80, 255 ], [ 200, 200, 200, 255 ], [ 240, 240, 240, 255 ] ] ), { stat: 'darkHalf' } ), 70, 70, 70 ) );
  assert.equal( pixelColour( px( body ), { minCount: 20 } ), null, 'too few kept pixels' );
  assert.equal( pixelColour( px( [ edge, ink ] ) ), null );
  assert.throws( () => pixelColour( px( body ), { stat: 'mode' } ), /stat must be one of/ );
} );

test( 'KIT6 7b kit.pictureColour on a real page: a node\'s first Image (or a canvas) drawn small and counted; a three.js Color in the working space; null without a bitmap', { skip: SKIP_FL, ...T }, async () => {
  const { page, context, errors } = await open( await pageOf( FL, 'kit7b' ) );
  try {
    await settle( page );
    const r = await page.evaluate( () => {
      const k = window.__bsshsKit;
      // a 32x32 picture: a red body with a white bar and a black outline ring, transparent corners
      const cv = document.createElement( 'canvas' ); cv.width = cv.height = 32;
      const g = cv.getContext( '2d' );
      g.fillStyle = 'rgb(20,20,20)'; g.fillRect( 2, 2, 28, 28 );
      g.fillStyle = 'rgb(200,60,60)'; g.fillRect( 4, 4, 24, 24 );
      g.fillStyle = 'rgb(250,250,250)'; g.fillRect( 4, 14, 24, 3 );
      const node = { children: [ { children: [], image: cv } ] };
      const srgb = c => { const o = c.clone().convertLinearToSRGB(); return [ o.r, o.g, o.b ].map( v => Math.round( v * 255 ) ); };
      const a = k.pictureColour( node, { size: 32 } ), b = k.pictureColour( cv, { size: 32, whiteCut: 215, stat: 'mean' } );
      let threw = null; try { k.pictureColour( cv, { stat: 'mode' } ); } catch ( e ) { threw = e.message; }
      return { a: a && srgb( a ), isColor: !!a && a.isColor === true, b: b && srgb( b ), none: k.pictureColour( { children: [] } ), threw };
    } );
    assert.equal( r.isColor, true );
    assert.deepEqual( r.a, [ 200, 60, 60 ], 'median: the body colour (the white bar and the ink are minorities / cut)' );
    assert.deepEqual( r.b, [ 200, 60, 60 ], 'mean with the white cut: the body colour' );
    assert.equal( r.none, null );
    assert.match( r.threw, /stat must be one of/ );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 8 a scene's pixel-ratio floor; V15 hitbox grabArea "phet-bounds" -------------------------------------------------------------------
test( 'KIT6 8a truth `quality.minPixelRatio`: under load the kit lowers detail and shadows but never draws below the scene\'s floor (capped by the start ratio); validated', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.quality = { minPixelRatio: 1 };
  assert.equal( v( u ), '' );
  for ( const bad of [ { minPixelRatio: 0.2 }, { minPixelRatio: 4 }, { minPixelRatio: '1' }, { minPixelRatio: 1, max: 2 }, 1 ] ) { u.quality = bad; assert.match( v( u ), /quality must be \{ minPixelRatio/ ); }
  const levelUp = async page => page.evaluate( () => {
    const k = window.__bsshsKit;
    for ( let i = 0; i < 200 && k.world.quality.level < 3; i++ ) { k.world.noteFrame( 1000 ); }
    k.frameNow();
    return { level: k.world.quality.level, ratio: k.world.quality.pixelRatio, renderer: k.world.renderer.getPixelRatio(), shadows: k.world.quality.shadows, dpr: window.devicePixelRatio };
  } );
  const plain = await open( await pageOf( FL, 'kit6-8a-plain' ) );
  let a;
  try { await settle( plain.page ); a = await levelUp( plain.page ); }
  finally { await plain.context.close(); }
  assert.ok( a.level >= 3 && a.ratio < 0.6 && a.renderer < 0.6, `no floor: the ratio drops with the level (${JSON.stringify( a )})` );
  const floored = await open( await pageOf( FL, 'kit6-8a-floor', { truth: t => { t.quality = { minPixelRatio: 1 }; } } ) );
  try {
    await settle( floored.page );
    const b = await levelUp( floored.page );
    assert.ok( b.level >= 3, 'the level still goes down' );
    assert.equal( b.shadows, false, 'shadows still go off' );
    assert.equal( b.ratio, Math.min( 1, b.dpr ), `the floor holds (${JSON.stringify( b )})` );
    assert.equal( b.renderer, b.ratio, 'the renderer draws at it' );
    assert.deepEqual( floored.errors, [] );
  }
  finally { await floored.context.close(); }
} );

test( 'KIT6 8b V15 hitbox objects[].grabArea { kind: "phet-bounds", node }: a PhET box grabbable by design (40 px past the art) fails as "extra" without it and passes with it; the output names the box; validated', { skip: SKIP_FL, ...T }, async () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  const row = () => u.screens[ 0 ].objects.find( r => r.id === 'magnet' );
  row().grabArea = { kind: 'phet-bounds', node: 'magnetBody' };
  assert.equal( v( u ), '' );
  for ( const bad of [ { kind: 'bounds', node: 'magnetBody' }, { kind: 'phet-bounds', node: 'nope' }, { kind: 'phet-bounds', node: 'magnetBody', pad: 2 }, 'phet-bounds' ] ) { row().grabArea = bad; assert.match( v( u ), /grabArea must be \{ kind: "phet-bounds", node/ ); }
  const run = async ( name, withArea ) => {
    const file = await pageOf( FL, name, { scene: 'grab-box.scene.mjs', truth: t => {
      if ( withArea ) { t.screens[ 0 ].objects.find( r => r.id === 'magnet' ).grabArea = { kind: 'phet-bounds', node: 'magnetBody' }; }
    } } );
    const r = await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'hitbox' ] } );
    return r.operations.find( o => o.op === 'hitbox' );
  };
  const without = await run( 'kit6-8b-without', false );
  assert.equal( without.ok, false, 'the 40 px grab box is extra' );
  assert.match( without.detail, /extra/ );
  const withBox = await run( 'kit6-8b-with', true );
  assert.equal( withBox.ok, true, withBox.detail );
  assert.match( withBox.detail + JSON.stringify( withBox.rows ), /PhET grab box magnetBody: \d+ cells seen/ );
} );
