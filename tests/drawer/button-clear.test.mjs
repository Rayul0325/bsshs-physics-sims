// The closed 수업 서랍 open button covers no PhET control or text (tools/check-drawer-button.mjs, tools/lib/drawer-button.mjs).
// QA round 17/18 found it over bending-light's index-of-refraction slider panel (568x320), generator's pickup-coil indicator choice
// and loop-area slider (568x320, 667x375), faradays-electromagnetic-lab's panels, and models-of-the-hydrogen-atom's 「정규 속도」 radio
// button (1024x768). Pure parts (overlap, args, sizes) always run; the browser parts need the themed builds ($BSSHS_BUILD_DIR or build/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { overlaps, coverHits, BUTTON_SIZES, isPhoneSize } from '../../tools/lib/drawer-button.mjs';
import { parseButtonArgs, checkPage } from '../../tools/check-drawer-button.mjs';
import { GL_ARGS } from '../../tools/lib/scene-page.mjs';
import { themedBuild, injectTo, OUT } from './helpers.mjs';

const R = ( left, top, right, bottom ) => ( { left, top, right, bottom } );

test( 'CB1 overlap needs at least minPx both ways (touching or subpixel contact is not covering)', () => {
  assert.equal( overlaps( R( 0, 0, 10, 10 ), R( 10, 0, 20, 10 ) ), false );
  assert.equal( overlaps( R( 0, 0, 10, 10 ), R( 8.5, 0, 20, 10 ) ), false );
  assert.equal( overlaps( R( 0, 0, 10, 10 ), R( 8, 0, 20, 10 ) ), true );
  assert.equal( overlaps( R( 0, 0, 10, 10 ), R( 8, 9, 20, 20 ), 2 ), false );
  const t = [ { kind: 'control', label: 'a', r: R( 5, 5, 30, 30 ) }, { kind: 'text', label: 'b', r: R( 100, 100, 120, 120 ) } ];
  assert.deepEqual( coverHits( R( 0, 0, 10, 10 ), t ).map( x => x.label ), [ 'a' ] );
  assert.deepEqual( coverHits( null, t ), [] );
} );

test( 'CB2 sizes: the four short phones held sideways, the upright phone (phone pages) and 1024x768 (a desktop page); --sizes parses WxH', () => {
  assert.deepEqual( BUTTON_SIZES.map( s => s.join( 'x' ) ), [ '568x320', '667x375', '740x360', '844x390', '390x844', '1024x768' ] );
  assert.deepEqual( BUTTON_SIZES.map( isPhoneSize ), [ true, true, true, true, true, false ] );
  const o = parseButtonArgs( [ 'a.html', 'b.html', '--sizes', '568x320,1024x768', '--min-px=3', '--dump', 'x.json' ] );
  assert.deepEqual( o.files, [ 'a.html', 'b.html' ] );
  assert.deepEqual( o.sizes, [ [ 568, 320 ], [ 1024, 768 ] ] );
  assert.equal( o.minPx, 3 ); assert.equal( o.dump, 'x.json' );
  assert.throws( () => parseButtonArgs( [ 'a.html', '--sizes', '568' ] ), /WxH/ );
  assert.throws( () => parseButtonArgs( [] ), /usage/ );
  assert.throws( () => parseButtonArgs( [ 'a.html', '--nope' ] ), /unknown option/ );
} );

// [ id, sizes ] where QA saw the old tab on a control
const CASES = [ [ 'generator', [ [ 568, 320 ], [ 667, 375 ] ] ], [ 'models-of-the-hydrogen-atom', [ [ 1024, 768 ] ] ], [ 'bending-light', [ [ 568, 320 ] ] ] ];
/** The runtime with its placement switched off: the button stays at its CSS place (the mutation the check must catch). */
const NO_PLACE = [ 'for ( const t of tiers ) { at = ask( t ); if ( at ) { break; } }', '' ];

for ( const [ id, sizes ] of CASES ) {
  const src = themedBuild( id );
  test( `CB3 ${id}: the closed button covers no control or text at ${sizes.map( s => s.join( 'x' ) ).join( ', ' )}; with the placement switched off it does (mutation)`,
    { skip: src ? false : `themed ${id} build missing`, timeout: 300000 }, async () => {
      const good = injectTo( src, `${id}-button.html`, { id } );
      const html = readFileSync( good, 'utf8' );
      assert.ok( html.includes( NO_PLACE[ 0 ] ), 'the placement line the mutation replaces is in the injected runtime' );
      const bad = path.join( OUT, `${id}-button-noplace.html` );
      writeFileSync( bad, html.replace( NO_PLACE[ 0 ], NO_PLACE[ 1 ] ) );
      const { chromium } = await import( 'playwright' );
      const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
      try {
        const o = { sizes, minPx: 2, settle: 700, timeout: 90000 };
        const ok = await checkPage( browser, good, o );
        assert.equal( ok.error, undefined );
        assert.deepEqual( ok.hits, [], 'the placed button covers nothing' );
        assert.deepEqual( ok.noButton, [] );
        assert.equal( ok.ok, true );
        assert.ok( ok.passes >= sizes.length );
        const no = await checkPage( browser, bad, o );
        assert.equal( no.ok, false );
        assert.ok( no.hits.some( h => /covers PhET (control|text)/.test( h ) ), `the CSS place covers a control: ${JSON.stringify( no.hits )}` );
      }
      finally { await browser.close(); }
    } );
}

/** In-page: the closed button's rect and the boxes of generator's shown side panels (nodes whose tandem name ends in "Panel"). */
function buttonAndPanels() {
  const q = window.bsshsDrawer.buttonRect(), panels = [];
  const walk = n => {
    if ( !n.visible ) { return; }
    const name = n.tandem && n.tandem.name;
    if ( typeof name === 'string' && /Panel$/.test( name ) ) { const b = n.globalBounds; panels.push( { name, r: { left: b.minX, top: b.minY, right: b.maxX, bottom: b.maxY } } ); }
    for ( const c of n.children ) { walk( c ); }
  };
  walk( window.phet.joist.sim.display.rootNode );
  return { button: { left: q.x, top: q.y, right: q.x + q.width, bottom: q.y + q.height }, panels };
}

const GEN = themedBuild( 'generator' );
test( 'CB4 generator: where the window leaves room the button keeps clear of the side panels too, not only of their controls (mutation: without the panel pass it sits in a panel corner)',
  { skip: GEN ? false : 'themed generator build missing', timeout: 300000 }, async () => {
    const good = injectTo( GEN, 'generator-button-panels.html', { id: 'generator' } );
    const html = readFileSync( good, 'utf8' );
    // the tier that keeps clear of the panels (never.concat( …, ob.soft )), removed
    const PANELS = [ [ 'const tiers = [ never.concat( kitAll, ob.soft ), never.concat( kitAll ), never ];', 'const tiers = [ never.concat( kitAll ), never ];' ] ];
    for ( const [ a ] of PANELS ) { assert.ok( html.includes( a ), a ); }
    const bad = path.join( OUT, 'generator-button-nopanels.html' );
    writeFileSync( bad, PANELS.reduce( ( t, [ a, b ] ) => t.replace( a, b ), html ) );
    const { openSim } = await import( '../../tools/lib/page-control.mjs' );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true } );
    try {
      for ( const [ file, clear ] of [ [ good, true ], [ bad, false ] ] ) {
        const seen = [];
        for ( const [ w, h ] of [ [ 667, 375 ], [ 1024, 768 ] ] ) {
          const s = await openSim( browser, file, { width: w, height: h, mobile: w < 700, deterministic: false, settle: 1200 } );
          try {
            const m = await s.page.evaluate( buttonAndPanels );
            assert.ok( m.panels.length >= 2, `generator shows its side panels: ${JSON.stringify( m.panels.map( p => p.name ) )}` );
            seen.push( ...m.panels.filter( p => overlaps( m.button, p.r ) ).map( p => `${w}x${h} ${p.name}` ) );
          }
          finally { await s.context.close(); }
        }
        if ( clear ) { assert.deepEqual( seen, [], 'the placed button is on no panel' ); }
        else { assert.ok( seen.length > 0, 'without the panel pass the button lies on a panel (the test can fail)' ); }
      }
    }
    finally { await browser.close(); }
  } );

// ---- round 18b: the 3D kit's boxes that unfold (「설명」, 「보기」) ---------------------------------------------------------------------
const FEL = themedBuild( 'faradays-electromagnetic-lab' );
/** The drawer's periodic refresh, slowed to a minute (CB10): what re-places the button is then the kit watch alone. */
const REFRESH = [ 'watchKit(); if ( !isOpen && !pressing && !document.hidden ) { placeOpenButton(); } }, LAYOUT.liveRefreshMs );', 'watchKit(); if ( !isOpen && !pressing && !document.hidden ) { placeOpenButton(); } }, 60000 );' ];
const WATCH = [ 'kitWatch.observe( kitUi,', 'kitWatch.disconnect( kitUi,' ];
/** Round 19: the kit's boxes of every state (kit3d boxesEveryState) unused: the button learns them only as they open. */
const EVERY = [ 'if ( !kit || typeof kit.boxesEveryState !== \'function\' ) { return null; }', 'return null;' ];
test( 'CB5 faradays-electromagnetic-lab with its 3D scene at 740x360 and 568x320: the button covers nothing and stays put through every kit state (it keeps off the boxes of every state from the start); learning the boxes only as they open (mutation) hops on screen 4 when 「설명」 unfolds',
  { skip: FEL ? false : 'themed faradays-electromagnetic-lab build missing', timeout: 900000 }, async () => {
    const { injectScene } = await import( '../../kit3d/inject.mjs' );
    const { injectDrawer } = await import( '../../drawer/inject.mjs' );
    const html = injectDrawer( await injectScene( readFileSync( FEL, 'utf8' ), { id: 'faradays-electromagnetic-lab' } ), { id: 'faradays-electromagnetic-lab' } );
    assert.ok( html.includes( EVERY[ 0 ] ) );
    mkdirSync( OUT, { recursive: true } );
    const good = path.join( OUT, 'fel-3d-button-every.html' ), bad = path.join( OUT, 'fel-3d-button-noevery.html' );
    writeFileSync( good, html );
    writeFileSync( bad, html.replace( EVERY[ 0 ], EVERY[ 1 ] ) );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
    try {
      const o = { sizes: [ [ 740, 360 ], [ 568, 320 ] ], minPx: 2, settle: 700, timeout: 120000 };
      const ok = await checkPage( browser, good, o );
      assert.equal( ok.error, undefined );
      assert.ok( ok.records.some( r => r.screen === 4 && r.state === 'info' ), 'screen 4 was measured with 「설명」 open' );
      assert.deepEqual( [ ok.hits, ok.hops ], [ [], [] ] );
      const no = await checkPage( browser, bad, o );
      assert.ok( no.hops.some( h => /^screen 4 /.test( h ) && /\/info@/.test( h ) ), JSON.stringify( no.hops ) );
    }
    finally { await browser.close(); }
  } );

/** In-page, before any page script: a stand-in for the 3D kit's box holder with one folded box (what the drawer watches). */
function fakeKit() {
  document.addEventListener( 'DOMContentLoaded', () => {
    const ui = document.createElement( 'div' ); ui.setAttribute( 'data-bsshs-kit', 'ui' );
    const c = document.createElement( 'div' ); c.className = 'concept'; c.hidden = true; c.id = 'fake-concept';
    c.style.cssText = 'position:fixed;left:0;top:0;width:10px;height:10px';
    ui.appendChild( c ); document.body.appendChild( ui );
  } );
}
const GENW = themedBuild( 'generator' );
test( 'CB10 a kit box that unfolds over the button moves it within frames, before the next refresh (the kit watch); without the watch (mutation) it stays under the box',
  { skip: GENW ? false : 'themed generator build missing', timeout: 240000 }, async () => {
    const base = readFileSync( injectTo( GENW, 'generator-button-watch.html', { id: 'generator' } ), 'utf8' );
    for ( const [ a ] of [ REFRESH, WATCH ] ) { assert.ok( base.includes( a ), a ); }
    const slow = base.replace( REFRESH[ 0 ], REFRESH[ 1 ] );
    const good = path.join( OUT, 'generator-button-watch-slow.html' ), bad = path.join( OUT, 'generator-button-nowatch-slow.html' );
    writeFileSync( good, slow );
    writeFileSync( bad, slow.replace( WATCH[ 0 ], WATCH[ 1 ] ) );
    const { openSim } = await import( '../../tools/lib/page-control.mjs' );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true } );
    try {
      const run = async file => {
        const s = await openSim( browser, file, { width: 1280, height: 800, deterministic: false, settle: 800, prepare: page => page.addInitScript( fakeKit ) } );
        try {
          await s.page.evaluate( () => window.bsshsDrawer.placeButton() );
          await s.page.evaluate( () => {
            const b = window.bsshsDrawer.buttonRect(), c = document.getElementById( 'fake-concept' );
            Object.assign( c.style, { left: `${b.x - 10}px`, top: `${b.y}px`, width: `${b.width + 10}px`, height: `${b.height}px` } );
            c.hidden = false;
          } );
          await s.page.waitForTimeout( 300 );
          return s.page.evaluate( () => {
            const q = window.bsshsDrawer.buttonRect(), k = document.getElementById( 'fake-concept' ).getBoundingClientRect();
            return Math.min( q.x + q.width, k.right ) - Math.max( q.x, k.left ) > 0 && Math.min( q.y + q.height, k.bottom ) - Math.max( q.y, k.top ) > 0;
          } );
        }
        finally { await s.context.close(); }
      };
      assert.equal( await run( good ), false, 'the unfolded box moved the button off itself' );
      assert.equal( await run( bad ), true, 'without the watch the button stays under it until the next refresh (the test can fail)' );
    }
    finally { await browser.close(); }
  } );

test( 'CB6 a kit box held inside a zero-size holder (its own fixed place, as the opened 「개념도」 labels) is avoided too, not only the holder\'s own box',
  { skip: GEN ? false : 'themed generator build missing', timeout: 240000 }, async () => {
    const file = injectTo( GEN, 'generator-button-kitbox.html', { id: 'generator' } );
    const { openSim } = await import( '../../tools/lib/page-control.mjs' );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true } );
    try {
      const s = await openSim( browser, file, { width: 1280, height: 800, deterministic: false, settle: 800 } );
      try {
        const r = await s.page.evaluate( () => {
          const before = window.bsshsDrawer.placeButton();
          const b = window.bsshsDrawer.buttonRect();
          // a fake kit holder: zero size, one fixed-place concept label right on the button's place
          const ui = document.createElement( 'div' ); ui.setAttribute( 'data-bsshs-kit', 'ui' ); ui.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0';
          const holder = document.createElement( 'div' ); holder.style.cssText = 'position:absolute;width:0;height:0;overflow:visible';
          const c = document.createElement( 'div' ); c.className = 'concept'; c.style.cssText = `position:fixed;left:${b.x - 20}px;top:${b.y}px;width:${b.width + 20}px;height:${b.height}px`;
          holder.appendChild( c ); ui.appendChild( holder ); document.body.appendChild( ui );
          const after = window.bsshsDrawer.placeButton(), q = window.bsshsDrawer.buttonRect(), k = c.getBoundingClientRect();
          const over = Math.min( q.x + q.width, k.right ) - Math.max( q.x, k.left ) > 0 && Math.min( q.y + q.height, k.bottom ) - Math.max( q.y, k.top ) > 0;
          return { before, after, over };
        } );
        assert.ok( r.before, 'the button had a place' );
        assert.equal( r.over, false, `the button moved off the label: ${JSON.stringify( r )}` );
      }
      finally { await s.context.close(); }
    }
    finally { await browser.close(); }
  } );

// ---- round 19: the button stays put (one place per screen and window size) -------------------------------------------------------------
test( 'CB7 hopOf: a move over HOP_PX between the states of one screen and size is a hop when one place is free in every state, else a note; small shifts are not hops', async () => {
  const { hopOf } = await import( '../../tools/check-drawer-button.mjs' );
  const { HOP_PX } = await import( '../../tools/lib/drawer-button.mjs' );
  assert.equal( HOP_PX, 8 );
  const rec = ( x, y, targets = [], state = 'closed' ) => ( { screen: 0, view: 'fixed', state, button: { left: x, top: y, right: x + 44, bottom: y + 44 }, targets: targets.map( r => ( { kind: 'control', label: 'c', r } ) ) } );
  assert.deepEqual( hopOf( [ rec( 980, 396 ), rec( 980, 396 ) ], 1024, 768 ), { hop: null, note: null } );
  assert.deepEqual( hopOf( [ rec( 980, 396 ), rec( 980, 393 ) ], 1024, 768 ), { hop: null, note: null }, 'a 3 px step is not a hop' );
  const thumb = R( 970, 314, 1014, 396 ), moved = R( 970, 380, 1014, 460 );
  const h = hopOf( [ rec( 980, 396, [ thumb ] ), rec( 980, 333, [ moved ], 'drag 1' ) ], 1024, 768 );
  assert.match( h.hop, /screen 0 1024x768: the button moves 63 px .* although \d+,\d+ is free in every state/ );
  const full = R( 0, 0, 1024, 768 );
  const n = hopOf( [ rec( 980, 396 ), rec( 980, 333, [ full ] ) ], 1024, 768 );
  assert.equal( n.hop, null ); assert.match( n.note, /no place is free in every state/ );
} );

const BB = themedBuild( 'blackbody-spectrum' );
const TRAVEL = 'if ( has && parent && drags( n ) ) { add( travel, boxOf( parent, parentMatrix ), clip, true ); }';
test( 'CB8 blackbody-spectrum at 1024x768 with its 3D scene: the tab is off the temperature thumb\'s whole travel and stays put while the thumb is dragged both ways and across every kit state; avoiding only the thumb\'s box (mutation) hops',
  { skip: BB ? false : 'themed blackbody-spectrum build missing', timeout: 600000 }, async () => {
    const { injectScene } = await import( '../../kit3d/inject.mjs' );
    const { injectDrawer } = await import( '../../drawer/inject.mjs' );
    const html = injectDrawer( await injectScene( readFileSync( BB, 'utf8' ), { id: 'blackbody-spectrum' } ), { id: 'blackbody-spectrum' } );
    assert.ok( html.includes( TRAVEL ) );
    mkdirSync( OUT, { recursive: true } );
    const good = path.join( OUT, 'bb-3d-button-travel.html' ), bad = path.join( OUT, 'bb-3d-button-notravel.html' );
    writeFileSync( good, html );
    writeFileSync( bad, html.replace( TRAVEL, '' ) );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
    try {
      const o = { sizes: [ [ 1024, 768 ] ], minPx: 2, settle: 700, timeout: 120000 };
      const ok = await checkPage( browser, good, o );
      assert.equal( ok.error, undefined );
      assert.ok( ok.drags >= 2, 'the thumb was dragged' );
      assert.deepEqual( [ ok.hits, ok.hops ], [ [], [] ] );
      const no = await checkPage( browser, bad, o );
      assert.ok( no.hops.length + no.hits.length > 0, `without the travel the tab hops or lies on the thumb: ${JSON.stringify( no )}` );
    }
    finally { await browser.close(); }
  } );

const HYST = 'let at = keep && ( mem.kitAware || !every ) ? mem.at : null;';
test( 'CB9 the button keeps its place while it stays free: a sim text that comes and goes over the CSS place moves it once, not back (mutation: choosing again each time moves it back)',
  { skip: GEN ? false : 'themed generator build missing', timeout: 240000 }, async () => {
    const good = injectTo( GEN, 'generator-button-keep.html', { id: 'generator' } );
    const html = readFileSync( good, 'utf8' );
    assert.ok( html.includes( HYST ) );
    const bad = path.join( OUT, 'generator-button-nokeep.html' );
    writeFileSync( bad, html.replace( HYST, 'let at = null;' ) );
    const { openSim } = await import( '../../tools/lib/page-control.mjs' );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true } );
    try {
      const run = async file => {
        const s = await openSim( browser, file, { width: 1280, height: 800, deterministic: false, settle: 800 } );
        try {
          return await s.page.evaluate( () => {
            const d = window.bsshsDrawer, first = d.placeButton(), b = d.buttonRect();
            const root = phet.joist.sim.display.rootNode, T = phet.scenery.Text;
            const t = new T( '임시 글자', { fill: 'black', fontSize: 30 } );
            t.left = b.x - 5; t.top = b.y + 5;
            root.addChild( t );
            const moved = d.placeButton();
            root.removeChild( t );
            const after = d.placeButton();
            return { first, moved, after };
          } );
        }
        finally { await s.context.close(); }
      };
      const g = await run( good );
      assert.ok( g.first && g.moved && g.after, JSON.stringify( g ) );
      assert.notDeepEqual( [ g.moved.x, g.moved.y ], [ g.first.x, g.first.y ], 'the text over the place moves the button' );
      assert.deepEqual( [ g.after.x, g.after.y ], [ g.moved.x, g.moved.y ], 'it stays where it went when the text goes' );
      const n = await run( bad );
      assert.deepEqual( [ n.after.x, n.after.y ], [ n.first.x, n.first.y ], 'without keeping, it goes back (the test can fail)' );
    }
    finally { await browser.close(); }
  } );

// (the kit bundle is minified in the page, so its mutation is run on the source: kit3d/runtime/ui.mjs everyState without its `finally`
// restore fails this test; recorded in docs/drawer.md)
test( 'CB11 kit3d boxesEveryState (what the button keeps off): it holds the boxes 「설명」 unfolds, and leaves the kit exactly as it was (boxes, opened state, mode)',
  { skip: FEL ? false : 'themed faradays-electromagnetic-lab build missing', timeout: 600000 }, async () => {
    const { injectScene } = await import( '../../kit3d/inject.mjs' );
    const { uiBoxes, uiInfoOpen } = await import( '../../tools/check-scene-ops.mjs' );
    const { selectScreen, frames } = await import( '../../tools/lib/page-control.mjs' );
    const { openScenePage } = await import( '../../tools/lib/scene-page.mjs' );
    const html = await injectScene( readFileSync( FEL, 'utf8' ), { id: 'faradays-electromagnetic-lab' } );
    mkdirSync( OUT, { recursive: true } );
    const good = path.join( OUT, 'fel-3d-every.html' );
    writeFileSync( good, html );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
    try {
      const run = async file => {
        const s = await openScenePage( browser, file, { width: 740, height: 360, mobile: true } );
        try {
          await s.page.evaluate( selectScreen, 4 ); await s.page.waitForTimeout( 800 ); await frames( s.page );
          const state = () => s.page.evaluate( () => ( { mode: window.__bsshsKit.mode, info: ( document.querySelector( '#bsshs-kit-ui .info' ) || {} ).getAttribute?.( 'aria-expanded' ) ?? null } ) );
          const before = { boxes: await s.page.evaluate( uiBoxes ), ...await state() };
          const every = await s.page.evaluate( () => window.__bsshsKit.boxesEveryState() );
          const after = { boxes: await s.page.evaluate( uiBoxes ), ...await state() };
          // the boxes 「설명」 unfolds, opened for real
          let unfolded = [];
          if ( await s.page.evaluate( uiInfoOpen, true ) ) {
            await s.page.waitForTimeout( 200 ); await frames( s.page );
            unfolded = Object.values( await s.page.evaluate( uiBoxes ) );
            await s.page.evaluate( uiInfoOpen, false );
          }
          return { before, after, every, unfolded };
        }
        finally { await s.context.close(); }
      };
      const g = await run( good );
      assert.ok( g.every.length > 0 );
      assert.deepEqual( g.after, g.before, 'the kit is as it was' );
      assert.ok( g.unfolded.length > 0, 'screen 4 has a 「설명」 block at 740x360' );
      const near = ( a, q ) => Math.abs( a[ 0 ] - q.left ) <= 1 && Math.abs( a[ 1 ] - q.top ) <= 1 && Math.abs( a[ 2 ] - q.right ) <= 1 && Math.abs( a[ 3 ] - q.bottom ) <= 1;
      for ( const a of g.unfolded ) { assert.ok( g.every.some( q => near( a, q ) ), `unfolded box ${a} is among ${JSON.stringify( g.every )}` ); }
    }
    finally { await browser.close(); }
  } );
