// The kit fixes of round 7 (the scene fixers' requests after kit round 6; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT7 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on plain data;
// the rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { injectDrawer } from '../../drawer/inject.mjs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyModelAdd, applyModelCall } from '../../tools/lib/scene-page.mjs';
import { validateTruth, screenConcepts, CONCEPT_WIDTH_RANGE, addProblems, callProblems } from '../../kit3d/truth.mjs';
import { INFO_ARIA, CAPTION_TEXT } from '../../kit3d/runtime/ui.mjs';
import { uiCovers, uiExtrasFit, uiOverObjects, OBJECT_COVER, parseOpsArgs, checkSceneOps } from '../../tools/check-scene-ops.mjs';
import { themedBuild } from '../drawer/helpers.mjs';
import { checkScenePerf, autoQualityCheck } from '../../tools/check-scene-perf.mjs';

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
const setMode = async ( page, m ) => { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), m ); await settle( page ); };
/** A concept label (≈ 200 px with its 「개념도 · 」 prefix, under the 230 px stack width) too wide to sit beside a three-button toggle on a 390 px phone. */
const LONG = '수와 속도는 줄인 그림입니다';
/** In-page: the client rects of the toggle, the concept labels, the display and the navigation bar, and the toggle margin. */
const boxes = () => {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), nb = sim.navigationBar.globalBounds;
  const R = r => ( { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } );
  const shown = sel => [ ...document.querySelectorAll( sel ) ].filter( x => !x.hidden && x.offsetParent !== null && x.getBoundingClientRect().width > 0 );
  const view = sim.screens.find( s => s !== sim.homeScreen ).view, data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
  let reset = view; for ( const i of data.truth.screens[ 0 ].nodes.resetAll.path ) { reset = reset.children[ i ]; }
  const rb = reset.globalBounds;
  return {
    seg: R( document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect() ), concepts: shown( '#bsshs-kit-ui .concept' ).map( x => R( x.getBoundingClientRect() ) ),
    own: document.querySelector( '#bsshs-kit-ui .concepts' ).hasAttribute( 'data-own' ), d: R( d ), navTop: d.top + nb.minY,
    reset: { left: d.left + rb.minX, top: d.top + rb.minY, right: d.left + rb.maxX, bottom: d.top + rb.maxY }, m: data.tokens.scene.view.toggleMargin
  };
};
const near = ( a, b, tol = 1.5 ) => Math.abs( a - b ) <= tol;

// ---- 1 a place of their own for the 「개념도」 labels; a row beside a bottom toggle wraps instead of squeezing ------------------------------
test( 'KIT7 1a truth: `concepts { corner, dx, dy, fraction | anchor, maxWidth }` in any toggle place (top level, a screen\'s, portrait, orbit) is that place\'s label place; validated', () => {
  const truth = { toggle: { corner: 'top-left', concepts: { corner: 'bottom-right', dx: 4 }, orbit: { corner: 'top-right' }, portrait: { corner: 'top-right', concepts: { corner: 'top-left', maxWidth: 150 }, orbit: { corner: 'bottom-left', concepts: { corner: 'bottom-right' } } } } };
  assert.deepEqual( screenConcepts( truth, null, false, 'fixed' ), { corner: 'bottom-right', dx: 4 } );
  assert.equal( screenConcepts( truth, null, false, 'orbit' ), null, 'an orbit place without `concepts` stacks the labels by the toggle (a whole place, not merged)' );
  assert.deepEqual( screenConcepts( truth, null, true, 'flat' ), { corner: 'top-left', maxWidth: 150 } );
  assert.deepEqual( screenConcepts( truth, null, true, 'orbit' ), { corner: 'bottom-right' } );
  assert.equal( screenConcepts( truth, { toggle: { corner: 'top-left' } }, false, 'fixed' ), null, 'a screen toggle without concepts: the top-level one does not leak in' );
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', concepts: { corner: 'bottom-left', dx: 2, dy: -3, maxWidth: 200, anchor: { nav: 'brand', place: 'right', gap: 4 } }, orbit: { corner: 'top-right', concepts: { corner: 'top-left', fraction: { x: 0.5, y: 0.2 } } }, portrait: { corner: 'top-left', concepts: { corner: 'top-right' }, orbit: { corner: 'top-left', concepts: { corner: 'bottom-right' } } } };
  assert.equal( v( u ), '' );
  u.toggle = { corner: 'top-left', concepts: { dx: 3 } };
  assert.match( v( u ), /toggle\.concepts\.corner must be one of/ );
  u.toggle = { corner: 'top-left', concepts: { corner: 'top-left', extras: 'beside' } };
  assert.match( v( u ), /toggle\.concepts: unknown key "extras"/ );
  u.toggle = { corner: 'top-left', concepts: { corner: 'top-left', concepts: { corner: 'top-left' } } };
  assert.match( v( u ), /toggle\.concepts: unknown key "concepts"/ );
  u.toggle = { corner: 'top-left', concepts: { corner: 'top-left', maxWidth: CONCEPT_WIDTH_RANGE[ 1 ] + 1 } };
  assert.match( v( u ), /toggle\.concepts\.maxWidth must be a number of css px from 40 to 600/ );
  u.toggle = { corner: 'top-left', concepts: { corner: 'top-left', dy: 'x' } };
  assert.match( v( u ), /toggle\.concepts\.dy must be a number/ );
  u.toggle = { corner: 'top-left', portrait: { corner: 'top-left', concepts: { corner: 'top-left', anchor: { node: 'resetAll', place: 'above' } } } };
  assert.match( v( u ), /toggle\.portrait\.concepts\.anchor goes on a screen entry's toggle/ );
  u.toggle = { corner: 'top-left' };
  u.screens[ 0 ].toggle = { corner: 'top-left', orbit: { corner: 'top-right', concepts: { corner: 'bottom-right', anchor: { node: 'resetAll', place: 'above', gap: 6 } } } };
  assert.equal( v( u ), '', 'a screen toggle\'s place may anchor its labels to that screen\'s node' );
  u.screens[ 0 ].toggle = { corner: 'top-left', concepts: { corner: 'top-left', anchor: { node: 'nope', place: 'above' } } };
  assert.match( v( u ), /screens\[0\]\.toggle\.concepts\.anchor must be/ );
  u.screens[ 0 ].toggle = { corner: 'top-left', concepts: { corner: 'top-left', anchor: { node: 'resetAll', place: 'above' }, fraction: { x: 0, y: 0 } } };
  assert.match( v( u ), /screens\[0\]\.toggle\.concepts: anchor and fraction do not go together/ );
} );

test( 'KIT7 1b on a real page: the 「개념도」 labels sit in their `concepts` place (corner + dx/dy, anchor next to a node, maxWidth, kept off the navigation bar), back in the toggle stack in a place without one, none in 2D', { skip: SKIP_FL, ...T }, async () => {
  const long = t => { t.derived[ 0 ].concept = LONG; };
  // corner place + maxWidth; 「돌려 보기」 has its own place without `concepts`
  const a = await pageOf( FL, 'kit7-1b-corner', { truth: t => { long( t ); t.toggle = { corner: 'top-left', concepts: { corner: 'bottom-right', dx: 20, dy: 80, maxWidth: 140 }, orbit: { corner: 'top-left' } }; } } );
  let s = await open( a );
  try {
    await settle( s.page );
    const f = await s.page.evaluate( boxes );
    assert.equal( f.own, true );
    assert.equal( f.concepts.length, 1, 'one label shown' );
    const c = f.concepts[ 0 ];
    assert.ok( near( c.right, f.d.right - f.m - 20 ) && near( c.bottom, f.d.bottom - f.m - 80 ), `the label box at the bottom-right place (${c.right}, ${c.bottom}) of the display ${JSON.stringify( f.d )}` );
    assert.ok( c.width <= 140.5, `maxWidth 140 is the whole label (${c.width})` );
    assert.ok( c.height > 30, 'a long label in 140 px wraps (it is the label\'s own width, not the stack\'s)' );
    await setMode( s.page, 'orbit' );
    const o = await s.page.evaluate( boxes );
    assert.equal( o.own, false, 'the orbit place has no `concepts`: back in the stack' );
    const oc = o.concepts[ 0 ];
    assert.ok( oc.top > o.seg.bottom && near( oc.left, o.seg.left ), `stacked below the toggle (${JSON.stringify( oc )} vs ${JSON.stringify( o.seg )})` );
    await setMode( s.page, 'flat' );
    assert.equal( ( await s.page.evaluate( boxes ) ).concepts.length, 0, 'no label in 2D' );
    await setMode( s.page, 'fixed' );
    const back = await s.page.evaluate( boxes );
    assert.ok( back.own && near( back.concepts[ 0 ].right, c.right ) && near( back.concepts[ 0 ].bottom, c.bottom ), 'back at its own place on 「고정」' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
  // anchored above the reset button (a screen toggle), and a bottom corner on the navigation bar is lifted clear of it
  const b = await pageOf( FL, 'kit7-1b-anchor', { truth: t => { long( t ); t.screens[ 0 ].toggle = { corner: 'top-left', concepts: { corner: 'bottom-right', maxWidth: 400, anchor: { node: 'resetAll', place: 'above', gap: 10 } } }; } } );
  s = await open( b );
  try {
    await settle( s.page );
    const f = await s.page.evaluate( boxes ), c = f.concepts[ 0 ];
    assert.ok( near( c.bottom, f.reset.top - 10 ) && near( c.right, f.reset.right ), `above the reset button, right edges aligned (${JSON.stringify( c )} vs ${JSON.stringify( f.reset )})` );
    assert.ok( c.height < 30, 'one line: the room to the display edge is wide' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
  const n = await pageOf( FL, 'kit7-1b-nav', { truth: t => { long( t ); t.toggle = { corner: 'top-left', concepts: { corner: 'bottom-left', dy: 0 } }; } } );
  s = await open( n );
  try {
    await settle( s.page );
    const f = await s.page.evaluate( boxes ), c = f.concepts[ 0 ];
    assert.ok( f.d.bottom - f.m > f.navTop, 'the plain corner place lies on the navigation bar' );
    assert.ok( c.bottom <= f.navTop + 0.5 && c.bottom > f.navTop - 2, `lifted to just above the navigation bar (${c.bottom} vs ${f.navTop})` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT7 1c `extras: "beside"` on a bottom toggle (390 phone): a label too wide to sit beside the toggle goes onto a line of its own above it (one line, inside the display, off the navigation bar); a short one stays on the toggle\'s line', { skip: SKIP_FL, ...T }, async () => {
  const at = ( name, text, corner = 'bottom-right' ) => pageOf( FL, `kit7-1c-${name}`, { truth: t => { t.derived[ 0 ].concept = text; t.toggle = { corner, dx: 0, dy: 0, extras: 'beside' }; } } );
  const run = async ( file, shrink = false ) => {
    const s = await openScenePage( browser, file, { width: 390, height: 844 } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      const r = await s.page.evaluate( boxes );
      // the display narrower than the window (a drawer sheet): the row wraps within the display, not at the window's edge
      if ( shrink ) { await s.page.evaluate( () => { const sim = window.phet.joist.sim; sim.resizeToWindow = function() {}; sim.resize( 300, 844 ); } ); await settle( s.page ); r.shrunk = await s.page.evaluate( boxes ); }
      assert.deepEqual( s.errors, [] ); return r;
    }
    finally { await s.context.close(); }
  };
  const short = await run( await at( 'short', 'fixture' ) ), sc = short.concepts[ 0 ];
  assert.ok( sc.right <= short.seg.left - 4 && sc.bottom <= short.navTop + 0.5 && sc.top < short.seg.bottom, `the short label beside the toggle on its line (${JSON.stringify( sc )} vs ${JSON.stringify( short.seg )})` );
  const long = await run( await at( 'long', LONG ) ), lc = long.concepts[ 0 ];
  assert.ok( lc.height < sc.height + 1.5, `one line (${lc.height} vs ${sc.height}, width ${lc.width}, toggle ${long.seg.width})` );
  assert.ok( lc.width + long.seg.width + 6 > long.d.width - 2 * long.m, `the label does not fit beside the toggle (${lc.width} + ${long.seg.width})` );
  assert.ok( lc.bottom <= long.seg.top + 0.5, `on a line above the toggle (${JSON.stringify( lc )} vs ${JSON.stringify( long.seg )})` );
  assert.ok( near( lc.right, long.seg.right ), 'the line starts at the toggle\'s side (right edges aligned)' );
  assert.ok( lc.left >= long.d.left - 0.5 && lc.right <= long.d.right + 0.5 && lc.bottom <= long.navTop + 0.5, 'inside the display, off the navigation bar' );
  // a bottom-left toggle whose display is narrower than the window (the window's room would fit the label beside the toggle)
  const k = ( await run( await at( 'shrunk', '수와 속도는 줄인 그림', 'bottom-left' ), true ) ).shrunk, kc = k.concepts[ 0 ];
  assert.equal( k.d.right, 300, 'the display shrank to 300 px' );
  assert.ok( kc.right <= k.d.right + 0.5 && near( kc.left, k.seg.left ) && kc.height < sc.height + 1.5 && kc.bottom <= k.seg.top + 0.5, `in the 300 px display: inside it, one line above the toggle (${JSON.stringify( kc )} vs ${JSON.stringify( k.seg )})` );
} );

// ---- 2 a compact 「돌려 보기」 block on a phone: the caption and the labels behind a 「설명」 button --------------------------------------------
test( 'KIT7 2a truth: `compact` is a boolean of a portrait place (toggle.portrait or its orbit, top level or a screen\'s); refused on a wide place', () => {
  const u = truthOf( FL );
  const v = t => validateTruth( t, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', portrait: { corner: 'top-left', compact: true, orbit: { corner: 'top-right', compact: true } } };
  u.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: false } } };
  assert.equal( v( u ), '' );
  u.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', compact: 'yes' } };
  assert.match( v( u ), /screens\[0\]\.toggle\.portrait\.compact must be a boolean/ );
  u.screens[ 0 ].toggle = { corner: 'top-left' };
  u.toggle = { corner: 'top-left', compact: true };
  assert.match( v( u ), /toggle\.compact goes in a portrait place/ );
  u.toggle = { corner: 'top-left', orbit: { corner: 'top-left', compact: true } };
  assert.match( v( u ), /toggle\.orbit\.compact goes in a portrait place/ );
} );

test( 'KIT7 2b on a 390 phone: a compact orbit place folds the caption and the 「개념도」 label behind 「설명」 (Korean aria-label, aria-expanded); a press or the keyboard opens them, leaving 「돌려 보기」 folds them again; the block is shorter than the unfolded one', { skip: SKIP_FL, ...T }, async () => {
  // the portrait place and its orbit place both compact (the fixed place folds the stacked label too)
  const at = ( name, compact ) => pageOf( FL, `kit7-2b-${name}`, { truth: t => { t.toggle = { corner: 'top-left', portrait: { corner: 'top-left', compact, orbit: { corner: 'top-left', compact } } }; } } );
  const state = () => {
    const ui = document.querySelector( '#bsshs-kit-ui' ), on = x => !!x && !x.hidden && x.offsetParent !== null && x.getBoundingClientRect().width > 0;
    const info = ui.querySelector( '.info' ), shown = [ ...ui.querySelectorAll( '.seg, .back, .info, .caption, .concept' ) ].filter( on ).map( x => x.getBoundingClientRect() );
    const r = info.getBoundingClientRect(), top = on( info ) ? document.elementFromPoint( r.left + r.width / 2, r.top + r.height / 2 ) : null;
    return { caption: on( ui.querySelector( '.caption' ) ), concept: on( ui.querySelector( '.concept' ) ), back: on( ui.querySelector( '.back' ) ), info: on( info ), label: info.getAttribute( 'aria-label' ), expanded: info.getAttribute( 'aria-expanded' ),
      text: info.textContent, takesPress: top === info, height: shown.length ? Math.max( ...shown.map( q => q.bottom ) ) - Math.min( ...shown.map( q => q.top ) ) : 0, at: { x: r.left + r.width / 2, y: r.top + r.height / 2 } };
  };
  const plain = await openScenePage( browser, await at( 'plain', false ), { width: 390, height: 844 } );
  let full;
  let gap;
  try {
    await goScreen( plain.page, 0 ); await settle( plain.page );
    // 고정: no back and no 설명 button: their row takes no room (the label sits one gap below the toggle)
    gap = await plain.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .concept' ).getBoundingClientRect().top - document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect().bottom );
    await setMode( plain.page, 'orbit' ); full = await plain.page.evaluate( state );
  }
  finally { await plain.context.close(); }
  assert.ok( full.caption && full.concept && !full.info, `without compact the caption and label show, no 설명 button (${JSON.stringify( full )})` );
  assert.ok( Math.abs( gap - 6 ) < 0.6, `the empty back / 설명 row is hidden in 고정 (label ${gap} px below the toggle)` );
  const s = await openScenePage( browser, await at( 'compact', true ), { width: 390, height: 844 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    let f = await s.page.evaluate( state );
    assert.ok( !f.concept && f.info && !f.back, `고정: the stacked label is folded behind 설명 (${JSON.stringify( f )})` );
    await setMode( s.page, 'orbit' );
    f = await s.page.evaluate( state );
    assert.deepEqual( { caption: f.caption, concept: f.concept, back: f.back, info: f.info, label: f.label, expanded: f.expanded, text: f.text, takesPress: f.takesPress }, { caption: false, concept: false, back: true, info: true, label: INFO_ARIA, expanded: 'false', text: '설명', takesPress: true } );
    assert.ok( f.height < full.height - 60, `the folded block is shorter (${f.height} vs ${full.height})` );
    await s.page.mouse.click( f.at.x, f.at.y ); await settle( s.page );
    let g = await s.page.evaluate( state );
    assert.ok( g.caption && g.concept && g.expanded === 'true', `a press opens them (${JSON.stringify( g )})` );
    assert.equal( await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .caption' ).textContent ), CAPTION_TEXT );
    assert.equal( await s.page.evaluate( () => window.__bsshsKit.mode ), 'orbit', 'the press does not change the view' );
    await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).focus() ); await s.page.keyboard.press( 'Enter' ); await settle( s.page );
    g = await s.page.evaluate( state );
    assert.ok( !g.caption && !g.concept && g.expanded === 'false', 'Enter on the focused button folds them again (keyboard reachable)' );
    await s.page.keyboard.press( 'Space' ); await settle( s.page );
    assert.equal( ( await s.page.evaluate( state ) ).expanded, 'true', 'Space opens' );
    await setMode( s.page, 'fixed' );
    g = await s.page.evaluate( state );
    assert.ok( !g.concept && g.info && g.expanded === 'false', `leaving 「돌려 보기」 folds them again (${JSON.stringify( g )})` );
    await setMode( s.page, 'orbit' );
    g = await s.page.evaluate( state );
    assert.ok( !g.caption && !g.concept && g.expanded === 'false', 'and back in 「돌려 보기」 they are still folded' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT7 2c V15 measures the 「설명」 button: uiCovers reports it over a PhET control, uiExtrasFit reports it outside the display', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit7-2c', { truth: t => { t.toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: true } } }; } } );
  const s = await openScenePage( browser, file, { width: 390, height: 844 } );
  try {
    await goScreen( s.page, 0 ); await setMode( s.page, 'orbit' );
    const r = await s.page.evaluate( ( [ covers, fit ] ) => {
      const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), view = sim.screens.find( x => x !== sim.homeScreen ).view;
      const data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
      let n = view; for ( const i of data.truth.screens[ 0 ].nodes.resetAll.path ) { n = n.children[ i ]; }
      const b = n.globalBounds, info = document.querySelector( '#bsshs-kit-ui .info' );
      info.hidden = false; info.parentElement.hidden = false; // shown whatever the fold decides (this test is about the checks)
      // only the 설명 button is moved (relative offsets, still in the stack): onto the reset button, then out of the display
      const r0 = info.getBoundingClientRect();
      Object.assign( info.style, { position: 'relative', left: `${d.left + ( b.minX + b.maxX ) / 2 - 20 - r0.left}px`, top: `${d.top + ( b.minY + b.maxY ) / 2 - 20 - r0.top}px` } );
      const c = ( 0, eval )( `(${covers})` )( { minPx: 2 } );
      Object.assign( info.style, { left: `${-300 - r0.left}px`, top: '0px' } );
      const f = ( 0, eval )( `(${fit})` )();
      return { c, f };
    }, [ uiCovers.toString(), uiExtrasFit.toString() ] );
    assert.ok( r.c.some( x => /^info \[.*\] covers PhET control/.test( x ) ), `the 설명 button over the reset button is reported: ${JSON.stringify( r.c )}` );
    assert.ok( r.f.some( x => /^info \[.*\] leaves the display/.test( x ) ), `the 설명 button outside the display is reported: ${JSON.stringify( r.f )}` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 3 V15 no-cover: clipped PhET nodes, the 수업 서랍 button, the scene's 3D objects ---------------------------------------------------------
const CCK = 'circuit-construction-kit-dc';
/** In-page: move the kit box (inline style, read in the same task) and run a check function given as source. */
const movedRun = ( [ fn, arg, place ] ) => {
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( place ) { Object.assign( ui.style, { left: `${place.left}px`, top: `${place.top}px`, right: 'auto', bottom: 'auto' } ); }
  const seg = ui.querySelector( '.seg' ).getBoundingClientRect();
  return { out: ( 0, eval )( `(${fn})` )( arg ), seg: { left: seg.left, top: seg.top, right: seg.right, bottom: seg.bottom } };
};

test( 'KIT7 3a uiCovers honours clipArea: a toggle over carousel items scrolled out of view (CCK, clipped) reports nothing; over a shown item it still reports the control', { skip: skipFor( CCK ), ...T }, async () => {
  const file = await pageOf( CCK, 'kit7-3a' );
  const s = await open( file );
  try {
    await settle( s.page );
    // the carousel's clip and a hidden item well below it (clear of the carousel's own buttons and the view radio buttons under the clip)
    const c = await s.page.evaluate( () => {
      const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
      let clip = null, item = null;
      const walk = ( n, inClip ) => {
        if ( !n.visible ) { return; }
        let k = inClip;
        if ( n.clipArea && !clip ) { const b = n.localToGlobalBounds( n.clipArea.bounds ); clip = { left: d.left + b.minX, top: d.top + b.minY, right: d.left + b.maxX, bottom: d.top + b.maxY }; k = true; }
        if ( k && !item && ( n._inputListeners || [] ).length ) { const b = n.globalBounds; if ( d.top + b.minY > clip.bottom + 100 ) { item = { left: d.left + b.minX, top: d.top + b.minY, right: d.left + b.maxX, bottom: d.top + b.maxY }; } }
        n.children.forEach( x => walk( x, k ) );
      };
      walk( sim.display.rootNode, false );
      return { clip, item };
    } );
    assert.ok( c.clip && c.item, `a clipped carousel item exists (${JSON.stringify( c )})` );
    const hidden = await s.page.evaluate( movedRun, [ uiCovers.toString(), { minPx: 2 }, { left: c.item.left, top: c.item.top + 6 } ] );
    assert.ok( hidden.seg.top < c.item.bottom && hidden.seg.left < c.item.right, 'the toggle lies on the clipped item' );
    // other shown controls lie near it (zoom buttons, view radio buttons): the clipped item itself must not be among the covered ones
    const box = `[${[ c.item.left, c.item.top, c.item.right, c.item.bottom ].map( Math.round ).join( ',' )}]`;
    assert.deepEqual( hidden.out.filter( x => x.includes( box ) ), [], `the clipped item ${box} is not reported: ${JSON.stringify( hidden.out )}` );
    const shown = await s.page.evaluate( movedRun, [ uiCovers.toString(), { minPx: 2 }, { left: c.clip.left + 20, top: c.clip.top + 20 } ] );
    assert.ok( shown.out.some( x => /^seg \[.*\] covers PhET control /.test( x ) ), `a shown carousel item under the toggle is still reported: ${JSON.stringify( shown.out )}` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT7 3b uiCovers tests the kit boxes against the 수업 서랍 open button: a toggle on it is reported, the toggle in its own corner is not', { skip: SKIP_FL, ...T }, async () => {
  const scene = await pageOf( FL, 'kit7-3b' ), file = scene.replace( /\.html$/, '-drawer.html' );
  writeFileSync( file, injectDrawer( readFileSync( scene, 'utf8' ), { id: FL } ) );
  const s = await open( file );
  try {
    await settle( s.page );
    const btn = await s.page.evaluate( () => { const b = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.open-btn' ).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; } );
    assert.ok( btn.right > btn.left, 'the drawer button is shown' );
    const clear = await s.page.evaluate( movedRun, [ uiCovers.toString(), { minPx: 2 }, null ] );
    assert.deepEqual( clear.out.filter( x => /drawer/.test( x ) ), [], `the toggle in its top-left corner is clear of the drawer button: ${JSON.stringify( clear.out )}` );
    const on = await s.page.evaluate( movedRun, [ uiCovers.toString(), { minPx: 2 }, { left: btn.left - 10, top: btn.top + 4 } ] );
    assert.ok( on.out.some( x => /^seg \[.*\] covers the drawer's open button "수업 서랍"/.test( x ) ), `the toggle on the drawer button is reported: ${JSON.stringify( on.out )}` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT7 3c uiOverObjects: a kit box over the scene\'s registered 3D magnet is reported (fixed and orbit), the toggle in its free corner is not; `--objects` and the no-cover row\'s `objects` are read and validated', { skip: SKIP_FL, ...T }, async () => {
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--objects' ] ).objects, true );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html' ] ).objects, false );
  const u = truthOf( FL ), row = u.operations.find( o => o.op === 'no-cover' );
  row.objects = true;
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  row.objects = 'yes';
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /no-cover: objects must be a boolean/ );
  const s = await open( await pageOf( FL, 'kit7-3c' ) );
  try {
    await settle( s.page );
    let last = null;
    for ( const mode of [ 'fixed', 'orbit' ] ) {
      await setMode( s.page, mode );
      const clear = await s.page.evaluate( movedRun, [ uiOverObjects.toString(), OBJECT_COVER, null ] );
      assert.deepEqual( clear.out, [], `${mode}: the toggle in its corner covers no 3D object` );
      const p = await s.page.evaluate( () => { window.__bsshsKit.frameNow(); return window.__bsshsKit.report().magnet; } );
      last = { left: p.x - 60, top: p.y - 20 };
      const on = await s.page.evaluate( movedRun, [ uiOverObjects.toString(), OBJECT_COVER, last ] );
      assert.ok( on.out.some( x => /^seg \[.*\] covers 3D object "magnet" \(\d+ cells of 4 px\)/.test( x ) ), `${mode}: the toggle on the magnet is reported: ${JSON.stringify( on.out )}` );
    }
    await setMode( s.page, 'flat' );
    assert.deepEqual( ( await s.page.evaluate( movedRun, [ uiOverObjects.toString(), OBJECT_COVER, last ] ) ).out, [], '2D: no 3D object to cover (the toggle where the magnet is)' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
  // the same box drawn but NOT registered (a backdrop, a bench): under the toggle it is no object row
  const n = await open( await pageOf( FL, 'kit7-3c-unregistered', { scene: 'no-register.scene.mjs' } ) );
  try {
    await settle( n.page );
    const c = await n.page.evaluate( () => {
      const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), view = sim.screens.find( x => x !== sim.homeScreen ).view;
      let m = view; for ( const i of JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent ).truth.screens[ 0 ].nodes.magnetBody.path ) { m = m.children[ i ]; }
      const b = m.globalBounds; return { x: d.left + b.centerX, y: d.top + b.centerY };
    } );
    const r = await n.page.evaluate( ( [ fn, arg, place, at ] ) => {
      const map = window.__bsshsKit.pickMap( 4 ), i = Math.floor( ( at.x - map.left ) / map.cw ), j = Math.floor( ( at.y - map.top ) / map.ch );
      const ui = document.querySelector( '#bsshs-kit-ui' );
      Object.assign( ui.style, { left: `${place.left}px`, top: `${place.top}px`, right: 'auto', bottom: 'auto' } );
      return { under: map.ids[ j * map.cols + i ], out: ( 0, eval )( `(${fn})` )( arg ) };
    }, [ uiOverObjects.toString(), OBJECT_COVER, { left: c.x - 60, top: c.y - 20 }, c ] );
    assert.equal( r.under, 0, 'an unregistered solid is drawn there' );
    assert.deepEqual( r.out, [], 'not counted as a covered object' );
    assert.deepEqual( n.errors, [] );
  }
  finally { await n.context.close(); }
} );

test( 'KIT7 3d V15 no-cover with `objects: true`: the kit boxes placed on the 3D magnet fail with the object named, at 1280 and on the phone (the control/text pass has nothing against them)', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit7-3d', { truth: t => {
    const s = t.screens[ 0 ];
    s.nodes.magnetArt = { path: [ ...s.nodes.magnetBody.path, 0 ] };
    s.hide = [ { node: 'magnetArt', mode: 'opacity' } ];
    s.toggle = { corner: 'top-left', anchor: { node: 'magnetBody', place: 'above', gap: -30 } };
    Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ] } );
  } } );
  const r = await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const op = r.operations.find( o => o.op === 'no-cover' );
  assert.equal( op.ok, false );
  assert.match( op.detail, /screen 0 fixed 1280x800 @start: (seg|concept) \[[^\]]*\] covers 3D object "magnet" \(\d+ cells/ );
  assert.match( op.detail, /screen 0 orbit 390x844 @start: (seg|back|caption|concept) \[[^\]]*\] covers 3D object "magnet"/, 'the phone pass too' );
  assert.doesNotMatch( op.detail, /covers PhET/, 'the control/text pass alone has nothing against the kit boxes here (KIT6 2a)' );
} );

// ---- 4 `$phet` arguments of add / call rows (a static enum value below window.phet) ----------------------------------------------------
test( 'KIT7 4a `{ "$phet": <path> }` in add and call args: validated as a plain path below window.phet; on the real CCK page it passes ResistorType.DOLLAR_BILL to householdObjectGroup.createNextElement (DC; the AC kits take it in resistorGroup) and an enum value to a call', { skip: skipFor( CCK ), ...T }, async () => {
  const DOLLAR = 'circuitConstructionKitCommon.ResistorType.DOLLAR_BILL';
  assert.deepEqual( addProblems( [ { factory: 'circuit.resistorGroup.createNextElement', args: [ { $phet: DOLLAR } ] } ], 's' ), [] );
  assert.deepEqual( callProblems( { on: 'viewTypeProperty', fn: 'set', args: [ { $phet: 'circuitConstructionKitCommon.CircuitElementViewType.SCHEMATIC' } ] }, 's' ), [] );
  for ( const bad of [ { $phet: 'a.__proto__.b' }, { $phet: 'a[0]' }, { $phet: 3 }, { $phet: DOLLAR, x: 1 } ] ) {
    assert.match( addProblems( [ { factory: 'f', args: [ bad ] } ], 's' ).join( '\n' ), /\$phet/, JSON.stringify( bad ) );
    assert.match( callProblems( { fn: 'f', args: [ bad ] }, 's' ).join( '\n' ), /\$phet/, JSON.stringify( bad ) );
  }
  const s = await open( await pageOf( CCK, 'kit7-4a' ) );
  try {
    await settle( s.page );
    await s.page.evaluate( applyModelAdd, { index: 0, reset: true, add: [
      { factory: 'circuit.vertexGroup.createNextElement', args: [ { $vector: [ -100, 0 ] } ], as: 'a' },
      { factory: 'circuit.vertexGroup.createNextElement', args: [ { $vector: [ 0, 0 ] } ], as: 'b' },
      { factory: 'circuit.householdObjectGroup.createNextElement', args: [ { $ref: 'a' }, { $ref: 'b' }, { $phet: DOLLAR } ], into: 'circuit.circuitElements' } ] } );
    const r = await s.page.evaluate( p => {
      const sim = window.phet.joist.sim, m = sim.screens.find( x => x !== sim.homeScreen ).model, els = m.circuit.circuitElements;
      const last = els.get ? els.get( els.length - 1 ) : els[ els.length - 1 ];
      let v = window.phet; for ( const k of p.split( '.' ) ) { v = v[ k ]; }
      return { dollar: last.resistorType === v, name: last.resistorType && last.resistorType.name };
    }, DOLLAR );
    assert.equal( r.dollar, true, `the new resistor is a dollar bill (${JSON.stringify( r )})` );
    await s.page.evaluate( applyModelCall, { index: 0, call: { on: 'viewTypeProperty', fn: 'set', args: [ { $phet: 'circuitConstructionKitCommon.CircuitElementViewType.SCHEMATIC' } ] } } );
    assert.equal( await s.page.evaluate( () => { const sim = window.phet.joist.sim; return sim.screens.find( x => x !== sim.homeScreen ).model.viewTypeProperty.value === window.phet.circuitConstructionKitCommon.CircuitElementViewType.SCHEMATIC; } ), true, 'the call passed the enum value' );
    await assert.rejects( s.page.evaluate( applyModelAdd, { index: 0, add: [ { factory: 'circuit.vertexGroup.createNextElement', args: [ { $phet: 'circuitConstructionKitCommon.NoSuchThing' } ] } ] } ), /\$phet circuitConstructionKitCommon\.NoSuchThing is undefined/ );
  }
  finally { await s.context.close(); }
} );

// ---- 4b pickArea: thin parts --------------------------------------------------------------------------------------------------------
test( 'KIT7 4b pickArea outline of thin parts: in 「고정」 a press on each of five 1.2 px wires (3.75 px apart: every quarter phase of the 3 px cell grid) grabs the hidden 2D magnet; a press beside them does not', { skip: SKIP_FL, ...T }, async () => {
  const { WIRE } = await import( './fixtures/variants/thin-pick-area.scene.mjs' );
  const s = await open( await pageOf( FL, 'kit7-4b', { scene: 'thin-pick-area.scene.mjs' } ) );
  try {
    await settle( s.page );
    const r = await s.page.evaluate( w => {
      const sim = window.phet.joist.sim, view = sim.screens.find( x => x !== sim.homeScreen ).view;
      let magnet = view; for ( const i of JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent ).truth.screens[ 0 ].nodes.magnetBody.path ) { magnet = magnet.children[ i ]; }
      const V = sim.display.rootNode.translation.constructor, lb = magnet.localBounds;
      const hit = ( x, y ) => { const t = sim.display.rootNode.hitTest( magnet.localToGlobalPoint( new V( x, y ) ), true, false ); return !!t && t.nodes.includes( magnet ); };
      const scale = magnet.localToGlobalBounds( lb ).width / lb.width;
      const wires = []; for ( let k = 0; k < w.count; k++ ) { wires.push( hit( lb.centerX, lb.centerY + ( k - 2 ) * w.gapPx / scale ) ); }
      return { wires, outline: !!magnet.__bsshsYieldKey, beside: hit( lb.centerX, lb.centerY - 16 / scale ), far: hit( lb.minX + 2, lb.minY + 2 ), scale };
    }, WIRE );
    assert.equal( r.outline, true, 'the outline is in force' );
    assert.deepEqual( r.wires, Array( WIRE.count ).fill( true ), `every wire takes the press (scale ${r.scale})` );
    assert.equal( r.beside, false, '16 px beside the middle wire (8.5 px past the outer one): no grab' );
    assert.equal( r.far, false, 'the bar picture\'s corner: no grab' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 5 V16 auto quality with a pixel-ratio floor -------------------------------------------------------------------------------------------
test( 'KIT7 5 V16 autoQuality with truth `quality.minPixelRatio`: a ratio held at min( start, floor ) while the level rises passes; below that value, or a level that does not rise, fails; a scene without a floor must still drop the ratio (real page: floor 1 at DSF 1 passes)', { skip: SKIP_FL, ...T }, async () => {
  const B = { level: 0, pixelRatio: 1 };
  assert.equal( autoQualityCheck( B, { level: 2, pixelRatio: 1 }, 1 ).ok, true, 'floor 1 = start 1: held at the start ratio (keplers-laws at DSF 1)' );
  assert.equal( autoQualityCheck( B, { level: 2, pixelRatio: 1 }, 1.5 ).ok, true, 'a floor above the start is capped by it' );
  assert.equal( autoQualityCheck( { level: 0, pixelRatio: 2 }, { level: 2, pixelRatio: 1 }, 1 ).ok, true, 'floor below the start: dropped to it' );
  assert.equal( autoQualityCheck( { level: 0, pixelRatio: 2 }, { level: 2, pixelRatio: 1.6 }, 1 ).ok, true, 'floor below the start: dropped, not yet at it' );
  assert.equal( autoQualityCheck( { level: 0, pixelRatio: 2 }, { level: 2, pixelRatio: 0.8 }, 1 ).ok, false, 'below the floor' );
  assert.equal( autoQualityCheck( B, { level: 0, pixelRatio: 1 }, 1 ).ok, false, 'the level did not rise' );
  assert.equal( autoQualityCheck( B, { level: 2, pixelRatio: 1 } ).ok, false, 'no floor: the ratio must drop' );
  assert.equal( autoQualityCheck( B, { level: 2, pixelRatio: 0.7 } ).ok, true );
  // the real page (1280, deviceScaleFactor 1): start ratio 1, floor 1 -> the ratio stays 1 while the level rises
  const r = await checkScenePerf( { target: await pageOf( FL, 'kit7-5-floor', { truth: t => { t.quality = { minPixelRatio: 1 }; } } ), frames: 30, quiet: true } );
  const q = r.checks.autoQuality;
  assert.ok( q.after.level > q.before.level && q.before.pixelRatio === 1 && q.after.pixelRatio === 1, `the floor held the start ratio (${JSON.stringify( q )})` );
  assert.equal( q.ok, true, JSON.stringify( q ) );
  assert.equal( q.heldAt, 1 );
} );
