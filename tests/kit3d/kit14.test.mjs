// The kit additions of round 14 (the round-13 adoption: the opened caption on a short phone held sideways with no free cell for it;
// kit3d/AGENTS.md, docs/verify.md): one test per fix, named "KIT14 n". Each test is the one that must fail when exactly that fix is
// broken (mutation check). Pure parts run on plain data; the rest on the real faradays-law build with the fixture scene of
// tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, ROOT, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { validateTruth } from '../../kit3d/truth.mjs';
import { CAPTION_TEXT } from '../../kit3d/runtime/ui.mjs';
import { BACKDROP_RADIUS } from '../../kit3d/runtime/world.mjs';
import { checkSceneOps } from '../../tools/check-scene-ops.mjs';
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
const TWO = t => { t.derived = [ { export: 'fluxScale', concept: '짧은 표시' }, { export: 'fluxScale', concept: '두 번째 표시' } ]; };
const ONE = t => { t.derived = [ { export: 'fluxScale', concept: '짧은 표시' } ]; };

// ---- 1 the opened 「돌려 보기」 caption as the first page of the paged 「개념도」 box (`caption.page`, energy-forms-and-changes 568x320) -----
test( 'KIT14 1a truth: `caption: { page: true }` only where the same place has `concepts.page: true`; a paged caption has no place keys; `page` is a boolean (false keeps the place rules)', () => {
  const u = truthOf( FL );
  const place = () => ( { corner: 'top-left', compact: true, concepts: { corner: 'top-right', fold: true, page: true }, caption: { page: true } } );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { ...place(), orbit: place() } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.landscape.small.caption.page = 1; }, /toggle\.landscape\.small\.caption\.page must be a boolean/ ],
    [ t => { t.toggle.landscape.small.concepts.page = false; }, /toggle\.landscape\.small\.caption\.page goes where the same place has concepts\.page: true/ ],
    [ t => { delete t.toggle.landscape.small.orbit.concepts; }, /toggle\.landscape\.small\.orbit\.caption\.page goes where the same place has concepts\.page: true/ ],
    [ t => { t.toggle.landscape.small.caption.corner = 'top-left'; }, /toggle\.landscape\.small\.caption: a paged caption has no place of its own \(it opens in the concepts box\): drop "corner"/ ],
    [ t => { t.toggle.landscape.small.caption.page = false; }, /toggle\.landscape\.small\.caption\.corner must be one of/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
  // page: false with a place is the round-13 caption place
  const w = JSON.parse( JSON.stringify( u ) ); w.toggle.landscape.small.caption = { corner: 'top-left', dx: 4, page: false };
  assert.equal( validateTruth( w, { id: FL } ).join( '\n' ), '' );
} );

/** In-page: the pages of the concepts box (any element of it) that are shown, and whether the caption's own box is shown. */
const pages = () => {
  const ui = document.querySelector( '#bsshs-kit-ui' ), vis = x => !x.hidden && x.getClientRects().length > 0;
  const cap = ui.querySelector( '.caption' );
  return {
    shown: [ ...ui.querySelector( '.concepts' ).children ].filter( vis ).map( x => ( { tag: x.tagName, text: x.textContent, aria: x.getAttribute( 'aria-label' ), right: Math.round( x.getBoundingClientRect().right ) } ) ),
    count: ui.querySelector( '.concepts' ).children.length,
    captionBox: vis( cap ),
    focus: document.activeElement && document.activeElement.closest( '.concepts' ) ? document.activeElement.textContent : null
  };
};

test( 'KIT14 1b `caption.page: true`: in 「돌려 보기」 「설명」 opens the caption as page 1 of n+1 at the concepts place (no caption box of its own; aria-label 「안내 글 1/3: … 누르면 다음 개념도」, last line 「다음 › 1/3」); a press goes on to the labels (2/3, 3/3) and wraps to the caption, pointer and keyboard (focus follows); in 「고정」 the pages are the labels only (1/2); 568x320', { skip: SKIP_FL, ...T }, async () => {
  const place = () => ( { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-right', maxWidth: 160, fold: true, page: true }, caption: { page: true } } );
  const file = await pageOf( FL, 'kit14-1b', { truth: t => { TWO( t ); t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { ...place(), orbit: place() } } }; } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  const at = p => JSON.stringify( p );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    // 「고정」: the labels only
    await setMode( s.page, 'fixed' );
    await openInfo( s.page, true );
    let p = await s.page.evaluate( pages );
    assert.equal( p.count, 2, `two pages in 「고정」 ${at( p )}` );
    assert.equal( p.shown.length, 1, at( p ) );
    assert.equal( p.shown[ 0 ].aria, '개념도 1/2: 짧은 표시. 누르면 다음 개념도' );
    await openInfo( s.page, false );
    // 「돌려 보기」: folded first, then the caption is page 1 of 3 at the concepts place
    await setMode( s.page, 'orbit' );
    p = await s.page.evaluate( pages );
    assert.deepEqual( [ p.shown, p.captionBox ], [ [], false ], `folded ${at( p )}` );
    await openInfo( s.page, true );
    p = await s.page.evaluate( pages );
    assert.equal( p.count, 3, `n+1 pages ${at( p )}` );
    assert.equal( p.captionBox, false, `no caption box of its own ${at( p )}` );
    assert.equal( p.shown.length, 1, at( p ) );
    assert.equal( p.shown[ 0 ].tag, 'BUTTON' );
    assert.equal( p.shown[ 0 ].text, `${CAPTION_TEXT}다음 › 1/3` );
    assert.equal( p.shown[ 0 ].aria, `안내 글 1/3: ${CAPTION_TEXT}. 누르면 다음 개념도` );
    assert.equal( p.shown[ 0 ].right, 568 - MARGIN, 'at the concepts place (top-right)' );
    // a pointer press: the first label, page 2 of 3
    const box = await s.page.evaluate( () => { const r = [ ...document.querySelector( '#bsshs-kit-ui .concepts' ).children ].find( x => !x.hidden ).getBoundingClientRect(); return { x: ( r.left + r.right ) / 2, y: ( r.top + r.bottom ) / 2 }; } );
    await s.page.touchscreen.tap( box.x, box.y ); await settle( s.page );
    p = await s.page.evaluate( pages );
    assert.equal( p.shown.length, 1 ); assert.equal( p.shown[ 0 ].text, '개념도 · 짧은 표시다음 › 2/3', at( p ) );
    assert.equal( p.shown[ 0 ].aria, '개념도 2/3: 짧은 표시. 누르면 다음 개념도' );
    // the keyboard: 3/3, then back to the caption with the focus on it
    await s.page.evaluate( () => [ ...document.querySelector( '#bsshs-kit-ui .concepts' ).children ].find( x => !x.hidden ).focus() );
    await s.page.keyboard.press( 'Enter' ); await settle( s.page );
    p = await s.page.evaluate( pages );
    assert.equal( p.shown[ 0 ].text, '개념도 · 두 번째 표시다음 › 3/3', at( p ) );
    await s.page.keyboard.press( 'Enter' ); await settle( s.page );
    p = await s.page.evaluate( pages );
    assert.equal( p.shown[ 0 ].text, `${CAPTION_TEXT}다음 › 1/3`, `wrapped to the caption ${at( p )}` );
    assert.equal( p.focus, `${CAPTION_TEXT}다음 › 1/3`, 'focus on the page shown' );
    // back to 「고정」: the caption page is gone again
    await setMode( s.page, 'fixed' );
    await openInfo( s.page, true );
    p = await s.page.evaluate( pages );
    assert.equal( p.count, 2, `labels only again ${at( p )}` );
    assert.equal( p.shown[ 0 ].text, '개념도 · 짧은 표시다음 › 1/2', at( p ) );
  }
  finally { await s.context.close(); }
} );

test( 'KIT14 1c V15 no-cover measures the caption page where it opens: in 「돌려 보기」 with one short label, the long caption page (1/2) that reaches Reset All is reported as "(설명 open): concept caption-page … covers PhET control"; the short label page (2/2) and 「고정」 (one label, no pages) add no line', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit14-1c', { truth: t => {
    ONE( t );
    // the box's top 70 px above Reset All's top, its right edge 30 px into it: the two-line label page ends above it (and above the 「N」
    // label left of it), the four-line caption page reaches it
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', compact: true, size: 'small', concepts: { corner: 'top-right', anchor: { node: 'resetAll', place: 'left', gap: -30 }, dy: -70, maxWidth: 150, fold: true, page: true }, caption: { page: true } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.match( op.detail, /screen 0 orbit 568x320 @start \(설명 open\): concept caption-page \[[^\]]*\] covers PhET control/, op.detail );
  assert.doesNotMatch( op.detail, /개념도 2\/2|fixed [0-9x]+ @start \(설명 open/, op.detail );
} );

// ---- 2 while the collapsed 「보기」 choices are open, the 「고정 시점으로」 / 「설명」 buttons give way (bsshs-laser 568x320) -------------------
/** In-page: the 「보기」 state and, per kit button, its box and whether it is visible (`visibility`) and what a press at its centre hits. */
const giveWay = () => {
  const ui = document.querySelector( '#bsshs-kit-ui' ), r = e => { if ( !e || e.hidden || !e.getClientRects().length ) { return null; } const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const one = sel => {
    const e = ui.querySelector( sel ), b = r( e );
    if ( !b ) { return null; }
    const hit = document.elementFromPoint( ( b.left + b.right ) / 2, ( b.top + b.bottom ) / 2 );
    return { ...b, visible: getComputedStyle( e ).visibility === 'visible', hit: hit ? ( hit.dataset.m || hit.className ) : null };
  };
  return { expanded: ui.querySelector( '.pick' ).getAttribute( 'aria-expanded' ), seg: r( ui.querySelector( '.seg' ) ), back: one( '.back' ), info: one( '.info' ), caption: r( ui.querySelector( '.caption' ) ) };
};
// 「돌려 보기」 on a short phone held sideways: compact, 「설명」 in the toggle's row, the back row placed right under the 「보기」 button (one
// stack gap) and the open choices opening down from the button (round 14 `side`), that is where the row is while they are open
const P2 = { corner: 'top-left', size: 'small', compact: true, info: 'toggle', collapse: { side: 'down' }, back: { corner: 'top-left', dy: 50 } };

test( 'KIT14 2a while the 「보기」 choices are open the 「고정 시점으로」 and 「설명」 buttons are hidden (visibility: they keep their room, so no other kit box moves) and a press there reaches the choices that opened in their place; closed again (a choice, Escape) they are back, and the Escape that closes them does not also leave 「돌려 보기」; 568x320', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit14-2a', { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', size: 'small', collapse: true, orbit: P2 } } }; } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
    await openInfo( s.page, true );
    let p = await s.page.evaluate( giveWay ); const at = () => JSON.stringify( p );
    assert.ok( p.back && p.back.visible && p.back.hit === 'back' && p.info && p.info.visible, `closed: back and 「설명」 shown ${at()}` );
    const was = p;
    await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .pick' ).focus() );
    await s.page.keyboard.press( 'Enter' ); await settle( s.page );
    p = await s.page.evaluate( giveWay );
    assert.equal( p.expanded, 'true', at() );
    assert.ok( p.seg && Math.abs( p.seg.top - p.back.top ) < 0.5 && Math.abs( p.seg.left - p.back.left ) < 0.5, `the choices at the back row's place ${at()}` );
    assert.deepEqual( [ p.back.visible, p.info.visible ], [ false, false ], `back and 「설명」 give way ${at()}` );
    assert.notEqual( p.back.hit, 'back', `a press there reaches the choices ${at()}` );
    for ( const k of [ 'back', 'info', 'caption' ] ) { assert.deepEqual( [ p[ k ].left, p[ k ].top ], [ was[ k ].left, was[ k ].top ], `${k} did not move ${at()}` ); }
    await s.page.keyboard.press( 'Escape' ); await settle( s.page );
    p = await s.page.evaluate( giveWay );
    assert.ok( p.expanded === 'false' && p.back && p.back.visible && p.info.visible && p.back.hit === 'back', `closed by Escape, still in 「돌려 보기」 (the Escape went no further): back again ${at()}` );
    await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .pick' ).click() ); await settle( s.page );
    await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .seg [data-m="orbit"]' ).click() ); await settle( s.page );
    p = await s.page.evaluate( giveWay );
    assert.ok( p.expanded === 'false' && p.back.visible && p.info.visible, `closed by a choice: back again ${at()}` );
  }
  finally { await s.context.close(); }
} );

test( 'KIT14 2b V15 no-cover measures the open choices where the back row gave way and reports no "(보기 open): seg … overlaps kit box back / info" line (a hidden button is not a kit box): the no-cover passes', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit14-2b', { truth: t => {
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', size: 'small', collapse: true, orbit: P2 } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( op.detail, /\(보기 open\): [^;]*kit box (back|info)|\(보기 open\): (back|info) /, op.detail );
  assert.equal( op.ok, true, op.detail );
} );

// ---- 3 the far plane reaches the scenes' studio backdrop on a short display (gravity-force-lab-basics, gases-intro 568x320) -----------
test( 'KIT14 3 the perspective camera\'s far plane reaches everything within BACKDROP_RADIUS (9000) of the world origin at any display height: a sphere of radius 9000 (the scenes\' studio backdrop) is not cut at 568x320 in 「고정」 or zoomed out in 「돌려 보기」 (far >= camera distance + 9000; a corner and the top centre of the display show the same backdrop colour); 1280x800 keeps far = 12 D', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit14-3', { scene: 'backdrop.scene.mjs' } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    const look = async label => {
      await settle( s.page );
      const c = await s.page.evaluate( () => window.__k14Cam );
      assert.ok( c && c.persp && c.far >= c.dist + BACKDROP_RADIUS, `${label}: far ${c && c.far} reaches the back of the backdrop (distance ${c && c.dist} + ${BACKDROP_RADIUS})` );
      // the canvas pixels: a display corner and the top centre are both the backdrop (one flat colour), none is the clear colour
      const rgba = await s.page.evaluate( () => {
        window.__bsshsKit.frameNow(); // the drawing buffer is read in the same task as the frame (no preserveDrawingBuffer)
        const cv = window.__bsshsKit.world.renderer.domElement;
        const g = document.createElement( 'canvas' ); g.width = cv.width; g.height = cv.height; const x = g.getContext( '2d' ); x.drawImage( cv, 0, 0 );
        const at = ( u, v ) => [ ...x.getImageData( Math.round( u * ( cv.width - 1 ) ), Math.round( v * ( cv.height - 1 ) ), 1, 1 ).data ];
        return { corner: at( 0.01, 0.02 ), top: at( 0.5, 0.02 ) };
      } );
      assert.ok( rgba.corner[ 3 ] > 250 && rgba.top[ 3 ] > 250, `${label}: the backdrop drawn at the corner and the top centre ${JSON.stringify( rgba )}` );
      assert.ok( rgba.corner.every( ( v, i ) => Math.abs( v - rgba.top[ i ] ) <= 3 ), `${label}: one backdrop colour ${JSON.stringify( rgba )}` );
      return c;
    };
    await setMode( s.page, 'fixed' );
    await look( '568x320 고정' );
    await setMode( s.page, 'orbit' );
    await s.page.evaluate( () => { window.__bsshsKit.target.zoom = 2.6; } ); await s.page.waitForTimeout( 1200 );
    await look( '568x320 돌려 보기 zoomed out' );
    await setMode( s.page, 'fixed' );
    await s.page.setViewportSize( { width: 1280, height: 800 } ); await settle( s.page );
    const c = await s.page.evaluate( () => window.__k14Cam );
    assert.ok( c.far > c.dist + BACKDROP_RADIUS * 1.02 + 1, `1280x800: far 12 D is larger already and stays ${JSON.stringify( c )}` );
  }
  finally { await s.context.close(); }
} );

// ---- 4 the collapsed 「보기」 choices open right beside the button (bsshs-semiconductor, bsshs-photoelectric, bsshs-laser) -----------------
test( 'KIT14 4a truth: `collapse: true | { side: left|right|up|down }`; the round-13 place keys (corner, dx, dy, fraction, anchor) still load (validated as before) but are ignored', () => {
  const u = truthOf( FL );
  u.toggle = { corner: 'top-left', landscape: { corner: 'top-right', collapse: true, small: { corner: 'top-right', collapse: { side: 'up' }, orbit: { corner: 'top-right', collapse: { corner: 'top-left', dx: 4, fraction: { x: 0.3, y: 0.1 } } } } } };
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ edit, why ] of [
    [ t => { t.toggle.landscape.small.collapse.side = 'middle'; }, /toggle\.landscape\.small\.collapse\.side must be one of left, right, up, down/ ],
    [ t => { t.toggle.landscape.small.orbit.collapse.corner = 'middle'; }, /toggle\.landscape\.small\.orbit\.collapse\.corner must be one of [^\n]*ignored since round 14: drop it/ ],
    [ t => { t.toggle.landscape.small.collapse.size = 'small'; }, /toggle\.landscape\.small\.collapse: unknown key "size"/ ],
    [ t => { t.toggle.landscape.collapse = 'left'; }, /toggle\.landscape\.collapse must be true or \{ side: left\|right\|up\|down \}/ ]
  ] ) {
    const v = JSON.parse( JSON.stringify( u ) ); edit( v );
    assert.match( validateTruth( v, { id: FL } ).join( '\n' ), why );
  }
} );

/** In-page: the 「보기」 button, the open choices and the side the kit chose. */
const pickBoxes = () => {
  const r = e => { if ( !e || e.hidden || !e.getClientRects().length ) { return null; } const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const seg = document.querySelector( '#bsshs-kit-ui .seg' ), d = window.phet.joist.sim.display.domElement.getBoundingClientRect();
  return { pick: r( document.querySelector( '#bsshs-kit-ui .pick' ) ), seg: r( seg ), side: seg.getAttribute( 'data-side' ), concept: r( document.querySelector( '#bsshs-kit-ui .concept' ) ), display: { left: d.left, top: d.top, right: d.right, bottom: d.bottom } };
};
const openPick = async page => { await page.evaluate( () => { const b = document.querySelector( '#bsshs-kit-ui .pick' ); if ( b.getAttribute( 'aria-expanded' ) !== 'true' ) { b.click(); } } ); await settle( page ); };

test( 'KIT14 4b `collapse: true` opens the choices right beside the button (6 px off it, edge-aligned with the corner) on the side with room: toward the display\'s inside first (top-right button → left, top edges level; bottom-left button → right, bottom edges level), and past a kit box there to the next side (a 「개념도」 box left of the button → down, right edges level); `side` chooses; a round-13 place is ignored; 568x320', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, small, check, derived = null ) => {
    const file = await pageOf( FL, `kit14-4b-${name}`, { truth: t => { if ( derived ) { derived( t ); } t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small } }; } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'fixed' );
      await openPick( s.page );
      const p = await s.page.evaluate( pickBoxes );
      assert.ok( p.pick && p.seg, `${name}: open ${JSON.stringify( p )}` );
      check( p, `${name}: ${JSON.stringify( p )}` );
    }
    finally { await s.context.close(); }
  };
  const near = ( a, b ) => Math.abs( a - b ) < 0.5;
  await run( 'top-right', { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: true }, ( p, at ) => {
    assert.equal( p.side, 'left', at ); assert.ok( near( p.seg.right, p.pick.left - 6 ) && near( p.seg.top, p.pick.top ), `left of the button, top edges level ${at}` );
  } );
  // room on both sides (a top-left button 200 px in): toward the display's inside, right
  await run( 'middle', { corner: 'top-left', dx: 200, dy: 0, size: 'small', collapse: true }, ( p, at ) => {
    assert.equal( p.side, 'right', at ); assert.ok( near( p.seg.left, p.pick.right + 6 ) && near( p.seg.top, p.pick.top ), `right of the button ${at}` );
  } );
  await run( 'bottom-left', { corner: 'bottom-left', dx: 0, dy: 30, size: 'small', collapse: true }, ( p, at ) => {
    assert.equal( p.side, 'right', at ); assert.ok( near( p.seg.left, p.pick.right + 6 ) && near( p.seg.bottom, p.pick.bottom ), `right of the button, bottom edges level ${at}` );
  } );
  // a 「개념도」 box with a place of its own just left of the button: the choices go down instead
  await run( 'past-concept', { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: true, concepts: { corner: 'top-right', dx: 40, dy: -8, maxWidth: 120 } }, ( p, at ) => {
    assert.ok( p.concept, `the label shown ${at}` );
    assert.equal( p.side, 'down', at ); assert.ok( near( p.seg.top, p.pick.bottom + 6 ) && near( p.seg.right, p.pick.right ), `under the button, right edges level ${at}` );
  }, ONE );
  // a round-13 place far from the button is ignored: beside the button as with `true`
  await run( 'legacy-place', { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: { corner: 'top-left', dx: 100, dy: 40 } }, ( p, at ) => {
    assert.equal( p.side, 'left', at ); assert.ok( near( p.seg.right, p.pick.left - 6 ) && near( p.seg.top, p.pick.top ), `beside the button, not at the old place ${at}` );
  } );
  await run( 'side-up', { corner: 'bottom-left', dx: 0, dy: 30, size: 'small', collapse: { side: 'up' } }, ( p, at ) => {
    assert.equal( p.side, 'up', at ); assert.ok( near( p.seg.bottom, p.pick.top - 6 ) && near( p.seg.left, p.pick.left ), `above the button, left edges level ${at}` );
  } );
} );

test( 'KIT14 4c V15 no-cover: what the open 「보기」 choices cover is a NOTE ("(보기 open): seg … covers PhET control" in `notes`, not in the failures), while the closed button ("pick … covers PhET control") and the open choices over another kit box ("(보기 open): seg … overlaps kit box concept") still fail', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit14-4c', { truth: t => {
    ONE( t );
    // the 「보기」 button on Reset All, its choices to its left over the 「N」 label; a 「개념도」 box 60 px left of Reset All, where they open
    t.screens[ 0 ].toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: -30 }, size: 'small', collapse: { side: 'left' },
      concepts: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: 60 }, maxWidth: 70 } } } };
  } } );
  const op = ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  const notes = ( op.notes || [] ).join( '; ' );
  assert.match( notes, /screen 0 fixed 568x320 @start \(보기 open\): seg \[[^\]]*\] covers PhET control/, `notes: ${notes}\ndetail: ${op.detail}` );
  assert.doesNotMatch( op.detail, /\(보기 open\): seg \[[^\]]*\] covers/, op.detail );
  assert.match( op.detail, /screen 0 fixed 568x320 @start: pick \[[^\]]*\] covers PhET control/, op.detail );
  assert.match( op.detail, /screen 0 fixed 568x320 @start \(보기 open\): (seg \[[^\]]*\] overlaps kit box concept|concept \[[^\]]*\] overlaps kit box seg)/, op.detail );
} );
