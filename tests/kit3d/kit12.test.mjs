// The kit additions of round 12 (the round-11 adoption: small phones held sideways; kit3d/AGENTS.md, docs/verify.md): one test per
// fix, named "KIT12 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on plain
// data or a fake in-page tree; the rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, ROOT, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { validateTruth, screenToggle, placeForm, SMALL_LANDSCAPE_MAX_HEIGHT } from '../../kit3d/truth.mjs';
import { checkSceneOps, uiCovers, uiOverObjects, COVER_MAX_CONTROL_SHARE } from '../../tools/check-scene-ops.mjs';
import { themedBuild } from '../drawer/helpers.mjs';
import { checkSceneTruth, visibilityChanged, VISIBILITY_SETTLE_TRIES } from '../../tools/check-scene-truth.mjs';

const FL = 'faradays-law';
const SKIP_FL = skipFor( FL );
const T = { timeout: 15 * 60 * 1000 };
const MARGIN = JSON.parse( readFileSync( path.join( ROOT, 'theme', 'tokens.json' ), 'utf8' ) ).sim.scene.view.toggleMargin;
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

/** In-page: the client boxes ({ left, top, right, bottom }) of the kit's shown boxes and the display rectangle. */
const shown = () => {
  const r = e => { if ( !e || e.hidden || e.offsetParent === null ) { return null; } const b = e.getBoundingClientRect(); return b.width ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null; };
  const q = s => r( document.querySelector( `#bsshs-kit-ui ${s}` ) );
  const d = window.phet.joist.sim.display.domElement.getBoundingClientRect();
  return { seg: q( '.seg' ), back: q( '.back' ), info: q( '.info' ), caption: q( '.caption' ), concept: q( '.concept' ), bar: q( '.bar' ),
    display: { left: d.left, top: d.top, right: d.right, bottom: d.bottom } };
};

// ---- 1 a flipped stack keeps the toggle in place ------------------------------------------------------------------------------------------
test( 'KIT12 1 a stack that would leave the display flips to the other side of the toggle and the TOGGLE stays where its place puts it: a bottom-corner toggle near the display top (quantum-measurement 568x320: seg top -34) and a top-corner toggle near the display bottom, 568x320, 「고정」 (the 「개념도」 label) and 「돌려 보기」 (+ back button and caption)', { skip: SKIP_FL, ...T }, async () => {
  const dy = 236; // the toggle's far edge 248 px from its corner edge of the 320 px display: no room for the stack on the usual side
  for ( const corner of [ 'bottom-right', 'top-left' ] ) {
    const file = await pageOf( FL, `kit12-1-${corner}`, { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner, dy } }; } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      for ( const mode of [ 'fixed', 'orbit' ] ) {
        await setMode( s.page, mode );
        const b = await s.page.evaluate( shown ), at = `${corner} ${mode}: ${JSON.stringify( b )}`;
        assert.ok( b.seg && b.concept && ( mode === 'fixed' || ( b.back && b.caption ) ), `the stack is shown: ${at}` );
        if ( corner === 'bottom-right' ) {
          assert.ok( Math.abs( b.seg.bottom - ( b.display.bottom - MARGIN - dy ) ) < 1, `the toggle at its place (bottom edge ${MARGIN + dy} px above the display bottom): ${at}` );
          assert.ok( b.seg.top >= b.display.top, `the toggle on the display: ${at}` );
          assert.ok( b.concept.top >= b.seg.bottom - 0.5, `the stack went below the toggle: ${at}` );
        }
        else {
          assert.ok( Math.abs( b.seg.top - ( b.display.top + MARGIN + dy ) ) < 1, `the toggle at its place (top edge ${MARGIN + dy} px below the display top): ${at}` );
          assert.ok( b.seg.bottom <= b.display.bottom, `the toggle on the display: ${at}` );
          assert.ok( b.concept.bottom <= b.seg.top + 0.5, `the stack went above the toggle: ${at}` );
        }
      }
    }
    finally { await s.context.close(); }
  }
} );

// ---- 2 a place of its own for a short phone held sideways (`toggle.landscape.small`) ---------------------------------------------------
test( 'KIT12 2a placeForm: a phone held sideways at most SMALL_LANDSCAPE_MAX_HEIGHT (375) px high is "landscape-small" (667x375, 740x360, 568x320; 844x390 stays "landscape"); screenToggle takes the landscape place\'s `small` there (its own orbit), else that landscape place; truth accepts `small` only inside a landscape place, as a whole place', () => {
  assert.equal( SMALL_LANDSCAPE_MAX_HEIGHT, 375 );
  assert.deepEqual( [ [ 844, 390 ], [ 740, 360 ], [ 667, 375 ], [ 568, 320 ], [ 667, 376 ], [ 1280, 800 ], [ 390, 844 ], [ 375, 667 ] ].map( ( [ width, height ] ) => placeForm( { width, height } ) ),
    [ 'landscape', 'landscape-small', 'landscape-small', 'landscape-small', 'landscape', 'wide', 'portrait', 'portrait' ] );
  const truth = { toggle: { corner: 'top-left', landscape: { corner: 'top-right', small: { corner: 'bottom-right', dy: 4, orbit: { corner: 'bottom-left' } } } } };
  assert.equal( screenToggle( truth, null, 'landscape-small', 'fixed' ).corner, 'bottom-right' );
  assert.equal( screenToggle( truth, null, 'landscape-small', 'orbit' ).corner, 'bottom-left', 'the small place\'s own 「돌려 보기」 place' );
  assert.equal( screenToggle( truth, null, 'landscape', 'fixed' ).corner, 'top-right', '844x390: the landscape place' );
  assert.equal( screenToggle( truth, null, 'wide', 'fixed' ).corner, 'top-left' );
  assert.equal( screenToggle( { toggle: { corner: 'top-left', landscape: { corner: 'top-right' } } }, null, 'landscape-small' ).corner, 'top-right', 'no small place: the landscape place stands' );
  assert.equal( screenToggle( { toggle: { corner: 'top-left' } }, null, 'landscape-small' ).corner, 'top-left', 'no landscape place: the wide place stands' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'top-left', landscape: { corner: 'bottom-left' } } }, 'landscape-small' ).corner, 'bottom-left', 'a screen\'s own landscape place wins over the top-level small one' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'top-left' } }, 'landscape-small' ).corner, 'bottom-right', 'a screen toggle without a landscape place takes the top-level one with its small place' );
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-right', small: { corner: 'bottom-right', compact: true, size: 'small', maxWidth: 150, concepts: { corner: 'top-left' }, orbit: { corner: 'bottom-left', compact: true } } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.small = { corner: 'top-left' }; }, /toggle\.small goes only in a landscape place/ ],
    [ t => { t.toggle.portrait = { corner: 'top-left', small: { corner: 'top-left' } }; }, /toggle\.portrait\.small goes only in a landscape place/ ],
    [ t => { t.toggle.landscape.orbit = { corner: 'top-left', small: { corner: 'top-left' } }; }, /toggle\.landscape\.orbit\.small goes only in a landscape place/ ],
    [ t => { t.toggle.landscape.small.small = { corner: 'top-left' }; }, /toggle\.landscape\.small\.small goes only in a landscape place/ ],
    [ t => { t.toggle.landscape.small.landscape = { corner: 'top-left' }; }, /toggle\.landscape\.small\.landscape cannot nest/ ],
    [ t => { t.toggle.landscape.small = { dy: 3 }; }, /toggle\.landscape\.small\.corner must be one of/ ],
    [ t => { t.toggle.landscape.small.wat = 1; }, /toggle\.landscape\.small: unknown key "wat"/ ]
  ] ) {
    const v = truthOf( FL ); v.toggle = JSON.parse( JSON.stringify( u.toggle ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );
test( 'KIT12 2b on the phone page the toggle takes the `landscape.small` place at 740x360, 667x375 and 568x320 and the landscape place at 844x390, also when the size changes on the same page (and back)', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit12-2b', { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'bottom-right' } } }; } } );
  const s = await openScenePage( browser, file, { width: 844, height: 390, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    for ( const [ w, h ] of [ [ 844, 390 ], [ 740, 360 ], [ 667, 375 ], [ 568, 320 ], [ 844, 390 ] ] ) {
      await s.page.setViewportSize( { width: w, height: h } ); await settle( s.page );
      const b = await s.page.evaluate( shown ), at = `${w}x${h}: ${JSON.stringify( b )}`;
      if ( h > SMALL_LANDSCAPE_MAX_HEIGHT ) { assert.ok( Math.abs( b.seg.left - ( b.display.left + MARGIN ) ) < 1 && Math.abs( b.seg.top - ( b.display.top + MARGIN ) ) < 1, `top-left: ${at}` ); }
      else { assert.ok( Math.abs( b.seg.right - ( b.display.right - MARGIN ) ) < 1 && Math.abs( b.seg.bottom - ( b.display.bottom - MARGIN ) ) < 1, `bottom-right: ${at}` ); }
    }
  }
  finally { await s.context.close(); }
} );

// ---- 3 the back row's own place (`back`) and 「설명」 in the toggle's row (`info: "toggle"`) -----------------------------------------------
test( 'KIT12 3a truth: `back { corner, dx?, dy?, fraction? | anchor? }` in any place block (wide, portrait, landscape, small, orbit); `info: "toggle" | "back"` only with compact: true in the same place; validated', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', back: { corner: 'bottom-left', dy: 30 }, orbit: { corner: 'top-left', back: { corner: 'top-right', fraction: { x: 0.5, y: 0.2 } } },
    landscape: { corner: 'top-left', compact: true, info: 'toggle', back: { corner: 'bottom-right', anchor: { nav: 'home', place: 'left' } }, small: { corner: 'top-left', compact: true, info: 'back', back: { corner: 'top-right' } } } };
  u.screens[ 0 ].toggle = { corner: 'top-left', back: { corner: 'top-left', anchor: { node: 'resetAll', place: 'above', gap: 4 } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.back = { dy: 3 }; }, /toggle\.back\.corner must be one of/ ],
    [ t => { t.toggle.back.wat = 1; }, /toggle\.back: unknown key "wat"/ ],
    [ t => { t.toggle.back.dx = 'a'; }, /toggle\.back\.dx must be a number/ ],
    [ t => { t.toggle.back.anchor = { node: 'resetAll', place: 'above' }; }, /toggle\.back\.anchor goes on a screen entry's toggle/ ],
    [ t => { t.toggle.landscape.info = 'beside'; }, /toggle\.landscape\.info must be "toggle" or "back"/ ],
    [ t => { delete t.toggle.landscape.compact; }, /toggle\.landscape\.info goes with compact: true/ ],
    [ t => { t.toggle.info = 'toggle'; }, /toggle\.info goes with compact: true/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );
/** In-page: the navigation bar's top (client px). */
const navTop = () => { const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(); return d.top + sim.navigationBar.globalBounds.minY; };
test( 'KIT12 3b `back`: in 「돌려 보기」 the 「고정 시점으로」 row sits at its own place, not in the toggle\'s stack (the caption follows the toggle directly; the stack\'s inset for a toggle hanging out of the display is not applied to it), kept above the navigation bar; in a compact place 「설명」 goes with it; 1280x800 and 740x360', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit12-3b', { truth: t => {
    // the wide toggle hangs 60 px out of the display's right edge: the extras stacked by it are inset by 60, the back row in its own place is not
    t.toggle = { corner: 'top-right', dx: -60, back: { corner: 'bottom-right', dx: 20, dy: 0 }, landscape: { corner: 'top-left', compact: true, back: { corner: 'bottom-left', dx: 0, dy: 0 } } };
  } } );
  for ( const [ w, h ] of [ [ 1280, 800 ], [ 740, 360 ] ] ) {
    const s = await openScenePage( browser, file, { width: w, height: h, mobile: w < 1000 } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      await setMode( s.page, 'orbit' );
      const b = await s.page.evaluate( shown ), nt = await s.page.evaluate( navTop ), at = `${w}x${h}: ${JSON.stringify( { ...b, nt } )}`;
      assert.ok( b.back, `the back button is shown: ${at}` );
      if ( w > 1000 ) {
        assert.ok( Math.abs( b.back.right - ( b.display.right - MARGIN - 20 ) ) < 1, `at its own bottom-right place (not inset like the stack): ${at}` );
        assert.ok( b.caption && b.caption.top - b.seg.bottom < 8, `the caption follows the toggle directly: ${at}` );
      }
      else {
        assert.ok( Math.abs( b.back.left - ( b.display.left + MARGIN ) ) < 1, `at its own bottom-left place: ${at}` );
        assert.ok( b.info, `「설명」 is shown: ${at}` );
        assert.ok( Math.abs( b.info.top - b.back.top ) < 3 && b.info.left >= b.back.right - 0.5, `「설명」 goes with the back row: ${at}` );
      }
      assert.ok( b.back.bottom <= nt + 0.5 && b.back.bottom > nt - 3, `kept just above the navigation bar: ${at}` );
      assert.ok( b.back.top > b.seg.bottom + 40, `not in the toggle's stack: ${at}` );
    }
    finally { await s.context.close(); }
  }
} );
test( 'KIT12 3c `info: "toggle"`: the 「설명」 button of a compact place sits in the toggle\'s own row (beside it, toward the display), the open block starts right under the toggle; in 「돌려 보기」 「고정 시점으로」 has the row under the toggle to itself; 740x360, top-left and top-right', { skip: SKIP_FL, ...T }, async () => {
  for ( const corner of [ 'top-left', 'top-right' ] ) {
    const file = await pageOf( FL, `kit12-3c-${corner}`, { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner, compact: true, info: 'toggle', size: 'small' } }; } } );
    const s = await openScenePage( browser, file, { width: 740, height: 360, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      for ( const mode of [ 'fixed', 'orbit' ] ) {
        await setMode( s.page, mode );
        const closed = await s.page.evaluate( shown ), at = `${corner} ${mode}: ${JSON.stringify( closed )}`;
        assert.ok( closed.info && !closed.concept, `the label folded behind 「설명」: ${at}` );
        assert.ok( closed.info.top >= closed.seg.top - 0.5 && closed.info.bottom <= closed.seg.bottom + 0.5, `「설명」 in the toggle's row: ${at}` );
        assert.ok( corner === 'top-left' ? closed.info.left >= closed.seg.right - 0.5 : closed.info.right <= closed.seg.left + 0.5, `beside the toggle, toward the display: ${at}` );
        if ( mode === 'fixed' ) { assert.equal( closed.bar, null, `no row under the toggle in 「고정」: ${at}` ); }
        else { assert.ok( closed.back && closed.back.top >= closed.seg.bottom - 0.5 && closed.back.top - closed.seg.bottom < 8, `「고정 시점으로」 right under the toggle: ${at}` ); }
        await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).click() ); await settle( s.page );
        const open = await s.page.evaluate( shown ), at2 = `${corner} ${mode} open: ${JSON.stringify( open )}`;
        const first = mode === 'fixed' ? open.concept : open.back;
        assert.ok( open.concept && first.top - open.seg.bottom < 8, `the open block starts right under the toggle's row: ${at2}` );
        await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).click() ); await settle( s.page );
      }
    }
    finally { await s.context.close(); }
  }
} );

// ---- 4 labels with a place of their own fold behind 「설명」 (`concepts.fold`) ---------------------------------------------------------------
test( 'KIT12 4a truth: `concepts.fold` is a boolean; `fold: true` only in a compact place', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', concepts: { corner: 'bottom-left', fold: false }, landscape: { corner: 'top-left', compact: true, concepts: { corner: 'bottom-left', fold: true } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.landscape.concepts.fold = 'yes'; }, /toggle\.landscape\.concepts\.fold must be a boolean/ ],
    [ t => { t.toggle.concepts.fold = true; }, /toggle\.concepts\.fold goes in a compact place/ ],
    [ t => { t.toggle.landscape.compact = false; }, /toggle\.landscape\.concepts\.fold goes in a compact place/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );
test( 'KIT12 4b `concepts.fold: true` in a compact place: the 「개념도」 labels in their own place are folded behind 「설명」 (shown in 「고정」 too) and open AT their own place; without it they stay shown and 「고정」 has no 「설명」; 568x320', { skip: SKIP_FL, ...T }, async () => {
  for ( const fold of [ true, false ] ) {
    const file = await pageOf( FL, `kit12-4b-${fold}`, { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-right', fold } } }; } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'fixed' );
      const closed = await s.page.evaluate( shown ), at = `fold ${fold}: ${JSON.stringify( closed )}`;
      if ( !fold ) { assert.ok( closed.concept && !closed.info, `shown, no 「설명」: ${at}` ); continue; }
      assert.ok( closed.info && !closed.concept, `folded behind 「설명」: ${at}` );
      await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).click() ); await settle( s.page );
      const open = await s.page.evaluate( shown ), at2 = `fold ${fold} open: ${JSON.stringify( open )}`;
      assert.ok( open.concept && Math.abs( open.concept.right - ( open.display.right - MARGIN ) ) < 1 && Math.abs( open.concept.top - ( open.display.top + MARGIN ) ) < 1, `opened at its own top-right place: ${at2}` );
    }
    finally { await s.context.close(); }
  }
} );
test( 'KIT12 4c V15 no-cover opens 「설명」 and measures the folded labels at their own place: a folded 「개념도」 label whose place lies on Reset All is reported only as "(설명 open): concept … covers PhET control" at the phones held sideways', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit12-4c', { truth: t => {
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: -30 }, fold: true } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.match( op.detail, /screen 0 fixed 568x320 @start \(설명 open\): concept \[[^\]]*\] covers PhET control/, op.detail );
  assert.doesNotMatch( op.detail, /@start: concept/, 'folded, the label is not shown (no plain line)' );
} );

// ---- 5 V15 no-cover: a background a kit box may cover (`objects[].coverOk`), a control by its part that takes input ---------------------
test( 'KIT12 5a truth: an objects row\'s `coverOk` is a boolean', () => {
  const u = truthOf( FL );
  u.screens[ 0 ].objects[ 0 ].coverOk = true;
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  u.screens[ 0 ].objects[ 0 ].coverOk = 'yes';
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /objects\[magnet\]: coverOk must be a boolean/ );
} );

/** Runs `fn( arg )` with a fake window / document: a 1000 x 600 display at the page origin, the kit's shown boxes `mine`, the scene tree `root`, a kit with `kit`. */
function inFakePage( fn, { root = null, mine, kit = {} }, arg ) {
  const saved = { window: globalThis.window, document: globalThis.document };
  const ui = { hidden: false, querySelectorAll: () => mine };
  globalThis.window = { phet: { joist: { sim: { display: { rootNode: root, domElement: { getBoundingClientRect: () => ( { left: 0, top: 0, width: 1000, height: 600, right: 1000, bottom: 600 } ) } } } } },
    __bsshsKit: { isHidden: () => false, ...kit } };
  globalThis.document = { querySelector: q => ( q === '#bsshs-kit-ui' ? ui : null ), getElementById: () => null };
  try { return fn( arg ); }
  finally { Object.assign( globalThis, saved ); }
}
const fakeBox = ( cls, r ) => ( { className: cls, hidden: false, offsetParent: {}, getClientRects: () => [ {} ], getBoundingClientRect: () => ( { left: r[ 0 ], top: r[ 1 ], right: r[ 2 ], bottom: r[ 3 ], width: r[ 2 ] - r[ 0 ], height: r[ 3 ] - r[ 1 ] } ) } );
test( 'KIT12 5b uiOverObjects leaves out the ids a truth row marks `coverOk` (a registered id, or a pool id for all its instances) and still reports the others', () => {
  // a 1 px id map of 100 x 50: the left half is "field", the right half instance 3 of pool "balls"
  const ids = new Int32Array( 100 * 50 ).map( ( _, k ) => ( k % 100 < 50 ? 1 : 2 ) );
  const kit = { mode: 'fixed', pickMap: () => ( { cols: 100, rows: 50, cw: 1, ch: 1, left: 0, top: 0, ids, names: [ 'other', 'field', 'balls#3' ] } ) };
  const run = coverOk => inFakePage( uiOverObjects, { mine: [ fakeBox( 'seg', [ 10, 10, 90, 40 ] ) ], kit }, { step: 4, minCells: 4, sample: 1, settleFrames: 0, coverOk } );
  assert.deepEqual( run( undefined ).map( l => l.match( /"([^"]+)"/ )[ 1 ] ), [ 'field', 'balls#3' ] );
  assert.deepEqual( run( [ 'field' ] ).map( l => l.match( /"([^"]+)"/ )[ 1 ] ), [ 'balls#3' ] );
  assert.deepEqual( run( [ 'balls' ] ).map( l => l.match( /"([^"]+)"/ )[ 1 ] ), [ 'field' ] );
  assert.deepEqual( run( [ 'ball' ] ).length, 2, 'a prefix of a pool id is not that pool' );
} );
test( 'KIT12 5c V15 no-cover with objects: the magnet moved under the toggle is no finding when its truth row says `coverOk: true`, and the pass line names it ("may cover: screen 0 magnet")', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit12-5c', { truth: t => {
    t.states.push( { name: 'magnet-under-toggle', set: { 'magnet.positionProperty': { x: 90, y: 40 } } } );
    t.screens[ 0 ].objects[ 0 ].coverOk = true;
    Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ], landscape: [ [ 844, 390 ] ], states: [ 'magnet-under-toggle' ] } );
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( op.detail, /covers 3D object "magnet"/, op.detail );
  assert.match( op.detail, /registered 3D object \(may cover: screen 0 magnet\)/, op.detail );
} );

/** A scenery-like node: bounds [ minX, minY, maxX, maxY ] in display px. */
const fnode = ( b, o = {} ) => ( { visible: true, opacity: 1, pickable: null, inputEnabled: true, children: [], _inputListeners: [], ...o, globalBounds: { minX: b[ 0 ], minY: b[ 1 ], maxX: b[ 2 ], maxY: b[ 3 ] } } );
test( 'KIT12 5d uiCovers measures a control whose box reaches off the display by its descendants with an input listener (a faucet: keyboard listener on the whole node, its pipe off the left edge, the knob with the drag listener): a kit box over the pipe is no finding, one over the knob is; a control off the edge without such descendants counts by its part on the display', () => {
  const knob = fnode( [ 151, 27, 216, 54 ], { _inputListeners: [ {} ] } );
  // the knob one level down (a shooter node inside a wrapper): any descendant with a listener counts, not only a child
  const faucet = fnode( [ -484, 27, 216, 118 ], { _inputListeners: [ {} ], children: [ fnode( [ -484, 60, 150, 80 ] ), fnode( [ 151, 27, 216, 54 ], { children: [ knob ] } ) ], tandem: { name: 'waterFaucetNode' } } );
  const root = fnode( [ -484, 0, 1000, 600 ], { children: [ faucet ] } ), arg = { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE };
  assert.deepEqual( inFakePage( uiCovers, { root, mine: [ fakeBox( 'concept', [ 12, 60, 140, 100 ] ) ] }, arg ), [], 'over the pipe' );
  const k = inFakePage( uiCovers, { root, mine: [ fakeBox( 'seg', [ 150, 20, 290, 70 ] ) ] }, arg );
  assert.equal( k.length, 1, k.join( '\n' ) ); assert.match( k[ 0 ], /^seg \[150,20,290,70\] covers PhET control "[^"]*" \[151,27,216,54\]$/ );
  // the same faucet inside the display: measured whole, as before
  faucet.globalBounds = { minX: 4, minY: 27, maxX: 216, maxY: 118 };
  assert.match( inFakePage( uiCovers, { root, mine: [ fakeBox( 'concept', [ 12, 60, 140, 100 ] ) ] }, arg ).join( '\n' ), /covers PhET control "waterFaucetNode" \[4,27,216,118\]/ );
  // a control off the left edge with no listener below it: only its part on the display counts (a kit box hanging out of the display over the rest is no finding)
  const bar = fnode( [ -300, 300, 20, 330 ], { _inputListeners: [ {} ], tandem: { name: 'slider' } } );
  const root2 = fnode( [ -300, 0, 1000, 600 ], { children: [ bar ] } );
  assert.deepEqual( inFakePage( uiCovers, { root: root2, mine: [ fakeBox( 'seg', [ -150, 290, -10, 340 ] ) ] }, arg ), [], 'over its off-display part' );
  assert.match( inFakePage( uiCovers, { root: root2, mine: [ fakeBox( 'seg', [ -150, 290, 15, 340 ] ) ] }, arg ).join( '\n' ), /covers PhET control "slider" \[0,300,20,330\]/ );
} );

// ---- 6 a toggle `anchor { nav }` naming a navigation-bar part this joist does not have -----------------------------------------------
const CK = 'circuit-construction-kit-dc';
const SKIP_CK = skipFor( CK );
/** In-page: the kit's notes and the toggle's client box. */
const notesNow = () => ( { notes: window.__bsshsKit.notes.slice(), seg: ( r => [ r.left, r.top ].map( Math.round ) )( document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect() ) } );
test( 'KIT12 6a the kit notes (once, as a console warning and in __bsshsKit.notes) a toggle `anchor { nav }` whose part this joist\'s navigation bar does not have (circuit-construction-kit-dc: only the home button), and keeps the corner place; no note for a part that exists, nor for the screen icons / home button of a one-screen sim (faradays-law)', { skip: SKIP_FL || SKIP_CK, ...T }, async () => {
  const ck = await pageOf( CK, 'kit12-6a-ck', { truth: t => { t.toggle = { corner: 'top-left', dx: 0, dy: 0, anchor: { nav: 'phet', place: 'left' }, orbit: { corner: 'top-left', anchor: { nav: 'brand', place: 'right' } } }; } } );
  let s = await openScenePage( browser, ck, { width: 1280, height: 800 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    await setMode( s.page, 'orbit' ); await setMode( s.page, 'fixed' ); await s.page.setViewportSize( { width: 1100, height: 760 } ); await settle( s.page );
    const n = await s.page.evaluate( notesNow );
    assert.deepEqual( n.notes, [ 'toggle anchor nav "phet": this joist\'s navigation bar has no phetButton (the corner place is used)', 'toggle anchor nav "brand": this joist\'s navigation bar has no titleText (the corner place is used)' ], JSON.stringify( n ) );
    assert.equal( s.warnings.filter( w => /\[bsshs-kit\] circuit-construction-kit-dc: toggle anchor nav "phet"/.test( w ) ).length, 1, s.warnings.join( '\n' ) );
    assert.deepEqual( n.seg, [ MARGIN, MARGIN ], 'the corner place' );
  }
  finally { await s.context.close(); }
  const fl = await pageOf( FL, 'kit12-6a-fl', { truth: t => { t.toggle = { corner: 'top-left', anchor: { nav: 'screens', place: 'right' }, orbit: { corner: 'top-left', anchor: { nav: 'home', place: 'right' } }, portrait: { corner: 'top-left', anchor: { nav: 'brand', place: 'right' } } }; } } );
  s = await openScenePage( browser, fl, { width: 1280, height: 800 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    await setMode( s.page, 'orbit' ); await setMode( s.page, 'fixed' ); await s.page.setViewportSize( { width: 390, height: 844 } ); await settle( s.page );
    assert.deepEqual( ( await s.page.evaluate( notesNow ) ).notes, [] );
  }
  finally { await s.context.close(); }
} );
test( 'KIT12 6b V15 no-cover reports the kit\'s notes ("kit: toggle anchor nav …")', { skip: SKIP_CK, ...T }, async () => {
  const file = await pageOf( CK, 'kit12-6b', { truth: t => {
    t.toggle = { corner: 'top-left', dx: 0, dy: 0, anchor: { nav: 'screens', place: 'left' } };
    Object.assign( t.operations.find( o => o.op === 'no-cover' ), { na: undefined } ); delete t.operations.find( o => o.op === 'no-cover' ).na;
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( CK ), id: CK, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280', screen: 0 } ) ).operations.find( o => o.op === 'no-cover' );
  assert.match( op.detail, /kit: toggle anchor nav "screens": this joist's navigation bar has no screenButtonsContainer \(the corner place is used\)/, op.detail );
} );

// ---- 7 V13 reads a state again while a visibility changes during the read (geometric-optics GPU vs SwiftShader) ------------------------
test( 'KIT12 7a visibilityChanged names the registered objects and pool instances shown in one kit report and not in the other (or in one only)', () => {
  assert.ok( VISIBILITY_SETTLE_TRIES >= 2 );
  const a = { m: { visible: true }, img: { visible: false }, p: { pool: true, visible: true, instances: [ { id: 'p#0', visible: true }, { id: 'p#1', visible: true } ] } };
  assert.deepEqual( visibilityChanged( a, JSON.parse( JSON.stringify( a ) ) ), [] );
  assert.deepEqual( visibilityChanged( a, { ...a, img: { visible: true } } ), [ 'img' ] );
  assert.deepEqual( visibilityChanged( a, { ...a, p: { pool: true, visible: true, instances: [ { id: 'p#0', visible: false } ] } } ), [ 'p#0', 'p#1' ] );
  assert.deepEqual( visibilityChanged( a, { m: { visible: true, x: 9 }, img: { visible: false, x: 3 }, p: a.p } ), [], 'a position change is no visibility change' );
} );
test( 'KIT12 7b V13 takes a state\'s read again while a registered object\'s visibility changes during it (scene report, 2D read, report again): a marker that shows only once the read switched to 2D (deterministic stand-in for geometric-optics\' image appearing ~0.9 s after the screen opens) passes, and the retried reads are reported', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit12-7b', { scene: 'late-visible.scene.mjs', truth: t => { t.screens[ 0 ].objects.push( { id: 'magnetShown', node: 'magnetBody', prop: 'visible', tol: 0.5 } ); } } );
  const r = await checkSceneTruth( { target: file, id: FL, quiet: true } );
  assert.equal( r.ok, true, JSON.stringify( { rows: r.rows.filter( x => !x.ok ), problems: r.problems } ) );
  assert.deepEqual( r.settleRetries, [ 'screen 0 state magnet-left: magnetShown', 'screen 0 state magnet-right: magnetShown' ] );
} );
