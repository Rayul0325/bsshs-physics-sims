// The kit fixes of round 3 (scene builders' requests after the second batch; kit3d/AGENTS.md, docs/verify.md): one test per fix, named
// "KIT3 n". Each test is the one that must fail when exactly that fix is broken (mutation check). Pure parts run on fake scenery nodes;
// the rest on the real faradays-law build with the fixture scenes of tests/kit3d/fixtures.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, FIXTURE_SCENES, makeScenes, scenePage, skipFor, themedBuild } from './helpers.mjs';
import { makePickYield, makeHider, makeReader, phetPopupOpen } from '../../kit3d/runtime/sim.mjs';
import { validateTruth, screenToggle, orbitViewFor, isPortrait } from '../../kit3d/truth.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, applyModelSet } from '../../tools/lib/scene-page.mjs';
import { probeHitboxes, maskOf, compareMasks, verdict, HITBOX_DEFAULTS } from '../../tools/lib/scene-hitbox.mjs';
import { checkSceneOps, mouseDrag, touchDrag, DRAG_STEP_MS, uiExtrasFit } from '../../tools/check-scene-ops.mjs';
import { checkScenePerf, settleFrames } from '../../tools/check-scene-perf.mjs';

const ID = 'faradays-law';
const SKIP = skipFor( ID );
const T = { timeout: 15 * 60 * 1000 };
let browser;

before( async () => {
  if ( SKIP ) { return; }
  const { chromium } = await import( 'playwright' );
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
} );
after( async () => { await browser?.close(); } );

const pageOf = ( name, v ) => scenePage( name, ID, v ? makeScenes( name, ID, v ) : FIXTURE_SCENES );
const fixtureTruth = () => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, ID, 'truth.json' ), 'utf8' ) );

// ---- fake scenery ---------------------------------------------------------------------------------------------------------------------
/** A kite-like Shape: rect() records rectangles, containsPoint is what scenery's picker asks. */
class FakeShape {
  constructor() { this.rects = []; }
  rect( x, y, w, h ) { this.rects.push( { x, y, w, h } ); return this; }
  containsPoint( p ) { return this.rects.some( r => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h ); }
  get bounds() { const r = this.rects; return { minX: Math.min( ...r.map( q => q.x ) ), minY: Math.min( ...r.map( q => q.y ) ), maxX: Math.max( ...r.map( q => q.x + q.w ) ), maxY: Math.max( ...r.map( q => q.y + q.h ) ) }; }
}
/** PhET's own area of a balloon: an ellipse (bounds = its box, containsPoint = inside the ellipse). */
const ellipse = ( cx, cy, rx, ry ) => ( { bounds: { minX: cx - rx, maxX: cx + rx, minY: cy - ry, maxY: cy + ry }, containsPoint: p => ( ( p.x - cx ) / rx ) ** 2 + ( ( p.y - cy ) / ry ) ** 2 <= 1 } );
const box = ( minX, minY, maxX, maxY ) => ( { minX, minY, maxX, maxY } );
const fakeNode = ( b, o = {} ) => {
  const n = { visible: true, localBounds: b, mouseArea: o.mouseArea ?? null, touchArea: o.touchArea ?? null, pickable: null, parents: o.parent ? [ o.parent ] : [],
    children: o.withShape ? [ { _shape: new FakeShape(), children: [], pickable: null } ] : o.children || [],
    localToGlobalBounds: x => x, globalToLocalBounds: x => x };
  return n;
};
const at = ( a, x, y ) => a.containsPoint( { x, y } );

// ---- 1 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 1a pickYield cuts the holes out of the node\'s SAVED own areas (a balloon\'s ellipse stays an ellipse), not out of its bounds; real scenery honours it', { skip: SKIP, ...T }, async () => {
  // pure: own mouse and touch ellipses, a control over the right part
  const mouse = ellipse( 50, 100, 50, 100 ), touch = ellipse( 50, 100, 55, 105 );
  const balloon = fakeNode( box( 0, 0, 100, 200 ), { mouseArea: mouse, touchArea: touch, withShape: true } );
  const ctl = fakeNode( box( 80, 90, 140, 110 ) );
  const y = makePickYield( [ { node: balloon, yieldTo: [ ctl ] } ] );
  y.apply();
  assert.notEqual( balloon.mouseArea, mouse, 'the holes are in force' );
  assert.equal( at( balloon.mouseArea, 50, 100 ), true, 'inside the ellipse, away from the control: grabbed' );
  assert.equal( at( balloon.mouseArea, 90, 100 ), false, 'under the control: not grabbed' );
  assert.equal( at( balloon.mouseArea, 3, 3 ), false, 'the corner of the bounds outside the ellipse stays outside (it was grabbed with the bounds rectangle)' );
  assert.equal( at( balloon.touchArea, 3, 3 ), false, 'touch: the same, from PhET\'s touch ellipse' );
  assert.equal( at( balloon.touchArea, 50, -3 ), true, 'touch keeps PhET\'s own margin' );
  const first = balloon.mouseArea;
  y.apply();
  assert.equal( balloon.mouseArea, first, 'same holes next frame: no new Shape (no scenery invalidation)' );
  // PhET replaces its area while the holes are in force: that is the area from now on (and what restore() gives back)
  const bigger = ellipse( 50, 100, 50, 60 );
  balloon.mouseArea = bigger; y.apply();
  assert.equal( at( balloon.mouseArea, 50, 30 ), false, 'the new PhET area is the base now' );
  y.restore();
  assert.equal( balloon.mouseArea, bigger ); assert.equal( balloon.touchArea, touch, 'restore gives PhET\'s areas back' );

  // real scenery: the faradays-law magnet node gets an ellipse area, the flip button is moved over its right end
  const file = await pageOf( 'kit3-1a', { truth: t => { t.screens[ 0 ].pickYield = [ { node: 'magnetBody', yieldTo: [ 'flipButton' ] } ]; } } );
  const { page, context, errors } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ], flip = view.children[ 5 ].children[ 0 ];
      const Shape = window.phet.kite.Shape, b = magnet.localBounds;
      window.__ell = Shape.ellipse( b.centerX, b.centerY, b.width / 2, b.height / 2, 0 );
      magnet.mouseArea = window.__ell; magnet.touchArea = window.__ell;
      const V2 = sim.display.rootNode.translation.constructor, g = n => n.localToGlobalBounds( n.localBounds ), m = g( magnet ), f = g( flip );
      const to = flip.parents[ 0 ].globalToLocalPoint( new V2( m.maxX, m.centerY ) ), from = flip.parents[ 0 ].globalToLocalPoint( new V2( f.centerX, f.centerY ) );
      flip.translation = flip.translation.plusXY( to.x - from.x, to.y - from.y );
    } );
    await frames( page ); await page.waitForTimeout( 300 ); await frames( page );
    const r = await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ], flip = view.children[ 5 ].children[ 0 ];
      const V2 = sim.display.rootNode.translation.constructor, b = magnet.localBounds;
      const hit = ( x, y ) => { const g = magnet.localToGlobalPoint( new V2( x, y ) ); const tr = sim.display.rootNode.hitTest( g, true, false ); return !tr ? 'nothing' : tr.nodes.includes( magnet ) ? 'magnet' : tr.nodes.includes( flip ) ? 'flip' : 'other'; };
      return { inForce: magnet.mouseArea !== window.__ell, centreLeft: hit( b.minX + b.width * 0.3, b.centerY ), corner: hit( b.minX + 1, b.minY + 1 ), underFlip: hit( b.maxX - 2, b.centerY ) };
    } );
    assert.equal( r.inForce, true, JSON.stringify( r ) );
    assert.equal( r.centreLeft, 'magnet', `inside the ellipse: the magnet (${JSON.stringify( r )})` );
    assert.notEqual( r.corner, 'magnet', `the bounds corner outside the ellipse is not the magnet's (${JSON.stringify( r )})` );
    assert.equal( r.underFlip, 'flip', `under the flip button: the button (${JSON.stringify( r )})` );
    await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) ); await frames( page );
    assert.equal( await page.evaluate( () => { const sim = window.phet.joist.sim; return sim.screens.find( s => s !== sim.homeScreen ).view.children[ 7 ].children[ 1 ].mouseArea === window.__ell; } ), true, '2D: PhET\'s (here: the test\'s) area object back' );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT3 1b pickYield without an own touch area: the touch base is PhET\'s own mouse area; with no own area at all the bounds (touch dilated by 10)', () => {
  const mouse = ellipse( 50, 100, 50, 100 );
  const balloon = fakeNode( box( 0, 0, 100, 200 ), { mouseArea: mouse, withShape: true } );
  const y = makePickYield( [ { node: balloon, yieldTo: [ fakeNode( box( 80, 90, 140, 110 ) ) ] } ] );
  y.apply();
  assert.equal( at( balloon.touchArea, 3, 3 ), false, 'touch follows the own mouse ellipse, not a dilated rectangle' );
  assert.equal( at( balloon.touchArea, 50, 100 ), true );
  assert.equal( at( balloon.touchArea, 90, 100 ), false, 'touch gives way under the control' );
  const bare = fakeNode( box( 0, 0, 100, 30 ), { withShape: true } );
  const y2 = makePickYield( [ { node: bare, yieldTo: [ fakeNode( box( 40, 0, 60, 30 ) ) ] } ] );
  y2.apply();
  assert.equal( at( bare.mouseArea, 5, 5 ), true, 'no own area: the bounds' ); assert.equal( at( bare.mouseArea, 5, 35 ), false );
  assert.equal( at( bare.touchArea, 5, 35 ), true, 'and touch 10 wider (PhET\'s usual touch area)' );
} );

test( 'KIT3 1c pickYield falls back to window.phet.kite.Shape when the node\'s subtree has no Shape to borrow the class from (Image / Text / lazy Rectangle)', () => {
  const prev = globalThis.window;
  globalThis.window = { phet: { kite: { Shape: FakeShape } } };
  try {
    const meter = fakeNode( box( 0, 0, 100, 60 ), { children: [ { _image: {}, children: [], pickable: null } ] } );
    const y = makePickYield( [ { node: meter, yieldTo: [ fakeNode( box( 60, 0, 120, 30 ) ) ] } ] );
    y.apply();
    assert.ok( meter.mouseArea instanceof FakeShape, `the yield area was made with kite's Shape (got ${meter.mouseArea})` );
    assert.equal( at( meter.mouseArea, 80, 10 ), false ); assert.equal( at( meter.mouseArea, 20, 40 ), true );
    assert.equal( meter.children[ 0 ].pickable, false );
  }
  finally { globalThis.window = prev; }
} );

test( 'KIT3 1d pickYield: a control cuts a hole only while it and every parent are visible (a button inside a hidden panel covers nothing)', () => {
  const panel = { visible: false, parents: [] };
  const inHidden = fakeNode( box( 40, 0, 60, 30 ), { parent: panel } );
  const node = fakeNode( box( 0, 0, 100, 30 ), { withShape: true } );
  const y = makePickYield( [ { node, yieldTo: [ inHidden ] } ] );
  y.apply();
  assert.equal( node.mouseArea, null, 'the control is visible itself but its panel is not: PhET\'s areas stay' );
  panel.visible = true; y.apply();
  assert.ok( node.mouseArea, 'panel shown: the hole is cut' );
} );

// ---- 2 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 2 V15 hitbox: a cell where ANOTHER grabbable object\'s hidden node is on top in PhET\'s order is covered for this object (the press goes there in 2D too)', { skip: SKIP, ...T }, async () => {
  // compareMasks: touch-missing counts only the seen cells that are not taken by another object for touch
  const seen = maskOf( '1111' ), grab = maskOf( '1100' );
  assert.equal( compareMasks( { seen, grab, grabTouch: grab, seenTouch: maskOf( '1100' ), cols: 4, rows: 1, cell: 6, tolPx: 0 } ).touchMissing, 0 );
  assert.equal( compareMasks( { seen, grab, grabTouch: grab, cols: 4, rows: 1, cell: 6, tolPx: 0 } ).touchMissing, 2, 'default: every seen cell' );
  const file = await pageOf( 'kit3-2', { scene: 'two-draggables.scene.mjs', truth: t => { t.screens[ 0 ].hide.push( { node: 'flipButton', mode: 'opacity' } ); } } );
  const { page, context } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    // move the flip button so that its upper half lies under the magnet (the magnet node is above it in PhET's order)
    await page.evaluate( () => {
      const sim = window.phet.joist.sim, view = sim.screens.find( s => s !== sim.homeScreen ).view, magnet = view.children[ 7 ].children[ 1 ], flip = view.children[ 5 ].children[ 0 ];
      const V2 = sim.display.rootNode.translation.constructor, g = n => n.localToGlobalBounds( n.localBounds ), m = g( magnet ), f = g( flip );
      const to = flip.parents[ 0 ].globalToLocalPoint( new V2( m.centerX, m.maxY ) ), from = flip.parents[ 0 ].globalToLocalPoint( new V2( f.centerX, f.centerY ) );
      flip.translation = flip.translation.plusXY( to.x - from.x, to.y - from.y );
    } );
    await frames( page ); await page.waitForTimeout( 400 ); await frames( page );
    const r = await page.evaluate( probeHitboxes, { index: 0, step: HITBOX_DEFAULTS.step, objects: [ { id: 'magnet', paths: [ [ 7, 1 ] ] }, { id: 'flip', paths: [ [ 5, 0 ] ] } ], mode: 'fixed' } );
    const cmp = id => { const m = r.objects[ id ]; return compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: maskOf( m.grabTouch ), seenTouch: maskOf( m.seenTouch ), cols: r.cols, rows: r.rows, cell: r.cw, tolPx: HITBOX_DEFAULTS.tolPx } ); };
    const t = { maxShare: HITBOX_DEFAULTS.maxShare, minCells: HITBOX_DEFAULTS.minCells };
    const flip = cmp( 'flip' ), magnet = cmp( 'magnet' );
    assert.ok( flip.seenCells >= HITBOX_DEFAULTS.minCells, `the flip object is still seen below the magnet (${JSON.stringify( flip )})` );
    assert.equal( verdict( flip, t ).ok, true, `flip: the half under the magnet is the magnet's: ${JSON.stringify( flip )}` );
    assert.equal( verdict( magnet, t ).ok, true, `magnet unchanged: ${JSON.stringify( magnet )}` );
  }
  finally { await context.close(); }
} );

// ---- 3 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 3a the kit toggle steps aside while a PhET popup (the PhET menu) is open; V15 no-cover opens the menu and fails a toggle that overlaps it', { skip: SKIP, ...T }, async () => {
  assert.equal( phetPopupOpen( { modalNodeStack: { length: 1 } } ), true ); assert.equal( phetPopupOpen( { modalNodeStack: { _array: [] }, topLayer: { children: [] } } ), false );
  assert.equal( phetPopupOpen( { topLayer: { children: [ { visible: true } ] } } ), true, 'old joist: a visible popup in topLayer' );
  assert.equal( phetPopupOpen( { modalNodeStack: [], barrierRectangle: { visible: true } } ), true );
  // the toggle right where the PhET menu opens (bottom right, above the PhET button); on the phone it sits top-left (at 390 the
  // bottom-right stack covers the flip button, which V15 no-cover fails since kit round 6). Kit round 12: also top-left on a phone held
  // sideways: at 568x320 this stack does not fit above the toggle and flips below it, over the coil buttons; it passed before only because
  // the flip pushed the toggle itself up off the display (KIT12 1)
  const file = await pageOf( 'kit3-3a', { truth: t => { t.toggle = { corner: 'bottom-right', dx: 0, dy: 150, portrait: { corner: 'top-left' }, landscape: { corner: 'top-left' } }; } } );
  const { page, context } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const shown = () => page.evaluate( () => !document.querySelector( '#bsshs-kit-ui' ).hidden );
    assert.equal( await shown(), true );
    const btn = await page.evaluate( () => { const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), b = sim.navigationBar.globalBounds; return { x: d.left + b.maxX - 30, y: d.top + ( b.minY + b.maxY ) / 2 }; } );
    await page.mouse.click( btn.x, btn.y ); await page.waitForTimeout( 500 ); await frames( page );
    assert.deepEqual( await page.evaluate( () => [ window.__bsshsKit.popup, document.querySelector( '#bsshs-kit-ui' ).hidden ] ), [ true, true ], 'menu open: the toggle is hidden' );
    await page.keyboard.press( 'Escape' ); await page.waitForTimeout( 300 );
    if ( await page.evaluate( () => window.__bsshsKit.popup ) ) { await page.mouse.click( 300, 200 ); await page.waitForTimeout( 300 ); }
    await frames( page );
    assert.equal( await shown(), true, 'menu closed: the toggle is back' );
  }
  finally { await context.close(); }
  // `wide: '1280'` (kit round 11): this test is about the PhET menu; at 1024x768 this place lies on the magnet's letters (KIT11 1e/1f own the wide sizes)
  const r = await checkSceneOps( { target: file, plain: themedBuild( ID ), id: ID, quiet: true, only: [ 'no-cover' ], wide: '1280' } );
  assert.equal( r.ok, true, JSON.stringify( r.operations ) );
  assert.match( r.operations[ 0 ].detail, /menu open \(toggle hidden\)/ );
} );

test( 'KIT3 3b the caption, the back button and the concept labels stay inside the display and off the navigation bar (390 px, a toggle far from the corner); V15 no-cover checks it', { skip: SKIP, ...T }, async () => {
  // bsshs-laser's place: bottom-left, 150 px in, ON the nav bar (dy -11). At 390 the 230 px caption passed the right edge and stacked down
  // onto the nav bar's brand text. The check is V15 no-cover's own in-page function (uiExtrasFit), at 390 and 1280, fixed and turned.
  const file = await pageOf( 'kit3-3b', { truth: t => { t.toggle = { corner: 'bottom-left', dx: 150, dy: -11 }; t.derived = [ { export: 'fluxScale', concept: '자기 선속의 크기(모델 단위의 상대값)' } ]; } } );
  for ( const width of [ 390, 1280 ] ) {
    const { page, context } = await openScenePage( browser, file, { width } );
    try {
      await goScreen( page, 0 );
      for ( const mode of [ 'fixed', 'orbit' ] ) {
        await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), mode );
        await page.waitForTimeout( 500 ); await frames( page );
        const shown = await page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .caption, #bsshs-kit-ui .back, #bsshs-kit-ui .concept' ) ].filter( x => !x.hidden && x.offsetParent !== null ).length );
        assert.ok( shown >= ( mode === 'orbit' ? 3 : 1 ), `${width} ${mode}: the extras are there to be checked (${shown})` );
        assert.deepEqual( await page.evaluate( uiExtrasFit ), [], `${width} ${mode}` );
      }
      if ( width === 1280 ) {
        // a drawer side panel shrinks the display (not the window): the extras must stay inside the display, not reach the window's edge
        await page.evaluate( () => { const sim = window.phet.joist.sim; sim.resizeToWindow = function() {}; sim.resize( 330, 800 ); } );
        await frames( page ); await page.waitForTimeout( 400 ); await frames( page );
        assert.deepEqual( await page.evaluate( uiExtrasFit ), [], 'display shrunk to 330 px inside a 1280 px window' );
      }
    }
    finally { await context.close(); }
  }
  // waves-intro's place: top-left pushed 16 px OUT of the display (dx -16): the toggle may overhang, its extras stay inside
  const out = await pageOf( 'kit3-3b-out', { truth: t => { t.toggle = { corner: 'top-left', dx: -16, dy: -13 }; t.derived = [ { export: 'fluxScale', concept: '자기 선속의 크기(모델 단위의 상대값)' } ]; } } );
  {
    const { page, context } = await openScenePage( browser, out );
    try {
      await goScreen( page, 0 );
      await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
      await page.waitForTimeout( 500 ); await frames( page );
      assert.deepEqual( await page.evaluate( uiExtrasFit ), [], 'toggle overhanging the left edge' );
    }
    finally { await context.close(); }
  }
} );

// ---- 4 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 4 kit.camera is the world camera (scenes no longer reach into window.__bsshsKit.world.camera)', { skip: SKIP, ...T }, async () => {
  const { page, context, errors } = await openScenePage( browser, await pageOf( 'kit3-4', { scene: 'camera-target.scene.mjs' } ) );
  try {
    await goScreen( page, 0 );
    const c = await page.evaluate( () => window.__fixtureCamera );
    assert.deepEqual( [ c.same, c.sameNow, c.type ], [ true, true, 'PerspectiveCamera' ] );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

// ---- 5 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 5 applyModelSet builds enum values ($enum), Vector3 / Bounds3 values with their own constructors, and model references ($ref)', () => {
  class V3 { constructor( x, y, z ) { Object.assign( this, { x, y, z } ); } }
  class B3 { constructor( ...a ) { this.a = a; } }
  class V2 { constructor( x, y ) { Object.assign( this, { x, y } ); } }
  const Mode = { name: 'Mode' };
  const OPEN = { name: 'OPEN_CIRCUIT', enumeration: Mode }, LIGHT = { name: 'LIGHT_BULB_CONNECTED', enumeration: Mode };
  const prop = ( value, extra = {} ) => ( { value, ...extra } );
  const meterA = { id: 'voltmeter' }, meterB = { id: 'ammeter' };
  const model = {
    connection: prop( OPEN, { validValues: [ OPEN, LIGHT ] } ), probe: prop( new V3( 0, 0, 0 ) ), area: prop( new B3( 0, 0, 0, 1, 1, 1 ) ), pos: prop( new V2( 0, 0 ) ),
    meters: [ meterA, meterB ], indicator: prop( meterA ), plain: prop( 1 ), lane: prop( null )
  };
  const prev = globalThis.window;
  globalThis.window = { phet: { joist: { sim: { simScreens: [ { model } ] } } } };
  try {
    applyModelSet( { index: 0, set: { connection: { $enum: 'LIGHT_BULB_CONNECTED' }, probe: { x: 1, y: 2, z: 3 }, area: { minX: 0, minY: 1, minZ: 2, maxX: 3, maxY: 4, maxZ: 5 }, pos: { $vector: [ 7, 8 ] }, indicator: { $ref: 'meters[1]' }, plain: 5, lane: { x: 1, y: 2 } } } );
    assert.equal( model.connection.value, LIGHT, 'enum by name from validValues' );
    assert.ok( model.probe.value instanceof V3 ); assert.deepEqual( { ...model.probe.value }, { x: 1, y: 2, z: 3 }, 'z kept' );
    assert.ok( model.area.value instanceof B3 ); assert.deepEqual( model.area.value.a, [ 0, 1, 2, 3, 4, 5 ] );
    assert.ok( model.pos.value instanceof V2 ); assert.deepEqual( { ...model.pos.value }, { x: 7, y: 8 } );
    assert.equal( model.indicator.value, meterB, 'the very model object at the path' );
    assert.equal( model.plain.value, 5 ); assert.deepEqual( model.lane.value, { x: 1, y: 2 }, 'nothing to take a constructor from: the plain object, as before' );
    assert.throws( () => applyModelSet( { index: 0, set: { connection: { $enum: 'NOPE' } } } ), /no enumeration value NOPE/ );
  }
  finally { globalThis.window = prev; }
} );

// ---- 6 ------------------------------------------------------------------------------------------------------------------------------
/** A stroke that draws nothing: null, or the paint `transparent` hide `self` writes. */
const blank = v => v === null || v === 'transparent';
const hnode = ( o = {} ) => ( { opacity: 1, visible: true, children: [], _inputListeners: [], ...o } );
test( 'KIT3 6a hide mode children runs again when a child is REPLACED (same count, new picture), not only when the count changes', () => {
  const picA = hnode(), button = hnode( { _inputListeners: [ {} ] } );
  const emitter = hnode( { children: [ picA, button ] } );
  const h = makeHider( [ { node: emitter, mode: 'children' } ] );
  h.apply();
  assert.equal( picA.opacity, 0 ); assert.equal( button.opacity, 1 );
  const picB = hnode();
  emitter.children = [ picB, button ]; // the sim swaps the emitter picture on a wavelength change
  h.apply();
  assert.equal( picB.opacity, 0, 'the new picture is hidden too' );
  h.restore();
  assert.equal( picB.opacity, 1 );
} );

test( 'KIT3 6b hide mode self hides a node\'s OWN drawing (fill, stroke, image picture) and keeps its children, text included; restore puts it back', () => {
  const label = hnode( { stringProperty: { value: '관측 창' }, _string: '관측 창' } );
  const windowNode = hnode( { fill: 'paint', stroke: 'line', _shape: {}, children: [ label ] } );
  const picture = hnode( { _image: {}, imageOpacity: 1 } );
  const h = makeHider( [ { node: windowNode, mode: 'self' }, { node: picture, mode: 'self' } ] );
  h.apply(); h.apply();
  // the stroke is blank (how it is blanked, and that the bounds stay, is tests/kit3d/self-stroke.test.mjs)
  assert.deepEqual( [ windowNode.fill, blank( windowNode.stroke ), windowNode.opacity, label.opacity ], [ null, true, 1, 1 ] );
  assert.deepEqual( [ picture.imageOpacity, picture.opacity ], [ 0, 1 ] );
  assert.equal( h.hides( windowNode ), true );
  h.restore();
  assert.deepEqual( [ windowNode.fill, windowNode.stroke, picture.imageOpacity ], [ 'paint', 'line', 1 ] );
  assert.deepEqual( validateTruth( ( () => { const t = fixtureTruth(); t.screens[ 0 ].hide = [ { node: 'magnetBody', mode: 'self' } ]; return t; } )(), { id: ID, deriveExports: [ 'fluxScale' ] } ), [] );
} );

test( 'KIT3 6c hide enforce: a node the sim restyles every step is hidden again by a listener on its own opacity/visible Property, at once; restore unlinks', () => {
  const tinyProp = node => { const ls = new Set(); return { ls, lazyLink: f => ls.add( f ), unlink: f => ls.delete( f ), fire: v => { for ( const f of [ ...ls ] ) { f( v ); } } }; };
  const electron = hnode(); electron.opacityProperty = tinyProp( electron );
  const glow = hnode(); glow.visibleProperty = tinyProp( glow );
  const h = makeHider( [ { node: electron, mode: 'opacity', enforce: true }, { node: glow, mode: 'visible', enforce: true } ] );
  h.apply();
  electron.opacity = 0.8; electron.opacityProperty.fire( 0.8 ); // the sim's step writes the opacity
  assert.equal( electron.opacity, 0, 'put back in the same moment, not at the next kit frame' );
  glow.visible = true; glow.visibleProperty.fire( true );
  assert.equal( glow.visible, false );
  h.restore();
  assert.equal( electron.opacityProperty.ls.size + glow.visibleProperty.ls.size, 0, 'listeners removed' );
  assert.equal( electron.opacity, 1 );
  assert.match( validateTruth( ( () => { const t = fixtureTruth(); t.screens[ 0 ].hide = [ { node: 'magnetBody', mode: 'art', enforce: true } ]; return t; } )(), { id: ID, deriveExports: [ 'fluxScale' ] } ).join( '\n' ), /enforce must be a boolean on an opacity, layer or visible row/ );
} );

// ---- 7 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 7a portrait variants: toggle.portrait (top level or per screen) and orbitView.portrait { targetX, targetY, ... } apply on a tall display', { skip: SKIP, ...T }, async () => {
  const truth = { toggle: { corner: 'bottom-left', dx: 150, dy: 0, portrait: { corner: 'top-right', dx: 4, dy: 50 } }, orbitView: { yaw: -0.5, zoom: 1.2, portraitZoom: 0.9, targetX: 20, portrait: { targetX: -40, targetY: 30 } } };
  assert.equal( screenToggle( truth, null, false ).corner, 'bottom-left' ); assert.equal( screenToggle( truth, null, true ).corner, 'top-right' );
  assert.equal( screenToggle( truth, { toggle: { corner: 'top-left', portrait: { corner: 'bottom-right' } } }, true ).corner, 'bottom-right', 'a screen\'s own portrait variant' );
  assert.deepEqual( orbitViewFor( truth, false ), { yaw: -0.5, pitch: undefined, zoom: 1.2, targetX: 20, targetY: 0 } );
  assert.deepEqual( orbitViewFor( truth, true ), { yaw: -0.5, pitch: undefined, zoom: 0.9, targetX: -40, targetY: 30 } );
  assert.equal( isPortrait( { width: 390, height: 844 } ), true ); assert.equal( isPortrait( { width: 1280, height: 800 } ), false );
  const v = t => validateTruth( t, { id: ID, deriveExports: [ 'fluxScale' ] } ).join( '\n' );
  assert.equal( v( Object.assign( fixtureTruth(), truth ) ), '' );
  assert.match( v( Object.assign( fixtureTruth(), { orbitView: { portrait: { roll: 1 } } } ) ), /orbitView\.portrait\.roll/ );
  assert.match( v( Object.assign( fixtureTruth(), { toggle: { corner: 'top-left', portrait: { corner: 'middle' } } } ) ), /toggle\.portrait\.corner/ );
  // in the browser: the phone page puts the toggle at the portrait corner and turns around the portrait centre
  const file = await pageOf( 'kit3-7a', { truth: t => { Object.assign( t, truth ); } } );
  const { page, context } = await openScenePage( browser, file, { width: 390 } );
  try {
    await goScreen( page, 0 );
    const g = await page.evaluate( () => { const u = document.querySelector( '#bsshs-kit-ui' ); const r = u.getBoundingClientRect(), d = window.phet.joist.sim.display.domElement.getBoundingClientRect(); return { corner: u.getAttribute( 'data-corner' ), right: d.right - r.right, top: r.top - d.top }; } );
    assert.equal( g.corner, 'top-right' ); assert.ok( Math.abs( g.right - 16 ) <= 1 && Math.abs( g.top - 62 ) <= 1, JSON.stringify( g ) );
    await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
    await page.waitForTimeout( 1500 ); await frames( page );
    const t = await page.evaluate( () => [ window.__bsshsKit.world.view.targetX, window.__bsshsKit.world.view.targetY ] );
    assert.ok( t[ 0 ] < -30 && t[ 1 ] > 20, `the portrait turn centre (${t})` );
  }
  finally { await context.close(); }
} );

test( 'KIT3 7b the kit does not overwrite a turn centre the scene set: kit.setOrbitTarget, or kit.view.targetX/targetY written in update()', { skip: SKIP, ...T }, async () => {
  for ( const [ mode, want ] of [ [ 'set', [ 90, -30 ] ], [ 'direct', [ 77, -11 ] ] ] ) {
    const file = await pageOf( `kit3-7b-${mode}`, { scene: 'camera-target.scene.mjs', truth: t => { t.screens[ 0 ].targetMode = mode; t.orbitView = { targetX: -100, targetY: 50 }; } } );
    const { page, context, errors } = await openScenePage( browser, file );
    try {
      await goScreen( page, 0 );
      await page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
      await page.waitForTimeout( 1500 ); await frames( page );
      const t = await page.evaluate( () => [ window.__bsshsKit.world.view.targetX, window.__bsshsKit.world.view.targetY ] );
      assert.ok( Math.abs( t[ 0 ] - want[ 0 ] ) < 1 && Math.abs( t[ 1 ] - want[ 1 ] ) < 1, `${mode}: turn centre ${t}, want ${want} (truth says -100, 50)` );
      assert.deepEqual( errors, [] );
    }
    finally { await context.close(); }
  }
} );

// ---- 8 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 8 V16 times the frames only after the first ones settle (a one-time stall after the screen opens), and reports the stall on its own', { skip: SKIP, ...T }, async () => {
  // settleFrames on a fake clock: a 30 s first frame, then fast ones
  const prev = { raf: globalThis.requestAnimationFrame, perf: globalThis.performance };
  const times = [ 0, 30000, 30020, 30040, 30060, 30080, 30100, 30120, 30140, 30160, 30180, 30200 ];
  let i = 0;
  Object.defineProperty( globalThis, 'performance', { value: { now: () => times[ 0 ] }, configurable: true, writable: true } );
  globalThis.requestAnimationFrame = f => { i++; setImmediate( () => f( times[ i ] ) ); };
  try {
    const s = await settleFrames( { limitMs: 250, calm: 10, maxWaitMs: 120000 } );
    assert.deepEqual( s, { settleMs: 30200, stallMs: 30000, frames: 11, settled: true } );
  }
  finally { globalThis.requestAnimationFrame = prev.raf; Object.defineProperty( globalThis, 'performance', { value: prev.perf, configurable: true, writable: true } ); }
  const r = await checkScenePerf( { target: await pageOf( 'kit3-8' ), frames: 30, quiet: true } );
  const f = r.checks.frameTime;
  assert.ok( Number.isFinite( f.firstStallMs ) && Number.isFinite( f.settleMs ) && f.settled === true, JSON.stringify( f ) );
  assert.ok( f.ok, JSON.stringify( f ) );
} );

// ---- 9 ------------------------------------------------------------------------------------------------------------------------------
test( 'KIT3 9 V15 drag/touch rows: optional op.set on both pages before the input, and a pause between the moves of a drag', { skip: SKIP, ...T }, async () => {
  // the pause: every move is followed by a wait (op.stepMs, default DRAG_STEP_MS)
  const calls = [];
  const fake = { mouse: { move: async () => calls.push( 'move' ), down: async () => calls.push( 'down' ), up: async () => calls.push( 'up' ) }, waitForTimeout: async ms => calls.push( `wait ${ms}` ), evaluate: async () => calls.push( 'frame' ) };
  await mouseDrag( fake, { x: 0, y: 0 }, { x: 100, y: 0 } );
  assert.ok( DRAG_STEP_MS > 0 );
  assert.equal( calls.filter( c => c === `wait ${DRAG_STEP_MS}` ).length, 10, calls.join( ',' ) );
  calls.length = 0; await mouseDrag( fake, { x: 0, y: 0 }, { x: 100, y: 0 }, 0 );
  assert.equal( calls.filter( c => c.startsWith( 'wait' ) ).length, 1, 'stepMs 0: only the settle after the release' );
  assert.equal( typeof touchDrag, 'function' );
  // op.set: the voltmeter is switched on and the magnet moved on BOTH pages before the drag (the end states are compared, the 2D one is reported)
  const file = await pageOf( 'kit3-9', { truth: t => {
    t.screens[ 0 ].readPaths.voltmeterOn = 'voltmeterVisibleProperty.value';
    const d = t.operations.find( o => o.op === 'drag' ); d.set = { voltmeterVisibleProperty: true, 'magnet.positionProperty': { x: 300, y: 250 } }; d.read = [ 'voltmeterOn', 'magnetPos' ];
  } } );
  const r = await checkSceneOps( { target: file, plain: themedBuild( ID ), id: ID, quiet: true, only: [ 'drag' ] } );
  assert.equal( r.ok, true, JSON.stringify( r.operations ) );
  assert.match( r.operations[ 0 ].detail, /"voltmeterOn":true/, 'the set state reached the 2D page too (and the 3D page: the end states are equal)' );
  assert.match( validateTruth( ( () => { const t = fixtureTruth(); t.operations.find( o => o.op === 'drag' ).set = [ 1 ]; return t; } )(), { id: ID, deriveExports: [ 'fluxScale' ] } ).join( '\n' ), /operations\.drag: set must be an object/ );
} );

// ---- nice to have -------------------------------------------------------------------------------------------------------------------
test( 'KIT3 NICE kit.read copies {x, y} vectors below the depth limit (a photon position inside nested records)', () => {
  const prop = value => ( { value, link() {} } );
  const model = { slots: [ { photon: { state: { position: { x: 3, y: 4 }, speedProperty: prop( 2 ) } } } ] };
  const r = makeReader( model, { slots: 'slots' } );
  assert.deepEqual( r.read( 'slots' ), [ { photon: { state: { position: { x: 3, y: 4 } } } } ], 'the vector at depth 4 is copied; a nested record that deep still is not' );
} );

// ---- requests of the charges-and-fields builder (same round) --------------------------------------------------------------------------
test( 'KIT3 1e pickYield perChild: a child without its own mouse area is grabbed by its drawn, pickable parts under a listener (a sensor\'s ring), not its whole bounds (arrow, labels)', () => {
  const part = ( b, o = {} ) => ( { visible: o.visible ?? true, pickable: o.pickable ?? null, selfBounds: b, children: [], _inputListeners: [], localToGlobalBounds: x => x, globalToLocalBounds: x => x, parents: [] } );
  const ring = part( box( -7, -7, 8, 8 ) ), arrow = part( box( -30, -50, 30, -10 ), { pickable: false } ), label = part( box( 0, -14, 61, 4 ), { visible: false } );
  const sensor = { visible: true, pickable: null, selfBounds: { minX: NaN, minY: NaN, maxX: NaN, maxY: NaN }, localBounds: box( -30, -50, 30, 8 ), mouseArea: null, touchArea: null,
    children: [ ring, arrow, label ], _inputListeners: [ {} ], parents: [], localToGlobalBounds: x => x, globalToLocalBounds: x => x, _shape: null };
  for ( const k of sensor.children ) { k.parents = [ sensor ]; }
  const layer = { visible: true, children: [ sensor ], parents: [], _shape: new FakeShape() };
  const ctl = fakeNode( box( 5, -60, 80, 0 ) ); // a panel over the upper right of the sensor (it touches the ring)
  const y = makePickYield( [ { node: layer, yieldTo: [ ctl ], perChild: true } ] );
  y.apply();
  assert.ok( sensor.mouseArea, 'the control overlaps the sensor: the yield area is in force' );
  assert.equal( at( sensor.mouseArea, 0, 0 ), true, 'the ring is grabbed' );
  assert.equal( at( sensor.mouseArea, -20, -30 ), false, 'the arrow (pickable:false in PhET) is not, although it lies in the bounds' );
  assert.equal( at( sensor.mouseArea, 2, -12 ), false, 'nor an invisible label' );
  y.restore();
  assert.equal( sensor.mouseArea, null ); assert.equal( ring.pickable, null ); assert.equal( arrow.pickable, false );
} );

test( 'KIT3 10 hide mode visible: restore gives the value the SIM wrote while the kit kept the node hidden (a field canvas following a checkbox), else the saved one', () => {
  class VisNode {
    constructor( v ) { this._v = v; this.opacity = 1; this.children = []; const ls = new Set(); this.visibleProperty = { lazyLink: f => ls.add( f ), unlink: f => ls.delete( f ), ls }; }
    get visible() { return this._v; }
    set visible( v ) { this.setVisible( v ); }
    setVisible( v ) { const old = this._v; this._v = v; if ( old !== v ) { for ( const f of [ ...this.visibleProperty.ls ] ) { f( v ); } } return this; }
  }
  const field = new VisNode( true );
  const h = makeHider( [ { node: field, mode: 'visible' } ] );
  h.apply();
  assert.equal( field.visible, false );
  field.visible = false; // the user unchecks 「전기장」 while the 3D view runs: the sim writes false (no change of the flag)
  h.apply(); h.restore();
  assert.equal( field.visible, false, 'the sim\'s last write, not the flag saved at the first apply' );
  assert.equal( Object.prototype.hasOwnProperty.call( field, 'setVisible' ), false, 'the tracking is removed' );
  assert.equal( field.visibleProperty.ls.size, 0 );
  const lines = new VisNode( false );
  const h2 = makeHider( [ { node: lines, mode: 'visible' } ] );
  h2.apply(); lines.visible = true; h2.apply(); // the sim switches it on: the kit hides it again
  assert.equal( lines.visible, false ); h2.restore();
  assert.equal( lines.visible, true, 'switched on by the sim meanwhile: on in 2D' );
  const plain = new VisNode( true );
  const h3 = makeHider( [ { node: plain, mode: 'visible' } ] );
  h3.apply(); h3.restore();
  assert.equal( plain.visible, true, 'no sim write: the saved flag' );
} );

test( 'KIT3 11 pool update() gets info.node (the element\'s paired 2D node) and info.order (its index among the parent\'s children)', { skip: skipFor( 'charges-and-fields' ), ...T }, async () => {
  const CAF = 'charges-and-fields';
  const file = await scenePage( 'kit3-11', CAF, makeScenes( 'kit3-11', CAF, { scene: 'pool-info.scene.mjs' } ) );
  const { page, context, errors } = await openScenePage( browser, file );
  try {
    await goScreen( page, 0 );
    const { applyState } = await import( '../../tools/lib/scene-page.mjs' );
    const charge = ( x, y ) => ( { factory: 'addPositiveCharge', tandem: 'chargedParticleGroupTandem', set: { positionProperty: { x, y }, isActiveProperty: true } } );
    await applyState( page, 0, { name: 'two', add: [ charge( -1, 0.5 ), charge( 1, 0.5 ) ] } );
    let info = await page.evaluate( () => window.__poolInfo );
    const ids = Object.keys( info );
    assert.equal( ids.length, 2, JSON.stringify( info ) );
    assert.ok( ids.every( id => info[ id ].nodeIsChild && info[ id ].order >= 0 && info[ id ].holdsElement ), JSON.stringify( info ) );
    // PhET moves a dragged charge to the front: its order follows
    const first = await page.evaluate( () => { const sim = window.phet.joist.sim, layer = sim.screens[ 0 ].view.children[ 8 ], m = sim.screens[ 0 ].model; const n = layer.children.find( c => c.modelElement === m.chargedParticles._array[ 0 ] ); n.moveToFront(); return layer.children.length - 1; } );
    await frames( page ); await page.waitForTimeout( 200 ); await frames( page );
    info = await page.evaluate( () => window.__poolInfo );
    assert.ok( Object.values( info ).some( i => i.order === first && i.nodeIsChild ), `after moveToFront one instance is at ${first}: ${JSON.stringify( info )}` );
    assert.deepEqual( errors, [] );
  }
  finally { await context.close(); }
} );

test( 'KIT3 12 V15 opens the 2D page BEFORE the 3D page in every two-page operation (a heavy 2D page never gets ready next to a running kit loop)', () => {
  const src = readFileSync( path.join( ROOT, 'tools', 'check-scene-ops.mjs' ), 'utf8' );
  const both = [ ...src.matchAll( /const (A|B) = await open(2|3)\([^)]*\)[,;] (?:const )?(A|B) = await open(2|3)\(/g ) ];
  for ( const m of both ) { assert.deepEqual( [ m[ 1 ], m[ 2 ] ], [ 'B', '2' ], `opens the 2D page first: ${m[ 0 ]}` ); }
  // The input operations (drag, keyboard, touch) open both pages through inputPages, in a
  // frame-capped Chrome (docs/engineering-notes.md, 2026-12-12): its body must open the 2D page first too.
  const start = src.indexOf( 'const inputPages = async' );
  assert.ok( start > 0, 'inputPages is defined' );
  const body = src.slice( start, src.indexOf( '};', start ) );
  const b = body.search( /const B = await openSim\(/ );
  const a = body.search( /const A = await openScenePage\(/ );
  assert.ok( b > 0 && a > 0 && b < a, `inputPages opens the 2D page first: ${body}` );
  const viaInput = ( src.match( /= await inputPages\(/g ) || [] ).length;
  assert.ok( both.length + viaInput >= 6, `two-page openings found: ${both.length} direct + ${viaInput} through inputPages` );
} );
