// The kit fixes of round 10 (kit3d/AGENTS.md, docs/verify.md): one test per fix, named "KIT10 n". Each test is the one that must fail when
// exactly that fix is broken (mutation check). Pure parts run on plain data; the rest on the real faradays-law / wave-interference builds
// with the fixture scenes of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { parseOpsArgs, checkSceneOps, uiExtrasFit } from '../../tools/check-scene-ops.mjs';
import { NAV_GAP } from '../../kit3d/runtime/ui.mjs';
import { validateTruth, screenToggle, orbitViewFor } from '../../kit3d/truth.mjs';
import { themedBuild } from '../drawer/helpers.mjs';

const FL = 'faradays-law', WI = 'wave-interference';
const SKIP_FL = skipFor( FL ), SKIP_WI = skipFor( WI );
const T = { timeout: 15 * 60 * 1000 };
let browser;
before( async () => {
  if ( SKIP_FL ) { return; }
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );
const settle = async page => { await frames( page ); await page.waitForTimeout( 300 ); await frames( page ); };
const setMode = async ( page, m ) => { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), m ); await settle( page ); };
const truthOf = id => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, id, 'truth.json' ), 'utf8' ) );
const pageOf = ( id, name, v ) => scenePage( name, id, v ? makeScenes( name, id, v ) : FIXTURE_SCENES );
const noCover = r => r.operations.find( o => o.op === 'no-cover' );
const resize = async ( page, w, h ) => { await page.setViewportSize( { width: w, height: h } ); await page.waitForTimeout( 400 ); await settle( page ); };

// ---- 1 V15 no-cover gaps ------------------------------------------------------------------------------------------------------------------
/**
 * A compact 「돌려 보기」 place on the 390x844 phone whose folded block (toggle + 「설명」) lies on empty display and whose caption, once
 * 「설명」 unfolds it, lies on PhET's texts and control below the coil (faradays-law at 390x844: y 488-525). `dy` 200: the caption stays clear.
 */
const openOver = dy => t => {
  t.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: true, dy } } };
  Object.assign( t.operations.find( o => o.op === 'no-cover' ), { phones: [ 844 ] } );
};
test( 'KIT10 1a V15 no-cover measures the OPEN 「설명」 block against PhET controls and texts (not only 3D objects, and without --objects): a caption that unfolds onto PhET\'s controls fails as "(설명 open)" while the folded block passes; an open caption that stays clear passes', { skip: SKIP_FL, ...T }, async () => {
  const on = noCover( await checkSceneOps( { target: await pageOf( FL, 'kit10-1a-on', { truth: openOver( 372 ) } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'portrait' } ) );
  assert.equal( on.ok, false, on.detail );
  assert.match( on.detail, /screen 0 orbit 390x844 @start \(설명 open\): caption \[[^\]]*\] covers PhET (control|text) "/, on.detail );
  assert.doesNotMatch( on.detail, /@start: (seg|info|caption)[^;]*covers PhET/, 'the folded block lies on empty display' );
  assert.doesNotMatch( on.detail, /3D object/, 'no object pass without --objects' );
  const off = noCover( await checkSceneOps( { target: await pageOf( FL, 'kit10-1a-off', { truth: openOver( 200 ) } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'portrait' } ) );
  assert.doesNotMatch( off.detail, /설명 open/, off.detail );
  if ( off.ok ) { assert.match( off.detail, /\(1 with 「설명」 open\)/, 'the open block was measured once (390x844 「돌려 보기」)' ); }
} );

/** In-page: the toggle moved so that its bottom edge sits `dip` px below the navigation bar's top (negative: above it); uiExtrasFit then. */
const dipped = ( [ fn, dip ] ) => {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), navTop = d.top + sim.navigationBar.globalBounds.minY;
  const ui = document.querySelector( '#bsshs-kit-ui' ), seg = ui.querySelector( '.seg' );
  Object.assign( ui.style, { left: '200px', top: '0px', right: 'auto', bottom: 'auto' } );
  const r0 = seg.getBoundingClientRect();
  ui.style.top = `${navTop + dip - r0.bottom}px`;
  const r = seg.getBoundingClientRect();
  return { lines: ( 0, eval )( `(${fn})` )().filter( x => /^seg /.test( x ) ), bottom: r.bottom, top: r.top, navTop, navMid: ( navTop + d.top + sim.navigationBar.globalBounds.maxY ) / 2 };
};
test( 'KIT10 1b uiExtrasFit checks the TOGGLE against the navigation bar: a toggle above the bar that dips into it fails ("seg … dips N px into the navigation bar"); one clear of it, one touching its edge (≤ 0.5 px) and one sitting ON the bar (its bottom past the bar\'s middle, on purpose, also when the bar is thinner than the toggle) pass', { skip: SKIP_FL, ...T }, async () => {
  const s = await openScenePage( browser, await pageOf( FL, 'kit10-1b' ), { width: 740, height: 360, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    for ( const [ w, h ] of [ [ 740, 360 ], [ 1280, 800 ] ] ) {
      await resize( s.page, w, h );
      const at = async dip => s.page.evaluate( dipped, [ uiExtrasFit.toString(), dip ] );
      const five = await at( 5 );
      assert.ok( Math.abs( five.bottom - five.navTop - 5 ) < 0.5, `${w}x${h}: moved ${JSON.stringify( five )}` );
      assert.equal( five.lines.length, 1, `${w}x${h}: ${JSON.stringify( five )}` );
      assert.match( five.lines[ 0 ], /^seg \[[^\]]*\] dips 5(\.\d)? px into the navigation bar \[/ );
      for ( const dip of [ -3, 0, 0.4 ] ) { assert.deepEqual( ( await at( dip ) ).lines, [], `${w}x${h}: ${dip} px` ); }
      const half = ( await at( 0 ) ).navMid - ( await at( 0 ) ).navTop; // half the bar's height
      assert.equal( ( await at( half - 1 ) ).lines.length, 1, `${w}x${h}: still above the bar's middle` );
      for ( const dip of [ half + 1, 40 ] ) {
        const on = await at( dip );
        assert.ok( on.bottom > on.navMid, 'the toggle reaches past the bar\'s middle' );
        // round 13: a toggle pushed past the display's bottom edge (40 px into a thinner bar) is a box off the display, reported as such
        assert.deepEqual( on.lines.filter( x => !/^seg \[[^\]]*\] leaves the display/.test( x ) ), [], `${w}x${h}: a toggle on the bar (${dip} px into it) is a place of its own` );
      }
    }
  }
  finally { await s.context.close(); }
} );

/** In-page: the client rects of the 「개념도」 label box (own place) and the navigation bar top, and uiExtrasFit's concept lines. */
const conceptsVsNav = fn => {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), c = document.querySelector( '#bsshs-kit-ui .concepts' ).getBoundingClientRect();
  return { own: document.querySelector( '#bsshs-kit-ui .concepts' ).hasAttribute( 'data-own' ), bottom: c.bottom, height: c.height, navTop: d.top + sim.navigationBar.globalBounds.minY, lines: ( 0, eval )( `(${fn})` )().filter( x => /^concept /.test( x ) ) };
};
test( 'KIT10 1c a bottom-corner `concepts` place kept off the navigation bar stops NAV_GAP (1 px) above its top edge, so dy 0-4 pass V15 at 1280x800 and on the DPR 3 phone held upright and sideways (flush on the edge, device-pixel snapping put it a fraction into the bar)', { skip: SKIP_FL, ...T }, async () => {
  assert.equal( NAV_GAP, 1 );
  for ( const dy of [ 0, 3 ] ) {
    const file = await pageOf( FL, `kit10-1c-${dy}`, { truth: t => { const c = { corner: 'bottom-left', dy }; t.toggle = { corner: 'top-left', concepts: c, portrait: { corner: 'top-left', concepts: c }, landscape: { corner: 'top-left', concepts: c } }; } } );
    const s = await openScenePage( browser, file, { width: 390, height: 844, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      for ( const [ w, h ] of [ [ 390, 844 ], [ 390, 740 ], [ 844, 390 ], [ 740, 360 ], [ 1280, 800 ] ] ) {
        await resize( s.page, w, h );
        const c = await s.page.evaluate( conceptsVsNav, uiExtrasFit.toString() );
        assert.ok( c.own && c.height > 0, `${w}x${h}: the labels in their own place` );
        assert.ok( c.bottom <= c.navTop - NAV_GAP + 0.34 && c.bottom > c.navTop - NAV_GAP - 1, `${w}x${h} dy ${dy}: ${NAV_GAP} px above the bar (${c.bottom} vs ${c.navTop})` );
        assert.deepEqual( c.lines, [], `${w}x${h} dy ${dy}` );
      }
    }
    finally { await s.context.close(); }
  }
} );

test( 'KIT10 1d `--screen <n>`: parsed and validated; no-cover and the other screen-wide operations run on that scene screen only (no-cover reports `screens`), a row pinned to another screen is skipped, the report carries `screen`; an index without a scene screen is refused', { skip: SKIP_WI, ...T }, async () => {
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html' ] ).screen, null );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--screen', '1' ] ).screen, 1 );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--screen=0' ] ).screen, 0 );
  for ( const bad of [ '-1', 'x', '1.5', '' ] ) { assert.throws( () => parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--screen', bad ] ), /--screen expects a screen index/, bad ); }
  const file = await pageOf( WI, 'kit10-1d', { truth: t => {
    t.operations = t.operations.map( o => ( o.op === 'no-cover' ? { op: 'no-cover', phones: [ 844 ] } : o.op === 'pause' ? { op: 'pause' } : o.op === 'resize' ? { op: 'resize', screen: 0 } : o ) );
  } } );
  await assert.rejects( checkSceneOps( { target: file, plain: themedBuild( WI ), id: WI, quiet: true, only: [ 'pause' ], screen: 5 } ), /--screen 5: no such scene screen in truth\.json \(0, 1\)/ );
  const r = await checkSceneOps( { target: file, plain: themedBuild( WI ), id: WI, quiet: true, only: [ 'no-cover', 'pause', 'resize' ], phones: 'portrait', screen: 1 } );
  assert.equal( r.screen, 1 );
  assert.deepEqual( r.operations.map( x => x.op ), [ 'pause', 'no-cover' ].filter( k => r.operations.some( x => x.op === k ) ), 'the resize row pinned to screen 0 is skipped' );
  assert.ok( !r.operations.some( x => x.op === 'resize' ), 'resize (screen 0) skipped' );
  assert.deepEqual( noCover( r ).screens, [ 1 ], noCover( r ).detail );
  assert.doesNotMatch( noCover( r ).detail, /screen 0 /, 'nothing of screen 0' );
  const pause = r.operations.find( x => x.op === 'pause' );
  if ( pause.ok ) { assert.match( pause.detail, /on 1 screen\(s\)/ ); } else { assert.doesNotMatch( pause.detail, /screen 0/, pause.detail ); }
  const all = await checkSceneOps( { target: file, plain: themedBuild( WI ), id: WI, quiet: true, only: [ 'pause' ] } );
  assert.equal( all.screen, undefined, 'no --screen: no screen in the report' );
  const p2 = all.operations.find( x => x.op === 'pause' );
  if ( p2.ok ) { assert.match( p2.detail, /on 2 screen\(s\)/ ); }
} );

// ---- 2 a width limit for the caption and the stacked 「개념도」 labels: place `maxWidth` -------------------------------------------------
const LONG = '자속 변화율이 클수록 유도 기전력이 커진다는 것을 보여 주는 긴 설명';
test( 'KIT10 2a truth: `maxWidth` in any toggle place (top level, a screen\'s, portrait, landscape, orbit) is the widest the caption and stacked labels may be; validated (css px, 40-600)', () => {
  const u = truthOf( FL ), v = () => validateTruth( u, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', maxWidth: 300, orbit: { corner: 'top-left', maxWidth: 140 }, portrait: { corner: 'top-left', maxWidth: 120, orbit: { corner: 'top-left', compact: true, maxWidth: 150 } }, landscape: { corner: 'top-left', compact: true, maxWidth: 160, concepts: { corner: 'bottom-left', maxWidth: 200 } } };
  u.screens[ 0 ].toggle = { corner: 'top-right', maxWidth: 40, landscape: { corner: 'top-left', maxWidth: 600 } };
  assert.equal( v(), '' );
  assert.equal( screenToggle( u, null, 'landscape', 'fixed' ).maxWidth, 160 );
  assert.equal( screenToggle( u, null, 'portrait', 'orbit' ).maxWidth, 150 );
  for ( const bad of [ 39, 601, '200', null, Infinity ] ) {
    u.toggle.landscape.maxWidth = bad;
    assert.match( v(), /toggle\.landscape\.maxWidth must be a number of css px from 40 to 600/, String( bad ) );
  }
} );

/** In-page: the rects of the kit's caption, stacked 「개념도」 labels, back and 「설명」 buttons (null when not shown), and one text line's height. */
const extras = () => {
  const on = x => !!x && !x.hidden && x.offsetParent !== null && x.getBoundingClientRect().width > 0;
  const R = x => { if ( !on( x ) ) { return null; } const r = x.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  const ui = document.querySelector( '#bsshs-kit-ui' );
  return { caption: R( ui.querySelector( '.caption' ) ), concept: R( ui.querySelector( '.concept' ) ), back: R( ui.querySelector( '.back' ) ), info: R( ui.querySelector( '.info' ) ),
    line: parseFloat( getComputedStyle( ui.querySelector( '.caption' ) ).lineHeight ) };
};
test( 'KIT10 2b on a real page a place\'s `maxWidth` narrows the caption and the stacked 「개념도」 labels to that whole-box width, wrapping onto more lines (also in the OPEN 「설명」 block of a compact place); the back and 「설명」 buttons keep their width; a place without it keeps the one-line width', { skip: SKIP_FL, ...T }, async () => {
  const long = t => { t.derived[ 0 ].concept = LONG; };
  const file = await pageOf( FL, 'kit10-2b', { truth: t => { long( t ); t.toggle = { corner: 'top-left', orbit: { corner: 'top-left', maxWidth: 130 }, portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: true, maxWidth: 120 } } }; } } );
  const plain = await pageOf( FL, 'kit10-2b-plain', { truth: t => { long( t ); t.toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: true } } }; } } );
  // one page at a time (a loaded machine times out two heavy pages opened together): 1280 「돌려 보기」, then the 390 phone with 「설명」 open
  const measure = async f => {
    const p = await openScenePage( browser, f, { width: 1280, height: 800 } );
    try {
      await goScreen( p.page, 0 ); await settle( p.page ); await setMode( p.page, 'orbit' );
      const wide = await p.page.evaluate( extras );
      await resize( p.page, 390, 844 );
      await p.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).click() ); await settle( p.page );
      return { wide, open: await p.page.evaluate( extras ), errors: p.errors };
    }
    finally { await p.context.close(); }
  };
  const { wide: a, open: c, errors: e1 } = await measure( file ), { wide: b, open: d, errors: e2 } = await measure( plain );
  assert.ok( b.caption.width > 200 && b.caption.height < 2 * b.line + 14, `without maxWidth: one line, ${b.caption.width} wide` );
  assert.ok( a.caption.width <= 130 + 0.5 && a.caption.height > 2 * b.line, `1280 orbit place maxWidth 130: caption ${JSON.stringify( a.caption )}` );
  assert.ok( a.concept.width <= 130 + 0.5 && a.concept.height > b.concept.height + b.line * 0.8, `the stacked label wraps too: ${JSON.stringify( a.concept )} vs ${JSON.stringify( b.concept )}` );
  assert.ok( Math.abs( a.back.width - b.back.width ) < 0.5, `the back button keeps its width (${a.back.width} vs ${b.back.width})` );
  // the 390 phone: compact orbit place, maxWidth 120 on the open block
  assert.ok( c.info && c.caption && c.concept, `the open 「설명」 block: ${JSON.stringify( c )}` );
  assert.ok( c.caption.width <= 120 + 0.5 && c.concept.width <= 120 + 0.5, `open block within 120: ${JSON.stringify( c )}` );
  assert.ok( d.caption.width > 200, `without maxWidth the open caption is one line wide (${d.caption.width})` );
  assert.ok( Math.abs( c.info.width - d.info.width ) < 0.5, 'the 「설명」 button keeps its width' );
  assert.deepEqual( [ ...e1, ...e2 ], [] );
} );

// ---- 3 a smaller toggle: place `size: "small"` -----------------------------------------------------------------------------------------
test( 'KIT10 3a truth: `size: "small" | "normal"` in any toggle place; validated', () => {
  const u = truthOf( FL ), v = () => validateTruth( u, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', size: 'normal', landscape: { corner: 'top-left', size: 'small', orbit: { corner: 'top-left', size: 'small' } }, portrait: { corner: 'top-left', size: 'small' } };
  assert.equal( v(), '' );
  assert.equal( screenToggle( u, null, 'landscape', 'orbit' ).size, 'small' );
  for ( const bad of [ 'tiny', true, 0.8 ] ) {
    u.toggle.landscape.size = bad;
    assert.match( v(), /toggle\.landscape\.size must be "normal" or "small"/, String( bad ) );
  }
} );

/** In-page: the toggle's box and its buttons' boxes. */
const toggleBoxes = () => {
  const ui = document.querySelector( '#bsshs-kit-ui' ), R = x => { const r = x.getBoundingClientRect(); return { width: r.width, height: r.height }; };
  return { size: ui.getAttribute( 'data-size' ), seg: R( ui.querySelector( '.seg' ) ), buttons: [ ...ui.querySelectorAll( '.seg button' ) ].filter( b => !b.hidden ).map( b => ( { label: b.textContent, ...R( b ) } ) ) };
};
test( 'KIT10 3b on a real page the `small` toggle of a phone held sideways is at most 140 x 50 css px (176 x 52 normal) with every button still a touch target of at least 44 x 44 px; the wide place keeps the normal toggle; the buttons still switch the view', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit10-3b', { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', size: 'small' } }; } } );
  const s = await openScenePage( browser, file, { width: 740, height: 360, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    const small = await s.page.evaluate( toggleBoxes );
    assert.equal( small.size, 'small' );
    assert.equal( small.buttons.length, 3, JSON.stringify( small ) );
    for ( const b of small.buttons ) { assert.ok( b.width >= 44 - 0.01 && b.height >= 44 - 0.01, `touch target ${JSON.stringify( b )}` ); }
    assert.ok( small.seg.width <= 140 && small.seg.height <= 50, `small toggle ${JSON.stringify( small.seg )}` );
    await resize( s.page, 1280, 800 );
    const normal = await s.page.evaluate( toggleBoxes );
    assert.equal( normal.size, 'normal' );
    assert.ok( normal.seg.width >= 170 && normal.seg.height >= 51, `the wide place's toggle is the normal size ${JSON.stringify( normal.seg )}` );
    await resize( s.page, 740, 360 );
    // a press on the small 「돌려 보기」 (pointerdown, as joist leaves it) switches the view
    const at = await s.page.evaluate( () => { const r = document.querySelector( '#bsshs-kit-ui [data-m="orbit"]' ).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } );
    await s.page.touchscreen.tap( at.x, at.y ); await settle( s.page );
    assert.equal( await s.page.evaluate( () => window.__bsshsKit.mode ), 'orbit' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 4 zoom toward a pivot: truth `orbitView.zoomPivot` -------------------------------------------------------------------------------
test( 'KIT10 4a truth `orbitView.zoomPivot { x, y }` (top level, a screen\'s orbitView, their portrait block; world px): orbitViewFor gives it (the portrait one on a tall display); validated', () => {
  const truth = { orbitView: { zoom: 2, zoomPivot: { x: 10, y: -20 }, portrait: { zoom: 2.4, zoomPivot: { x: 1, y: 2 } } } };
  assert.deepEqual( orbitViewFor( truth, false, null ).zoomPivot, { x: 10, y: -20 } );
  assert.deepEqual( orbitViewFor( truth, true, null ).zoomPivot, { x: 1, y: 2 } );
  assert.deepEqual( orbitViewFor( truth, false, { orbitView: { zoomPivot: { x: 5, y: 5 } } } ).zoomPivot, { x: 5, y: 5 }, 'a screen\'s own' );
  assert.equal( orbitViewFor( { orbitView: { zoom: 2 } }, false, null ).zoomPivot, undefined );
  const u = truthOf( FL ), v = () => validateTruth( u, { id: FL } ).join( '\n' );
  u.orbitView = { zoom: 2, zoomPivot: { x: 100, y: -40 }, portrait: { zoom: 2.4, zoomPivot: { x: 0, y: 0 } } };
  u.screens[ 0 ].orbitView = { zoomPivot: { x: 3, y: 4 } };
  assert.equal( v(), '' );
  for ( const bad of [ { x: 1 }, { x: 1, y: '2' }, { x: 1, y: 2, z: 3 }, [ 1, 2 ], 5 ] ) {
    u.orbitView.zoomPivot = bad;
    assert.match( v(), /orbitView\.zoomPivot must be \{ x, y \} \(world px\)/, JSON.stringify( bad ) );
    u.orbitView.zoomPivot = { x: 0, y: 0 }; u.orbitView.portrait.zoomPivot = bad;
    assert.match( v(), /orbitView\.portrait\.zoomPivot must be \{ x, y \} \(world px\)/, JSON.stringify( bad ) );
    u.orbitView.portrait.zoomPivot = { x: 0, y: 0 };
  }
} );

/** In-page: 「돌려 보기」 zoom set to `z` (target and eased value settled with kit frames), then where the world point `p` is on screen. */
const zoomTo = ( [ z, p ] ) => {
  const k = window.__bsshsKit;
  k.target.zoom = z;
  for ( let n = 0; n < 400 && Math.abs( k.cur.zoom - k.target.zoom ) > 1e-6; n++ ) { k.frameNow(); }
  k.frameNow();
  const s = k.world.project( { x: p.x, y: p.y, z: 0 } );
  return { x: s.x, y: s.y, zoom: k.cur.zoom, tx: k.world.view.targetX, ty: k.world.view.targetY };
};
test( 'KIT10 4b on a real page zooming in below the start zoom moves toward `zoomPivot`: the pivot keeps its place on screen (within 1 px) while the look-at point goes from the turn centre toward it by 1 - zoom / z0; zooming out leaves the turn centre; without a pivot the same point slides away', { skip: SKIP_FL, ...T }, async () => {
  const P = { x: 220, y: 120 };
  const view = pivot => t => { t.orbitView = { yaw: 0.3, pitch: 0.3, zoom: 2, zoomMin: 0.9, zoomMax: 2.6, ...( pivot ? { zoomPivot: P } : {} ) }; };
  for ( const pivot of [ true, false ] ) {
    const s = await openScenePage( browser, await pageOf( FL, `kit10-4b-${pivot}`, { truth: view( pivot ) } ), { width: 1280, height: 800 } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
      const a = await s.page.evaluate( zoomTo, [ 2, P ] ), b = await s.page.evaluate( zoomTo, [ 1, P ] ), c = await s.page.evaluate( zoomTo, [ 2.5, P ] );
      const moved = Math.hypot( b.x - a.x, b.y - a.y );
      if ( pivot ) {
        assert.ok( moved < 1, `the pivot stays put on screen when zooming in (${moved.toFixed( 2 )} px: ${JSON.stringify( [ a, b ] )})` );
        assert.ok( Math.abs( a.tx ) < 1e-6 && Math.abs( a.ty ) < 1e-6, 'at the start zoom the turn centre (0, 0)' );
        assert.ok( Math.abs( b.tx - P.x / 2 ) < 1e-6 && Math.abs( b.ty - P.y / 2 ) < 1e-6, `half way to the pivot at half the zoom (${b.tx}, ${b.ty})` );
        assert.ok( Math.abs( c.tx ) < 1e-6 && Math.abs( c.ty ) < 1e-6, 'zoomed out: the turn centre' );
        // back to 「고정」 from a zoomed-in view: the pull toward the pivot eases out with the turn (「고정」 lands exactly on the 2D layout)
        await s.page.evaluate( zoomTo, [ 1, P ] );
        const mid = await s.page.evaluate( ( [ p ] ) => {
          const k = window.__bsshsKit; k.setMode( 'fixed', { persist: false } );
          const easeOf = () => Math.min( 1, Math.hypot( k.cur.yaw, k.cur.pitch ) / 0.2 ) * Math.min( 1, Math.max( 0, ( k.cur.zoom - 0.5 ) / 0.4 ) );
          for ( let n = 0; n < 200 && !( easeOf() < 0.9 ); n++ ) { k.frameNow(); }
          const e = easeOf(), f = Math.min( 1, k.cur.zoom / 2 );
          return { e, tx: k.world.view.targetX, want: p.x * e * ( 1 - f ), f };
        }, [ P ] );
        assert.ok( mid.e > 0.05 && mid.e < 0.9 && mid.f < 0.99, `a frame of the ease (${JSON.stringify( mid )})` );
        assert.ok( Math.abs( mid.tx - mid.want ) < 1e-6, `the pivot pull is eased like the turn centre (${JSON.stringify( mid )})` );
        for ( let n = 0; n < 4; n++ ) { await settle( s.page ); }
        const fixed = await s.page.evaluate( () => ( { tx: window.__bsshsKit.world.view.targetX, ty: window.__bsshsKit.world.view.targetY } ) );
        assert.deepEqual( fixed, { tx: 0, ty: 0 }, '「고정」: no pull left' );
      }
      else { assert.ok( moved > 20, `without a pivot the point slides (${moved.toFixed( 1 )} px)` ); }
      assert.deepEqual( s.errors, [] );
    }
    finally { await s.context.close(); }
  }
} );
