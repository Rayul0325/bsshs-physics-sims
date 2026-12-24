// V9 with a 3D scene: the closed open button paints in its own compositing layer (drawer/drawer.css .open-btn will-change),
// so outside its box the page is rastered exactly as without the drawer. Painted into the page's own layer, it changed one
// anti-aliased corner pixel of the 3D kit's 「보기」 toggle by 1/255 (geometric-optics 렌즈·거울 and faradays-electromagnetic-lab
// 발전기 at 390, verify 2026-11-12: V9 25/28). The second test is that comparison itself on a real scene + drawer page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { ROOT, OUT, FIX, themedBuild, injectTo, fileUrl, contextOptions, launch, drawerReady } from './helpers.mjs';

const run = promisify( execFile );
const SCENE_IDS = JSON.parse( readFileSync( path.join( ROOT, 'data/scene-done.json' ), 'utf8' ) );
const GO = 'geometric-optics';
const GO_SRC = SCENE_IDS.includes( GO ) ? themedBuild( GO ) : null;
const SKIP_GO = GO_SRC ? false : `themed ${GO} build missing or ${GO} not in data/scene-done.json`;
const FIX_OPTS = { id: 'fake-sim', repoRoot: ROOT, adapterDir: path.join( FIX, 'adapters/fake' ), lessonsFile: path.join( FIX, 'lessons/fake-sim.json' ) };

let browser;
before( async () => { browser = await launch(); } );
after( async () => { await browser?.close(); } );

/** The composited layers of the page (CDP LayerTree), after two frames. @param {import('playwright').Page} page */
async function layers( page ) {
  const cdp = await page.context().newCDPSession( page );
  const got = new Promise( res => cdp.on( 'LayerTree.layerTreeDidChange', e => { if ( e.layers ) { res( e.layers ); } } ) );
  await cdp.send( 'LayerTree.enable' );
  await page.evaluate( () => new Promise( r => requestAnimationFrame( () => requestAnimationFrame( r ) ) ) );
  const list = await Promise.race( [ got, new Promise( res => setTimeout( () => res( null ), 10000 ) ) ] );
  await cdp.detach();
  return list || [];
}

for ( const width of [ 1280, 390 ] ) {
  test( `V9 button layer: the closed open button is its own compositing layer at ${width}`, { timeout: 120000 }, async () => {
    const file = injectTo( path.join( FIX, 'fake-sim.html' ), 'button-layer-fake-sim.html', FIX_OPTS );
    const context = await browser.newContext( contextOptions( width ) );
    const page = await context.newPage();
    try {
      await page.goto( fileUrl( file ) );
      await drawerReady( page );
      const btn = await page.evaluate( () => {
        const b = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.open-btn' );
        const r = b.getBoundingClientRect();
        return { w: Math.round( r.width ), h: Math.round( r.height ), willChange: getComputedStyle( b ).willChange };
      } );
      assert.equal( btn.willChange, 'transform' );
      const own = ( await layers( page ) ).filter( l => l.drawsContent && Math.round( l.width ) === btn.w && Math.round( l.height ) === btn.h );
      assert.ok( own.length >= 1, `no composited layer of the open button's size ${btn.w}×${btn.h}` );
    }
    finally { await context.close(); }
  } );
}

test( `V9 with a 3D scene: ${GO} at 390 with the closed drawer equals the scene-only page on every screen (button excluded)`, { skip: SKIP_GO, timeout: 600000 }, async () => {
  const sceneOnly = path.join( OUT, `button-layer-${GO}-scene.html` );
  const s = spawnSync( process.execPath, [ path.join( ROOT, 'tools/inject-scene.mjs' ), GO_SRC, GO, '--out', sceneOnly ], { encoding: 'utf8' } );
  assert.equal( s.status, 0, s.stderr );
  const withDrawer = injectTo( sceneOnly, `button-layer-${GO}-drawer.html`, { id: GO, repoRoot: ROOT } );
  let code = 0, out;
  try { ( { stdout: out } = await run( process.execPath, [ 'tools/compare-layout.mjs', withDrawer, sceneOnly, '--width', '390', '--all-screens', '--pause-clock', '--seed-random', '--exclude-button' ], { cwd: ROOT, maxBuffer: 64 << 20, timeout: 540000 } ) ); }
  catch ( e ) { if ( typeof e.code !== 'number' ) { throw e; } code = e.code; out = e.stdout; }
  const rep = JSON.parse( out );
  assert.ok( rep.screens && rep.screens.length >= 3, out.slice( 0, 400 ) ); // home + 렌즈 + 거울
  assert.deepEqual( rep.screens.filter( x => x.diffPixels ).map( x => `${x.name}: ${x.diffPixels}px at ${JSON.stringify( x.diffBox )}` ), [] );
  assert.equal( code, 0 );
} );
