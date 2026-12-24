// The kit additions of round 15 (round-18 QA and the round-17 notes; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT15 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on plain data; the
// rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, probeNodes } from '../../tools/lib/scene-page.mjs';
import { validateTruth, MIN_COVER_MAX } from '../../kit3d/truth.mjs';
import { checkSceneOps, uiOverObjects, OBJECT_COVER } from '../../tools/check-scene-ops.mjs';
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

/** In-page: the collapsed toggle's state, the orbit target and the magnet (its client place and the model x it reads). */
const state = () => {
  const p = document.querySelector( '#bsshs-kit-ui .pick' ), k = window.__bsshsKit, m = k.report() && k.report().magnet;
  const r = p.getBoundingClientRect();
  return { expanded: p.getAttribute( 'aria-expanded' ), mode: k.mode, pick: { x: ( r.left + r.right ) / 2, y: ( r.top + r.bottom ) / 2 },
    yaw: k.target.yaw, pitch: k.target.pitch, magnet: m ? { x: m.x, y: m.y, value: m.value } : null };
};
// a phone held sideways (568x320): the 「보기」 button in the top-right corner in both views
const COLLAPSED = t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: true, orbit: { corner: 'top-right', dx: -10, dy: -8, size: 'small', collapse: true } } } }; };

// ---- 1 a tap outside the kit closes the open 「보기」 choices in 「돌려 보기」 too (round-18 QA: energy-forms-and-changes, pendulum-lab) -----
test( 'KIT15 1a in 「돌려 보기」 (observe) a tap outside the kit closes the open 「보기」 choices, by mouse and by touch, and the closing press is consumed: a mouse drag that starts with it turns nothing; the next drag (choices closed) turns the camera; in 「고정」 an outside tap still closes them; 568x320', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit15-1a', { truth: COLLAPSED } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    const open = async () => { const q = await s.page.evaluate( state ); await s.page.mouse.click( q.pick.x, q.pick.y ); await settle( s.page ); const o = await s.page.evaluate( state ); assert.equal( o.expanded, 'true', `opened ${JSON.stringify( o )}` ); return o; };
    const drag = async ( x, y ) => { await s.page.mouse.move( x, y ); await s.page.mouse.down(); for ( let i = 1; i <= 8; i++ ) { await s.page.mouse.move( x - i * 15, y + i * 5 ); } await s.page.mouse.up(); await settle( s.page ); };
    // 「고정」: the outside tap closes (as before)
    await setMode( s.page, 'fixed' );
    await open();
    await s.page.touchscreen.tap( 200, 250 ); await settle( s.page );
    assert.equal( ( await s.page.evaluate( state ) ).expanded, 'false', '「고정」: an outside touch closes' );
    // 「돌려 보기」: a mouse press outside closes and the drag it starts turns nothing
    await setMode( s.page, 'orbit' );
    const o1 = await open();
    await drag( 300, 200 );
    let p = await s.page.evaluate( state );
    assert.equal( p.expanded, 'false', `「돌려 보기」: an outside mouse press closes ${JSON.stringify( p )}` );
    assert.equal( p.mode, 'orbit' );
    assert.deepEqual( [ p.yaw, p.pitch ], [ o1.yaw, o1.pitch ], 'the closing press starts no orbit drag' );
    // closed: the same drag turns the camera (orbit input otherwise unchanged)
    await drag( 300, 200 );
    p = await s.page.evaluate( state );
    assert.ok( Math.abs( p.yaw - o1.yaw ) > 0.1, `the next drag turns the camera ${JSON.stringify( [ o1.yaw, p.yaw ] )}` );
    // touch
    await open();
    await s.page.touchscreen.tap( 200, 250 ); await settle( s.page );
    p = await s.page.evaluate( state );
    assert.deepEqual( [ p.expanded, p.mode ], [ 'false', 'orbit' ], `「돌려 보기」: an outside touch closes ${JSON.stringify( p )}` );
    // a tap on 「보기」 again, a choice and Escape still close them
    await open(); await s.page.mouse.click( p.pick.x, p.pick.y ); await settle( s.page );
    assert.equal( ( await s.page.evaluate( state ) ).expanded, 'false', '「보기」 again closes' );
    await open(); await s.page.keyboard.press( 'Escape' ); await settle( s.page );
    p = await s.page.evaluate( state );
    assert.deepEqual( [ p.expanded, p.mode ], [ 'false', 'orbit' ], 'Escape closes and stays in 「돌려 보기」' );
  }
  finally { await s.context.close(); }
} );

test( 'KIT15 1b in 「돌려 보기」 (interactive) a press on a grabbable 3D object while the 「보기」 choices are open closes them and grabs nothing (the magnet does not move); closed, the same drag moves the magnet; a press on a sim control still closes them and reaches the sim; 568x320', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit15-1b', { truth: t => { COLLAPSED( t ); t.orbit = 'interactive'; } } );
  const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
    const open = async () => { const q = await s.page.evaluate( state ); await s.page.mouse.click( q.pick.x, q.pick.y ); await settle( s.page ); assert.equal( ( await s.page.evaluate( state ) ).expanded, 'true' ); };
    const drag = async ( x, y ) => { await s.page.mouse.move( x, y ); await s.page.mouse.down(); for ( let i = 1; i <= 8; i++ ) { await s.page.mouse.move( x + i * 6, y ); } await s.page.mouse.up(); await settle( s.page ); };
    const m0 = ( await s.page.evaluate( state ) ).magnet;
    assert.ok( m0, 'the fixture registers the magnet' );
    assert.equal( ( await s.page.evaluate( ( [ x, y ] ) => window.__bsshsKit.decide( x, y ), [ m0.x, m0.y ] ) ).kind, 'object', 'a press on the magnet grabs it' );
    await open();
    await drag( m0.x, m0.y );
    let p = await s.page.evaluate( state );
    assert.equal( p.expanded, 'false', `a press on the magnet closes the choices ${JSON.stringify( p )}` );
    assert.equal( p.magnet.value, m0.value, `the closing press grabs nothing ${JSON.stringify( [ m0, p.magnet ] )}` );
    await drag( m0.x, m0.y );
    p = await s.page.evaluate( state );
    assert.notEqual( p.magnet.value, m0.value, `closed, the same drag moves the magnet ${JSON.stringify( [ m0, p.magnet ] )}` );
    // a sim control (Reset All): the press closes the choices and goes on to the sim (the magnet is back at its start)
    const b = ( await s.page.evaluate( probeNodes, { index: 0, specs: { resetAll: { path: [ 5, 4 ] } } } ) ).resetAll;
    const ctl = { x: ( b.minX + b.maxX ) / 2, y: ( b.minY + b.maxY ) / 2 };
    assert.equal( ( await s.page.evaluate( ( [ x, y ] ) => window.__bsshsKit.decide( x, y ), [ ctl.x, ctl.y ] ) ).kind, 'control' );
    await open();
    await s.page.mouse.click( ctl.x, ctl.y ); await s.page.waitForTimeout( 500 ); await settle( s.page );
    p = await s.page.evaluate( state );
    assert.equal( p.expanded, 'false', `a press on a sim control closes the choices ${JSON.stringify( p )}` );
    assert.equal( p.magnet.value, m0.value, `and reaches the sim (Reset All put the magnet back) ${JSON.stringify( [ m0, p.magnet ] )}` );
  }
  finally { await s.context.close(); }
} );

// ---- 2 「설명」 cannot be pressed while the 「보기」 choices are open (round-17 note: gas-properties screen 3, both open in one strip) ------
/** In-page: 「설명」 (its box, aria-expanded, what a press at its centre hits) and the 「보기」 state. */
const infoState = () => {
  const ui = document.querySelector( '#bsshs-kit-ui' ), i = ui.querySelector( '.info' ), b = i.getBoundingClientRect();
  const hit = document.elementFromPoint( ( b.left + b.right ) / 2, ( b.top + b.bottom ) / 2 );
  return { expanded: i.getAttribute( 'aria-expanded' ), shown: !i.hidden && b.width > 0, inHead: !!i.closest( '.head' ), x: ( b.left + b.right ) / 2, y: ( b.top + b.bottom ) / 2,
    hitInfo: !!( hit && hit.closest( '.info' ) ), pick: ui.querySelector( '.pick' ).getAttribute( 'aria-expanded' ), focus: document.activeElement ? ( document.activeElement.dataset.m || document.activeElement.className ) : null };
};
test( 'KIT15 2 while the 「보기」 choices are open, 「설명」 is out of reach (round 14 hides it): a press at its centre does not hit it and opens nothing (touch and mouse), the keyboard cannot focus it (Tab through the kit, focus()); closed, 「설명」 opens as before; 「설명」 in the toggle\'s row and in the back row; 568x320 「돌려 보기」', { skip: SKIP_FL, ...T }, async () => {
  for ( const [ name, place ] of [
    [ 'head', { corner: 'top-left', size: 'small', compact: true, info: 'toggle', collapse: { side: 'down' } } ],
    [ 'bar', { corner: 'top-left', size: 'small', compact: true, collapse: { side: 'right' } } ]
  ] ) {
    const file = await pageOf( FL, `kit15-2-${name}`, { truth: t => { t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', small: { corner: 'top-left', size: 'small', collapse: true, orbit: place } } }; } } );
    const s = await openScenePage( browser, file, { width: 568, height: 320, mobile: true } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
      let p = await s.page.evaluate( infoState ); const at = () => `${name} ${JSON.stringify( p )}`;
      assert.ok( p.shown && p.hitInfo && p.inHead === ( name === 'head' ), `closed: 「설명」 shown and pressable ${at()}` );
      const spot = { x: p.x, y: p.y };
      const pick = await s.page.evaluate( () => { const r = document.querySelector( '#bsshs-kit-ui .pick' ).getBoundingClientRect(); return { x: ( r.left + r.right ) / 2, y: ( r.top + r.bottom ) / 2 }; } );
      for ( const how of [ 'touch', 'mouse' ] ) {
        await s.page.touchscreen.tap( pick.x, pick.y ); await settle( s.page );
        p = await s.page.evaluate( infoState );
        assert.equal( p.pick, 'true', at() );
        assert.equal( p.hitInfo, false, `open: a press at 「설명」 does not hit it ${at()}` );
        if ( how === 'touch' ) { await s.page.touchscreen.tap( spot.x, spot.y ); } else { await s.page.mouse.click( spot.x, spot.y ); }
        await settle( s.page );
        p = await s.page.evaluate( infoState );
        assert.equal( p.expanded, 'false', `${how}: 「설명」 did not open ${at()}` );
        if ( p.pick === 'true' ) { await s.page.touchscreen.tap( pick.x, pick.y ); await settle( s.page ); } // 「보기」 again closes
        assert.equal( ( await s.page.evaluate( infoState ) ).pick, 'false' );
      }
      // the keyboard: open by Enter (focus on a choice), Tab through every focusable of the kit, and focus() itself
      await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .pick' ).focus() );
      await s.page.keyboard.press( 'Enter' ); await settle( s.page );
      const seen = [];
      for ( let k = 0; k < 8; k++ ) { await s.page.keyboard.press( 'Tab' ); seen.push( ( await s.page.evaluate( infoState ) ).focus ); }
      assert.ok( !seen.includes( 'info' ), `Tab never reaches 「설명」 while open ${JSON.stringify( seen )}` );
      p = await s.page.evaluate( () => { const ui = document.querySelector( '#bsshs-kit-ui' ); ui.querySelector( '.pick' ).focus(); ui.querySelector( '.info' ).focus(); return null; } ) || await s.page.evaluate( infoState );
      assert.deepEqual( [ p.pick, p.focus === 'info' ], [ 'true', false ], `focus() does not land on 「설명」 while open ${at()}` );
      await s.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .pick' ).focus() );
      // closed: 「설명」 opens on a press again
      await s.page.keyboard.press( 'Escape' ); await settle( s.page );
      await s.page.touchscreen.tap( spot.x, spot.y ); await settle( s.page );
      p = await s.page.evaluate( infoState );
      assert.deepEqual( [ p.pick, p.expanded ], [ 'false', 'true' ], `closed: 「설명」 opens ${at()}` );
    }
    finally { await s.context.close(); }
  }
} );

// ---- 3 V15 no-cover: a small 3D object counts (`objects[].minCover`, gravity-and-orbits: a 3-5 px planet under the opened labels) -------
test( 'KIT15 3a truth: an objects row\'s `minCover` is a number of css px² above 0 and at most the default (64 = OBJECT_COVER minCells x step²); not with `coverOk: true`', () => {
  assert.equal( MIN_COVER_MAX, OBJECT_COVER.minCells * OBJECT_COVER.step ** 2, 'the bound is the no-cover default' );
  const u = truthOf( FL );
  for ( const v of [ 1, 4, 12.5, 64 ] ) { u.screens[ 0 ].objects[ 0 ].minCover = v; assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '', `minCover ${v}` ); }
  for ( const v of [ 0, -2, 65, '4', null ] ) {
    u.screens[ 0 ].objects[ 0 ].minCover = v;
    assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /objects\[magnet\]: minCover must be a number of css px² above 0 and at most 64/, `minCover ${v}` );
  }
  Object.assign( u.screens[ 0 ].objects[ 0 ], { minCover: 4, coverOk: true } );
  assert.match( validateTruth( u, { id: FL } ).join( '\n' ), /objects\[magnet\]: minCover and coverOk: true contradict/ );
} );

/** Runs `fn( arg )` with a fake document holding the kit's shown boxes `mine` and a fake window.__bsshsKit `kit`. */
function inFakePage( fn, { mine, kit }, arg ) {
  const saved = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { __bsshsKit: kit };
  globalThis.document = { querySelector: q => ( q === '#bsshs-kit-ui' ? { hidden: false, querySelectorAll: () => mine } : null ) };
  try { return fn( arg ); }
  finally { Object.assign( globalThis, saved ); }
}
const fakeBox = ( cls, r ) => ( { className: cls, hidden: false, getClientRects: () => [ {} ], getBoundingClientRect: () => ( { left: r[ 0 ], top: r[ 1 ], right: r[ 2 ], bottom: r[ 3 ], width: r[ 2 ] - r[ 0 ], height: r[ 3 ] - r[ 1 ] } ) } );
test( 'KIT15 3b uiOverObjects with `minCover` ({ id: px² }): a small object (a registered id, or every instance of a pool) under a kit box counts from that area ("covers 3D object "planet" (20.0 px², minCover 16)"), below it not; objects without a row keep the 64 px² default; a large object keeps its cell message; a pool-name prefix is not that pool', () => {
  // a 1 px id map of 100 x 50: a 5 x 4 px "planet" (20 px²), a 6 x 5 px instance 2 of pool "moons" (30 px²), a 5 x 5 px "rock" (25 px²) and a 20 x 10 px "sun"
  const names = [ 'other', 'planet', 'moons#2', 'rock', 'sun' ], ids = new Int32Array( 100 * 50 ).fill( -1 );
  const paint = ( k, x0, y0, w, h ) => { for ( let y = y0; y < y0 + h; y++ ) { for ( let x = x0; x < x0 + w; x++ ) { ids[ y * 100 + x ] = k; } } };
  paint( 1, 10, 10, 5, 4 ); paint( 2, 30, 10, 6, 5 ); paint( 3, 50, 10, 5, 5 ); paint( 4, 70, 20, 20, 10 );
  const kit = { mode: 'fixed', pickMap: () => ( { cols: 100, rows: 50, cw: 1, ch: 1, left: 0, top: 0, ids, names } ) };
  const run = minCover => inFakePage( uiOverObjects, { mine: [ fakeBox( 'concept', [ 0, 0, 100, 50 ] ) ], kit }, { step: 4, minCells: 4, sample: 1, settleFrames: 0, minCover } );
  assert.deepEqual( run( undefined ), [ 'concept [0,0,100,50] covers 3D object "sun" (12 cells of 4 px)' ], 'default: only the large one' );
  assert.deepEqual( run( { planet: 16, moons: 30, rock: 26 } ), [
    'concept [0,0,100,50] covers 3D object "planet" (20.0 px², minCover 16)',
    'concept [0,0,100,50] covers 3D object "moons#2" (30.0 px², minCover 30)',
    'concept [0,0,100,50] covers 3D object "sun" (12 cells of 4 px)'
  ], 'planet from 16, the pool from 30, rock (25 < 26) not' );
  assert.deepEqual( run( { moon: 1, sun: 4 } ), [ 'concept [0,0,100,50] covers 3D object "sun" (12 cells of 4 px)' ], 'a prefix of a pool id is not that pool; an object over the default keeps its cell message' );
  assert.deepEqual( run( { planet: 16 } ).length, 2 );
} );

test( 'KIT15 3c V15 no-cover with objects: a small 3D object (2.5 units across: under 64 px² at 1280 and the phones) moved under the toggle passes by default and fails with its truth row\'s `minCover` ("covers 3D object "magnet" (… px², minCover 4)"); the pass line names the rows ("small objects counted: screen 0 magnet from 4 px²")', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, minCover, state ) => {
    const file = await pageOf( FL, name, { scene: 'small-object.scene.mjs', truth: t => {
      t.states.push( { name: 'magnet-under-toggle', set: { 'magnet.positionProperty': { x: 90, y: 40 } } } );
      if ( minCover ) { t.screens[ 0 ].objects[ 0 ].minCover = minCover; }
      Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ], landscape: [ [ 844, 390 ] ], ...( state ? { states: [ 'magnet-under-toggle' ] } : {} ) } );
    } } );
    return ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  };
  let op = await run( 'kit15-3c-default', null, true );
  assert.doesNotMatch( op.detail, /covers 3D object "magnet"/, `default: the small object under the toggle is no finding ${op.detail}` );
  op = await run( 'kit15-3c-min', 4, true );
  assert.equal( op.ok, false, op.detail );
  assert.match( op.detail, /@state magnet-under-toggle: seg \[[^\]]+\] covers 3D object "magnet" \(\d+\.\d px², minCover 4\)/, op.detail );
  op = await run( 'kit15-3c-pass', 4, false );
  assert.equal( op.ok, true, op.detail );
  assert.match( op.detail, /registered 3D object \(small objects counted: screen 0 magnet from 4 px²\)/, op.detail );
} );

// ---- 4 V15 no-cover: what the OPENED 「설명」 block covers of the 3D scene is a note (coulombs-law screen 1 740/667/568: no object-free spot) ----
test( 'KIT15 4 V15 no-cover: a 3D object under the opened 「설명」 block (caption at a place of its own over the magnet) is a NOTE ("(설명 open): caption … covers 3D object "magnet"" in `notes`, the pass line counts it), the no-cover passes; the opened block over a PhET control still fails ("(설명 open): caption … covers PhET control"); 「돌려 보기」 568x320 and 844x390', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, caption ) => {
    const place = { corner: 'top-left', size: 'small', compact: true, info: 'toggle', caption };
    const file = await pageOf( FL, name, { truth: t => {
      t.toggle = { corner: 'top-left', landscape: { corner: 'top-left', size: 'small', compact: true, orbit: place, small: { corner: 'top-left', size: 'small', compact: true, orbit: place } } };
      Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ], landscape: [ [ 568, 320 ], [ 844, 390 ] ] } );
    } } );
    return ( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'landscape', wide: '1280' } ) ).operations.find( o => o.op === 'no-cover' );
  };
  // over the magnet (measured: 568x320 caption [341,96,501,144], magnet centre [421,~120]; 844x390 [506,117,666,165], [554,127])
  let op = await run( 'kit15-4-object', { corner: 'top-left', fraction: { x: 0.6, y: 0.3 }, maxWidth: 160 } );
  assert.equal( op.ok, true, op.detail );
  const notes = ( op.notes || [] ).filter( n => /\(설명 open\): caption \[[^\]]+\] covers 3D object "magnet"/.test( n ) );
  assert.ok( notes.some( n => /^screen 0 orbit 568x320 @start \(설명 open\)/.test( n ) ) && notes.some( n => /^screen 0 orbit 844x390 @start \(설명 open\)/.test( n ) ), JSON.stringify( op.notes ) );
  assert.match( op.detail, /\d+ cover note\(s\) of the opened 「설명」 block/, op.detail );
  // over Reset All (bottom-right): a PhET control under the opened block stays a failure
  op = await run( 'kit15-4-control', { corner: 'bottom-right', maxWidth: 200 } );
  assert.equal( op.ok, false, op.detail );
  assert.match( op.detail, /orbit (568x320|844x390) @start \(설명 open\): caption \[[^\]]+\] covers PhET control/, op.detail );
} );
