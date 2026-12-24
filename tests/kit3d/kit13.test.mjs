// The kit additions of round 13 (the round-12 adoption: kit boxes over kit boxes and off the display, concept labels on short phones held
// sideways; kit3d/AGENTS.md, docs/verify.md): one test per fix, named "KIT13 n". Each test is the one that must fail when exactly that fix
// is broken (mutation check). Pure parts run on plain data; the rest on the real faradays-law build with the fixture scene of
// tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, ROOT, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { validateTruth } from '../../kit3d/truth.mjs';
import { checkSceneOps, uiCovers, uiExtrasFit } from '../../tools/check-scene-ops.mjs';
import { themedBuild } from '../drawer/helpers.mjs';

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
const openInfo = async ( page, open ) => { await page.evaluate( o => { const b = document.querySelector( '#bsshs-kit-ui .info' ); if ( ( b.getAttribute( 'aria-expanded' ) === 'true' ) !== o ) { b.click(); } }, open ); await settle( page ); };

/** In-page: the client boxes of the kit's shown boxes (a box with a place of its own is position: fixed: shown = has a layout box), the display. */
const shown = () => {
  const r = e => { if ( !e || e.hidden || !e.getClientRects().length ) { return null; } const b = e.getBoundingClientRect(); return b.width ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null; };
  const q = s => r( document.querySelector( `#bsshs-kit-ui ${s}` ) );
  const d = window.phet.joist.sim.display.domElement.getBoundingClientRect();
  return { seg: q( '.seg' ), back: q( '.back' ), info: q( '.info' ), caption: q( '.caption' ), concept: q( '.concept' ),
    display: { left: d.left, top: d.top, right: d.right, bottom: d.bottom } };
};
/** The pairs of kit boxes that overlap (more than 1 css px both ways). */
const overlaps = b => {
  const ks = [ 'seg', 'back', 'info', 'caption', 'concept' ].filter( k => b[ k ] ), out = [];
  for ( let i = 0; i < ks.length; i++ ) {
    for ( let j = i + 1; j < ks.length; j++ ) {
      const p = b[ ks[ i ] ], q = b[ ks[ j ] ];
      if ( Math.min( p.right, q.right ) - Math.max( p.left, q.left ) > 1 && Math.min( p.bottom, q.bottom ) - Math.max( p.top, q.top ) > 1 ) { out.push( `${ks[ i ]}/${ks[ j ]}` ); }
    }
  }
  return out;
};

// ---- 1 the opened caption never runs under the back row (bsshs-laser 568x320) -----------------------------------------------------------
test( 'KIT13 1a truth: `caption { corner, dx?, dy?, fraction? | anchor?, maxWidth? }` in any place block; validated like `back` (corner, place, maxWidth range, unknown keys)', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', caption: { corner: 'bottom-right', dx: 4, dy: 8, maxWidth: 200 }, landscape: { corner: 'top-left', small: { corner: 'top-left', orbit: { corner: 'top-left', compact: true, caption: { corner: 'top-right', fraction: { x: 1, y: 0.5 } } } } } };
  u.screens[ 0 ].toggle = { corner: 'top-left', caption: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: 6 } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.caption = { corner: 'middle' }; }, /toggle\.caption\.corner must be one of/ ],
    [ t => { t.toggle.caption = 'top-left'; }, /toggle\.caption\.corner must be one of/ ],
    [ t => { t.toggle.caption.maxWidth = 20; }, /toggle\.caption\.maxWidth must be a number of css px from 40 to 600/ ],
    [ t => { t.toggle.caption.dx = 'x'; }, /toggle\.caption\.dx must be a number/ ],
    [ t => { t.toggle.caption.fold = true; }, /toggle\.caption: unknown key "fold"/ ],
    [ t => { t.toggle.caption.anchor = { node: 'resetAll', place: 'left' }; }, /toggle\.caption\.anchor goes on a screen entry's toggle/ ],
    [ t => { t.screens[ 0 ].toggle.caption.anchor.node = 'nope'; }, /screens\[0\]\.toggle\.caption\.anchor must be/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );

test( 'KIT13 1b a caption stacked by the toggle moves on past a back row with a place of its own instead of running under it (bsshs-laser 568x320 「돌려 보기」 with 「설명」 open): bottom corner (stack upward) and top corner (stack downward), compact with `info: "toggle"`; no two kit boxes overlap and the caption stays in the stack (aligned with the toggle)', { skip: SKIP_FL, ...T }, async () => {
  // the back row placed beside the toggle where the caption stacks (one stack gap from the toggle row, 100 px in)
  for ( const corner of [ 'bottom-left', 'top-left' ] ) {
    const file = await pageOf( FL, `kit13-1b-${corner}`, { truth: t => {
      t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner, size: 'small', orbit: { corner, size: 'small', compact: true, info: 'toggle', back: { corner, dx: 100, dy: 56 } } } } };
    } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
      await openInfo( s.page, true );
      const b = await s.page.evaluate( shown ), at = `${corner}: ${JSON.stringify( b )}`;
      assert.ok( b.seg && b.back && b.caption && b.info, `toggle, back row, 「설명」 and the caption shown: ${at}` );
      assert.ok( Math.abs( b.back.left - ( b.display.left + MARGIN + 100 ) ) < 1, `the back row at its own place: ${at}` );
      assert.deepEqual( overlaps( b ), [], `no kit box over another: ${at}` );
      assert.ok( Math.abs( b.caption.left - b.seg.left ) < 1, `the caption still in the toggle's stack: ${at}` );
      if ( corner === 'bottom-left' ) { assert.ok( b.caption.bottom <= b.back.top - 5, `moved up past the back row: ${at}` ); }
      else { assert.ok( b.caption.top >= b.back.bottom + 5, `moved down past the back row: ${at}` ); }
      await openInfo( s.page, false );
      const c = await s.page.evaluate( shown );
      assert.equal( c.caption, null, `folded again: ${JSON.stringify( c )}` );
    }
    finally { await s.context.close(); }
  }
} );

test( 'KIT13 1c `caption`: in 「돌려 보기」 the caption sits at its own place (not in the toggle\'s stack), as wide as its maxWidth, folded behind 「설명」 in a compact place and opened there; V15 measures it there (uiCovers: over Reset All, uiExtrasFit: over the toggle); 568x320', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-1c', { truth: t => {
    t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', size: 'small', orbit: { corner: 'top-left', size: 'small', compact: true, info: 'toggle', caption: { corner: 'top-right', maxWidth: 120 } } } } };
  } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
    assert.equal( ( await s.page.evaluate( shown ) ).caption, null, 'folded behind 「설명」' );
    await openInfo( s.page, true );
    const b = await s.page.evaluate( shown ), at = JSON.stringify( b );
    assert.ok( b.caption, `opened: ${at}` );
    assert.ok( Math.abs( b.caption.right - ( b.display.right - MARGIN ) ) < 1 && Math.abs( b.caption.top - ( b.display.top + MARGIN ) ) < 1, `at its own top-right place: ${at}` );
    assert.ok( b.caption.right - b.caption.left <= 120.5, `as wide as its maxWidth (it wraps): ${at}` );
    assert.deepEqual( overlaps( b ), [], at );
    // V15 sees it at its own place (position: fixed, no offsetParent): moved over the toggle, then over Reset All
    const moveCaption = to => {
      const c = document.querySelector( '#bsshs-kit-ui .caption' ), sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
      let r;
      if ( to === 'seg' ) { r = document.querySelector( '#bsshs-kit-ui .seg' ).getBoundingClientRect(); }
      else { const g = sim.screens[ 0 ].view.children[ 5 ].children[ 4 ].globalBounds; r = { left: d.left + g.minX, top: d.top + g.minY }; } // truth resetAll [5, 4]
      Object.assign( c.style, { left: `${r.left + 4}px`, top: `${r.top + 4}px`, right: 'auto', bottom: 'auto' } );
    };
    await s.page.evaluate( moveCaption, 'seg' );
    assert.match( ( await s.page.evaluate( uiExtrasFit ) ).join( '\n' ), /seg \[[^\]]*\] overlaps kit box caption|caption \[[^\]]*\] overlaps kit box seg/ );
    await s.page.evaluate( moveCaption, 'resetAll' );
    assert.match( ( await s.page.evaluate( uiCovers, {} ) ).join( '\n' ), /^caption \[[^\]]*\] covers PhET control/m );
  }
  finally { await s.context.close(); }
} );

// ---- 2 V15: kit box over kit box, a kit box off the display; the place engine keeps the toggle inside ----------------------------------
/** In-page: run an in-page check (its source) after moving the kit box `sel` to client (x, y). */
const movedThen = ( [ src, sel, x, y ] ) => {
  // the positioned box that carries it: the kit box itself for the toggle, the back row (a place of its own) for 「고정 시점으로」
  const e = document.querySelector( `#bsshs-kit-ui ${sel}` ), box = sel === '.seg' ? document.getElementById( 'bsshs-kit-ui' ) : sel === '.back' ? e.parentElement : e;
  const r = e.getBoundingClientRect(), b = box.getBoundingClientRect();
  Object.assign( box.style, { left: `${b.left + x - r.left}px`, top: `${b.top + y - r.top}px`, right: 'auto', bottom: 'auto' } );
  return ( 0, eval )( `(${src})` )();
};
test( 'KIT13 2a uiExtrasFit reports a kit box over another kit box ("back […] overlaps kit box caption […]") and the TOGGLE leaving the display ("seg […] leaves the display"), not boxes that only touch; 740x360 「돌려 보기」 with a back row of its own', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-2a', { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', orbit: { corner: 'top-left', back: { corner: 'bottom-right' } } } }; } } );
  const s = await openScenePage( browser, file, { width: 740, height: 360, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
    assert.deepEqual( await s.page.evaluate( uiExtrasFit ), [], 'as placed' );
    const b = await s.page.evaluate( shown );
    // the back row moved onto the caption; then beside the toggle, touching it (1 px: no overlap)
    const onCap = await s.page.evaluate( movedThen, [ uiExtrasFit.toString(), '.back', b.caption.left + 10, b.caption.top + 4 ] );
    assert.match( onCap.join( '\n' ), /caption \[[^\]]*\] overlaps kit box back \[|back \[[^\]]*\] overlaps kit box caption \[/, onCap.join( '\n' ) );
    const touching = await s.page.evaluate( movedThen, [ uiExtrasFit.toString(), '.back', b.seg.right - 1, b.seg.top ] );
    assert.doesNotMatch( touching.join( '\n' ), /overlaps kit box/, touching.join( '\n' ) );
    // the toggle 7 px off the left edge (energy-skate-park screen 2 568x320)
    const off = await s.page.evaluate( movedThen, [ uiExtrasFit.toString(), '.seg', b.display.left - 7, b.seg.top ] );
    assert.match( off.join( '\n' ), /^seg \[-7,[^\]]*\] leaves the display/m, off.join( '\n' ) );
  }
  finally { await s.context.close(); }
} );

test( 'KIT13 2b the place engine keeps the toggle inside the display: a fraction / corner place past the left edge (energy-skate-park screen 2 568x320: fraction x 0, dx -6) or the bottom edge is moved in, and noted once ("toggle place of screen 0 (landscape-small, 돌려 보기) puts the toggle 6 px past the display\'s left edge at 568x320: kept inside (fix the place)"); a place inside the display gives no note', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-2b', { truth: t => {
    t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'bottom-right', dx: 0, dy: -40, size: 'small', orbit: { corner: 'top-left', fraction: { x: 0, y: 0.365 }, dx: -6, dy: 0, size: 'small' } } } };
  } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    await setMode( s.page, 'orbit' );
    let b = await s.page.evaluate( shown );
    assert.ok( Math.abs( b.seg.left - b.display.left ) < 1, `kept at the left edge: ${JSON.stringify( b )}` );
    await setMode( s.page, 'fixed' );
    b = await s.page.evaluate( shown );
    assert.ok( Math.abs( b.seg.bottom - b.display.bottom ) < 1 && Math.abs( b.seg.right - ( b.display.right - MARGIN ) ) < 1, `kept at the bottom edge: ${JSON.stringify( b )}` );
    await setMode( s.page, 'orbit' ); await setMode( s.page, 'fixed' ); // again: noted once
    const notes = await s.page.evaluate( () => window.__bsshsKit.notes.slice() );
    assert.deepEqual( notes, [
      'toggle place of screen 0 (landscape-small) puts the toggle 28 px past the display\'s bottom edge at 568x320: kept inside (fix the place)',
      'toggle place of screen 0 (landscape-small, 돌려 보기) puts the toggle 6 px past the display\'s left edge at 568x320: kept inside (fix the place)'
    ] );
    assert.equal( s.warnings.filter( w => /\[bsshs-kit\] faradays-law: toggle place of screen 0 \(landscape-small, 돌려 보기\)/.test( w ) ).length, 1, s.warnings.join( '\n' ) );
    // a size where both places lie inside: no further note
    await s.page.setViewportSize( { width: 1280, height: 800 } ); await settle( s.page ); await setMode( s.page, 'orbit' );
    assert.equal( ( await s.page.evaluate( () => window.__bsshsKit.notes.length ) ), 2 );
  }
  finally { await s.context.close(); }
} );

test( 'KIT13 2c V15 no-cover fails on a toggle place the kit had to keep inside ("kit: toggle place of screen 0 … kept inside") and on a kit box over a kit box (a back row placed on the toggle)', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-2c', { truth: t => {
    // dx -20: 8 px past the left edge (toggleMargin 12)
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', dx: -20, size: 'small', orbit: { corner: 'top-left', size: 'small', back: { corner: 'top-left', dx: 20, dy: 10 } } } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.equal( op.ok, false, op.detail );
  assert.match( op.detail, /kit: toggle place of screen 0 \(landscape-small\) puts the toggle 8 px past the display's left edge at 568x320: kept inside \(fix the place\)/, op.detail );
  assert.match( op.detail, /screen 0 orbit 568x320 @start: (seg \[[^\]]*\] overlaps kit box back|back \[[^\]]*\] overlaps kit box seg)/, op.detail );
} );

test( 'KIT13 2d the toggle kept inside is measured at its own width, not the width the viewport edge squeezes a fixed box to: a portrait place 200 px in on a 375 px display (energy-skate-park) gives the same box at 375x667 whether reached from 390x740 or from 844x390, the toggle\'s full width, its right edge on the display', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-2d', { truth: t => { t.toggle = { corner: 'top-left', portrait: { corner: 'top-left', dx: 200 } }; } } );
  const s = await openScenePage( browser, file, { width: 1280, height: 800 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    const full = ( await s.page.evaluate( shown ) ).seg;
    const at = [];
    for ( const via of [ [ 390, 740 ], [ 844, 390 ] ] ) {
      await s.page.setViewportSize( { width: via[ 0 ], height: via[ 1 ] } ); await settle( s.page );
      await s.page.setViewportSize( { width: 375, height: 667 } ); await settle( s.page );
      at.push( await s.page.evaluate( shown ) );
    }
    const w = full.right - full.left, msg = JSON.stringify( { full, at } );
    for ( const b of at ) {
      assert.ok( Math.abs( ( b.seg.right - b.seg.left ) - w ) < 1, `the toggle's own width ${w}: ${msg}` );
      assert.ok( b.seg.right <= b.display.right + 0.5, `on the display: ${msg}` );
    }
    assert.ok( Math.abs( at[ 0 ].seg.left - at[ 1 ].seg.left ) < 1, `the same place either way: ${msg}` );
  }
  finally { await s.context.close(); }
} );

// ---- 3 concept labels one at a time on a short phone held sideways (`concepts.page`, energy-forms-and-changes) --------------------------
const TWO = t => { t.derived = [ { export: 'fluxScale', concept: '짧은 표시' }, { export: 'fluxScale', concept: '두 번째 표시는 아주 길어서 좁은 상자에서는 여러 줄로 접혀 아래로 길게 늘어납니다' } ]; };
test( 'KIT13 3a truth: `concepts.page` is a boolean and goes with `fold: true`', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, concepts: { corner: 'top-right', fold: true, page: true } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.landscape.concepts.page = 1; }, /toggle\.landscape\.concepts\.page must be a boolean/ ],
    [ t => { delete t.toggle.landscape.concepts.fold; }, /toggle\.landscape\.concepts\.page goes with fold: true/ ],
    [ t => { t.toggle.landscape.concepts.fold = false; }, /toggle\.landscape\.concepts\.page goes with fold: true/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );

test( 'KIT13 3b `concepts.page: true`: 「설명」 opens the folded labels ONE at a time at their own place; each is a button (aria-label 「개념도 k/n: … 누르면 다음 개념도」, last line 「다음 › k/n」) that shows the next on a press, by pointer and by keyboard (Enter keeps the focus on the label shown); opening again starts at the first; without `page` both open at once; 568x320', { skip: SKIP_FL, ...T }, async () => {
  for ( const pg of [ true, false ] ) {
    const file = await pageOf( FL, `kit13-3b-${pg}`, { truth: t => { TWO( t ); t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-right', maxWidth: 160, fold: true, page: pg } } }; } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'fixed' );
      const labels = () => s.page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].filter( x => !x.hidden && x.getClientRects().length ).map( x => ( { tag: x.tagName, text: x.textContent, aria: x.getAttribute( 'aria-label' ), right: Math.round( x.getBoundingClientRect().right ) } ) ) );
      assert.deepEqual( await labels(), [], 'folded' );
      await openInfo( s.page, true );
      const one = await labels();
      if ( !pg ) { assert.equal( one.length, 2, JSON.stringify( one ) ); assert.equal( one[ 0 ].tag, 'DIV' ); continue; }
      assert.equal( one.length, 1, JSON.stringify( one ) );
      assert.equal( one[ 0 ].tag, 'BUTTON' );
      assert.equal( one[ 0 ].aria, '개념도 1/2: 짧은 표시. 누르면 다음 개념도' );
      assert.equal( one[ 0 ].text, '개념도 · 짧은 표시다음 › 1/2' );
      assert.equal( one[ 0 ].right, 568 - MARGIN, 'at its own top-right place' );
      // a pointer press on the label
      const box = await s.page.evaluate( () => { const r = [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].find( x => !x.hidden ).getBoundingClientRect(); return { x: ( r.left + r.right ) / 2, y: ( r.top + r.bottom ) / 2 }; } );
      await s.page.touchscreen.tap( box.x, box.y ); await settle( s.page );
      const two = await labels();
      assert.equal( two.length, 1 ); assert.match( two[ 0 ].text, /^개념도 · 두 번째 표시.*다음 › 2\/2$/ );
      assert.equal( ( await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .info' ).getAttribute( 'aria-expanded' ) ) ), 'true', 'still open' );
      // the keyboard: focus the label, Enter shows the next and the focus follows it
      await s.page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].find( x => !x.hidden ).focus() );
      await s.page.keyboard.press( 'Enter' ); await settle( s.page );
      assert.match( ( await labels() )[ 0 ].text, /다음 › 1\/2$/, 'wrapped to the first' );
      assert.equal( await s.page.evaluate( () => document.activeElement && document.activeElement.textContent ), '개념도 · 짧은 표시다음 › 1/2', 'focus on the label shown' );
      await s.page.keyboard.press( 'Enter' ); await settle( s.page );
      await openInfo( s.page, false ); await openInfo( s.page, true );
      assert.match( ( await labels() )[ 0 ].text, /다음 › 1\/2$/, 'opening again starts at the first' );
    }
    finally { await s.context.close(); }
  }
} );

test( 'KIT13 3c V15 no-cover presses through paged labels and measures each where it opens: a long second label that reaches Reset All is reported as "(설명 open, 개념도 2/2): concept … covers PhET control"', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-3c', { truth: t => {
    TWO( t );
    // the labels' top 60 px above Reset All's top, their right edge 30 px into it: the one-line first label ends above it, the long second reaches it
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-right', anchor: { node: 'resetAll', place: 'left', gap: -30 }, dy: -60, maxWidth: 110, fold: true, page: true } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.match( op.detail, /screen 0 fixed 568x320 @start \(설명 open, 개념도 2\/2\): concept \[[^\]]*\] covers PhET control/, op.detail );
} );

// ---- 4 a collapsed toggle: one 「보기」 button that opens the three choices (`collapse`, bsshs-semiconductor 568x320) ----------------------
test( 'KIT13 4a truth: `collapse: true | { side }` (round 14: no place of its own) only in a phone place (portrait, landscape, small, their orbit)', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-right', collapse: true, small: { corner: 'top-right', collapse: { side: 'down' }, orbit: { corner: 'top-right', collapse: true } } } };
  u.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', collapse: { side: 'right' } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.collapse = true; }, /toggle\.collapse goes in a portrait place or a landscape place/ ],
    [ t => { t.toggle.orbit = { corner: 'top-left', collapse: true }; }, /toggle\.orbit\.collapse goes in a portrait place/ ],
    [ t => { t.toggle.landscape.collapse = false; }, /toggle\.landscape\.collapse must be true or \{ side/ ],
    [ t => { t.toggle.landscape.small.collapse.size = 'small'; }, /toggle\.landscape\.small\.collapse: unknown key "size"/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );

/** In-page: the collapsed toggle's state. */
const pickState = () => {
  const p = document.querySelector( '#bsshs-kit-ui .pick' ), g = document.querySelector( '#bsshs-kit-ui .seg' );
  const r = e => { if ( e.hidden || !e.getClientRects().length ) { return null; } const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  return { pick: r( p ), seg: r( g ), expanded: p.getAttribute( 'aria-expanded' ), aria: p.getAttribute( 'aria-label' ), popup: p.getAttribute( 'aria-haspopup' ), mode: window.__bsshsKit.mode,
    focus: document.activeElement ? ( document.activeElement.dataset.m || document.activeElement.className ) : null };
};
test( 'KIT13 4b `collapse: true`: the toggle is one toggleSize 「보기」 button (aria-haspopup, aria-expanded, aria-label with the mode in force); a press opens the three choices beside it toward the display, a choice sets the mode and closes them, a tap outside the kit closes them, the keyboard opens them with the focus on the mode in force and Escape closes them back onto the button; a side object puts them on that side (round 14: no place of their own); 568x320', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-4b', { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: true, orbit: { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: { side: 'down' } } } } }; } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'fixed' );
    let p = await s.page.evaluate( pickState ), at = () => JSON.stringify( p );
    assert.equal( p.seg, null, `closed: no choices ${at()}` );
    assert.ok( p.pick && Math.abs( ( p.pick.right - p.pick.left ) - 44 ) < 0.5 && Math.abs( ( p.pick.bottom - p.pick.top ) - 44 ) < 0.5, `a 44 px button ${at()}` );
    assert.ok( Math.abs( p.pick.right - ( 568 - 2 ) ) < 0.5 && Math.abs( p.pick.top - 4 ) < 0.5, `at its place (2 px from the right edge, 4 from the top) ${at()}` );
    assert.deepEqual( [ p.expanded, p.popup, p.aria ], [ 'false', 'true', '보기 방식 고르기: 지금 고정' ] );
    const tap = async q => { const b = await s.page.evaluate( sel => { const r = document.querySelector( sel ).getBoundingClientRect(); return { x: ( r.left + r.right ) / 2, y: ( r.top + r.bottom ) / 2 }; }, q ); await s.page.touchscreen.tap( b.x, b.y ); await settle( s.page ); };
    await tap( '#bsshs-kit-ui .pick' );
    p = await s.page.evaluate( pickState );
    assert.equal( p.expanded, 'true', at() );
    assert.ok( p.seg && p.seg.right <= p.pick.left - 5 && Math.abs( p.seg.top - p.pick.top ) < 0.5 && p.seg.left >= 0, `beside the button, toward the display ${at()}` );
    await tap( '#bsshs-kit-ui .seg [data-m="flat"]' );
    p = await s.page.evaluate( pickState );
    assert.deepEqual( [ p.mode, p.expanded, p.seg ], [ 'flat', 'false', null ], `a choice sets the mode and closes ${at()}` );
    await setMode( s.page, 'fixed' );
    await tap( '#bsshs-kit-ui .pick' );
    await s.page.touchscreen.tap( 200, 250 ); await settle( s.page );
    p = await s.page.evaluate( pickState );
    assert.equal( p.expanded, 'false', `a tap outside closes ${at()}` );
    // the keyboard
    await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .pick' ).focus() );
    await s.page.keyboard.press( 'Enter' ); await settle( s.page );
    p = await s.page.evaluate( pickState );
    assert.deepEqual( [ p.expanded, p.focus ], [ 'true', 'fixed' ], `open, the focus on the mode in force ${at()}` );
    await s.page.keyboard.press( 'Escape' ); await settle( s.page );
    p = await s.page.evaluate( pickState );
    assert.deepEqual( [ p.expanded, p.focus ], [ 'false', 'pick' ], `Escape closes onto the button ${at()}` );
    // 「돌려 보기」: `side: "down"`, right under the button, their right edge on the button's (round 14)
    await setMode( s.page, 'orbit' );
    await tap( '#bsshs-kit-ui .pick' );
    p = await s.page.evaluate( pickState );
    assert.ok( p.seg && Math.abs( p.seg.right - p.pick.right ) < 0.5 && Math.abs( p.seg.top - ( p.pick.bottom + 6 ) ) < 0.5, `under the button ${at()}` );
    assert.equal( p.aria, '보기 방식 고르기: 지금 돌려 보기' );
  }
  finally { await s.context.close(); }
} );

test( 'KIT13 4c V15 no-cover measures the 「보기」 button ("pick … covers PhET control") and, opened, its choices like the open 「설명」 block (round 14: what the open choices cover is a note, KIT14 4c)', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit13-4c', { truth: t => {
    // the 「보기」 button on Reset All, its choices to its left (round 14: beside the button)
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: -30 }, size: 'small', collapse: { side: 'left' } } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( op.detail, /fixed 568x320 @start: seg /, 'closed, the choices are not shown' );
  assert.match( op.detail, /screen 0 fixed 568x320 @start: pick \[[^\]]*\] covers PhET control/, 'the button itself is measured' );
} );
