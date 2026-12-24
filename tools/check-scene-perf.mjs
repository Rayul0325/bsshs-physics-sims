#!/usr/bin/env node
// V16: is the 3D scene fast enough, does it slow itself down, and does the sim survive without WebGL? (docs/verify.md)
//
// Usage: node tools/check-scene-perf.mjs <published sim.html> [--frames 90] [--quiet]
//  (1) frame time, UNCAPPED, under software GL (--use-angle=swiftshader --enable-unsafe-swiftshader
//      --disable-gpu-vsync --disable-frame-rate-limit): mean ms per animation frame over --frames frames against the token
//      sim.scene.quality.softwareFrameMsMax (a 60 fps cap on a fast GPU tells nothing, so there is no cap); each frame waits for its GL
//      work (a one-pixel readPixels), and at least 90% of the measured frames must be frames the kit painted (api.frames);
//  (2) auto quality: from the start level (reset first: a machine under load may already have lowered it during (1)), with every frame
//      forced slow (kit.forceSlow), the quality level rises and the pixel ratio falls;
//  (3) WebGL disabled (--disable-3d-apis): the page opens in 2D, fallback is reported, no page error, no console error,
//      no canvas, display not made transparent;
//  (4) WebGL context loss on a running scene: same 2D result.
// Exit 0 = all four hold, 1 = one fails, 2 = usage/browser error. Last stdout line: one JSON report.
import path from 'node:path';
import { isMain } from './lib/cli.mjs';
import { loadTokens } from '../theme/index.mjs';
import { TRANSPARENT_BG } from './lib/scene-core.mjs';
import { SOFTWARE_GL_ARGS, readScene, openScenePage, goScreen, kitState, frames } from './lib/scene-page.mjs';

export const SCHEMA_VERSION = 1;

/** @param {string[]} argv */
export function parsePerfArgs( argv ) {
  const o = { target: null, frames: 90, quiet: false };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--frames' ) ) { o.frames = Number( val() ); }
    else if ( a === '--quiet' ) { o.quiet = true; }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.target ) { o.target = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.target ) { throw new Error( 'usage: check-scene-perf.mjs <published sim.html> [--frames 90]' ); }
  if ( !( Number.isInteger( o.frames ) && o.frames >= 10 ) ) { throw new Error( '--frames expects an integer >= 10' ); }
  return o;
}

/**
 * In-page: mean and max ms per animation frame over n frames, uncapped, counting only frames the kit really PAINTED and that the GPU
 * really FINISHED. Uncapped software GL queues the draw calls and returns at once, so a bare animation-frame interval can be a fraction
 * of a millisecond while the picture is still being drawn (rutherford-scattering showed 0.3 ms): every measured frame ends with a
 * one-pixel readPixels on the kit's own context, which waits for the frame's GL work. `rendered` is how many kit frames (api.frames)
 * happened in the window; a window in which the kit painted (almost) nothing is not a frame time (the check fails it).
 * @param {number} n
 */
export function measureFrames( n ) {
  return new Promise( resolve => {
    const kit = window.__bsshsKit;
    const gl = kit && kit.world && kit.world.renderer ? kit.world.renderer.getContext() : null;
    const px = new Uint8Array( 4 );
    const sync = () => { if ( gl && !gl.isContextLost() ) { gl.readPixels( 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px ); } };
    const t = [];
    const f0 = kit ? kit.frames : 0;
    sync();
    let last = performance.now();
    const step = () => {
      sync(); // after the kit's paint of this frame (its callback runs first: it was registered first)
      const now = performance.now();
      t.push( now - last ); last = now;
      if ( t.length < n ) { requestAnimationFrame( step ); }
      else { resolve( { mean: t.reduce( ( a, b ) => a + b, 0 ) / t.length, max: Math.max( ...t ), rendered: ( kit ? kit.frames : 0 ) - f0, frames: t.length, synced: !!gl } ); }
    };
    requestAnimationFrame( step );
  } );
}

/** Share of the measured frames the kit must have painted for the frame time to count. */
export const MIN_RENDERED_SHARE = 0.9;

/**
 * In-page: lets the first frames after the screen opened go by (a one-time shader compile / GPU stall, up to tens of seconds under
 * software GL) until `calm` frames in a row are each within `limitMs`, or `maxWaitMs` passed. Returns how long that took and the
 * longest frame on the way (reported on its own: it is real, a user waits for it once, but it is not the steady frame time).
 * @param {{ limitMs: number, calm: number, maxWaitMs: number }} a
 */
export function settleFrames( { limitMs, calm, maxWaitMs } ) {
  return new Promise( resolve => {
    const t0 = performance.now();
    let last = t0, run = 0, worst = 0, n = 0;
    const step = now => {
      const dt = now - last; last = now; n++;
      worst = Math.max( worst, dt );
      run = dt <= limitMs ? run + 1 : 0;
      if ( run >= calm || now - t0 > maxWaitMs ) { resolve( { settleMs: Math.round( now - t0 ), stallMs: Math.round( worst ), frames: n, settled: run >= calm } ); }
      else { requestAnimationFrame( step ); }
    };
    requestAnimationFrame( step );
  } );
}

/**
 * The frame-time verdict of V16 (1): the scene runs, the kit painted at least MIN_RENDERED_SHARE of the measured frames (else the
 * intervals are not frames of the scene), and the mean is within the limit.
 * @param {{ active: boolean }} st0 - kit state when measuring began @param {{ mean: number, max: number, rendered: number, frames: number, synced: boolean }} m
 * @param {number} limitMs
 */
export function frameTimeCheck( st0, m, limitMs ) {
  const paintedEnough = m.rendered >= Math.ceil( m.frames * MIN_RENDERED_SHARE );
  return { ok: st0.active === true && paintedEnough && m.mean <= limitMs, meanMs: Math.round( m.mean * 10 ) / 10, maxMs: Math.round( m.max ), limitMs, active: st0.active,
    rendered: m.rendered, frames: m.frames, gpuSynced: m.synced,
    detail: !st0.active ? '3D scene is not running (fell back to 2D)' : !paintedEnough ? `the kit painted ${m.rendered} of ${m.frames} measured frames: not a frame time of the scene` : null };
}

/**
 * V16 (2) auto quality: under a forced slow frame the quality level rises, and the pixel ratio drops, or, for a scene with a floor
 * (truth `quality.minPixelRatio`), it sits at the floor the kit allows: min( start ratio, floor ) (a floor at or above the start ratio
 * keeps the start ratio, so a drop cannot be asked for). With a floor the ratio may never go below that value.
 * @param {{ level: number, pixelRatio: number }} before @param {{ level: number, pixelRatio: number }} after @param {number|null} [floor]
 */
export function autoQualityCheck( before, after, floor = null ) {
  const eps = 1e-6, held = floor === null || floor === undefined ? null : Math.min( before.pixelRatio, floor );
  const ratioOk = held === null ? after.pixelRatio < before.pixelRatio : after.pixelRatio >= held - eps && ( after.pixelRatio < before.pixelRatio || Math.abs( after.pixelRatio - held ) <= eps );
  return { ok: after.level > before.level && ratioOk, before, after, ...( held === null ? {} : { floor, heldAt: held } ) };
}

/** Frames in a row within the limit before V16 starts timing, and the longest it waits for them. */
export const SETTLE = Object.freeze( { calm: 10, maxWaitMs: 120000 } );

/** @param {ReturnType<typeof parsePerfArgs>} o */
export async function checkScenePerf( o ) {
  // o.degradeFirst (tests only): lower the kit's quality level BEFORE the check, as a loaded machine does, to prove (2) starts from the start level
  const { data } = readScene( o.target );
  const tokens = loadTokens();
  const Q = tokens.sim.scene.quality;
  const entry = data.truth.screens[ 0 ];
  const { chromium } = await import( 'playwright' );
  const report = { tool: 'check-scene-perf', schemaVersion: SCHEMA_VERSION, target: o.target, id: data.simId, checks: {}, problems: [] };

  // (1) + (2) software GL
  let browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...SOFTWARE_GL_ARGS ] } );
  try {
    const { page, context, errors } = await openScenePage( browser, o.target );
    try {
      await goScreen( page, entry.index );
      const st0 = await kitState( page );
      // the first frames after the screen opened carry a one-time stall (shader compile, GPU upload): reported, not timed
      const settle = await page.evaluate( settleFrames, { limitMs: Q.softwareFrameMsMax, calm: SETTLE.calm, maxWaitMs: SETTLE.maxWaitMs } );
      const m = await page.evaluate( measureFrames, o.frames );
      report.checks.frameTime = { ...frameTimeCheck( st0, m, Q.softwareFrameMsMax ), firstStallMs: settle.stallMs, settleMs: settle.settleMs, settled: settle.settled };
      if ( o.degradeFirst ) {
        await page.evaluate( ms => window.__bsshsKit.forceSlow( ms ), Q.frameBudgetMs * 3 );
        await page.waitForFunction( () => window.__bsshsKit.world.quality.level >= 2, null, { timeout: 60000, polling: 200 } );
        await page.evaluate( () => window.__bsshsKit.forceSlow( 0 ) );
      }
      await page.evaluate( () => window.__bsshsKit.resetQuality() ); // the start level, whatever the machine load did to it so far
      const before = await page.evaluate( () => ( { level: window.__bsshsKit.world.quality.level, pixelRatio: window.__bsshsKit.world.quality.pixelRatio, shadows: window.__bsshsKit.world.quality.shadows } ) );
      await page.evaluate( ms => window.__bsshsKit.forceSlow( ms ), Q.frameBudgetMs * 3 );
      await page.waitForFunction( () => window.__bsshsKit.world.quality.level >= 2, null, { timeout: 60000, polling: 200 } ).catch( () => {} );
      const after = await page.evaluate( () => ( { level: window.__bsshsKit.world.quality.level, pixelRatio: window.__bsshsKit.world.quality.pixelRatio, shadows: window.__bsshsKit.world.quality.shadows, detail: window.__bsshsKit.world.quality.detail } ) );
      await page.evaluate( () => window.__bsshsKit.forceSlow( 0 ) );
      report.checks.autoQuality = autoQualityCheck( before, after, data.truth.quality ? data.truth.quality.minPixelRatio : null );
      for ( const e of errors ) { report.problems.push( `page error: ${e}` ); }

      // (4) context loss on the running scene
      await page.evaluate( () => { const gl = window.__bsshsKit.world.renderer.getContext(); const ext = gl.getExtension( 'WEBGL_lose_context' ); if ( ext ) { ext.loseContext(); } } );
      await page.waitForTimeout( 800 ); await frames( page );
      const lost = await page.evaluate( () => ( { state: window.__bsshsKit.state(), canvas: getComputedStyle( document.querySelector( '[data-bsshs-kit="canvas"]' ) ).display, attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ) } ) );
      report.checks.contextLoss = { ok: lost.state.fallback !== null && lost.state.active === false && lost.canvas === 'none' && !lost.attr, ...lost };
    }
    finally { await context.close(); }
  }
  finally { await browser.close(); }

  // (3) WebGL disabled
  browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ '--disable-3d-apis', '--disable-webgl' ] } );
  try {
    const { page, context, errors, consoleErrors } = await openScenePage( browser, o.target );
    try {
      await goScreen( page, entry.index );
      await page.waitForTimeout( 500 );
      const st = await page.evaluate( () => ( { state: window.__bsshsKit.state(), canvas: document.querySelectorAll( '[data-bsshs-kit="canvas"]' ).length, attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor, ui: !!document.querySelector( '#bsshs-kit-ui' ) } ) );
      report.checks.noWebgl = { ok: st.state.webgl === false && st.state.fallback !== null && st.canvas === 0 && !st.attr && st.bg !== TRANSPARENT_BG && errors.length === 0 && consoleErrors.length === 0, ...st, pageErrors: errors, consoleErrors };
    }
    finally { await context.close(); }
  }
  finally { await browser.close(); }

  report.ok = Object.values( report.checks ).every( c => c.ok ) && report.problems.length === 0;
  return report;
}

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parsePerfArgs( argv ); } catch ( e ) { console.error( e.message ); return 2; }
  let r;
  try { r = await checkScenePerf( o ); }
  catch ( e ) { console.log( JSON.stringify( { tool: 'check-scene-perf', schemaVersion: SCHEMA_VERSION, target: o.target, ok: false, fatal: String( e.message || e ) } ) ); return 2; }
  if ( !o.quiet ) {
    const f = r.checks.frameTime;
    console.log( `${r.ok ? '통과' : '실패'}  V16 ${r.id}  ${Object.entries( r.checks ).map( ( [ k, c ] ) => `${k} ${c.ok ? 'ok' : 'FAIL'}` ).join( ', ' )}${f ? `  (평균 ${f.meanMs} ms, 첫 멈춤 ${f.firstStallMs} ms / ${f.settleMs} ms)` : ''}` );
  }
  console.log( JSON.stringify( r ) );
  return r.ok ? 0 : 1;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
