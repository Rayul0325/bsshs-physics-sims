// The kit in a real browser, on real themed PhET builds (faradays-law, wave-interference = old joist, circuit-construction-kit-dc =
// new joist) with the tiny fixture scenes of tests/kit3d/fixtures. Builds come from build/ (npm run build-everything).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT, FIXTURE_SCENES, makeScenes, scenePage, skipFor, themedBuild } from './helpers.mjs';
import { checkSceneTruth } from '../../tools/check-scene-truth.mjs';
import { checkScenePerf } from '../../tools/check-scene-perf.mjs';
import { checkSceneOps } from '../../tools/check-scene-ops.mjs';
import { checkSceneDerive } from '../../tools/check-scene-derive.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { compareSim } from '../../tools/compare-bounds.mjs';
import { TRANSPARENT_BG } from '../../tools/lib/scene-core.mjs';

const run = promisify( execFile );
const SKIP_FL = skipFor( 'faradays-law' );
const SKIP_WI = skipFor( 'wave-interference' );
const SKIP_CCK = skipFor( 'circuit-construction-kit-dc' );
const T = { timeout: 15 * 60 * 1000 };
let browser;

before( async () => {
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );

const truthOpts = ( page, extra = {} ) => ( { target: page, id: null, cases: null, quiet: true, ...extra } );

test( 'a fixture scene boots on a real build: canvas behind a transparent display, the 2D art hidden, the scene reports where it is', { skip: SKIP_FL, ...T }, async () => {
  const page = await scenePage( 'boot', 'faradays-law', FIXTURE_SCENES );
  const { page: p, errors, context, warnings } = await openScenePage( browser, page );
  try {
    await goScreen( p, 0 );
    const r = await p.evaluate( () => ( { state: window.__bsshsKit.state(), report: window.__bsshsKit.report(), attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ),
      bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor, hidden: window.__bsshsKit.hidden(), canvas: !!document.querySelector( '[data-bsshs-kit="canvas"]' ),
      ui: [ ...document.querySelectorAll( '#bsshs-kit-ui .seg button' ) ].map( b => b.textContent ), external: performance.getEntriesByType( 'resource' ).map( e => e.name ).filter( n => /^https?:/.test( n ) ) } ) );
    assert.equal( r.state.active, true );
    assert.equal( r.state.fallback, null );
    assert.equal( r.bg, TRANSPARENT_BG );
    assert.ok( r.attr && r.canvas && r.hidden >= 1 );
    assert.deepEqual( r.ui, [ '고정', '돌려 보기', '2D' ] );
    assert.ok( r.report.magnet && Number.isFinite( r.report.magnet.x ) );
    assert.deepEqual( r.external, [], 'no other-origin request' );
    assert.deepEqual( errors, [] );
    assert.deepEqual( warnings.filter( w => /bsshs-kit/.test( w ) ), [], 'no fallback warning when everything resolves' );
  }
  finally { await context.close(); }
} );

test( 'V13 holds on the fixture; GUARD truth row altered: a changed row must fail', { skip: SKIP_FL, ...T }, async () => {
  const good = await scenePage( 'v13-good', 'faradays-law', FIXTURE_SCENES );
  const r = await checkSceneTruth( truthOpts( good ) );
  assert.deepEqual( r.problems, [] );
  assert.equal( r.ok, true, JSON.stringify( r.rows ) );
  assert.equal( r.rowsChecked, 1 );
  assert.ok( r.states >= 3 );
  for ( const [ name, edit ] of [
    [ 'ref', t => { t.screens[ 0 ].objects[ 0 ].ref = 'minX'; } ],
    [ 'node', t => { t.screens[ 0 ].objects[ 0 ].node = 'magnetGroup'; } ]
  ] ) {
    const dir = makeScenes( `v13-altered-${name}`, 'faradays-law', { truth: edit } );
    const bad = await checkSceneTruth( truthOpts( await scenePage( `v13-altered-${name}`, 'faradays-law', dir ) ) );
    assert.equal( bad.ok, false, `altering ${name} must fail V13` );
    assert.ok( bad.rows.some( x => !x.ok ), `${name}: a row fails` );
  }
  // a scene that draws the object 30 px away from where the PhET node is
  const off = makeScenes( 'v13-offset', 'faradays-law', { scene: 'offset.scene.mjs' } );
  const o = await checkSceneTruth( truthOpts( await scenePage( 'v13-offset', 'faradays-law', off ) ) );
  assert.equal( o.ok, false, 'a 30 px offset must fail V13' );
  assert.ok( Number( /worst (\d+\.\d+) px/.exec( JSON.stringify( o.rows ) )[ 1 ] ) >= 30, 'the reported distance is at least the 30 node units the box was moved' );
} );

test( 'GUARD missing object / unregistered mover: a scene that does not register its object, or moves one without a truth row, fails V13', { skip: SKIP_FL, ...T }, async () => {
  for ( const [ name, scene, re ] of [
    [ 'no-register', 'no-register.scene.mjs', /not registered|no object/ ],
    [ 'missing-object', 'missing-object.scene.mjs', /scene reports no object/ ],
    [ 'ghost', 'unregistered-mover.scene.mjs', /moves with the model but is not registered/ ]
  ] ) {
    const dir = makeScenes( `v13-${name}`, 'faradays-law', { scene } );
    const r = await checkSceneTruth( truthOpts( await scenePage( `v13-${name}`, 'faradays-law', dir ) ) );
    assert.equal( r.ok, false, `${name} must fail V13` );
    assert.match( JSON.stringify( [ r.problems, r.rows ] ), re, name );
  }
} );

test( 'GUARD model write attempted: the kit never writes to the PhET model (source scan + a setter spy while a scene runs and a scene that does write is caught)', { skip: SKIP_FL, ...T }, async () => {
  // (1) the runtime sources contain no assignment to a Property value and no .set( call on a model
  const dir = path.join( ROOT, 'kit3d', 'runtime' );
  for ( const f of readdirSync( dir ) ) {
    const src = readFileSync( path.join( dir, f ), 'utf8' ).replace( /\/\*[\s\S]*?\*\//g, '' ).replace( /(^|[^:])\/\/.*$/gm, '$1' );
    assert.ok( !/\.value\s*=[^=]/.test( src ), `${f} assigns to .value` );
    assert.ok( !/\bmodel\b[^;\n]*\.(set|reset)\s*\(/.test( src ), `${f} calls set/reset on a model` );
  }
  // (2) at run time: spy on the Property setter of the sim; the kit's own code must never be on the stack of a write
    const spy = () => {
    window.__writes = [];
    const hook = () => {
      const sim = window.phet && window.phet.joist && window.phet.joist.sim;
      if ( !sim || !sim.screens ) { return setTimeout( hook, 50 ); }
      const sc = sim.screens.find( s => s !== sim.homeScreen );
      const m = sc.model || sc._model;
      // every Property of the model graph gets its own setter spy (the `value` accessor and `set`)
      const props = new Set();
      const seen = new Set();
      const walk = ( o, d ) => {
        if ( !o || typeof o !== 'object' || seen.has( o ) || d > 4 ) { return; }
        seen.add( o );
        if ( typeof o.link === 'function' && 'value' in o ) { props.add( o ); }
        for ( const k of Object.keys( o ) ) { try { walk( o[ k ], d + 1 ); } catch { /* getter */ } }
      };
      walk( m, 0 );
      const fromKit = () => ( new Error().stack || '' ).includes( 'bsshs-kit.js' ); // the injected bundle ends with //# sourceURL=bsshs-kit.js
      for ( const p of props ) {
        let desc = Object.getOwnPropertyDescriptor( p, 'value' ); // some Property classes define `value` on the instance
        for ( let proto = Object.getPrototypeOf( p ); proto && !desc; proto = Object.getPrototypeOf( proto ) ) { desc = Object.getOwnPropertyDescriptor( proto, 'value' ); }
        if ( desc && desc.set ) { Object.defineProperty( p, 'value', { configurable: true, get() { return desc.get.call( this ); }, set( v ) { if ( fromKit() ) { window.__writes.push( 'value' ); } return desc.set.call( this, v ); } } ); }
        const orig = p.set;
        if ( typeof orig === 'function' ) { p.set = function ( v ) { if ( fromKit() ) { window.__writes.push( 'set' ); } return orig.call( this, v ); }; }
      }
      window.__spied = props.size;
    };
    hook();
  };
  const watch = async name => {
    const page = await scenePage( name.page, 'faradays-law', name.dir );
    const { page: p, context } = await openScenePage( browser, page, {} );
    try {
      await p.evaluate( spy );
      await p.waitForTimeout( 300 );
      await p.evaluate( () => { window.__bsshsWrite = true; } ); // arms the scene that writes (the well-behaved ones ignore it)
      await goScreen( p, 0 );
      await p.evaluate( () => window.__bsshsKit.setMode( 'orbit' ) ); await frames( p ); await p.waitForTimeout( 400 );
      await p.evaluate( () => window.__bsshsKit.setMode( 'flat' ) ); await frames( p ); await p.waitForTimeout( 300 );
      await p.evaluate( () => window.__bsshsKit.setMode( 'fixed' ) ); await frames( p ); await p.waitForTimeout( 1200 );
      const spied = await p.evaluate( () => window.__spied );
      assert.ok( spied > 5, `the spy covers the model graph (${spied} properties)` );
      return await p.evaluate( () => window.__writes );
    }
    finally { await context.close(); }
  };
  assert.deepEqual( await watch( { page: 'nowrite', dir: FIXTURE_SCENES } ), [], 'the kit and a well-behaved scene write nothing to the model' );
  const bad = await watch( { page: 'writes', dir: makeScenes( 'writes', 'faradays-law', { scene: 'writes-model.scene.mjs' } ) } );
  assert.ok( bad.length >= 1, 'a scene that writes to the model is seen by the spy (the guard can fail)' );
} );

test( 'transparency through screen changes and home on an OLD joist (wave-interference) and a NEW joist (circuit-construction-kit-dc)', { skip: SKIP_WI || SKIP_CCK, ...T }, async () => {
  for ( const id of [ 'wave-interference', 'circuit-construction-kit-dc' ] ) {
    const dir = makeScenes( `trans-${id}`, id );
    const file = await scenePage( `trans-${id}`, id, dir );
    const { page, context, errors } = await openScenePage( browser, file );
    try {
      const probe = () => page.evaluate( () => ( { k: window.__bsshsKit.state(), attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ),
        bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor, canvas: getComputedStyle( document.querySelector( '[data-bsshs-kit="canvas"]' ) ).display } ) );
      await goScreen( page, -1 );
      const home = await probe();
      assert.equal( home.attr, false, `${id}: home is not transparent` );
      assert.notEqual( home.bg, TRANSPARENT_BG, `${id}: home keeps its own colour (${home.bg})` );
      assert.equal( home.canvas, 'none' );
      const seen = new Set( [ home.bg ] );
      for ( const index of [ 0, 1, 0, -1, 1 ] ) {
        await goScreen( page, index );
        const s = await probe();
        if ( index < 0 ) { assert.equal( s.attr, false, `${id}: home again` ); assert.equal( s.bg, home.bg, `${id}: home colour comes back` ); }
        else { assert.equal( s.attr, true, `${id}: screen ${index}` ); assert.equal( s.bg, TRANSPARENT_BG, `${id}: screen ${index} stays transparent after joist re-wrote the colour` ); assert.equal( s.canvas, 'block' ); assert.equal( s.k.screenIndex, index ); }
      }
      // a screen without a scene gives the sim its own colour back (the fixture lists only the first two sim screens)
      const n = await page.evaluate( () => ( window.phet.joist.sim.simScreens || window.phet.joist.sim.screens.filter( s => s !== window.phet.joist.sim.homeScreen ) ).length );
      if ( n > 2 ) { await goScreen( page, n - 1 ); const s = await probe(); assert.equal( s.attr, false ); assert.notEqual( s.bg, TRANSPARENT_BG ); assert.equal( s.canvas, 'none' ); }
      // the projector toggle / Reset All paths re-write the colour too: simulate joist writing it again
      await goScreen( page, 0 );
      await page.evaluate( () => { window.phet.joist.sim.display.backgroundColor = 'rgb(1, 2, 3)'; } );
      await page.waitForTimeout( 300 ); await frames( page );
      assert.equal( ( await probe() ).bg, TRANSPARENT_BG, `${id}: a later write of the background colour does not show` );
      assert.deepEqual( errors, [], `${id}: no page error` );
    }
    finally { await context.close(); }
  }
} );

test( 'V16 on the fixture: frame time, auto quality, WebGL disabled -> 2D without errors, context loss -> 2D (GUARD WebGL off)', { skip: SKIP_FL, ...T }, async () => {
  const r = await checkScenePerf( { target: await scenePage( 'perf', 'faradays-law', FIXTURE_SCENES ), frames: 60, quiet: true } );
  assert.equal( r.checks.frameTime.ok, true, JSON.stringify( r.checks.frameTime ) );
  assert.equal( r.checks.autoQuality.ok, true, JSON.stringify( r.checks.autoQuality ) );
  assert.equal( r.checks.contextLoss.ok, true, JSON.stringify( r.checks.contextLoss ) );
  assert.equal( r.checks.noWebgl.ok, true, JSON.stringify( r.checks.noWebgl ) );
  assert.deepEqual( r.problems, [] );
} );

test( 'GUARD fallback page posing as 3D: check-sim requires WebGL to really run on a page that carries a scene', { skip: SKIP_FL, ...T }, async () => {
  const good = await scenePage( 'cs-good', 'faradays-law', FIXTURE_SCENES );
  const broken = makeScenes( 'cs-broken', 'faradays-law', { truth: t => { t.screens[ 0 ].nodes.magnetBody.path = [ 99, 99 ]; } } );
  const bad = await scenePage( 'cs-broken', 'faradays-law', broken );
  const cs = async ( file, extra = [] ) => {
    try { const { stdout } = await run( process.execPath, [ path.join( ROOT, 'tools/check-sim.mjs' ), file, '--quiet', ...extra ], { cwd: ROOT, maxBuffer: 64 << 20, timeout: 300000 } ); return JSON.parse( stdout.trim().split( '\n' ).pop() ); }
    catch ( e ) { return JSON.parse( String( e.stdout ).trim().split( '\n' ).pop() ); }
  };
  const g = await cs( good );
  assert.equal( g.checks.webgl.ok, true, JSON.stringify( g.checks.webgl ) );
  assert.equal( g.checks.webgl.applicable, true );
  const b = await cs( bad );
  assert.equal( b.checks.webgl.ok, false, 'a page whose scene fell back to 2D must not pass as 3D' );
  assert.equal( b.ok, false );
  assert.match( String( b.checks.webgl.detail ), /fell back to 2D/ );
  const plain = await cs( themedBuild( 'faradays-law' ), [ '--expect-webgl' ] );
  assert.equal( plain.checks.webgl.ok, false, 'a 2D page where a 3D sim is expected fails' );
  assert.match( String( plain.checks.webgl.detail ), /posing as a 3D sim/ );
  const plain2 = await cs( themedBuild( 'faradays-law' ) );
  assert.equal( plain2.checks.webgl.applicable, false, 'a sim without a scene is not asked for WebGL' );
} );

test( 'V12 counts the nodes the kit hides: the published 3D page has the same node bounds as the plain build', { skip: SKIP_FL, ...T }, async () => {
  const page = await scenePage( 'v12', 'faradays-law', FIXTURE_SCENES );
  const r = await compareSim( browser, { id: 'faradays-law', baseline: themedBuild( 'faradays-law' ), current: page, width: 1280, height: null, settle: 800 } );
  assert.equal( r.differing, 0, JSON.stringify( r.screens.map( s => [ s.differing, s.visibility ] ) ).slice( 0, 400 ) );
  assert.ok( r.nodesCompared > 50 );
} );

test( 'V14 on the fixture: a concept label is shown and passes', { skip: SKIP_FL, ...T }, async () => {
  const r = await checkSceneDerive( { target: await scenePage( 'v14', 'faradays-law', FIXTURE_SCENES ), id: 'faradays-law', scenesDir: FIXTURE_SCENES, cases: null, quiet: true } );
  assert.equal( r.ok, true, JSON.stringify( r.rows ) );
} );

test( 'V15 on the fixture: drag, touch, pinch, Tab order, focus highlight, screens, Reset All, pause, resize, view switch, no cover', { skip: SKIP_FL, ...T }, async () => {
  const page = await scenePage( 'v15', 'faradays-law', FIXTURE_SCENES );
  const r = await checkSceneOps( { target: page, plain: themedBuild( 'faradays-law' ), id: 'faradays-law', quiet: true } );
  assert.deepEqual( r.problems, [] );
  assert.equal( r.ok, true, JSON.stringify( r.operations.filter( o => !o.ok ) ) );
  assert.ok( r.performed >= 11 );
} );

test( 'instancing and line-batch helpers: frustumCulled=false, counts, no errors; an orthographic projection keeps V13 exact', { skip: SKIP_FL, ...T }, async () => {
  const dir = makeScenes( 'helpers', 'faradays-law', { scene: 'helpers.scene.mjs', truth: t => { t.projection = 'ortho'; } } );
  const file = await scenePage( 'helpers', 'faradays-law', dir );
  const { page, context, errors } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const r = await page.evaluate( () => {
      const out = { instanced: null, lines: null, camera: window.__bsshsKit.world.camera.type };
      window.__bsshsKit.world.root.traverse( o => { if ( o.isInstancedMesh ) { out.instanced = { culled: o.frustumCulled, count: o.count }; } if ( o.isLineSegments ) { out.lines = { culled: o.frustumCulled, draw: o.geometry.drawRange.count }; } } );
      return out;
    } );
    assert.deepEqual( r.instanced, { culled: false, count: 20 } );
    assert.equal( r.lines.culled, false );
    assert.equal( r.lines.draw, 20 );
    assert.equal( r.camera, 'OrthographicCamera' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
  const v13 = await checkSceneTruth( truthOpts( file ) );
  assert.equal( v13.ok, true, JSON.stringify( v13.rows ) );
} );

test( 'V9 on the fixture: scene + drawer against scene only, clock and random frozen, same pixels outside the open button', { skip: SKIP_FL, ...T }, async () => {
  const sceneOnly = await scenePage( 'v9', 'faradays-law', FIXTURE_SCENES );
  const { injectDrawer } = await import( '../../drawer/inject.mjs' );
  const { writeFileSync } = await import( 'node:fs' );
  const both = path.join( path.dirname( sceneOnly ), 'faradays-law-drawer.html' );
  writeFileSync( both, injectDrawer( readFileSync( sceneOnly, 'utf8' ), { id: 'faradays-law' } ) );
  const { stdout } = await run( process.execPath, [ path.join( ROOT, 'tools/compare-layout.mjs' ), both, sceneOnly, '--width', '1280', '--all-screens', '--pause-clock', '--seed-random', '--exclude-button' ], { cwd: ROOT, maxBuffer: 64 << 20, timeout: 600000 } ).catch( e => ( { stdout: String( e.stdout ) } ) );
  const rep = JSON.parse( stdout.slice( stdout.indexOf( '{' ) ) );
  assert.equal( rep.ok, true, JSON.stringify( rep ).slice( 0, 600 ) );
  assert.ok( ( rep.screens || [] ).length >= 1 );
} );
