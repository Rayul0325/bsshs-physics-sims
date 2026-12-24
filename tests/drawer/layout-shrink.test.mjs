// While the drawer is open the sim is laid out in the space that is left (owner's choice 2026-11-07: the drawer never
// covers the experiment); closed, it is laid out exactly as before (V9 compares the pixels, this test the numbers).
// The mechanism is one instance-level resizeToWindow that calls the sim's own sim.resize(width, height) (drawer/runtime.js,
// applyLayout), so it has to work on every joist generation of the exam sims: the old JS builds (screenIndexProperty:
// blackbody-spectrum, wave-interference) and the newer TS builds (selectedScreenProperty), and with the 3D kit
// (faradays-law), whose canvas follows the display rectangle.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ROOT, OUT, themedBuild, injectTo, fileUrl, contextOptions, drawerReady } from './helpers.mjs';
import { loadTokens } from '../../theme/index.mjs';
import { selectScreen } from '../../tools/compare-layout.mjs';

const tokens = loadTokens();
const SCENE_IDS = JSON.parse( readFileSync( path.join( ROOT, 'data/scene-done.json' ), 'utf8' ) );
let browser;
before( async () => {
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ '--use-angle=swiftshader', '--enable-unsafe-swiftshader' ] } ); // software GL so the 3D kit of faradays-law really runs
} );
after( async () => { await browser?.close(); } );

/** The injected page of `id` (scene first when it has one, like the site), or null without the themed build. */
function build( id, name = id ) {
  const src = themedBuild( id );
  if ( !src ) { return null; }
  let from = src;
  if ( SCENE_IDS.includes( id ) ) {
    mkdirSync( OUT, { recursive: true } ); // inject-scene writes here before injectTo creates the folder (fresh checkout)
    from = path.join( OUT, `layout-${name}-scene.html` );
    const r = spawnSync( process.execPath, [ path.join( ROOT, 'tools/inject-scene.mjs' ), src, id, '--out', from ], { encoding: 'utf8' } );
    assert.equal( r.status, 0, r.stderr );
  }
  return injectTo( from, `layout-${name}.html`, { id, repoRoot: ROOT } );
}

/** In-page: everything the layout test compares. */
function snapshot() {
  const s = phet.joist.sim;
  const rect = e => { if ( !e ) { return null; } const r = e.getBoundingClientRect(); return [ r.left, r.top, r.width, r.height ].map( x => Math.round( x * 100 ) / 100 ); };
  const sc = bsshsDrawer.helpers.screen();
  const v = sc && ( sc.view || sc._view );
  const g = v && v.localToGlobalBounds ? v.localToGlobalBounds( v.layoutBounds ) : null;
  const panel = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.panel' );
  const kit = document.querySelector( '[data-bsshs-kit="canvas"]' );
  return {
    iw: innerWidth, ih: innerHeight, display: [ s.display.width, s.display.height ],
    bounds: [ s.boundsProperty.value.width, s.boundsProperty.value.height ], scale: s.scaleProperty.value,
    screenBounds: s.screenBoundsProperty ? [ s.screenBoundsProperty.value.width, s.screenBoundsProperty.value.height ] : null,
    own: Object.hasOwn( s, 'resizeToWindow' ), dom: rect( s.display.domElement ),
    view: g ? [ g.minX, g.minY, g.maxX, g.maxY ].map( x => Math.round( x * 100 ) / 100 ) : null,
    panel: rect( panel ), kit: rect( kit && getComputedStyle( kit ).display !== 'none' ? kit : null ), layout: bsshsDrawer.layout()
  };
}

// sim.resize() sets display.width/height at once, but scenery writes the display element's CSS size only in the sim's
// next animation frame ("defer to the animation loop for painting"), and the 3D kit copies that rectangle one frame later
// still. On a loaded machine (the full npm test, software GL) one frame can take longer than the settle wait, so a
// predicate on display.width alone let the snapshot read the old element size (dom/kit 848 after closing at 1280).
// Every wait below therefore also requires the drawn page to have caught up with the numbers.
/** The display element and the visible 3D canvas are drawn at the display's size. In-page predicate for waitForFunction. */
function drawnAtDisplaySize() {
  const d = phet.joist.sim.display;
  const r = d.domElement.getBoundingClientRect();
  if ( Math.round( r.width ) !== d.width || Math.round( r.height ) !== d.height ) { return false; }
  const kit = document.querySelector( '[data-bsshs-kit="canvas"]' );
  if ( !kit || getComputedStyle( kit ).display === 'none' ) { return true; }
  const k = kit.getBoundingClientRect();
  return Math.round( k.width ) === d.width && Math.round( k.height ) === d.height;
}
/** The sim fills the window minus the open panel (side mode), drawn. In-page predicate for waitForFunction. */
function laidOutBesidePanel() {
  const p = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.panel' );
  const d = phet.joist.sim.display;
  return p.classList.contains( 'open' ) && d.width === Math.round( innerWidth - p.offsetWidth ) && d.height === innerHeight;
}
/** The sim is back at the window size and the drawer's override is gone. */
function backToWindow() {
  const s = phet.joist.sim;
  return !Object.hasOwn( s, 'resizeToWindow' ) && s.display.width === innerWidth && s.display.height === innerHeight;
}
/**
 * Waits for a state without a fixed sleep (a loaded machine is slow), then for the page to be drawn at that size, then lets
 * a few frames pass; a miss is left to the checks to report.
 */
async function until( page, fn ) {
  await page.waitForFunction( fn, null, { timeout: 20000 } ).catch( () => {} );
  await page.waitForFunction( drawnAtDisplaySize, null, { timeout: 20000 } ).catch( () => {} );
  await page.waitForTimeout( 300 );
}

/**
 * Opens and closes the drawer on a side-mode page and returns every deviation from the contract (empty = all good):
 * open → the sim fills exactly the window minus the panel, nothing of the play area lies under the panel, the 3D canvas
 * follows; a window resize while open keeps that; close → the numbers equal the ones before the first open.
 */
async function sideProblems( page, label ) {
  const e = [];
  const before0 = await page.evaluate( snapshot );
  await page.evaluate( () => bsshsDrawer.open( 'log' ) );
  await until( page, laidOutBesidePanel );
  const open = await page.evaluate( snapshot );
  const panelW = open.panel[ 2 ];
  if ( open.layout.mode !== 'side' ) { e.push( `${label}: mode ${open.layout.mode}` ); }
  if ( open.display[ 0 ] !== Math.round( open.iw - panelW ) || open.display[ 1 ] !== open.ih ) { e.push( `${label}: open display ${open.display} for window ${open.iw}×${open.ih} minus panel ${panelW}` ); }
  if ( open.bounds[ 0 ] !== open.display[ 0 ] ) { e.push( `${label}: sim bounds ${open.bounds} ≠ display ${open.display}` ); }
  if ( !open.own ) { e.push( `${label}: no resize override while open` ); }
  if ( open.panel[ 0 ] < open.display[ 0 ] - 1 ) { e.push( `${label}: the panel (x ${open.panel[ 0 ]}) overlaps the sim (width ${open.display[ 0 ]})` ); }
  if ( open.view && open.view[ 2 ] > open.panel[ 0 ] + 1 ) { e.push( `${label}: the play area reaches x ${open.view[ 2 ]}, under the panel at ${open.panel[ 0 ]}` ); }
  if ( !( open.scale < before0.scale ) ) { e.push( `${label}: scale did not shrink (${before0.scale} → ${open.scale})` ); }
  if ( open.kit && Math.abs( open.kit[ 2 ] - open.display[ 0 ] ) > 1 ) { e.push( `${label}: 3D canvas ${open.kit} does not follow display ${open.display}` ); }
  // the window changes size while the drawer is open
  await page.setViewportSize( { width: open.iw - 120, height: open.ih - 60 } );
  await until( page, laidOutBesidePanel );
  const small = await page.evaluate( snapshot );
  if ( small.display[ 0 ] !== Math.round( small.iw - small.panel[ 2 ] ) || small.display[ 1 ] !== small.ih ) { e.push( `${label}: after a window resize display ${small.display} for ${small.iw}×${small.ih}, panel ${small.panel[ 2 ]}` ); }
  await page.setViewportSize( { width: open.iw, height: open.ih } );
  await until( page, laidOutBesidePanel );
  await page.evaluate( () => bsshsDrawer.close() );
  await until( page, backToWindow );
  const closed = await page.evaluate( snapshot );
  for ( const k of [ 'display', 'bounds', 'scale', 'screenBounds', 'dom', 'view', 'kit' ] ) {
    if ( JSON.stringify( closed[ k ] ) !== JSON.stringify( before0[ k ] ) ) { e.push( `${label}: after closing ${k} is ${JSON.stringify( closed[ k ] )}, was ${JSON.stringify( before0[ k ] )}` ); }
  }
  if ( closed.own ) { e.push( `${label}: the resize override is still installed after closing` ); }
  return e;
}

/**
 * Two open/close rounds on the side-mode page of `id`. `frameDelayMs` holds every animation frame back that long, the way a
 * loaded machine does (one frame of the full npm test with software GL can outlast the settle wait).
 * @param {string} id @param {number} width @param {{ frameDelayMs?: number }} [opts]
 */
async function checkSide( id, width, { frameDelayMs = 0 } = {} ) {
  const file = build( id );
  const context = await browser.newContext( contextOptions( width, 800 ) );
  const page = await context.newPage();
  if ( frameDelayMs ) {
    await page.addInitScript( ms => {
      const raf = window.requestAnimationFrame.bind( window );
      window.requestAnimationFrame = cb => raf( () => setTimeout( () => cb( performance.now() ), ms ) );
    }, frameDelayMs );
  }
  try {
    // setup waits get the same 60 s as drawerReady: in the full npm test (load 25-30) a 2.4 MB page took over the default
    // 30 s to fire "load" and the kit over 30 s to start; these are waits for a state, the checks below are unchanged
    await page.goto( fileUrl( file ), { timeout: 60000 } );
    await drawerReady( page, 60000 );
    await page.waitForTimeout( 1200 );
    if ( SCENE_IDS.includes( id ) ) {
      // the kit runs only on a screen with a scene: a sim that opens on its home screen (wave-interference, bending-light,
      // models-of-the-hydrogen-atom since they joined data/scene-done.json) is taken to its first screen first
      if ( await page.evaluate( () => bsshsDrawer.helpers.isHomeScreen() ) ) {
        await page.evaluate( selectScreen, 0 );
        await page.waitForFunction( () => !bsshsDrawer.helpers.isHomeScreen(), null, { timeout: 60000 } );
        await page.waitForTimeout( 1200 );
      }
      const kitUp = await page.waitForFunction( () => window.__bsshsKit && window.__bsshsKit.active, null, { timeout: 60000 } ).then( () => true, () => false );
      assert.ok( kitUp, `the 3D kit did not start within 60 s: ${JSON.stringify( await page.evaluate( () => ( {
        home: bsshsDrawer.helpers.isHomeScreen(), screen: bsshsDrawer.helpers.screenName(), kit: !!window.__bsshsKit, active: window.__bsshsKit && window.__bsshsKit.active
      } ) ) )}` );
    }
    assert.deepEqual( await sideProblems( page, `${id}@${width}` ), [] );
    if ( SCENE_IDS.includes( id ) ) { assert.ok( await page.evaluate( () => window.__bsshsKit.active ), 'the 3D kit was running through the whole check' ); }
    // a second round gives the same result (open and close are repeatable)
    assert.deepEqual( await sideProblems( page, `${id}@${width} again` ), [] );
  }
  finally { await context.close(); }
}

for ( const [ id, joist ] of [ [ 'blackbody-spectrum', 'old JS joist' ], [ 'wave-interference', 'old JS joist' ], [ 'bending-light', 'newer joist' ],
  [ 'bsshs-photoelectric', 'new sim' ], [ 'models-of-the-hydrogen-atom', 'newer joist' ], [ 'faradays-law', 'newer joist + 3D kit' ] ] ) {
  for ( const width of SCENE_IDS.includes( id ) ? [ 1280 ] : [ 1280, 1600 ] ) {
    test( `open: ${id} (${joist}) is laid out left of the panel at ${width}; closed: back to the original numbers`, { timeout: 180000, skip: themedBuild( id ) ? false : `themed ${id} build missing` }, () => checkSide( id, width ) );
  }
}

// The full npm test failed blackbody-spectrum and faradays-law here ("after closing dom/kit is [0,0,848,800], was
// [0,0,1280,800]") while this file alone passed: the waits trusted display.width, and the element is resized a frame later.
// Holding every frame back 1500 ms reproduces that on any machine; the waits must follow the drawn page, not the numbers.
test( 'slow frames (a loaded machine, every frame 1500 ms late): faradays-law with the 3D kit still opens beside the panel and closes back to the original numbers', { timeout: 180000, skip: themedBuild( 'faradays-law' ) ? false : 'themed faradays-law build missing' }, () => checkSide( 'faradays-law', 1280, { frameDelayMs: 1500 } ) );

test( 'never opened: the sim is not touched at all (no override, window size)', { skip: themedBuild( 'bending-light' ) ? false : 'themed build missing', timeout: 120000 }, async () => {
  const context = await browser.newContext( contextOptions( 1280, 800 ) );
  const page = await context.newPage();
  try {
    await page.goto( fileUrl( build( 'bending-light' ) ) );
    await drawerReady( page, 60000 );
    await page.waitForTimeout( 800 );
    const s = await page.evaluate( snapshot );
    assert.equal( s.own, false );
    assert.deepEqual( s.display, [ 1280, 800 ] );
  }
  finally { await context.close(); }
} );

test( 'mutation: a close that leaves the resize override installed FAILS the restore check', { skip: themedBuild( 'bending-light' ) ? false : 'themed build missing', timeout: 180000 }, async () => {
  const file = build( 'bending-light' );
  const html = readFileSync( file, 'utf8' );
  const guard = 'else { delete sim.resizeToWindow; }';
  assert.equal( html.split( guard ).length, 2, 'the restore line exists once' );
  const mutated = path.join( OUT, 'layout-bending-light-mutant.html' );
  writeFileSync( mutated, html.replace( guard, 'else { /* mutant: override kept */ }' ) );
  const context = await browser.newContext( contextOptions( 1280, 800 ) );
  const page = await context.newPage();
  try {
    await page.goto( fileUrl( mutated ) );
    await drawerReady( page, 60000 );
    await page.waitForTimeout( 800 );
    const problems = await sideProblems( page, 'mutant' );
    assert.ok( problems.some( p => /after closing display|still installed/.test( p ) ), problems.join( ' | ' ) );
  }
  finally { await context.close(); }
} );

test( 'landscape phone (844×390) uses the side panel, narrower than on a desktop, and the sim gets the rest', { skip: themedBuild( 'bending-light' ) ? false : 'themed build missing', timeout: 120000 }, async () => {
  const context = await browser.newContext( { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } );
  const page = await context.newPage();
  try {
    await page.goto( fileUrl( build( 'bending-light' ) ) );
    await drawerReady( page, 60000 );
    await page.waitForTimeout( 800 );
    assert.deepEqual( await sideProblems( page, 'landscape' ), [] );
    await page.evaluate( () => bsshsDrawer.open( 'log' ) );
    await until( page, laidOutBesidePanel );
    const s = await page.evaluate( snapshot );
    assert.equal( s.layout.mode, 'side' );
    const share = Math.max( Number.parseFloat( tokens.drawer.widthMin ), Number.parseFloat( tokens.drawer.widthShare ) / 100 * s.iw );
    assert.ok( s.panel[ 2 ] <= share + 1 && s.panel[ 2 ] < Number.parseFloat( tokens.drawer.width ), `panel ${s.panel[ 2 ]}px` );
  }
  finally { await context.close(); }
} );
