// The kit fixes of round 9 (kit3d/AGENTS.md, docs/verify.md): one test per fix, named "KIT9 n". Each test is the one that must fail when
// exactly that fix is broken (mutation check). Pure parts run on plain data; the rest on the real faradays-law build with the fixture
// scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { injectDrawer } from '../../drawer/inject.mjs';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { validateTruth, screenToggle, screenConcepts, displayForm, isLandscapePhone, LANDSCAPE_MAX_HEIGHT } from '../../kit3d/truth.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { parseOpsArgs, phoneSizes, PHONE_HEIGHTS, LANDSCAPE_PHONES, PHONE_SETS, checkSceneOps } from '../../tools/check-scene-ops.mjs';
import { viewportFor } from '../../tools/compare-layout.mjs';
import { themedBuild } from '../drawer/helpers.mjs';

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
const settle = async page => { await frames( page ); await page.waitForTimeout( 300 ); await frames( page ); };
const setMode = async ( page, m ) => { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), m ); await settle( page ); };
const truthOf = id => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, id, 'truth.json' ), 'utf8' ) );
const pageOf = ( id, name, v ) => scenePage( name, id, v ? makeScenes( name, id, v ) : FIXTURE_SCENES );
/** The scene page with the 수업 서랍 injected (its open button sits at the right edge, half way down the window). */
const withDrawer = async ( name, v ) => {
  const scene = await pageOf( FL, name, v ), file = scene.replace( /\.html$/, '-drawer.html' );
  writeFileSync( file, injectDrawer( readFileSync( scene, 'utf8' ), { id: FL } ) );
  return file;
};
const labels = sizes => sizes.map( z => z.label );

// ---- 1 V15 no-cover on a phone held SIDEWAYS (844x390, 740x360) ---------------------------------------------------------------------------
test( 'KIT9 1a the no-cover phone sizes: upright 390x844 / 390x740 then sideways 844x390 / 740x360 by default; `--phones portrait|landscape` picks one set (validated); the row\'s `phones` and `landscape` replace each set (validated: sideways, phone-sized); a sideways page is a touch phone (DPR 3), not a short desktop window', () => {
  assert.deepEqual( [ ...PHONE_HEIGHTS ], [ 844, 740 ] );
  assert.deepEqual( LANDSCAPE_PHONES.map( q => [ ...q ] ), [ [ 844, 390 ], [ 740, 360 ], [ 667, 375 ], [ 568, 320 ] ] ); // + the two smaller phones (round 11)
  assert.deepEqual( [ ...PHONE_SETS ], [ 'all', 'portrait', 'landscape' ] );
  // round 11: 375x667 upright, 667x375 and 568x320 sideways
  assert.deepEqual( labels( phoneSizes() ), [ '390x844', '390x740', '375x667', '844x390', '740x360', '667x375', '568x320' ] );
  assert.deepEqual( labels( phoneSizes( {}, 'all' ) ), [ '390x844', '390x740', '375x667', '844x390', '740x360', '667x375', '568x320' ] );
  assert.deepEqual( labels( phoneSizes( {}, 'portrait' ) ), [ '390x844', '390x740', '375x667' ] );
  assert.deepEqual( phoneSizes( {}, 'landscape' ), [ { label: '844x390', width: 844, height: 390 }, { label: '740x360', width: 740, height: 360 }, { label: '667x375', width: 667, height: 375 }, { label: '568x320', width: 568, height: 320 } ] );
  assert.deepEqual( labels( phoneSizes( { phones: [ 900 ], landscape: [ [ 800, 360 ] ] } ) ), [ '390x900', '800x360' ], 'the row\'s lists replace the defaults' );
  assert.deepEqual( labels( phoneSizes( { phones: [ 900 ] }, 'landscape' ) ), [ '844x390', '740x360', '667x375', '568x320' ], '`phones` does not touch the sideways set' );

  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html' ] ).phones, 'all' );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--phones', 'landscape' ] ).phones, 'landscape' );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--phones=portrait' ] ).phones, 'portrait' );
  assert.throws( () => parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--phones', 'sideways' ] ), /--phones expects one of all, portrait, landscape/ );

  const u = truthOf( FL ), row = u.operations.find( o => o.op === 'no-cover' );
  for ( const good of [ [ [ 844, 390 ] ], [ [ 740, 360 ], [ 568, 320 ] ] ] ) {
    row.landscape = good;
    assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '', JSON.stringify( good ) );
  }
  for ( const bad of [ [], [ [ 390, 844 ] ], [ [ 400, 380 ] ], [ [ 844, 250 ] ], [ [ 1280, 800 ] ], [ 844 ], [ [ 844 ] ], [ [ 844, '390' ] ], '844x390' ] ) {
    row.landscape = bad;
    assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /no-cover: landscape must be a list of \[ width, height \] sizes of a phone held sideways/, JSON.stringify( bad ) );
  }

  // the phone page: touch and DPR 3 at a sideways width too (the 600 px rule alone would give a DPR 1 desktop window at 844)
  assert.deepEqual( viewportFor( 844, 390, true ), { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } );
  assert.deepEqual( viewportFor( 844, 390 ), { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 }, 'other tools keep the width rule' );
  assert.deepEqual( viewportFor( 390, null ), { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } );
} );

/** A top-right toggle 150 px down: clear of the drawer button (half way down) on a 1280x800 window, on it when the window is 390 or 360 tall. */
const midRight = t => {
  t.screens[ 0 ].toggle = { corner: 'top-right', dx: 0, dy: 150, portrait: { corner: 'top-left' } };
};
/**
 * The scene page with a 수업 서랍 whose open button CANNOT move (its placement switched off, drawer/runtime.js placeOpenButton): the
 * button stays at its CSS place, as on a page with nothing free for it. Since drawer round 18 the real button steps off the kit's boxes
 * by itself, so V15's toggle-vs-drawer-button rule is exercised on this pinned button.
 */
const PLACE_LINE = 'for ( const t of tiers ) { at = ask( t ); if ( at ) { break; } }';
const withPinnedDrawer = async ( name, v ) => {
  const file = await withDrawer( name, v ), html = readFileSync( file, 'utf8' );
  assert.ok( html.includes( PLACE_LINE ), 'the drawer runtime still has the placement line the pin replaces' );
  const pinned = file.replace( /\.html$/, '-pinned.html' );
  writeFileSync( pinned, html.replace( PLACE_LINE, '' ) );
  return { file, pinned };
};

test( 'KIT9 1b V15 no-cover with `--phones landscape` measures a phone held sideways: a toggle that only a 390 / 360 px tall window brings onto a 수업 서랍 button that cannot move fails at 844x390 and 740x360 (「고정」 and 「돌려 보기」), not at 1280x800; the page is a touch phone at DPR 3. The real drawer button steps off the toggle (drawer round 18): no drawer line, the same kit-vs-PhET lines', { skip: SKIP_FL, ...T }, async () => {
  const { file, pinned } = await withPinnedDrawer( 'kit9-1b', { truth: midRight } );
  const r = await checkSceneOps( { target: pinned, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape' } );
  const op = r.operations.find( o => o.op === 'no-cover' );
  assert.equal( op.ok, false );
  for ( const size of [ '844x390', '740x360' ] ) {
    for ( const mode of [ 'fixed', 'orbit' ] ) {
      // (in 「돌려 보기」 at 740x360 the stack no longer fits below the toggle and flips: the caption or a label is the box on the button)
      assert.match( op.detail, new RegExp( `screen 0 ${mode} ${size} @start: ${mode === 'fixed' ? 'seg' : '(seg|back|caption|concept)'} \\[[^\\]]*\\] covers the drawer's open button "수업 서랍"` ), `${mode} ${size}: ${op.detail}` );
    }
  }
  assert.doesNotMatch( op.detail, /1280x800 @start: [^;]*drawer/, 'at 1280x800 the toggle is clear of the drawer button' );
  assert.doesNotMatch( op.detail, /390x(844|740)/, 'the upright sizes are not run with --phones landscape' );
  assert.deepEqual( op.phone, { sizes: [ '844x390', '740x360', '667x375', '568x320' ], dpr: 3, touch: true } );
  // the real drawer: its button keeps clear of the kit's boxes at every size, and the rest of the report is the same
  const real = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( real.detail, /drawer's open button/, real.detail );
  // the midRight toggle's caption and labels over the sim's own controls at the small sideways sizes are the fixture's, not the drawer's
  const others = d => d.split( '; ' ).filter( x => /@start: /.test( x ) && !/drawer's open button/.test( x ) ).map( x => x.replace( /^.*?(screen \d+ \w+ \d+x\d+ @start: \w+) .*?covers (PhET \w+ "[^"]*").*$/, '$1 $2' ) ).sort();
  assert.deepEqual( others( real.detail ), others( op.detail ), 'without the drawer lines both reports name the same kit boxes over the same PhET controls and texts' );
} );

test( 'KIT9 1c V15 no-cover runs the sideways sizes by default, after the upright ones (the row\'s `phones` still sets the upright heights) on one touch phone page', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit9-1c', { truth: t => { Object.assign( t.operations.find( o => o.op === 'no-cover' ), { phones: [ 844 ] } ); } } );
  const r = await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const op = r.operations.find( o => o.op === 'no-cover' );
  assert.deepEqual( op.phone, { sizes: [ '390x844', '844x390', '740x360', '667x375', '568x320' ], dpr: 3, touch: true }, op.detail );
  if ( op.ok ) { assert.match( op.detail, /inside the display at 1280 and 390x844 \/ 844x390 \/ 740x360 \/ 667x375 \/ 568x320/ ); }
} );

// ---- 2 a place for a phone held sideways: `toggle.landscape` (round 9 priority 3) -------------------------------------------------------
test( 'KIT9 2a truth `toggle.landscape` (top level or a screen\'s toggle): the place on a phone held sideways (not tall, display at most 500 px high), with its own `orbit`, `concepts` and `compact`; the wide place elsewhere; validated (no nesting, known keys only)', () => {
  assert.equal( LANDSCAPE_MAX_HEIGHT, 500 );
  assert.deepEqual( [ [ 844, 390 ], [ 740, 360 ], [ 568, 320 ], [ 1024, 500 ], [ 1024, 501 ], [ 1280, 800 ], [ 390, 844 ], [ 500, 500 ] ].map( ( [ width, height ] ) => displayForm( { width, height } ) ),
    [ 'landscape', 'landscape', 'landscape', 'landscape', 'wide', 'wide', 'portrait', 'landscape' ] );
  assert.equal( isLandscapePhone( { width: 390, height: 460 } ), false, 'a tall display is portrait, not landscape' );
  const truth = { toggle: { corner: 'bottom-right', dy: 150, portrait: { corner: 'top-right' }, landscape: { corner: 'top-left', dx: 4, concepts: { corner: 'bottom-left' }, orbit: { corner: 'top-left', compact: true } } } };
  assert.equal( screenToggle( truth, null, 'landscape' ).corner, 'top-left' );
  assert.equal( screenToggle( truth, null, 'landscape', 'fixed' ).dx, 4 );
  assert.deepEqual( screenToggle( truth, null, 'landscape', 'orbit' ), { corner: 'top-left', compact: true }, 'its own 「돌려 보기」 place' );
  assert.deepEqual( screenConcepts( truth, null, 'landscape', 'fixed' ), { corner: 'bottom-left' } );
  assert.equal( screenToggle( truth, null, 'wide' ).corner, 'bottom-right' );
  assert.equal( screenToggle( truth, null, false ).corner, 'bottom-right', 'old callers: false is the wide place' );
  assert.equal( screenToggle( truth, null, true ).corner, 'top-right', 'old callers: true is the portrait place' );
  assert.equal( screenToggle( truth, null, 'portrait' ).corner, 'top-right' );
  assert.equal( screenToggle( { toggle: { corner: 'bottom-right' } }, null, 'landscape' ).corner, 'bottom-right', 'no landscape place: the wide place stands' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'top-right', landscape: { corner: 'bottom-left' } } }, 'landscape' ).corner, 'bottom-left', 'a screen\'s own landscape place' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'top-right' } }, 'landscape' ).corner, 'top-left', 'a screen toggle without one takes the top-level landscape place (as portrait does)' );

  const u = truthOf( FL ), v = () => validateTruth( u, { id: FL } ).join( '\n' );
  u.toggle = { corner: 'top-left', landscape: { corner: 'bottom-right', dx: 3, extras: 'beside', compact: true, concepts: { corner: 'top-left', maxWidth: 200 }, orbit: { corner: 'top-right', compact: true } } };
  u.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-right', anchor: { node: 'resetAll', place: 'left' } } };
  assert.equal( v(), '' );
  u.toggle.landscape.corner = 'middle';
  assert.match( v(), /toggle\.landscape\.corner must be one of/ );
  u.toggle.landscape = { corner: 'top-left', portrait: { corner: 'top-left' } };
  assert.match( v(), /toggle\.landscape\.portrait cannot nest/ );
  u.toggle = { corner: 'top-left', portrait: { corner: 'top-left', landscape: { corner: 'top-left' } } };
  assert.match( v(), /toggle\.portrait\.landscape cannot nest/ );
  u.toggle = { corner: 'top-left', orbit: { corner: 'top-left', landscape: { corner: 'top-left' } } };
  assert.match( v(), /toggle\.orbit\.landscape cannot nest/ );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-left', zoom: 2 } };
  assert.match( v(), /toggle\.landscape: unknown key "zoom"/ );
  u.toggle = { corner: 'top-left', compact: true };
  assert.match( v(), /toggle\.compact goes in a portrait place or a landscape place/, 'compact is still refused on the wide place' );
} );

/** In-page: the kit toggle and the 「설명」/caption state, with the display rect. */
const placed = () => {
  const ui = document.querySelector( '#bsshs-kit-ui' ), on = x => !!x && !x.hidden && x.offsetParent !== null && x.getBoundingClientRect().width > 0;
  const r = ui.querySelector( '.seg' ).getBoundingClientRect(), d = window.phet.joist.sim.display.domElement.getBoundingClientRect();
  return { corner: ui.getAttribute( 'data-corner' ), seg: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, d: { left: d.left, top: d.top, right: d.right, bottom: d.bottom },
    info: on( ui.querySelector( '.info' ) ), caption: on( ui.querySelector( '.caption' ) ) };
};
const landscapePlace = t => {
  t.screens[ 0 ].toggle = { corner: 'top-right', dx: 0, dy: 150, portrait: { corner: 'top-left' }, landscape: { corner: 'top-left', orbit: { corner: 'top-left', compact: true } } };
};
test( 'KIT9 2b on a real page the toggle takes its `landscape` place on a phone held sideways (844x390, 740x360) and leaves it when the phone turns upright or the window is a desktop one; a compact landscape 「돌려 보기」 place folds the caption behind 「설명」', { skip: SKIP_FL, ...T }, async () => {
  const s = await openScenePage( browser, await pageOf( FL, 'kit9-2b', { truth: landscapePlace } ), { width: 844, height: 390, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    const seen = {};
    for ( const [ w, h ] of [ [ 844, 390 ], [ 390, 844 ], [ 740, 360 ], [ 1280, 800 ], [ 844, 390 ] ] ) {
      await s.page.setViewportSize( { width: w, height: h } ); await s.page.waitForTimeout( 400 ); await settle( s.page );
      const p = await s.page.evaluate( placed );
      seen[ `${w}x${h}` ] = p.corner;
      const left = p.seg.left - p.d.left, top = p.seg.top - p.d.top, right = p.d.right - p.seg.right;
      if ( p.corner === 'top-left' ) { assert.ok( left < 20 && top < 20, `${w}x${h}: seg in the display's top-left corner (${left}, ${top})` ); }
      else { assert.ok( right < 20 && top > 140, `${w}x${h}: seg 150 px down the right edge (${right}, ${top})` ); }
    }
    assert.deepEqual( seen, { '844x390': 'top-left', '390x844': 'top-left', '740x360': 'top-left', '1280x800': 'top-right' }, 'landscape place sideways, portrait place upright, the wide place at 1280' );
    await setMode( s.page, 'orbit' );
    const o = await s.page.evaluate( placed );
    assert.deepEqual( { info: o.info, caption: o.caption }, { info: true, caption: false }, 'the compact landscape orbit place folds the caption behind 「설명」' );
    await s.page.setViewportSize( { width: 1280, height: 800 } ); await s.page.waitForTimeout( 400 ); await settle( s.page );
    const wide = await s.page.evaluate( placed );
    assert.deepEqual( { info: wide.info, caption: wide.caption }, { info: false, caption: true }, 'on the wide page the caption shows (no compact there)' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT9 2c V15 no-cover on a phone held sideways measures the `landscape` place: the toggle that sat on the 수업 서랍 button there (KIT9 1b) is clear of it once the screen has a landscape place; the 1280 place is unchanged', { skip: SKIP_FL, ...T }, async () => {
  const file = await withDrawer( 'kit9-2c', { truth: t => { midRight( t ); t.screens[ 0 ].toggle.landscape = { corner: 'top-left' }; } } );
  // `wide: '1280'` (kit round 11): the 1280x720 wide size brings the mid-right wide place onto the drawer button; this test is about the phones
  const r = await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } );
  const op = r.operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( op.detail, /drawer's open button/, op.detail );
  assert.deepEqual( op.phone.sizes, [ '844x390', '740x360', '667x375', '568x320' ] );
} );
