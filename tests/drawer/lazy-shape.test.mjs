// The closed 수업 서랍 button's obstacle walk (drawer/runtime.js buttonObstacles) is read-only, and that includes the shapes scenery
// builds only on demand: Circle and Line make and keep `_shape` the first time `shape` / getShape() is read. The 3D kit tells a
// truth node by its kind (kit3d/runtime/sim.mjs resolveNode), so when the walk read `k.shape` the kind of bsshs-polarization's
// rim Circle changed after the button was placed and the scene stayed 2D after going home and back (V15 home-back, 2026-11-12).
// Needs the themed build ($BSSHS_BUILD_DIR or build/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openSim } from '../../tools/lib/page-control.mjs';
import { goScreen } from '../../tools/lib/scene-page.mjs';
import { themedBuild, injectTo, OUT, drawerReady, ROOT } from './helpers.mjs';

const ID = 'bsshs-polarization';
/** rim1 of screen 0 in the scene's truth.json: a Circle whose shape is not built on the plain page. */
const RIM = JSON.parse( readFileSync( path.join( ROOT, 'scenes', ID, 'truth.json' ), 'utf8' ) ).screens.find( s => s.index === 0 ).nodes.rim1.path;
/** The runtime line before the fix (the mutation): reading `k.shape` builds a Circle's shape. */
const FIXED = "typeof k.getShape !== 'function' ) { return false; }";
const OLD = '!( k.shape || k.getShape ) ) { return false; }';

/** In-page: paths (below the display root) of every Circle / Line whose lazily built shape exists now, and rim1's state. */
function lazyShapes( rim ) {
  const sim = window.phet.joist.sim;
  const built = [];
  let lazy = 0;
  const walk = ( n, p ) => {
    if ( '_radius' in n || '_x1' in n ) { lazy++; if ( n._shape !== null && n._shape !== undefined ) { built.push( p.join( '/' ) ); } }
    n.children.forEach( ( c, i ) => walk( c, [ ...p, i ] ) );
  };
  walk( sim.display.rootNode, [] );
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  let r = list[ 0 ].view;
  for ( const i of rim ) { r = r && r.children[ i ]; }
  return { built, lazy, rimIsCircle: !!r && '_radius' in r, rimBuilt: !!r && r._shape !== null };
}

/** Opens `file` on screen 0, places the drawer button when there is one, and returns lazyShapes. */
async function measure( browser, file, drawer ) {
  const sim = await openSim( browser, file, { width: 1280, height: 800, deterministic: false, settle: 300, timeout: 120000 } );
  try {
    if ( drawer ) { await drawerReady( sim.page, 60000 ); }
    await goScreen( sim.page, 0 );
    if ( drawer ) {
      await sim.page.evaluate( () => window.bsshsDrawer.placeButton() );
      await sim.page.waitForTimeout( 1500 ); // the runtime's own periodic placement runs too
      assert.notEqual( await sim.page.evaluate( () => window.bsshsDrawer.buttonRect() ), null, 'the drawer button is there' );
    }
    return await sim.page.evaluate( lazyShapes, RIM );
  }
  finally { await sim.context.close(); }
}

const src = themedBuild( ID );
test( `LS1 ${ID}: placing the closed drawer button builds no Circle/Line shape the plain page does not build; reading k.shape does (mutation)`,
  { skip: src ? false : `themed ${ID} build missing`, timeout: 600000 }, async () => {
    const good = injectTo( src, `${ID}-lazy-shape.html`, { id: ID } );
    const html = readFileSync( good, 'utf8' );
    assert.ok( html.includes( FIXED ), 'the obstacle walk line the mutation replaces is in the injected runtime' );
    const bad = path.join( OUT, `${ID}-lazy-shape-mutated.html` );
    writeFileSync( bad, html.replace( FIXED, OLD ) );
    const { chromium } = await import( 'playwright' );
    const browser = await chromium.launch( { channel: 'chrome', headless: true } );
    try {
      const plain = await measure( browser, src, false );
      assert.ok( plain.lazy > 0 && plain.rimIsCircle, 'the screen has lazily shaped nodes, rim1 among them' );
      assert.equal( plain.rimBuilt, false, 'the plain page never builds rim1\'s shape' );
      const withDrawer = await measure( browser, good, true );
      assert.deepEqual( withDrawer.built, plain.built, 'the drawer builds no lazy shape' );
      assert.equal( withDrawer.rimBuilt, false );
      const mutated = await measure( browser, bad, true );
      assert.equal( mutated.rimBuilt, true, 'mutation: reading k.shape builds rim1\'s shape (the test would catch the old walk)' );
    }
    finally { await browser.close(); }
  } );
