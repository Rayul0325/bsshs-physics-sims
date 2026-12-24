// Phones (390 px, portrait): the bottom sheet opens at half height and the sim is laid out in the space above it, so
// the experiment stays fully visible and nothing is covered (owner's choice 2026-11-07, replacing the old rule that the
// sheet overlays a sim that is never re-laid out). Dragging the header up (or the size button) makes the sheet taller
// (the sim keeps the half layout; the taller sheet then covers it on purpose), dragging it down far enough closes it, and
// closing puts the sim back exactly (the pixel proof of the closed state is V9, compare-layout).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ROOT, themedBuild, injectTo, fileUrl, contextOptions, launch, drawerReady } from './helpers.mjs';
import { loadTokens } from '../../theme/index.mjs';

const tokens = loadTokens();
const SHOTS = path.join( ROOT, 'build/screenshots/FX1' );
let browser;
before( async () => { browser = await launch(); } );
after( async () => { await browser?.close(); } );

/** In-page: the sim's layout (display size, bounds and the selected ScreenView's global bounds). */
function simLayout() {
  const s = phet.joist.sim;
  const sc = bsshsDrawer.helpers.screen();
  const v = sc && ( sc.view || sc._view );
  const g = v && v.localToGlobalBounds ? v.localToGlobalBounds( v.layoutBounds ) : null;
  const d = s.display || phet.joist.display;
  return { display: [ d.width, d.height ], scale: s.scaleProperty ? s.scaleProperty.value : null, view: g ? [ g.minX, g.minY, g.maxX, g.maxY ].map( x => Math.round( x * 100 ) / 100 ) : null };
}

/** In-page: the sheet's rectangle, the window and the drawer's layout state. */
function sheetState() {
  const root = document.getElementById( 'bsshs-drawer-host' ).shadowRoot;
  const p = root.querySelector( '.panel' ).getBoundingClientRect();
  const head = root.querySelector( '.head' ).getBoundingClientRect();
  const btn = root.querySelector( '.open-btn' );
  return { top: p.top, height: p.height, ih: innerHeight, iw: innerWidth, dpr: devicePixelRatio, layout: bsshsDrawer.layout(), button: bsshsDrawer.buttonRect(),
           buttonHidden: getComputedStyle( btn ).visibility === 'hidden', head: { x: head.x, y: head.y, w: head.width, h: head.height } };
}

/**
 * In-page: pixel statistics of the rows above `top` (device px), skipping the `skip` box.
 * @param {{ png: string, top: number, skip: { x: number, y: number, w: number, h: number } }} a
 */
async function stats( { png, top, skip } ) {
  const im = new Image();
  await new Promise( ( res, rej ) => { im.onload = res; im.onerror = rej; im.src = png; } );
  const c = document.createElement( 'canvas' );
  c.width = im.width; c.height = im.height;
  const ctx = c.getContext( '2d' );
  ctx.drawImage( im, 0, 0 );
  const d = ctx.getImageData( 0, 0, im.width, Math.min( top, im.height ) ).data;
  const counts = new Map();
  let n = 0;
  for ( let y = 0; y < Math.min( top, im.height ); y++ ) {
    for ( let x = 0; x < im.width; x++ ) {
      if ( x >= skip.x && x < skip.x + skip.w && y >= skip.y && y < skip.y + skip.h ) { continue; }
      const i = ( y * im.width + x ) * 4;
      const k = ( d[ i ] << 16 ) | ( d[ i + 1 ] << 8 ) | d[ i + 2 ];
      counts.set( k, ( counts.get( k ) || 0 ) + 1 );
      n++;
    }
  }
  const dominant = Math.max( 0, ...counts.values() );
  return { pixels: n, colors: counts.size, otherFraction: n ? 1 - dominant / n : 0 };
}

/** Waits (no fixed sleep: a loaded machine is slow) until the sim fills the window above the open half sheet. */
async function untilSheetLayout( page ) {
  await page.waitForFunction( () => {
    const p = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.panel' );
    return p.classList.contains( 'open' ) && phet.joist.sim.display.height === Math.round( innerHeight - p.offsetHeight );
  }, null, { timeout: 20000 } ).catch( () => {} );
  await page.waitForTimeout( 400 );
}

/** Opens `file` at 390, optionally runs `pre`, opens the sheet and measures what shows above it. */
async function openSheet( file, pre ) {
  const context = await browser.newContext( contextOptions( 390 ) );
  const page = await context.newPage();
  await page.goto( fileUrl( file ) );
  await drawerReady( page, 60000 );
  if ( pre ) { await page.evaluate( pre ); }
  await page.waitForTimeout( 800 );
  const before0 = await page.evaluate( simLayout );
  await page.evaluate( () => bsshsDrawer.open( 'log' ) );
  await untilSheetLayout( page );
  return { context, page, before0, after0: await page.evaluate( simLayout ), g: await page.evaluate( sheetState ) };
}

const vh = ( v, ih ) => Number.parseFloat( v ) / 100 * ih;
const WI = themedBuild( 'wave-interference' );
const GEN = themedBuild( 'generator' );

for ( const [ id, src, label, pre ] of [
  [ 'wave-interference', WI, 'home screen', null ],
  [ 'wave-interference', WI, '슬릿 screen', () => { const s = phet.joist.sim; s.showHomeScreenProperty.value = false; s.screenIndexProperty.value = 2; } ],
  [ 'generator', GEN, 'single screen', null ]
] ) {
  test( `390 sheet open: ${id} (${label}) is laid out above the half-height sheet, fully visible, and comes back when closed`, { skip: src ? false : `themed ${id} build missing`, timeout: 180000 }, async () => {
    const file = injectTo( src, `sheet-${id}.html`, { id, repoRoot: ROOT } );
    const { context, page, before0, after0, g } = await openSheet( file, pre );
    try {
      assert.equal( g.layout.mode, 'sheet' );
      assert.equal( g.layout.snap, 'half' );
      assert.ok( Math.abs( g.height - vh( tokens.drawer.sheetHeight, g.ih ) ) <= 1, `sheet ${g.height}px, expected ${tokens.drawer.sheetHeight}` );
      assert.ok( Math.abs( g.top + g.height - g.ih ) <= 1, 'the sheet sits on the bottom edge' );
      // the sim has the window above the sheet: same width, the height that is left
      assert.equal( after0.display[ 0 ], g.iw );
      assert.ok( Math.abs( after0.display[ 1 ] - ( g.ih - g.height ) ) <= 1, `sim height ${after0.display[ 1 ]}, expected ${g.ih - g.height}` );
      assert.notDeepEqual( after0.display, before0.display, 'the sim was re-laid out for the sheet' );
      if ( after0.view ) { assert.ok( after0.view[ 3 ] <= g.top + 1, `the play area reaches y ${after0.view[ 3 ]}, under the sheet at ${g.top}` ); }
      assert.ok( g.buttonHidden, 'the open button gives way to the sheet' );
      // pixels above the sheet are the experiment, not a blank letterbox
      const shot = id === 'wave-interference' && pre ? path.join( SHOTS, 'wave-interference-390-sheet-open.png' ) : null;
      if ( shot ) { ( await import( 'node:fs' ) ).mkdirSync( SHOTS, { recursive: true } ); }
      const buf = await page.screenshot( { type: 'png', ...( shot ? { path: shot } : {} ) } );
      const b = g.button;
      const skip = { x: Math.floor( b.x * g.dpr ) - 2, y: Math.floor( b.y * g.dpr ) - 2, w: Math.ceil( b.width * g.dpr ) + 4, h: Math.ceil( b.height * g.dpr ) + 4 };
      const st = await page.evaluate( stats, { png: `data:image/png;base64,${buf.toString( 'base64' )}`, top: Math.floor( g.top * g.dpr ), skip } );
      assert.ok( st.pixels > 0 );
      assert.ok( st.colors > 16 && st.otherFraction > 0.02, `pixels above the sheet look blank: ${JSON.stringify( st )} (sheet top ${g.top}px, sim view ${JSON.stringify( after0.view )})` );
      // closing: exactly the layout from before the first open
      await page.evaluate( () => bsshsDrawer.close() );
      await page.waitForFunction( () => !Object.hasOwn( phet.joist.sim, 'resizeToWindow' ) && phet.joist.sim.display.height === innerHeight, null, { timeout: 20000 } ).catch( () => {} );
      await page.waitForTimeout( 400 );
      assert.deepEqual( await page.evaluate( simLayout ), before0, 'closing puts the sim back' );
    }
    finally { await context.close(); }
  } );
}

test( '390 sheet: taller by the size button and by dragging the header; dragging far down closes it; the sim keeps the half layout meanwhile', { skip: WI ? false : 'themed wave-interference build missing', timeout: 180000 }, async () => {
  const file = injectTo( WI, 'sheet-wave-interference.html', { id: 'wave-interference', repoRoot: ROOT } );
  const { context, page, before0, after0, g } = await openSheet( file, null );
  try {
    // the size button (keyboard and screen-reader route) toggles half <-> tall
    await page.evaluate( () => document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '[data-act="size"]' ).click() );
    await page.waitForTimeout( 500 );
    let now = await page.evaluate( sheetState );
    assert.equal( now.layout.snap, 'full' );
    assert.ok( Math.abs( now.height - vh( tokens.drawer.sheetFullHeight, g.ih ) ) <= 1, `tall sheet ${now.height}px` );
    assert.deepEqual( await page.evaluate( simLayout ), after0, 'the sim keeps the half layout while the sheet is tall' );
    // a re-layout while the sheet is tall (what the sim does on every window change) still uses the half-sheet space
    await page.evaluate( () => phet.joist.sim.resizeToWindow() );
    await page.waitForTimeout( 400 );
    assert.deepEqual( await page.evaluate( simLayout ), after0, 'a window change while the sheet is tall keeps the half layout' );
    await page.evaluate( () => document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '[data-act="size"]' ).click() );
    await page.waitForTimeout( 500 );
    assert.equal( ( await page.evaluate( sheetState ) ).layout.snap, 'half' );
    // drag the header up: it follows the pointer, then snaps to tall
    const grab = { x: g.head.x + g.head.w * 0.55, y: g.head.y + g.head.h / 2 };
    await page.mouse.move( grab.x, grab.y );
    await page.mouse.down();
    await page.mouse.move( grab.x, grab.y - 60, { steps: 4 } );
    const mid = await page.evaluate( sheetState );
    assert.ok( mid.height > g.height + 30, `the sheet follows the finger (${mid.height}px)` );
    await page.mouse.move( grab.x, grab.y - 220, { steps: 6 } );
    await page.mouse.up();
    await page.waitForTimeout( 500 );
    now = await page.evaluate( sheetState );
    assert.equal( now.layout.snap, 'full' );
    assert.ok( Math.abs( now.height - vh( tokens.drawer.sheetFullHeight, g.ih ) ) <= 1 );
    // drag it down far below the closing height: closed, and the sim is back
    const head2 = now.head;
    await page.mouse.move( head2.x + head2.w * 0.55, head2.y + head2.h / 2 );
    await page.mouse.down();
    await page.mouse.move( head2.x + head2.w * 0.55, head2.y + head2.h / 2 + 600, { steps: 8 } );
    await page.mouse.up();
    await page.waitForFunction( () => !bsshsDrawer.isOpen() && !Object.hasOwn( phet.joist.sim, 'resizeToWindow' ) && phet.joist.sim.display.height === innerHeight, null, { timeout: 20000 } ).catch( () => {} );
    await page.waitForTimeout( 400 );
    assert.equal( ( await page.evaluate( sheetState ) ).layout.open, false );
    assert.deepEqual( await page.evaluate( simLayout ), before0 );
    // a tap on the header (no movement) changes nothing
    await page.evaluate( () => bsshsDrawer.open( 'log' ) );
    await untilSheetLayout( page );
    const h3 = ( await page.evaluate( sheetState ) ).head;
    await page.mouse.click( h3.x + h3.w * 0.55, h3.y + h3.h / 2 );
    await page.waitForTimeout( 300 );
    assert.equal( ( await page.evaluate( sheetState ) ).layout.snap, 'half' );
  }
  finally { await context.close(); }
} );
