// The kit fixes of round 11 (the round-10 adoption sweep and QA round 14; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT11 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on plain data or a
// fake in-page tree; the rest on the real faradays-law build with the fixture scene of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames } from '../../tools/lib/scene-page.mjs';
import { uiCovers, COVER_MAX_CONTROL_SHARE, checkSceneOps, phoneSizes, PHONE_HEIGHTS, PORTRAIT_PHONES, LANDSCAPE_PHONES, WIDE_SIZES, wideSizes, parseOpsArgs, boxesDiff, ORDER_TOL_PX } from '../../tools/check-scene-ops.mjs';
import { injectDrawer } from '../../drawer/inject.mjs';
import { displayForm } from '../../kit3d/truth.mjs';
import { validateTruth } from '../../kit3d/truth.mjs';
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
const noCover = r => r.operations.find( o => o.op === 'no-cover' );

// ---- fake in-page world for the in-page check functions (they read window / document only) ----------------------------------------------
/** A scenery-like node: bounds [ minX, minY, maxX, maxY ] in display px. */
const node = ( b, o = {} ) => ( { visible: true, opacity: 1, pickable: null, inputEnabled: true, children: [], _inputListeners: [], ...o,
  globalBounds: { minX: b[ 0 ], minY: b[ 1 ], maxX: b[ 2 ], maxY: b[ 3 ] } } );
const text = ( b, s ) => node( b, { string: s, fill: 'black' } );
const box = ( cls, r ) => ( { className: cls, hidden: false, offsetParent: {}, getClientRects: () => [ {} ], getBoundingClientRect: () => ( { left: r[ 0 ], top: r[ 1 ], right: r[ 2 ], bottom: r[ 3 ], width: r[ 2 ] - r[ 0 ], height: r[ 3 ] - r[ 1 ] } ) } );
/**
 * Runs `fn` with a fake window / document: a 1000 x 600 display at the page origin, the kit's shown boxes `mine`, the scene tree `root`,
 * the kit-hidden nodes `hidden`.
 */
function inFakePage( fn, { root, mine, hidden = [] }, arg ) {
  const saved = { window: globalThis.window, document: globalThis.document };
  const ui = { hidden: false, querySelectorAll: () => mine };
  globalThis.window = { phet: { joist: { sim: { display: { rootNode: root, domElement: { getBoundingClientRect: () => ( { left: 0, top: 0, width: 1000, height: 600, right: 1000, bottom: 600 } ) } } } } },
    __bsshsKit: { isHidden: n => hidden.includes( n ) } };
  globalThis.document = { querySelector: q => ( q === '#bsshs-kit-ui' ? ui : null ), getElementById: () => null };
  try { return fn( arg ); }
  finally { Object.assign( globalThis, saved ); }
}

// ---- 1 V15 no-cover false green (uiCovers stopped at a big listener node holding kit-hidden nodes) ---------------------------------------
/**
 * The shape of molecules-and-light's tree: the 2nd node is a play-area drag layer (an input listener, the whole display) that holds the
 * kit-hidden photon emitter and, below it, the PhET panel with the 「자외선」 label and a radio button; beside it a SMALL listener node
 * (a draggable scene object) that holds a kit-hidden body and its own 「N」 letter.
 */
function moleculesLikeTree() {
  const emitter = node( [ 80, 300, 200, 360 ] );
  const label = text( [ 300, 500, 360, 520 ], '자외선' );
  const radio = node( [ 380, 500, 420, 520 ], { _inputListeners: [ {} ], children: [ text( [ 385, 502, 415, 518 ], '선택' ) ] } );
  const panel = node( [ 280, 480, 440, 540 ], { children: [ label, radio ] } );
  const layer = node( [ 0, 0, 1000, 600 ], { _inputListeners: [ {} ], children: [ emitter, panel ] } );
  const body = node( [ 600, 100, 660, 140 ] );
  const magnet = node( [ 600, 100, 660, 140 ], { _inputListeners: [ {} ], children: [ body, text( [ 620, 110, 640, 130 ], 'N' ) ] } );
  return { root: node( [ 0, 0, 1000, 600 ], { children: [ layer, magnet ] } ), hidden: [ emitter, body ], layer };
}
test( 'KIT11 1a uiCovers walks INTO a listener node covering more than maxShare of the display (its part on the display) that holds kit-hidden nodes (a background drag layer, molecules-and-light): the PhET text and control below it are measured, the layer itself is no control; a small listener node holding a kit-hidden node (a scene object, also one whose box runs far off the display) is still left out with its letters', () => {
  const { root, hidden, layer } = moleculesLikeTree();
  assert.ok( ( 1000 * 600 ) * COVER_MAX_CONTROL_SHARE < 1000 * 600, 'the layer is larger than maxShare' );
  // the toggle over 「자외선」 and the radio button
  const over = inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 290, 490, 430, 530 ] ) ] }, { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE } );
  assert.ok( over.some( l => /^seg \[290,490,430,530\] covers PhET text "자외선" \[300,500,360,520\]$/.test( l ) ), over.join( '\n' ) );
  assert.ok( over.some( l => /^seg \[[^\]]*\] covers PhET control "선택" \[380,500,420,520\]$/.test( l ) ), over.join( '\n' ) );
  assert.ok( !over.some( l => /\[0,0,1000,600\]/.test( l ) ), 'the layer is not a control' );
  // the toggle over the small scene object (its 「N」 letter included): nothing
  assert.deepEqual( inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 590, 90, 670, 150 ] ) ] }, { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE } ), [] );
  // a scene object whose box runs far off the display (on the display it is small) is left out with everything below it
  layer.globalBounds = { minX: -5000, minY: 300, maxX: 440, maxY: 540 };
  assert.deepEqual( inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 290, 490, 430, 530 ] ) ] }, { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE } ), [] );
  // the same layer shrunk to a scene object's size is left out with everything below it
  layer.globalBounds = { minX: 280, minY: 300, maxX: 440, maxY: 540 };
  assert.deepEqual( inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 290, 490, 430, 530 ] ) ] }, { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE } ), [] );
} );

/** A translation-only matrix and a local box (what uiCovers reads of scenery's Matrix3 and Bounds2). */
const shift = ( tx, ty ) => ( { tx, ty, timesMatrix: o => shift( tx + o.tx, ty + o.ty ) } );
const local = ( b ) => ( { minX: b[ 0 ], minY: b[ 1 ], maxX: b[ 2 ], maxY: b[ 3 ], transformed: m => ( { minX: b[ 0 ] + m.tx, minY: b[ 1 ] + m.ty, maxX: b[ 2 ] + m.tx, maxY: b[ 3 ] + m.ty } ) } );
test( 'KIT11 1b uiCovers measures a node with two parents along the trail it walked: a combo box item shown in the button and in the hidden list (masses-and-springs 「지구」) is measured where the button shows it, not at the hidden list\'s place its globalBounds (first parent) gives', () => {
  const item = { ...text( [ 10, 10, 60, 30 ], '지구' ), matrix: shift( 0, 0 ), localBounds: local( [ 10, 10, 60, 30 ] ) }; // globalBounds: through the list
  const list = { ...node( [ 0, 0, 100, 60 ], { visible: false, children: [ item ] } ), matrix: shift( 0, 0 ), localBounds: local( [ 0, 0, 100, 60 ] ) };
  const button = { ...node( [ 500, 300, 580, 340 ], { _inputListeners: [ {} ], children: [ item ] } ), matrix: shift( 500, 300 ), localBounds: local( [ 0, 0, 80, 40 ] ) };
  const layer = { ...node( [ 0, 0, 1000, 600 ], { _inputListeners: [ {} ], children: [ node( [ 0, 0, 1, 1 ] ), list, button ] } ), matrix: shift( 0, 0 ), localBounds: local( [ 0, 0, 1000, 600 ] ) };
  const root = { ...node( [ 0, 0, 1000, 600 ], { children: [ layer ] } ), matrix: shift( 0, 0 ), localBounds: local( [ 0, 0, 1000, 600 ] ) };
  const hidden = [ layer.children[ 0 ] ], arg = { minPx: 2, maxShare: COVER_MAX_CONTROL_SHARE };
  assert.deepEqual( inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 0, 0, 100, 50 ] ) ] }, arg ), [], 'nothing shown at the hidden list\'s place' );
  const at = inFakePage( uiCovers, { root, hidden, mine: [ box( 'seg', [ 500, 300, 600, 350 ] ) ] }, arg );
  assert.ok( at.some( l => /covers PhET text "지구" \[510,310,560,330\]$/.test( l ) ), at.join( '\n' ) );
} );

// ---- 1c the smaller phones (round 11, coordinator: QA round 15 found covers at 667x375 / 568x320) ------------------------------------------
const labels = l => l.map( z => z.label );
test( 'KIT11 1c the no-cover phone sizes include the smaller phones the kit already treats as phones: upright 390x844 / 390x740 / 375x667, sideways 844x390 / 740x360 / 667x375 / 568x320 (each in the form the kit\'s displayForm gives it); a row\'s `phones` still replaces the upright set', () => {
  assert.deepEqual( labels( phoneSizes() ), [ '390x844', '390x740', '375x667', '844x390', '740x360', '667x375', '568x320' ] );
  assert.deepEqual( labels( phoneSizes( {}, 'portrait' ) ), [ '390x844', '390x740', '375x667' ] );
  assert.deepEqual( phoneSizes( {}, 'portrait' )[ 2 ], { label: '375x667', width: 375, height: 667 }, 'measured 375 wide' );
  assert.deepEqual( phoneSizes( {}, 'landscape' ).slice( 2 ), [ { label: '667x375', width: 667, height: 375 }, { label: '568x320', width: 568, height: 320 } ] );
  assert.deepEqual( labels( phoneSizes( {}, 'landscape' ) ), [ '844x390', '740x360', '667x375', '568x320' ] );
  assert.deepEqual( labels( phoneSizes( { phones: [ 844 ] } ) ), [ '390x844', '844x390', '740x360', '667x375', '568x320' ] );
  for ( const h of PHONE_HEIGHTS ) { assert.equal( displayForm( { width: 390, height: h } ), 'portrait' ); }
  for ( const [ w, h ] of PORTRAIT_PHONES ) { assert.equal( displayForm( { width: w, height: h } ), 'portrait', `${w}x${h}` ); }
  for ( const [ w, h ] of LANDSCAPE_PHONES ) { assert.equal( displayForm( { width: w, height: h } ), 'landscape', `${w}x${h}` ); }
} );
test( 'KIT11 1d V15 no-cover measures 375x667, 667x375 and 568x320 on the phone page: a toggle over the reset button in the phone places fails there by name; the report lists all seven sizes', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit11-1d', { truth: t => { t.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'bottom-right' }, landscape: { corner: 'bottom-right' } }; } } );
  const op = noCover( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } ) );
  assert.deepEqual( op.phone && op.phone.sizes, [ '390x844', '390x740', '375x667', '844x390', '740x360', '667x375', '568x320' ], op.detail );
  for ( const size of [ '375x667', '667x375', '568x320' ] ) { assert.match( op.detail, new RegExp( `screen 0 fixed ${size} @start: seg \\[[^\\]]*\\] covers PhET control` ), `${size}: ${op.detail}` ); }
} );

// ---- 1e wide displays (round 11, coordinator: QA round 15 found covers at 1024x768 / 1366x768 / 1280x720 / 1440x900 / the open drawer) ---
test( 'KIT11 1e the wide sizes: `--wide all` (default) = 1280x800, 1024x768, 1366x768, 1280x720, 1440x900 and, on a page with the 수업 서랍, 1280x800 with it open; `--wide 1280` = 1280x800 only; validated; every added size is a wide display for the kit', () => {
  assert.deepEqual( labels( wideSizes() ), [ '1280x800', '1024x768', '1366x768', '1280x720', '1440x900' ] );
  assert.deepEqual( labels( wideSizes( 'all', true ) ), [ '1280x800', '1024x768', '1366x768', '1280x720', '1440x900', '1280x800+drawer' ] );
  assert.deepEqual( wideSizes( 'all', true ).at( -1 ), { label: '1280x800+drawer', width: 1280, height: 800, fit: true, drawer: true } );
  assert.ok( wideSizes( 'all' ).slice( 1 ).every( z => z.fit === true && z.width && z.height ), 'the added sizes run the fit checks (inside the display, off the navigation bar)' );
  assert.deepEqual( labels( wideSizes( '1280', true ) ), [ '1280x800' ] );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html' ] ).wide, 'all' );
  assert.equal( parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--wide', '1280' ] ).wide, '1280' );
  assert.throws( () => parseOpsArgs( [ 'a.html', '--plain', 'b.html', '--wide', 'some' ] ), /--wide expects one of all, 1280/ );
  for ( const [ w, h ] of WIDE_SIZES ) { assert.equal( displayForm( { width: w, height: h } ), 'wide', `${w}x${h}` ); }
} );
const withDrawer = async ( name, v ) => {
  const scene = await pageOf( FL, name, v ), file = scene.replace( /\.html$/, '-drawer.html' );
  writeFileSync( file, injectDrawer( readFileSync( scene, 'utf8' ), { id: FL } ) );
  return file;
};
test( 'KIT11 1f V15 no-cover measures the wide sizes on the 1280 page: a 「고정」 toggle clear of the navigation bar at 1280x800 (and 1024 / 1366 / 1280x720) that dips 5 px into the taller bar at 1440x900 fails there by name (fit checks run); a 「돌려 보기」 toggle on Reset All is reported at every wide size and with the 수업 서랍 open, where the display shrank (the button has another box)', { skip: SKIP_FL, ...T }, async () => {
  const file = await withDrawer( 'kit11-1f', { truth: t => {
    // bottom-left, 66 px above the display bottom: the bar is 63.5 px at 1280x800, 71.4 px at 1440x900 (faradays-law)
    t.screens[ 0 ].toggle = { corner: 'bottom-left', dy: 54, orbit: { corner: 'top-left', anchor: { node: 'resetAll', place: 'left', gap: -30 } }, portrait: { corner: 'top-left' } };
    Object.assign( t.operations.find( o => o.op === 'no-cover' ), { phones: [ 844 ] } );
  } } );
  const op = noCover( await checkSceneOps( { target: file, plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], phones: 'portrait' } ) );
  assert.deepEqual( op.wide, [ '1280x800', '1024x768', '1366x768', '1280x720', '1440x900', '1280x800+drawer' ], op.detail );
  assert.match( op.detail, /screen 0 fixed 1440x900 @start: seg \[[^\]]*\] dips 5(\.\d)? px into the navigation bar/, op.detail );
  assert.doesNotMatch( op.detail, /(1280x800|1024x768|1366x768|1280x720) @start: seg [^;]*dips/, 'clear of the bar at the other sizes' );
  const reset = size => { const m = op.detail.match( new RegExp( `screen 0 orbit ${size.replace( '+', '\\+' )} @start: seg \\[[^\\]]*\\] covers PhET control "[^"]*" (\\[[^\\]]*\\])` ) ); return m && m[ 1 ]; };
  for ( const size of [ '1280x800', '1024x768', '1366x768', '1280x720', '1440x900', '1280x800+drawer' ] ) { assert.ok( reset( size ), `${size}: ${op.detail}` ); }
  assert.notEqual( reset( '1280x800+drawer' ), reset( '1280x800' ), 'the drawer was open: the sim display (and the button) shrank' );
} );

// ---- 1g the order of sizes (round 11, scene fixer: a 740x360 place 12-14 px up-left after a 390 portrait size) -------------------------
test( 'KIT11 1g boxesDiff: the same kit boxes within ORDER_TOL_PX (1 px) are equal; a box moved further, or one missing on one side, is a difference named by class', () => {
  assert.equal( ORDER_TOL_PX, 1 );
  const a = { 'seg#0': [ 12, 44, 188, 96 ], 'caption#0': [ 12, 102, 228, 133 ] };
  assert.equal( boxesDiff( a, { 'seg#0': [ 12.6, 44, 188, 96.9 ], 'caption#0': [ 12, 102, 228, 133 ] } ), null );
  assert.equal( boxesDiff( a, { 'seg#0': [ 0, 32, 176, 84 ], 'caption#0': [ 12, 102, 228, 133 ] } ), 'seg [12,44,188,96] vs [0,32,176,84]' );
  assert.equal( boxesDiff( a, { 'seg#0': [ 12, 44, 188, 96 ] } ), 'caption [12,102,228,133] vs none' );
} );
test( 'KIT11 1g V15 no-cover visits the sizes again in reverse order in the start state: a kit box that lands elsewhere when the size before was a tall phone fails by name ("depend on the size visited before (after 390x844 vs after 740x360)"); the plain fixture has no such line', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, scene ) => noCover( await checkSceneOps( { target: await pageOf( FL, name, { scene, truth: t => { Object.assign( t.operations.find( o => o.op === 'no-cover' ), { phones: [ 844 ] } ); } } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ], wide: '1280' } ) );
  const bad = await run( 'kit11-1g-bad', 'order-shift.scene.mjs' );
  assert.match( bad.detail, /screen 0 fixed 844x390 @start: the kit's boxes depend on the size visited before \(after 390x844 vs after 740x360\): seg \[[^\]]*\] vs \[/, bad.detail );
  assert.doesNotMatch( bad.detail, /(740x360|667x375|568x320) @start: the kit's boxes depend/, 'only the size reached from the tall phone moved' );
  const good = await run( 'kit11-1g-good', null );
  assert.doesNotMatch( good.detail, /depend on the size visited before/, good.detail );
  if ( good.ok ) { assert.match( good.detail, /, 10 order re-checks\)/, 'the phone page: 5 sizes x 2 views (1 size on the 1280 page: none)' ); }
} );

// ---- 2 Korean words kept whole in narrow kit boxes ---------------------------------------------------------------------------------------
/**
 * In-page: for the caption and the first 「개념도」 label, each at the css max-width given (null: as the kit placed it), where its lines start
 * (character indices of the text, from the client rects of each character), whether the character before every line start is a space,
 * and whether the box overflows (content wider than the box).
 */
function lineBreaks( widths ) {
  const one = ( el, w ) => {
    if ( w !== null ) { el.style.maxWidth = `${w}px`; }
    const tn = el.firstChild, r = document.createRange(), starts = [];
    let prev = null;
    for ( let i = 0; i < tn.length; i++ ) {
      r.setStart( tn, i ); r.setEnd( tn, i + 1 );
      const rc = [ ...r.getClientRects() ].filter( q => q.width > 0 );
      if ( !rc.length ) { continue; }
      if ( prev !== null && rc[ 0 ].top > prev + 2 ) { starts.push( i ); }
      prev = rc[ 0 ].top;
    }
    const text = tn.data;
    return { w, text, starts, lines: starts.length + 1, midWord: starts.filter( i => text[ i - 1 ] !== ' ' ).map( i => `${text.slice( 0, i )}/${text.slice( i )}` ), overflow: el.scrollWidth > el.clientWidth + 0.5 };
  };
  const cap = document.querySelector( '#bsshs-kit-ui .caption' ), con = document.querySelector( '#bsshs-kit-ui .concept' );
  return widths.map( w => ( { caption: one( cap, w ), concept: one( con, w ) } ) );
}
test( 'KIT11 2a the caption and the 「개념도」 labels wrap Korean BETWEEN words at a narrow place maxWidth (155: not 「평면 기 / 준입니다」) and at every width from 100 to 230 px (the longest word, 「시뮬레이션의」, fits from about 95); a single word longer than the box still breaks inside the box instead of overflowing it', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit11-2a', { truth: t => { t.derived[ 0 ].concept = '수와 속도는 줄인 그림입니다'; t.toggle = { corner: 'top-left', orbit: { corner: 'top-left', maxWidth: 155 } }; } } );
  const s = await openScenePage( browser, file, { width: 1280, height: 800 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page ); await setMode( s.page, 'orbit' );
    const [ placed ] = await s.page.evaluate( lineBreaks, [ null ] );
    assert.ok( placed.caption.lines >= 2 && placed.concept.lines >= 2, `maxWidth 155 wraps both: ${JSON.stringify( placed )}` );
    assert.deepEqual( [ placed.caption.midWord, placed.concept.midWord ], [ [], [] ], JSON.stringify( placed ) );
    const sweep = await s.page.evaluate( lineBreaks, Array.from( { length: 27 }, ( _, i ) => 100 + i * 5 ) );
    const mid = sweep.flatMap( x => [ x.caption, x.concept ] ).filter( x => x.midWord.length ).map( x => `${x.w}: ${x.midWord.join( ' ' )}` );
    assert.deepEqual( mid, [], 'every line starts after a space' );
    assert.ok( sweep.filter( x => x.caption.lines >= 2 ).length >= 20, 'the sweep did wrap' );
    assert.ok( sweep.every( x => !x.caption.overflow && !x.concept.overflow ), 'no box overflows at 100-230 px' );
    // one word longer than the box: broken inside it (overflow-wrap: anywhere), not spilling out
    await s.page.evaluate( () => { for ( const q of [ '.caption', '.concept' ] ) { document.querySelector( `#bsshs-kit-ui ${q}` ).textContent = '자기선속변화율측정값'; } } );
    const [ long ] = await s.page.evaluate( lineBreaks, [ 60 ] );
    for ( const k of [ 'caption', 'concept' ] ) { assert.ok( long[ k ].lines >= 2 && !long[ k ].overflow, `${k}: ${JSON.stringify( long[ k ] )}` ); }
  }
  finally { await s.context.close(); }
} );

// ---- 3 no-cover in named truth states ----------------------------------------------------------------------------------------------------
test( 'KIT11 3a truth: the no-cover row\'s `states` is a non-empty list of distinct truth "states" names; validated', () => {
  const u = truthOf( FL ), row = u.operations.find( o => o.op === 'no-cover' );
  row.states = [ 'magnet-left', 'magnet-right' ];
  assert.equal( validateTruth( u, { id: FL } ).join( '\n' ), '' );
  for ( const [ bad, why ] of [ [ [], /states must be a non-empty list/ ], [ 'magnet-left', /states must be a non-empty list/ ], [ [ 3 ], /states must be a non-empty list/ ],
    [ [ 'magnet-left', 'magnet-left' ], /states names a state twice/ ], [ [ 'nope' ], /states names "nope", which is not a truth "states" name/ ] ] ) {
    row.states = bad;
    assert.match( validateTruth( u, { id: FL } ).join( '\n' ), why, JSON.stringify( bad ) );
  }
} );

/** The fixture with a state that moves the magnet under the top-left toggle; `states` on the no-cover row when given. */
const underToggle = states => t => {
  t.states.push( { name: 'magnet-under-toggle', set: { 'magnet.positionProperty': { x: 90, y: 40 } } } );
  Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ], landscape: [ [ 844, 390 ] ] }, states ? { states } : {} );
};
test( 'KIT11 3b V15 no-cover with `states` drives each named truth state (as V13 does) and measures the kit\'s boxes again at every size and in both views ("@state <name>"): the magnet moved under the toggle is reported only there; without `states` nothing changes', { skip: SKIP_FL, ...T }, async () => {
  const run = async ( name, states ) => noCover( await checkSceneOps( { target: await pageOf( FL, name, { truth: underToggle( states ) } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } ) );
  const on = await run( 'kit11-3b-on', [ 'magnet-under-toggle' ] );
  assert.equal( on.ok, false, on.detail );
  for ( const mode of [ 'fixed', 'orbit' ] ) { assert.match( on.detail, new RegExp( `screen 0 ${mode} 1280x800 @state magnet-under-toggle: seg \\[[^\\]]*\\] covers 3D object "magnet"` ), on.detail ); }
  assert.match( on.detail, /screen 0 (fixed|orbit) (390x844|844x390) @state magnet-under-toggle: /, 'the phone sizes are measured in the state too' );
  assert.doesNotMatch( on.detail, /@start: [^;]*magnet/, 'the start state is clear' );
  const off = await run( 'kit11-3b-off', null );
  assert.doesNotMatch( off.detail, /@state|magnet/, off.detail );
} );

// ---- 4 a place's own `concepts` spot wins over `extras: "beside"` --------------------------------------------------------------------------
/** In-page: the client boxes of the toggle, the caption and the 「개념도」 box, and whether the latter is in its own place. */
const kitBoxes = () => {
  const r = q => { const e = document.querySelector( q ); if ( !e || e.hidden ) { return null; } const b = e.getBoundingClientRect(); return b.width ? [ b.left, b.top, b.right, b.bottom ].map( Math.round ) : null; };
  const c = document.querySelector( '#bsshs-kit-ui .concepts' );
  return { extras: document.querySelector( '#bsshs-kit-ui' ).getAttribute( 'data-extras' ), seg: r( '#bsshs-kit-ui .seg' ), caption: r( '#bsshs-kit-ui .caption' ), concepts: r( '#bsshs-kit-ui .concepts' ), own: c.hasAttribute( 'data-own' ), position: getComputedStyle( c ).position };
};
test( 'KIT11 4a a place with `extras: "beside"` AND its own `concepts` spot keeps the 「개념도」 labels at that spot (not in the toggle row): 1280 and 740x360 (compact, 「설명」 folded and open), 「고정」 and 「돌려 보기」; the caption still sits in the row', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit11-4a', { truth: t => {
    t.toggle = { corner: 'bottom-left', dy: 20, extras: 'beside', concepts: { corner: 'top-left', dx: 0, dy: 0 },
      landscape: { corner: 'bottom-left', dy: 20, compact: true, extras: 'beside', concepts: { corner: 'top-left', dx: 0, dy: 0 },
        orbit: { corner: 'bottom-left', dy: 20, compact: true, extras: 'beside', concepts: { corner: 'top-left', dx: 0, dy: 70, maxWidth: 200 } } } };
  } } );
  for ( const [ w, h ] of [ [ 1280, 800 ], [ 740, 360 ] ] ) {
    const s = await openScenePage( browser, file, { width: w, height: h, mobile: w < 1000 } );
    try {
      await goScreen( s.page, 0 ); await settle( s.page );
      for ( const mode of [ 'fixed', 'orbit' ] ) {
        await setMode( s.page, mode );
        for ( const open of [ false, true ] ) {
          if ( open ) { await s.page.evaluate( () => { const i = document.querySelector( '#bsshs-kit-ui .info' ); if ( i && !i.hidden && i.getAttribute( 'aria-expanded' ) !== 'true' ) { i.click(); } } ); await settle( s.page ); }
          const b = await s.page.evaluate( kitBoxes ), at = `${w}x${h} ${mode}${open ? ' open' : ''}: ${JSON.stringify( b )}`;
          assert.equal( b.extras, 'beside', at );
          assert.ok( b.own && b.position === 'fixed', at );
          const dy = w < 1000 && mode === 'orbit' ? 70 : 0;
          assert.ok( b.concepts && Math.abs( b.concepts[ 0 ] - 12 ) <= 1 && Math.abs( b.concepts[ 1 ] - ( 12 + dy ) ) <= 1, `the labels at their own top-left spot: ${at}` );
          assert.ok( b.concepts[ 3 ] < b.seg[ 1 ], `the labels are not in the toggle's row: ${at}` );
          // (the row's height: KIT11 4b; a caption over the navigation bar is lifted above the toggle's top)
          if ( b.caption ) { assert.ok( b.caption[ 0 ] >= b.seg[ 2 ] - 0.5 && b.caption[ 3 ] <= b.seg[ 3 ] + 0.5, `the caption sits in the row beside the toggle: ${at}` ); }
        }
      }
    }
    finally { await s.context.close(); }
  }
} );

/** In-page: the toggle, the caption, the back button and the navigation bar's top (client px). */
const besideRow = () => {
  const r = q => { const e = document.querySelector( q ); if ( !e || e.hidden || !e.getBoundingClientRect().width ) { return null; } const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
  return { seg: r( '#bsshs-kit-ui .seg' ), caption: r( '#bsshs-kit-ui .caption' ), back: r( '#bsshs-kit-ui .back' ), navTop: d.top + sim.navigationBar.globalBounds.minY };
};
test( 'KIT11 4b `extras: "beside"` at a bottom corner: the toggle sitting on the navigation bar keeps its place when 「돌려 보기」 adds the caption and the back button to its row, and those two are lifted just clear of the bar (the lift is on the flex item, the row lines up on the toggle\'s bottom edge); 1280x800 and 1024x768', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit11-4b', { truth: t => { t.toggle = { corner: 'bottom-left', dy: 0, extras: 'beside' }; } } );
  const s = await openScenePage( browser, file, { width: 1280, height: 800 } );
  try {
    await goScreen( s.page, 0 ); await settle( s.page );
    for ( const [ w, h ] of [ [ 1280, 800 ], [ 1024, 768 ] ] ) {
      await s.page.setViewportSize( { width: w, height: h } ); await settle( s.page );
      await setMode( s.page, 'fixed' );
      const fixed = await s.page.evaluate( besideRow );
      await setMode( s.page, 'orbit' );
      const orbit = await s.page.evaluate( besideRow ), at = `${w}x${h}: ${JSON.stringify( { fixed, orbit } )}`;
      assert.ok( fixed.seg.bottom > fixed.navTop + 10, `the toggle sits on the bar: ${at}` );
      assert.ok( Math.abs( orbit.seg.top - fixed.seg.top ) < 0.5 && Math.abs( orbit.seg.left - fixed.seg.left ) < 0.5, `the toggle did not move: ${at}` );
      for ( const k of [ 'caption', 'back' ] ) {
        assert.ok( orbit[ k ], `${k} shown: ${at}` );
        assert.ok( orbit[ k ].left >= orbit.seg.right - 0.5, `${k} beside the toggle: ${at}` );
        assert.ok( orbit[ k ].bottom <= orbit.navTop + 0.5 && orbit[ k ].bottom > orbit.navTop - 3, `${k} lifted just clear of the bar: ${at}` );
      }
    }
  }
  finally { await s.context.close(); }
} );
