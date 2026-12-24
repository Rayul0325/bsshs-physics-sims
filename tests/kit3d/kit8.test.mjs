// The kit fixes of round 8 (kit3d/AGENTS.md, docs/verify.md): one test per fix, named "KIT8 n". Each test is the one that must fail when
// exactly that fix is broken (mutation check). Pure parts run on plain data; the rest on the real faradays-law build with the fixture
// scene of tests/kit3d/fixtures (round 8 priority 1, inject-scene never rewriting its input, is tests/tools/inject-scene.test.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURE_SCENES, makeScenes, scenePage, skipFor } from './helpers.mjs';
import { GL_ARGS, openScenePage, goScreen, frames, kitState } from '../../tools/lib/scene-page.mjs';
import { uiOverObjects, uiInfoOpen, OBJECT_COVER, checkSceneOps } from '../../tools/check-scene-ops.mjs';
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

export const truthOf = id => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, id, 'truth.json' ), 'utf8' ) );
const pageOf = ( id, name, v ) => scenePage( name, id, v ? makeScenes( name, id, v ) : FIXTURE_SCENES );
async function open( file, o = {} ) {
  const s = await openScenePage( browser, file, o );
  await goScreen( s.page, 0 );
  return s;
}
const settle = async page => { await frames( page ); await page.waitForTimeout( 300 ); await frames( page ); };
const setMode = async ( page, m ) => { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), m ); await settle( page ); };

// ---- 2 the scene's afterCamera( kit, dt ) hook: after the camera of the frame is placed, before the render ---------------------------------
test( 'KIT8 2a afterCamera( kit, dt ) runs every kit frame after update() and after the camera is placed, right before the render: while 「돌려 보기」 eases in, it sees the camera the frame is drawn with (update() still sees the previous one); dt in seconds', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-2a', { scene: 'after-camera.scene.mjs' } ) );
  try {
    await settle( s.page );
    const r = await s.page.evaluate( () => {
      const k = window.__bsshsKit;
      k.setMode( 'orbit', { persist: false } ); // the camera eases toward the orbit start over many frames: it moves every frame
      window.__k8Order.length = 0; window.__k8Cam.length = 0; window.__k8Dt.length = 0;
      for ( let i = 0; i < 6; i++ ) { k.frameNow(); }
      const t = performance.now(); while ( performance.now() - t < 60 ) { /* a 60 ms gap before the next frame */ }
      k.frameNow();
      return { order: window.__k8Order.slice(), cam: window.__k8Cam.slice(), dt: window.__k8Dt.slice(), same: window.__k8SameKit };
    } );
    assert.deepEqual( r.order, Array( 7 ).fill( [ 'update', 'after', 'render' ] ).flat(), `one update, one afterCamera, one render per frame, in that order: ${r.order.join( ' ' )}` );
    for ( let f = 0; f < 7; f++ ) { assert.equal( r.cam[ f * 3 + 1 ], r.cam[ f * 3 + 2 ], `frame ${f}: afterCamera saw the camera of the render` ); }
    assert.ok( [ 0, 1, 2, 3, 4, 5 ].some( f => r.cam[ f * 3 ] !== r.cam[ f * 3 + 2 ] ), 'the camera moved between update() and the render (the case the hook is for)' );
    const last = r.dt[ r.dt.length - 1 ];
    assert.ok( last >= 0.055 && last < 1, `dt is in seconds (${last} after a 60 ms gap)` );
    assert.equal( r.same, true, 'the screen\'s kit is passed' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT8 2b a throwing afterCamera takes that screen back to 2D with one warning (like a throwing update), the page keeps no error', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-2b', { scene: 'after-camera.scene.mjs' } ) );
  try {
    await settle( s.page );
    assert.equal( ( await kitState( s.page ) ).active, true );
    await s.page.evaluate( () => { window.__k8Throw = true; } );
    await settle( s.page );
    const st = await kitState( s.page );
    assert.equal( st.active, false, 'the screen fell back to 2D' );
    assert.equal( st.fallback, null, 'only this screen, not the whole kit' );
    assert.equal( s.warnings.filter( w => /scene\.afterCamera failed: k8 boom/.test( w ) ).length, 1, s.warnings.join( ' | ' ) );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 3 the kit's id render for scenes: kit.idRender( opts ) and kit.idAt( x, y ) ------------------------------------------------------------
/** In-page: client px of a mesh's world centre under the camera as it is now. */
const screenOf = name => {
  const k = window.__k8Kit, m = window[ name ], v = k.view, p = m.getWorldPosition( m.position.clone() ).project( k.camera );
  return { x: v.left + ( p.x + 1 ) / 2 * v.W, y: v.top + ( 1 - p.y ) / 2 * v.H };
};
test( 'KIT8 3a kit.idRender / kit.idAt: the registered objects as V15 pickMap sees them (same cells, names, owner rule), idAt names the object at a point ("other" for an unregistered solid, null for nothing), a region is the same cells as the full pass, classOf gives the scene\'s own classes; options are validated; in afterCamera idAt finds the magnet under the frame\'s camera while 「돌려 보기」 eases in', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-3a', { scene: 'id-render.scene.mjs' } ) );
  try {
    await settle( s.page );
    for ( const mode of [ 'fixed', 'orbit' ] ) {
      await setMode( s.page, mode );
      const r = await s.page.evaluate( src => {
        const screenOf = ( 0, eval )( `(${src})` ), k = window.__k8Kit, kit = window.__bsshsKit;
        kit.frameNow();
        const pm = kit.pickMap( 4 ), full4 = k.idRender( { step: 4 } );
        const mag = screenOf( '__k8Mesh' ), blk = screenOf( '__k8Block' ), v = k.view;
        window.__k8IdCams.length = 0;
        // step 3: the grid (ceil( W / 3 ) x ceil( H / 3 ) cells) is not the canvas's aspect, so the window must keep the camera's own aspect
        const full = k.idRender( { step: 3 } );
        const region = { left: mag.x - 37.3, top: mag.y - 21.9, right: mag.x + 41.6, bottom: mag.y + 18.2 };
        const win = k.idRender( { step: 3, region } );
        const gridAspect = full.cols / full.rows;
        // the window pass projects every point to the very pixel of the full pass, shifted by the window origin (exact, not by cell luck)
        const idCams = window.__k8IdCams.length, [ cf, cw ] = window.__k8IdCams, P = window.__k8Mesh.position.constructor;
        const ndc = ( c, q ) => { const e = c.proj, i = c.inv, x0 = i[ 0 ] * q.x + i[ 4 ] * q.y + i[ 8 ] * q.z + i[ 12 ], y0 = i[ 1 ] * q.x + i[ 5 ] * q.y + i[ 9 ] * q.z + i[ 13 ], z0 = i[ 2 ] * q.x + i[ 6 ] * q.y + i[ 10 ] * q.z + i[ 14 ];
          const X = e[ 0 ] * x0 + e[ 4 ] * y0 + e[ 8 ] * z0 + e[ 12 ], Y = e[ 1 ] * x0 + e[ 5 ] * y0 + e[ 9 ] * z0 + e[ 13 ], Wc = e[ 3 ] * x0 + e[ 7 ] * y0 + e[ 11 ] * z0 + e[ 15 ]; return { x: X / Wc, y: Y / Wc }; };
        let projErr = 0;
        for ( const m of [ window.__k8Mesh, window.__k8Block ] ) {
          const q = m.getWorldPosition( new P() ), a = ndc( cf, q ), b = ndc( cw, q );
          const fx = ( a.x + 1 ) / 2 * cf.w, fy = ( 1 - a.y ) / 2 * cf.h, wx = ( b.x + 1 ) / 2 * cw.w, wy = ( 1 - b.y ) / 2 * cw.h;
          const i0 = Math.round( ( win.left - full.left ) / full.cw ), j0 = Math.round( ( win.top - full.top ) / full.ch );
          projErr = Math.max( projErr, Math.abs( fx - i0 - wx ), Math.abs( fy - j0 - wy ) );
        }
        let same = 0, diff = 0;
        for ( let j = 0; j < win.rows; j++ ) {
          for ( let i = 0; i < win.cols; i++ ) {
            const fi = Math.round( ( win.left - full.left ) / full.cw ) + i, fj = Math.round( ( win.top - full.top ) / full.ch ) + j;
            if ( win.ids[ j * win.cols + i ] === full.ids[ fj * full.cols + fi ] ) { same++; } else { diff++; }
          }
        }
        const cls = k.idRender( { step: 3, classOf: m => ( m === window.__k8Mesh ? 7 : m === window.__k8Block ? 9 : 0 ) } );
        const errs = [ { step: 0 }, { step: 65 }, { fine: 9 }, { fine: 1.5 }, { region: { left: 0, top: 0 } }, { classOf: 3 }, { only: 'magnet' }, { classOf: () => 300 } ].map( o => { try { k.idRender( o ); return null; } catch ( e ) { return e.message; } } );
        const cam = k.camera;
        return {
          pmSame: JSON.stringify( pm.ids ) === JSON.stringify( full4.ids ) && JSON.stringify( pm.names ) === JSON.stringify( full4.names ) && pm.cols === full4.cols && pm.left === full4.left,
          names: full4.names, atMag: k.idAt( mag.x, mag.y ), atBlock: k.idAt( blk.x, blk.y ), atEmpty: k.idAt( v.left + 3, v.top + 3 ), atOutside: k.idAt( v.left - 50, v.top - 50 ),
          mapAtMag: full.at( mag.x, mag.y ), mapOff: [ full.at( v.left - 50, mag.y ), full.at( v.left + v.W + 3, mag.y ), full.at( mag.x, v.top + v.H + 3 ) ], projErr, idCams, aspectGap: Math.abs( gridAspect - v.W / v.H ), win: { cols: win.cols, rows: win.rows, left: win.left, top: win.top, cw: win.cw }, same, diff,
          winInside: win.left <= region.left && win.left + win.cols * win.cw >= region.right && win.cols * win.cw < region.right - region.left + 2 * win.cw + 0.01,
          cls: { names: cls.names, mag: cls.at( mag.x, mag.y ), blk: cls.at( blk.x, blk.y ), empty: cls.at( v.left + 3, v.top + 3 ) },
          errs, viewAfter: cam.view ? cam.view.enabled : false, aspectOk: !cam.isPerspectiveCamera || Math.abs( cam.aspect - v.W / v.H ) < 1e-9
        };
      }, screenOf.toString() );
      assert.equal( r.pmSame, true, `${mode}: idRender( { step: 4 } ) is the pickMap( 4 ) grid` );
      assert.deepEqual( r.names, [ 'other', 'magnet' ] );
      assert.equal( r.atMag, 'magnet', `${mode}: idAt on the magnet` );
      assert.equal( r.atBlock, 'other', `${mode}: idAt on the unregistered block` );
      assert.equal( r.atEmpty, null, `${mode}: idAt where nothing is drawn` );
      assert.equal( r.atOutside, null, `${mode}: idAt off the canvas` );
      assert.equal( r.mapAtMag, 'magnet' );
      assert.deepEqual( r.mapOff, [ null, null, null ], `${mode}: at() off the map is null (no wrap into the next row)` );
      assert.equal( r.idCams, 2 );
      assert.ok( r.projErr < 1e-3, `${mode}: the window pass puts each point on the full pass's pixel minus the window origin (error ${r.projErr} px)` );
      assert.ok( r.aspectGap > 1e-4, `${mode}: the grid's aspect differs from the canvas's (${r.aspectGap})` );
      assert.ok( r.win.cols >= 25 && r.win.rows >= 13 && r.winInside, `${mode}: the region window covers the box in whole cells of the full grid (${JSON.stringify( r.win )})` );
      assert.equal( r.diff, 0, `${mode}: the region's cells are the full pass's cells (${r.same} same, ${r.diff} differ)` );
      assert.deepEqual( r.cls, { names: null, mag: 7, blk: 9, empty: 0 }, `${mode}: classOf` );
      assert.deepEqual( r.errs.map( e => /^kit\.idRender/.test( e || '' ) ), Array( 8 ).fill( true ), `bad options throw the kit's own message: ${JSON.stringify( r.errs )}` );
      assert.equal( r.viewAfter, false, 'the camera has no view offset left' );
      assert.equal( r.aspectOk, true, 'the camera aspect is untouched' );
    }
    // afterCamera: the frame's camera while the orbit eases in (the magnet moves on screen every frame)
    await setMode( s.page, 'fixed' );
    const eased = await s.page.evaluate( () => {
      const kit = window.__bsshsKit;
      kit.setMode( 'orbit', { persist: false } );
      window.__k8AtMagnet.length = 0;
      for ( let i = 0; i < 8; i++ ) { kit.frameNow(); }
      return window.__k8AtMagnet.slice();
    } );
    assert.deepEqual( eased, Array( 8 ).fill( 'magnet' ), 'every frame of the ease, idAt in afterCamera finds the magnet' );
    // the kit of a screen that is gone (its scene threw: the kit tore the screen down): null, no pass over objects that are not shown
    await s.page.evaluate( () => { window.__k8Throw = true; } );
    await settle( s.page );
    assert.equal( ( await kitState( s.page ) ).active, false, 'the screen is torn down' );
    assert.deepEqual( await s.page.evaluate( () => [ window.__k8Kit.idRender(), window.__k8Kit.idAt( 10, 10 ) ] ), [ null, null ] );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT8 3b the id pass leaves the shadow map alone: no shadow pass inside it (one draw call per id mesh), a scene\'s pending shadowMap.needsUpdate (autoUpdate off) survives kit.idRender and kit.idAt, autoUpdate is back as it was', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-3b', { scene: 'id-render.scene.mjs' } ) );
  try {
    await settle( s.page );
    const r = await s.page.evaluate( () => {
      const k = window.__k8Kit, sm = k.renderer.shadowMap, out = [];
      // a shadow pass really runs (the auto quality may have turned shadows off on a loaded machine): enabled, a casting light, a caster
      sm.enabled = true; k.lights.key.castShadow = true; window.__k8Mesh.castShadow = true;
      for ( const [ auto, needs ] of [ [ false, true ], [ true, false ] ] ) {
        sm.autoUpdate = auto; sm.needsUpdate = needs;
        k.idRender( { step: 4 } );
        k.idAt( k.view.left + k.view.W / 2, k.view.top + k.view.H / 2 );
        out.push( [ sm.autoUpdate, sm.needsUpdate ] );
      }
      // no shadow pass inside the id pass (autoUpdate on): the one id mesh is the one draw call (a shadow pass would draw the caster too)
      sm.autoUpdate = true; sm.needsUpdate = false;
      k.idRender( { step: 4, only: [ 'magnet' ] } );
      const calls = k.renderer.info.render.calls;
      return { out, calls };
    } );
    assert.deepEqual( r.out, [ [ false, true ], [ true, false ] ] );
    assert.equal( r.calls, 1, 'one draw call: the magnet in the id colour, no shadow pass' );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 4 V15 no-cover --objects: the open 「설명」 block, an area that does not flip at object edges, a settled camera ---------------------------
/** A compact 「돌려 보기」 place on the phone, its top-left corner `dy` px down: folded it ends above the magnet; open, its caption reaches down. */
const compactAt = dy => t => {
  t.screens[ 0 ].toggle = { corner: 'top-left', portrait: { corner: 'top-left', orbit: { corner: 'top-left', compact: true, dx: 205, dy } } };
  Object.assign( t.operations.find( o => o.op === 'no-cover' ), { objects: true, phones: [ 844 ] } );
};
// round 15 (KIT15 4): what the opened block covers of the 3D scene is a NOTE of the report, no longer a failure
test( 'KIT8 4a V15 no-cover with objects also measures the OPEN compact block: a caption that 「설명」 unfolds onto the 3D magnet is reported as "(설명 open)" (round 15: in `notes`, not a failure) while the folded block passes; a block whose open caption stays clear has no object line', { skip: SKIP_FL, ...T }, async () => {
  const on = await checkSceneOps( { target: await pageOf( FL, 'kit8-4a-on', { truth: compactAt( 230 ) } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const a = on.operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( a.detail, /covers 3D object/, a.detail );
  assert.ok( ( a.notes || [] ).some( n => /^screen 0 orbit 390x844 @start \(설명 open\): caption \[[^\]]*\] covers 3D object "magnet" \(\d+ cells of 4 px\)$/.test( n ) ), JSON.stringify( a.notes ) );
  assert.ok( !( a.notes || [] ).some( n => /@start: [^(]*covers 3D object/.test( n ) ), 'the folded block lies off the magnet' );
  const off = await checkSceneOps( { target: await pageOf( FL, 'kit8-4a-off', { truth: compactAt( 100 ) } ), plain: themedBuild( FL ), id: FL, quiet: true, only: [ 'no-cover' ] } );
  const b = off.operations.find( o => o.op === 'no-cover' );
  assert.doesNotMatch( b.detail, /3D object "/, `open or folded, nothing over the magnet: ${b.detail}` );
  if ( b.ok ) { assert.match( b.detail, /\(1 with 「설명」 open\)/, 'the open block was measured (one phone pass in 「돌려 보기」)' ); }
} );

test( 'KIT8 4b the covered AREA does not flip at object edges: a kit box slid over the magnet\'s edge in 0.5 px steps grows its covered area by at most 0.5 px x the overlap height per step, the magnet slid out from under a still box loses at most one 1 px column per 0.4-unit step (no whole 4 px column at once), and a box is reported exactly when the area reaches 4 x 4² px²', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-4b' ) );
  try {
    await settle( s.page );
    const edge = await s.page.evaluate( () => {
      const k = window.__bsshsKit; k.frameNow();
      const m = k.pickMap( 1, [ 'magnet' ] ); let left = Infinity, top = Infinity, bottom = -Infinity;
      for ( let j = 0; j < m.rows; j++ ) { for ( let i = 0; i < m.cols; i++ ) { if ( m.ids[ j * m.cols + i ] >= 1 ) { left = Math.min( left, m.left + i * m.cw ); top = Math.min( top, m.top + j * m.ch ); bottom = Math.max( bottom, m.top + ( j + 1 ) * m.ch ); } } }
      const w = k.pickMap( 1, undefined, { left: left - 5, top: top + 1, right: left + 15, bottom: top + 9 } );
      return { left, top, bottom, window: { cols: w.cols, rows: w.rows } };
    } );
    assert.deepEqual( edge.window, { cols: 20, rows: 8 }, 'pickMap( step, only, region ) reads just the window (the objects pass reads one per kit box)' );
    // the toggle box (seg) placed so that its right edge slides from 3 px left of the magnet's left edge to 9 px into it, its rows inside the magnet
    const rows = [];
    for ( let dx = -3; dx <= 9; dx += 0.5 ) {
      rows.push( await s.page.evaluate( ( [ fn, arg, at ] ) => {
        const ui = document.querySelector( '#bsshs-kit-ui' ), seg = ui.querySelector( '.seg' );
        Object.assign( ui.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto' } );
        const r0 = seg.getBoundingClientRect();
        Object.assign( ui.style, { left: `${at.x - r0.right}px`, top: `${at.y - r0.top}px` } );
        const r = ( 0, eval )( `(${fn})` )( { ...arg, raw: true } ), out = ( 0, eval )( `(${fn})` )( arg );
        const b = r.boxes.find( q => q.cls === 'seg' );
        return { area: ( b && b.areas.magnet ) || 0, h: b ? Math.min( b.r.bottom, at.bottom ) - b.r.top : 0, reported: out.some( x => /^seg .* covers 3D object "magnet"/.test( x ) ) };
      }, [ uiOverObjects.toString(), OBJECT_COVER, { x: edge.left + dx, y: edge.top + 2.3, bottom: edge.bottom } ] ) );
    }
    const h = rows[ 0 ].h;
    assert.ok( h > 8, `the box rows lie on the magnet (${h} px)` );
    assert.equal( rows[ 0 ].area, 0, 'left of the edge: nothing covered' );
    for ( let i = 1; i < rows.length; i++ ) {
      const d = rows[ i ].area - rows[ i - 1 ].area;
      assert.ok( d >= -1e-6 && d <= 0.5 * h + 1e-6, `step ${i}: the area grew by ${d} px² (at most 0.5 x ${h})` );
    }
    // the OBJECT edge moving under a still box (the magnet moved right in 0.4 model-unit steps): the area shrinks by at most one 1 px column
    // per step (a 4 px cell grid would drop a whole 4 px column of cells at once)
    const shift = [];
    for ( let k = 0; k <= 15; k++ ) {
      shift.push( await s.page.evaluate( ( [ fn, arg, at, dx ] ) => {
        const sim = window.phet.joist.sim, m = sim.screens.find( x => x !== sim.homeScreen ).model.magnet, p = m.positionProperty.value;
        if ( window.__k8x0 === undefined ) { window.__k8x0 = p.x; }
        m.positionProperty.value = p.copy().setX( window.__k8x0 + dx );
        const ui = document.querySelector( '#bsshs-kit-ui' ), seg = ui.querySelector( '.seg' );
        Object.assign( ui.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto' } );
        const r0 = seg.getBoundingClientRect();
        Object.assign( ui.style, { left: `${at.x - r0.right}px`, top: `${at.y - r0.top}px` } );
        const r = ( 0, eval )( `(${fn})` )( { ...arg, raw: true } ), b = r.boxes.find( q => q.cls === 'seg' );
        return ( b && b.areas.magnet ) || 0;
      }, [ uiOverObjects.toString(), OBJECT_COVER, { x: edge.left + 6.3, y: edge.top + 2.3 }, k * 0.4 ] ) );
    }
    assert.ok( shift[ 0 ] > 0 && shift[ shift.length - 1 ] < shift[ 0 ], `the magnet slid out from under the box (${shift[ 0 ]} -> ${shift[ shift.length - 1 ]})` );
    for ( let i = 1; i < shift.length; i++ ) {
      const d = shift[ i - 1 ] - shift[ i ];
      assert.ok( d >= -1e-6 && d <= h + 1e-6, `object step ${i}: the area fell by ${d} px² (at most one column, ${h})` );
    }
    const min = OBJECT_COVER.minCells * OBJECT_COVER.step ** 2;
    assert.ok( rows[ rows.length - 1 ].area > min, `the last box covers more than ${min} px² (${rows[ rows.length - 1 ].area})` );
    for ( const r of rows ) { assert.equal( r.reported, r.area >= min, `reported exactly at ${min} px² (area ${r.area})` ); }
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

test( 'KIT8 4c the objects pass settles the 「돌려 보기」 camera first: measured at once after the switch it paints the ease to its end (settled, same areas as a measurement a second later)', { skip: SKIP_FL, ...T }, async () => {
  const s = await open( await pageOf( FL, 'kit8-4c' ) );
  try {
    await settle( s.page );
    // the toggle over the magnet's settled orbit place
    await setMode( s.page, 'orbit' ); await s.page.waitForTimeout( 800 ); await frames( s.page );
    const place = await s.page.evaluate( () => { const k = window.__bsshsKit; k.frameNow(); const p = k.report().magnet; return { left: p.x - 60, top: p.y - 20 }; } );
    await setMode( s.page, 'fixed' );
    const measure = ( [ fn, arg, at ] ) => {
      // pinned by a stylesheet rule (!important): the kit re-places its box when the mode changes, inline offsets would be overwritten
      let pin = document.getElementById( 'k8-pin' );
      if ( !pin ) { pin = document.createElement( 'style' ); pin.id = 'k8-pin'; document.head.appendChild( pin ); }
      pin.textContent = `#bsshs-kit-ui{left:${at.left}px !important;top:${at.top}px !important;right:auto !important;bottom:auto !important}`;
      const r = ( 0, eval )( `(${fn})` )( { ...arg, raw: true } ), b = r.boxes.find( q => q.cls === 'seg' );
      return { settled: r.settled, frames: r.frames, area: ( b && b.areas.magnet ) || 0 };
    };
    const at = [ uiOverObjects.toString(), OBJECT_COVER, place ];
    // back at rest in 「고정」 (80 frames painted), then the switch to 「돌려 보기」 and the measurement in the same task: no frame in between
    const now = await s.page.evaluate( ( [ m, a ] ) => { const k = window.__bsshsKit; for ( let i = 0; i < 80; i++ ) { k.frameNow(); } k.setMode( 'orbit', { persist: false } ); return ( 0, eval )( `(${m})` )( a ); }, [ measure.toString(), at ] );
    await s.page.waitForTimeout( 1000 ); await frames( s.page );
    const later = await s.page.evaluate( ( [ m, a ] ) => ( 0, eval )( `(${m})` )( a ), [ measure.toString(), at ] );
    assert.equal( now.settled, true, `settled by the pass (${now.frames} frames painted)` );
    assert.ok( now.frames > 5, `the switch had left the camera easing (${now.frames} frames)` );
    assert.ok( later.area > 0, 'the box lies on the magnet' );
    assert.ok( Math.abs( now.area - later.area ) < 1, `the same area at once and a second later (${now.area} vs ${later.area})` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );

// ---- 5 a scene's own 「돌려 보기」 pitch range (truth orbitView.pitchMin / pitchMax, its portrait block on a phone) -----------------------
test( 'KIT8 5a truth orbitView.pitchMin / pitchMax (top level, a screen\'s, the portrait block): numbers inside the kit\'s range, pitchMin below pitchMax in the range in force; orbitViewFor gives the portrait block\'s over the top level\'s on a phone', async () => {
  const { orbitViewFor, validateTruth, PITCH_RANGE } = await import( '../../kit3d/truth.mjs' );
  const { ORBIT_LIMITS } = await import( '../../kit3d/runtime/input.mjs' );
  assert.deepEqual( PITCH_RANGE, [ ORBIT_LIMITS.pitchMin, ORBIT_LIMITS.pitchMax ], 'the truth range is the kit\'s own' );
  const t = { orbitView: { pitchMin: -0.1, portrait: { pitchMin: 0.2, pitchMax: 0.6 } } };
  assert.deepEqual( [ orbitViewFor( t, true ).pitchMin, orbitViewFor( t, true ).pitchMax ], [ 0.2, 0.6 ] );
  assert.deepEqual( [ orbitViewFor( t, false ).pitchMin, orbitViewFor( t, false ).pitchMax ], [ -0.1, undefined ] );
  assert.equal( orbitViewFor( t, false, { orbitView: { pitchMin: 0.3 } } ).pitchMin, 0.3, 'a screen\'s own orbitView overrides' );
  assert.equal( orbitViewFor( { orbitView: { pitchMin: 0.1 } }, true ).pitchMin, 0.1, 'no portrait value: the top level holds on a phone too' );
  const u = truthOf( FL );
  const v = ov => { u.orbitView = ov; return validateTruth( u, { id: FL } ).join( '\n' ); };
  assert.equal( v( { pitchMin: -0.1, pitchMax: 1, portrait: { pitchMin: 0.2, pitchMax: 0.6, pitch: 0.3 } } ), '' );
  assert.match( v( { pitchMin: 'x' } ), /orbitView\.pitchMin must be a number/ );
  assert.match( v( { pitchMin: -0.5 } ), /orbitView\.pitchMin must lie in the kit's pitch range -0\.25 to 1\.3/ );
  assert.match( v( { portrait: { pitchMax: 1.5 } } ), /orbitView\.portrait\.pitchMax must lie in the kit's pitch range/ );
  assert.match( v( { pitchMin: 0.5, pitchMax: 0.2 } ), /orbitView: pitchMin must be below pitchMax/ );
  assert.match( v( { pitchMax: 0.4, portrait: { pitchMin: 0.5 } } ), /orbitView\.portrait: pitchMin must be below pitchMax/, 'the phone range in force (0.5 .. 0.4) is empty' );
  assert.match( v( { portrait: { pitchMin: 'low' } } ), /orbitView\.portrait\.pitchMin: only yaw, pitch, zoom, targetX, targetY, pitchMin, pitchMax, zoomMin, zoomMax numbers/ );
} );

// ---- 5c a portrait block's own zoom range (orbitView.portrait.zoomMin / zoomMax): a phone view framed tight around the apparatus ---------
test( 'KIT8 5c truth orbitView.portrait.zoomMin / zoomMax: orbitViewFor gives the portrait block\'s over the top level\'s on a phone only; positive, zoomMin <= zoomMax in the range in force', async () => {
  const { orbitViewFor, validateTruth } = await import( '../../kit3d/truth.mjs' );
  const t = { orbitView: { zoom: 1.3, zoomMin: 0.8, portrait: { zoom: 2.4, zoomMin: 2.38 } } };
  assert.deepEqual( [ orbitViewFor( t, true ).zoomMin, orbitViewFor( t, true ).zoomMax ], [ 2.38, undefined ], 'phone: the portrait block\'s zoomMin' );
  assert.deepEqual( [ orbitViewFor( t, false ).zoomMin, orbitViewFor( t, false ).zoomMax ], [ 0.8, undefined ], 'wide display: the top level\'s, untouched by the portrait block' );
  assert.equal( orbitViewFor( { orbitView: { portrait: { zoomMax: 2.4 } } }, false ).zoomMax, undefined, 'a portrait-only limit never reaches a wide display' );
  assert.equal( orbitViewFor( { orbitView: { zoomMax: 2 } }, true ).zoomMax, 2, 'no portrait value: the top level holds on a phone too' );
  const u = truthOf( FL );
  const v = ov => { u.orbitView = ov; return validateTruth( u, { id: FL } ).join( '\n' ); };
  assert.equal( v( { zoom: 1.3, portrait: { zoom: 2.4, zoomMin: 2.38, zoomMax: 2.5 } } ), '' );
  assert.match( v( { portrait: { zoomMin: 0 } } ), /orbitView\.portrait\.zoomMin \/ zoomMax must be positive and zoomMin <= zoomMax/ );
  assert.match( v( { portrait: { zoomMin: 2.5, zoomMax: 2 } } ), /orbitView\.portrait\.zoomMin \/ zoomMax must be positive/ );
  assert.match( v( { zoomMax: 2, portrait: { zoomMin: 2.4 } } ), /orbitView\.portrait\.zoomMin \/ zoomMax must be positive/, 'the phone range in force (2.4 .. 2) is empty' );
} );

test( 'KIT8 5b on a real page the 「돌려 보기」 drag stops at the scene\'s pitch range: the portrait block\'s on a 390 phone (the start pitch clamped into it too), the top level\'s at 1280, the kit\'s own where the truth names none', { skip: SKIP_FL, ...T }, async () => {
  const file = await pageOf( FL, 'kit8-5b', { truth: t => { t.orbitView = { ...( t.orbitView || {} ), pitch: 0.05, pitchMin: -0.1, portrait: { pitch: 0.05, pitchMin: 0.2, pitchMax: 0.6 } }; } } );
  const s = await openScenePage( browser, file, { width: 390, height: 844 } );
  try {
    await goScreen( s.page, 0 );
    await setMode( s.page, 'orbit' );
    const pitch = () => s.page.evaluate( () => window.__bsshsKit.target.pitch );
    /** Drags the view from a point where a press turns it (decide: orbit) by dy px, in steps. */
    const turn = async dy => {
      const p = await s.page.evaluate( () => {
        const k = window.__bsshsKit, r = window.phet.joist.sim.display.domElement.getBoundingClientRect();
        for ( let j = 1; j < 12; j++ ) { for ( let i = 1; i < 8; i++ ) { const x = r.left + r.width * i / 8, y = r.top + r.height * j / 12, el = document.elementFromPoint( x, y ); if ( k.decide( x, y ).kind === 'orbit' && el && !el.closest( '#bsshs-kit-ui' ) ) { return { x, y }; } } } // not on a kit button
        return null;
      } );
      assert.ok( p, 'a point that turns the view' );
      await s.page.mouse.move( p.x, p.y ); await s.page.mouse.down();
      for ( let k = 1; k <= 10; k++ ) { await s.page.mouse.move( p.x, p.y + dy * k / 10 ); }
      await s.page.mouse.up(); await frames( s.page );
    };
    assert.ok( Math.abs( await pitch() - 0.2 ) < 1e-9, `phone: the start pitch 0.05 clamped to the portrait pitchMin 0.2 (${await pitch()})` );
    await turn( -300 ); assert.ok( Math.abs( await pitch() - 0.2 ) < 1e-9, `phone: dragged up, stops at 0.2 (${await pitch()})` );
    await turn( 300 ); assert.ok( Math.abs( await pitch() - 0.6 ) < 1e-9, `phone: dragged down, stops at 0.6 (${await pitch()})` );
    await s.page.setViewportSize( { width: 1280, height: 800 } ); await settle( s.page );
    await turn( -400 ); assert.ok( Math.abs( await pitch() + 0.1 ) < 1e-9, `1280: stops at the top-level pitchMin -0.1 (${await pitch()})` );
    await turn( 400 ); assert.ok( Math.abs( await pitch() - 1.3 ) < 1e-9, `1280: no pitchMax in the truth, the kit's 1.3 (${await pitch()})` );
    assert.deepEqual( s.errors, [] );
  }
  finally { await s.context.close(); }
} );
