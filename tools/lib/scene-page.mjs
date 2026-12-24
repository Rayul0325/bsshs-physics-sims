// Browser plumbing shared by the 3D-scene checks V13 to V16: open a published sim under software GL, wait for the kit,
// switch screens and model states the way the drawer/V3 do (properties, never pixels), read the 2D scene graph
// with this file's OWN node resolution (never through the kit's mapping), and compare truth rows.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { openSim, frames, selectScreen, listScreens } from './page-control.mjs';
import { refPoint, checkRelation, unionNodes, comparePointSets } from './scene-core.mjs';
import { nodeIdsOf } from '../../kit3d/truth.mjs';
import { extractSceneData } from '../../kit3d/inject.mjs';

/** Software GL (SwiftShader, on the CPU) and no frame limit (a 60 fps cap tells nothing): the performance check V16 keeps it. */
export const SOFTWARE_GL_ARGS = Object.freeze( [ '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-vsync', '--disable-frame-rate-limit' ] );

/** The Mac's GPU through ANGLE Metal, no frame limit. */
export const GPU_GL_ARGS = Object.freeze( [ '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit' ] );

/**
 * Chrome GL flags of the checks V13–V15 and the kit browser tests. On macOS they use the GPU: measured 2026-11-10 on the M3 Ultra
 * at load ~220, gravity-force-lab V13 86 → 22 s, V14 163 → 29 s, V15 no-cover 591 → 40 s with identical rows; SwiftShader
 * kept ~17 cores busy. `BSSHS_GL=software` (or any other OS) falls back to SwiftShader.
 * @param {Record<string, string|undefined>} [env] @param {string} [platform] @returns {readonly string[]}
 */
export function glArgs( env = process.env, platform = process.platform ) {
  if ( env.BSSHS_GL === 'software' || platform !== 'darwin' ) { return SOFTWARE_GL_ARGS; }
  return GPU_GL_ARGS;
}

export const GL_ARGS = glArgs();

/** @param {string} file @returns {{ html: string, data: any }} the page text and its embedded scene data */
export function readScene( file ) {
  if ( !existsSync( file ) ) { throw new Error( `no such file: ${file}` ); }
  const html = readFileSync( file, 'utf8' );
  return { html, data: extractSceneData( html ) };
}

/**
 * Opens a sim without the deterministic clock (the kit and the sim run in real time) and waits for the kit.
 * @param {import('playwright').Browser} browser
 * @param {string} file
 * @param {{ width?: number, height?: number|null, mobile?: boolean, kit?: boolean, timeout?: number }} [o]
 */
export async function openScenePage( browser, file, o = {} ) {
  const consoleErrors = [];
  const warnings = [];
  const timeout = o.timeout || 90000; // a check that opens a second heavy page next to this one passes a longer limit
  const sim = await openSim( browser, path.resolve( file ), { width: o.width || 1280, height: o.height || null, mobile: !!o.mobile, deterministic: false, settle: 300, timeout,
    prepare: page => page.on( 'console', m => { if ( m.type() === 'error' ) { consoleErrors.push( m.text().slice( 0, 300 ) ); } else if ( m.type() === 'warning' ) { warnings.push( m.text().slice( 0, 300 ) ); } } ) } );
  if ( o.kit !== false ) { await sim.page.waitForFunction( () => window.__bsshsKit && window.__bsshsKit.ready, null, { timeout, polling: 100 } ); }
  return { ...sim, consoleErrors, warnings };
}

/** Select a screen (-1 = home) and wait until the kit has reacted. */
export async function goScreen( page, index ) {
  await page.evaluate( selectScreen, index );
  await frames( page );
  await page.waitForTimeout( 350 );
  await frames( page );
}

export const kitState = page => page.evaluate( () => ( window.__bsshsKit ? window.__bsshsKit.state() : null ) );

/** In-page: the 2D nodes named by `specs` ({ id: { path } }), read with this function's own child-index walk. */
export function probeNodes( { index, specs } ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const sc = list[ index ];
  const view = sc.view || sc._view;
  const r = sim.display.domElement.getBoundingClientRect();
  const out = {};
  for ( const [ id, spec ] of Object.entries( specs ) ) {
    let n = view;
    for ( const i of spec.path ) { n = n && n.children[ i ]; }
    if ( !n ) { out[ id ] = null; continue; }
    const b = n.localToGlobalBounds( n.localBounds );
    let opacity = 1, visible = true;
    for ( let a = n; a; a = a.parents[ 0 ] ) { opacity *= a.opacity; if ( !a.visible ) { visible = false; } }
    const o = n.localToGlobalPoint( new n.translation.constructor( 0, 0 ) ); // the node's own origin (ref "origin")
    out[ id ] = { minX: b.minX + r.left, maxX: b.maxX + r.left, minY: b.minY + r.top, maxY: b.maxY + r.top, width: b.width, height: b.height, opacity, visible, ox: o.x + r.left, oy: o.y + r.top };
  }
  return out;
}

/**
 * In-page: the 2D side of the pools, found by THIS function (not through the kit): for every element of the model list `list`
 * (in list order) its 2D node by the pool's own rule, with its global bounds, origin, opacity, visibility and child-index `path` from
 * the screen view (null when the view has no node for it). The rules (the same truth fields the kit reads, implemented here again):
 * candidates are the children of `parents` (every listed node; `depth` 2 or 3 adds their descendants); `match` (default) = the candidate
 * holding the element in that field (default any own data field); `matchMap` = a Map below the screen view from element to node;
 * `matchField: { node, el }` = equal field values (Properties unwrapped); `matchNear` = nearest candidate origin to the element's position
 * mapped to the display, nearest pairs first. `children` lists, for plain `points` rows, the visible children of a node (centres).
 * @param {{ index: number, pools: any[], children?: Record<string, number[]> }} arg
 */
export function probePools( arg ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const sc = list[ arg.index ];
  const view = sc.view || sc._view, model = sc.model || sc._model;
  const r = sim.display.domElement.getBoundingClientRect();
  const V2 = sim.display.rootNode.translation.constructor;
  const walk = path => { let n = view; for ( const i of path ) { n = n && n.children[ i ]; } return n || null; };
  const field = ( o, p ) => { let v = o; for ( const s of p.replace( /\[(\d+)\]/g, '.$1' ).split( '.' ) ) { v = v === null || v === undefined ? undefined : v[ s ]; } return v; };
  const unwrap = v => ( v && typeof v === 'object' && typeof v.link === 'function' && 'value' in v ? v.value : v );
  const pathOf = n => { const out = []; for ( let a = n; a && a !== view; a = a.parents[ 0 ] ) { if ( !a.parents[ 0 ] ) { return null; } out.unshift( a.parents[ 0 ].children.indexOf( a ) ); } return out; };
  const box = n => {
    const b = n.localToGlobalBounds( n.localBounds );
    let opacity = 1, visible = true;
    for ( let a = n; a; a = a.parents[ 0 ] ) { opacity *= a.opacity; if ( !a.visible ) { visible = false; } }
    const o = n.localToGlobalPoint( new n.translation.constructor( 0, 0 ) );
    return { minX: b.minX + r.left, maxX: b.maxX + r.left, minY: b.minY + r.top, maxY: b.maxY + r.top, width: b.width, height: b.height, opacity, visible, ox: o.x + r.left, oy: o.y + r.top, path: pathOf( n ) };
  };
  const out = { pools: {}, children: {} };
  for ( const p of arg.pools ) {
    const v = field( model, p.list );
    const arr = Array.isArray( v ) ? v : v && Array.isArray( v._array ) ? v._array : [];
    const objs = arr.filter( e => e && typeof e === 'object' );
    const parents = ( p.parents || ( p.parent ? [ p.parent ] : [] ) ).map( walk ).filter( Boolean );
    const depth = Math.max( 1, Math.min( 3, p.depth || 1 ) );
    const cands = [];
    const down = ( n, d ) => { for ( const c of n.children ) { cands.push( c ); if ( d < depth ) { down( c, d + 1 ); } } };
    parents.forEach( n => down( n, 1 ) );
    const nodeOf = new Map();
    if ( p.matchMap ) {
      const map = field( view, p.matchMap );
      if ( map && typeof map.get === 'function' ) { for ( const e of objs ) { const n = map.get( e ); if ( n ) { nodeOf.set( e, n ); } } }
    }
    else if ( p.matchField ) {
      const used = new Set();
      for ( const e of objs ) {
        const want = unwrap( field( e, p.matchField.el ) );
        if ( want === undefined ) { continue; }
        const c = cands.find( x => !used.has( x ) && unwrap( field( x, p.matchField.node ) ) === want );
        if ( c ) { used.add( c ); nodeOf.set( e, c ); }
      }
    }
    else if ( p.matchNear ) {
      const m = p.matchNear;
      let toG = null;
      if ( m.transform ) { const f = m.framePath ? walk( m.framePath ) : view, t = m.transform; toG = q => f.localToGlobalPoint( new V2( ( t.ox || 0 ) + t.sx * q.x, ( t.oy || 0 ) + t.sy * q.y ) ); }
      else { const n = walk( m.mvtNodePath ), mvt = n && ( n.modelViewTransform || n._modelViewTransform || n.mvt ), f = m.framePath ? walk( m.framePath ) : n; if ( mvt && f ) { toG = q => f.localToGlobalPoint( mvt.modelToViewPosition( new V2( q.x, q.y ) ) ); } }
      if ( toG ) {
        const pts = objs.map( e => { const q = unwrap( field( e, m.at ) ); return q && typeof q.x === 'number' ? toG( q ) : null; } );
        const cps = cands.map( c => c.localToGlobalPoint( new V2( 0, 0 ) ) );
        const pairs = [];
        pts.forEach( ( q, i ) => { if ( q ) { cps.forEach( ( c, j ) => pairs.push( [ Math.hypot( q.x - c.x, q.y - c.y ), i, j ] ) ); } } );
        pairs.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
        const dE = new Set(), dC = new Set(), maxPx = m.maxPx ?? Infinity;
        for ( const [ d, i, j ] of pairs ) { if ( d > maxPx || dE.has( i ) || dC.has( j ) ) { continue; } dE.add( i ); dC.add( j ); nodeOf.set( objs[ i ], cands[ j ] ); }
      }
    }
    else {
      const holds = ( c, el ) => ( p.match ? field( c, p.match ) === el : Object.keys( c ).some( k => { const d = Object.getOwnPropertyDescriptor( c, k ); return !!d && 'value' in d && d.value === el; } ) );
      for ( const e of objs ) { const c = cands.find( ch => holds( ch, e ) ); if ( c ) { nodeOf.set( e, c ); } }
    }
    out.pools[ p.id ] = arr.map( el => { const c = el && typeof el === 'object' ? nodeOf.get( el ) : null; return c ? box( c ) : null; } );
  }
  for ( const [ id, path ] of Object.entries( arg.children || {} ) ) {
    const n = walk( path );
    out.children[ id ] = n ? n.children.map( box ).filter( b => b.visible && Number.isFinite( b.minX ) ).map( b => ( { x: ( b.minX + b.maxX ) / 2, y: ( b.minY + b.maxY ) / 2 } ) ) : null;
  }
  return out;
}

/** The probePools argument of one truth pool (parents as child-index paths, matchNear nodes as paths). @param {any} entry @param {any} p */
export function poolArg( entry, p ) {
  const ids = p.parent === undefined ? [] : Array.isArray( p.parent ) ? p.parent : [ p.parent ];
  const a = { id: p.id, list: p.list, parents: ids.map( id => entry.nodes[ id ].path ) };
  for ( const k of [ 'match', 'depth', 'matchMap', 'matchField' ] ) { if ( p[ k ] !== undefined ) { a[ k ] = p[ k ]; } }
  if ( p.matchNear ) {
    const m = p.matchNear;
    a.matchNear = { at: m.at, ...( m.transform ? { transform: m.transform } : {} ), ...( m.mvtNode ? { mvtNodePath: entry.nodes[ m.mvtNode ].path } : {} ), ...( m.frame ? { framePath: entry.nodes[ m.frame ].path } : {} ), ...( m.maxPx ? { maxPx: m.maxPx } : {} ) };
  }
  return a;
}

/** The probePools argument of a truth screen entry: its pools and the nodes of plain `points` rows. @param {any} entry */
export function poolProbeArg( entry ) {
  const pools = ( entry.pools || [] ).map( p => poolArg( entry, p ) );
  const children = Object.fromEntries( ( entry.objects || [] ).filter( r => r.prop === 'points' && !r.pool && !r.list ).map( r => [ r.node, entry.nodes[ r.node ].path ] ) );
  return { index: entry.index, pools, children };
}

/**
 * In-page, ONE task: the kit paints a frame now (`frameNow`), reports its objects, and the model lists of the truth list rows are read
 * and mapped to the display right away, so the scene and the model are compared at the same moment (particles move every step).
 * The mapping is this function's own (truth `transform` / `mvtNode` / `frame`), never the kit's or the scene's.
 * A row with `root: "view"` reads its list below the screen view (a viewPaths name: a view-owned list such as a field node's sprite instances).
 * @param {{ index: number, lists: { id: string, path: string, root?: string, at?: string, transform?: any, mvtNodePath?: number[], framePath?: number[], withinPath?: number[] }[] }} arg
 */
export function reportWithLists( arg ) {
  const kit = window.__bsshsKit;
  if ( arg.lists.length && kit.frameNow ) { kit.frameNow(); }
  const rep = kit.report();
  const lists = {};
  if ( !rep || !arg.lists.length ) { return { rep, lists }; }
  const sim = window.phet.joist.sim;
  const screens = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const sc = screens[ arg.index ];
  const view = sc.view || sc._view, model = sc.model || sc._model;
  const r = sim.display.domElement.getBoundingClientRect();
  const V2 = sim.display.rootNode.translation.constructor;
  const walk = path => { let n = view; for ( const i of path ) { n = n && n.children[ i ]; } return n || null; };
  const field = ( o, p ) => { let v = o; for ( const s of p.replace( /\[(\d+)\]/g, '.$1' ).split( '.' ) ) { v = v === null || v === undefined ? undefined : v[ s ]; } return v; };
  const unwrap = v => ( v && typeof v === 'object' && typeof v.link === 'function' && 'value' in v ? v.value : v );
  for ( const row of arg.lists ) {
    const v = unwrap( field( row.root === 'view' ? view : model, row.path ) );
    const arr = Array.isArray( v ) ? v : v && Array.isArray( v._array ) ? v._array : null;
    if ( !arr ) { lists[ row.id ] = { problem: `${row.root === 'view' ? 'view' : 'model'} list ${row.path} is not a list` }; continue; }
    let toG = null;
    if ( row.transform ) { const f = row.framePath ? walk( row.framePath ) : view, t = row.transform; if ( f ) { toG = q => f.localToGlobalPoint( new V2( ( t.ox || 0 ) + t.sx * q.x, ( t.oy || 0 ) + t.sy * q.y ) ); } }
    else { const n = walk( row.mvtNodePath ), mvt = n && ( n.modelViewTransform || n._modelViewTransform || n.mvt ), f = row.framePath ? walk( row.framePath ) : n; if ( mvt && typeof mvt.modelToViewPosition === 'function' && f ) { toG = q => f.localToGlobalPoint( mvt.modelToViewPosition( new V2( q.x, q.y ) ) ); } }
    if ( !toG ) { lists[ row.id ] = { problem: 'no usable model-to-view mapping (transform, or an mvtNode with a modelViewTransform)' }; continue; }
    const points = [];
    for ( const el of arr ) { const q = unwrap( row.at ? field( el, row.at ) : el ); if ( q && typeof q.x === 'number' && typeof q.y === 'number' ) { const g = toG( q ); points.push( { x: g.x + r.left, y: g.y + r.top } ); } }
    let within = null;
    if ( row.withinPath ) { const n = walk( row.withinPath ); if ( n ) { const b = n.localToGlobalBounds( n.localBounds ); within = { minX: b.minX + r.left, maxX: b.maxX + r.left, minY: b.minY + r.top, maxY: b.maxY + r.top }; } }
    lists[ row.id ] = { points, within };
  }
  return { rep, lists };
}

/** The reportWithLists argument of a truth screen entry (its list rows, node ids as child-index paths, list names as model paths). @param {any} entry */
export function listProbeArg( entry ) {
  // `list`: a readPaths name (model path), a viewPaths name (read below the screen view), or a plain model path
  const fromView = r => !( r.list in ( entry.readPaths || {} ) ) && r.list in ( entry.viewPaths || {} );
  const lists = ( entry.objects || [] ).filter( r => r.list ).map( r => ( {
    id: r.id, path: fromView( r ) ? entry.viewPaths[ r.list ] : ( entry.readPaths || {} )[ r.list ] || r.list, ...( fromView( r ) ? { root: 'view' } : {} ), ...( r.at ? { at: r.at } : {} ), ...( r.transform ? { transform: r.transform } : {} ),
    ...( r.mvtNode ? { mvtNodePath: entry.nodes[ r.mvtNode ].path } : {} ), ...( r.frame ? { framePath: entry.nodes[ r.frame ].path } : {} ), ...( r.within ? { withinPath: entry.nodes[ r.within ].path } : {} ) } ) );
  return { index: entry.index, lists };
}

/** The kit report of the screen shown now and, at the same moment, the model points of its list rows. @returns {Promise<{ rep: any, lists: Record<string, any> }>} */
export const sceneReport = ( page, entry ) => page.evaluate( reportWithLists, listProbeArg( entry ) );

/**
 * One list row (`list`: the scene's points against the model list mapped to the display, order-free) at one state. `within`: only the
 * places inside that node's bounds count, on both sides (what a clipped canvas shows).
 * @param {any} row @param {Record<string, any>} rep @param {{ lists?: Record<string, any> }} probe
 */
export function compareListRowAt( row, rep, probe ) {
  const e = rep[ row.id ];
  if ( !e ) { return { problem: `scene reports no object "${row.id}" (not registered with kit.register)` }; }
  if ( !Array.isArray( e.points ) ) { return { problem: `scene object "${row.id}" reports no points (kit.register points: () => [...])` }; }
  const L = ( probe.lists || {} )[ row.id ];
  if ( !L ) { return { problem: `list row "${row.id}": the model list was not read` }; }
  if ( L.problem ) { return { problem: L.problem }; }
  const inside = q => !L.within || ( q.x >= L.within.minX && q.x <= L.within.maxX && q.y >= L.within.minY && q.y <= L.within.maxY );
  const scenePts = e.points.filter( inside ), modelPts = L.points.filter( inside );
  if ( !scenePts.length && !modelPts.length ) { return { empty: true }; }
  const c = comparePointSets( scenePts, modelPts, row.tol );
  return Number.isFinite( c.worst ) ? { position: { dist: c.worst } } : { problem: c.detail };
}
/** In-page and node: the 2D side of a whole screen entry (named nodes + pools). */
export async function probeEntry( page, entry ) {
  const nodes = await page.evaluate( probeNodes, { index: entry.index, specs: entry.nodes } );
  const extra = ( entry.pools || [] ).length || ( entry.objects || [] ).some( r => r.prop === 'points' ) ? await page.evaluate( probePools, poolProbeArg( entry ) ) : { pools: {}, children: {} };
  return { nodes, ...extra };
}

/** In-page: model Property values by path (the checker's own reader, not the kit's); `root: "view"` reads below the screen view (viewPaths). */
export function readModel( { index, paths, root } ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const m = root === 'view' ? list[ index ].view || list[ index ]._view : list[ index ].model || list[ index ]._model;
  const out = {};
  for ( const [ name, p ] of Object.entries( paths ) ) {
    let v = m;
    for ( const s of p.replace( /\[(\d+)\]/g, '.$1' ).split( '.' ) ) { v = v === null || v === undefined ? undefined : v[ s ]; }
    out[ name ] = v && typeof v === 'object' && 'x' in v ? { x: v.x, y: v.y } : v;
  }
  return out;
}

/**
 * In-page (V15 input ops: drag, click, touch, keyboard): keep the kit at the quality level it has now for the rest of the page's life.
 * These ops judge only the model values the input leaves (compared with the 2D page), never the picture. On software GL every frame
 * is over the kit's frame budget once the sim animates, so the kit steps its quality down level by level (world.noteFrame); each
 * step changes the pixel ratio or turns shadows off, and SwiftShader then builds new pipelines for every program in view, a stall of
 * seconds per step on an idle machine and minutes under load (bsshs-laser 2026-11-16: the pump turned on by the drag started the
 * cascade; drag 316-1352 s, one stalled frame over 9 minutes; with the level held, frames 100-130 ms). A fast GPU never degrades,
 * so the held level is what a student sees; the step-down itself is V16's check (kit.forceSlow), not V15's.
 * Returns whether a kit world was there to hold (false: no kit, or the 2D fallback).
 */
export function holdKitQuality() {
  const kit = window.__bsshsKit, world = kit && kit.world;
  if ( !world || typeof world.noteFrame !== 'function' ) { return false; }
  world.noteFrame = () => false; // boot calls world.noteFrame( dt ) after each frame; false = no new level
  return true;
}

/**
 * In-page: put the model into a state by assigning Properties (a TEST write: only checkers do this, never the kit). A value is JSON:
 *   a number / string / boolean / null as it is;  `{ x, y[, z] }` or `{ "$vector": [x, y[, z]] }` a vector built with the constructor of
 *   the value the Property holds now (Vector2 / Vector3);  `{ minX, minY, [minZ,] maxX, maxY[, maxZ] }` bounds the same way (Bounds2 /
 *   Bounds3);  `{ "$enum": "NAME" }` the enumeration value of that name (the Property's validValues, or its enumeration);
 *   `{ "$ref": "<model path>" }` the model object at that path (a Property that holds an object, e.g. which meter a generator shows).
 */
export function applyModelSet( { index, set, root } ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  // root "view": a state's viewSet (Properties of the SCREEN VIEW, e.g. which electron model is drawn); $ref paths then start at the view too
  const m = root === 'view' ? list[ index ].view || list[ index ]._view : list[ index ].model || list[ index ]._model;
  const walk = ( o, path ) => { let v = o; for ( const s of path.replace( /\[(\d+)\]/g, '.$1' ).split( '.' ) ) { if ( v === null || v === undefined ) { throw new Error( `set: ${path} does not resolve` ); } v = v[ s ]; } return v; };
  const valueFor = ( p, val, path ) => {
    if ( !val || typeof val !== 'object' ) { return val; }
    const old = p.value;
    if ( typeof val.$ref === 'string' ) { return walk( m, val.$ref ); }
    if ( typeof val.$enum === 'string' ) {
      const pool = p.validValues || ( p.enumeration && ( p.enumeration.values || p.enumeration.VALUES ) ) || ( old && old.enumeration && old.enumeration.values ) || ( old && old.constructor && old.constructor.enumeration && old.constructor.enumeration.values ) || [];
      const hit = [ ...pool ].find( v => v === val.$enum || ( v && ( v.name === val.$enum || v.toString() === val.$enum ) ) );
      if ( hit === undefined ) { throw new Error( `set: ${path} has no enumeration value ${val.$enum}` ); }
      return hit;
    }
    const Ctor = old && typeof old === 'object' ? old.constructor : null;
    if ( !Ctor ) { return val; } // nothing to take a constructor from: the plain object (as before)
    if ( Array.isArray( val.$vector ) ) { return new Ctor( ...val.$vector ); }
    if ( typeof val.minX === 'number' ) { return typeof val.minZ === 'number' ? new Ctor( val.minX, val.minY, val.minZ, val.maxX, val.maxY, val.maxZ ) : new Ctor( val.minX, val.minY, val.maxX, val.maxY ); }
    return typeof val.z === 'number' ? new Ctor( val.x, val.y, val.z ) : new Ctor( val.x, val.y );
  };
  for ( const [ path, val ] of Object.entries( set ) ) {
    const p = walk( m, path );
    p.value = valueFor( p, val, path );
  }
}

/**
 * In-page: a TEST write like applyModelSet. `reset`: the screen model's own reset() first (what Reset All does: elements created
 * before are gone, so states stay independent). Then every `add` row creates one model element the way the sim does when a user
 * drags one out (`factory`, plain names, called on its owner; `tandem`: a GroupTandem whose createNextTandem() is the first argument;
 * `args`: JSON values, `{ $vector: [x, y] }` (a dot Vector2), `{ $ref: <as> }`, `{ $phet: <path below window.phet> }`; `into`: a list the element is added to) and assigns
 * the `set` Properties of the new element (a vector keeps the constructor of the old value).
 * @param {{ index: number, add?: any[], reset?: boolean }} arg
 */
export function applyModelAdd( { index, add, reset } ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const m = list[ index ].model || list[ index ]._model;
  const V2 = sim.display.rootNode.translation.constructor;
  const walk = ( o, p ) => { let v = o; for ( const s of p.split( '.' ) ) { if ( v === null || v === undefined ) { throw new Error( `add: ${p} does not resolve` ); } v = v[ s ]; } return v; };
  if ( reset ) {
    if ( typeof m.reset !== 'function' ) { throw new Error( 'state reset: the screen model has no reset()' ); }
    m.reset();
  }
  const refs = {};
  for ( const a of add || [] ) {
    let make;
    if ( a.new ) {
      // `new`: a constructor below window.phet (the namespace registry: "balancingAct.Boy"), called with the row's args
      const Ctor = walk( window.phet, a.new );
      if ( typeof Ctor !== 'function' ) { throw new Error( `add: ${a.new} is not a constructor below window.phet` ); }
      make = ( ...xs ) => new Ctor( ...xs );
    }
    else {
      const segs = a.factory.split( '.' ), name = segs.pop();
      const owner = segs.length ? walk( m, segs.join( '.' ) ) : m;
      if ( !owner || typeof owner[ name ] !== 'function' ) { throw new Error( `add: ${a.factory} is not a model function` ); }
      make = ( ...xs ) => owner[ name ]( ...xs );
    }
    const args = [];
    if ( a.tandem ) {
      const t = walk( m, a.tandem );
      if ( !t || typeof t.createNextTandem !== 'function' ) { throw new Error( `add: ${a.tandem} is not a group tandem (no createNextTandem)` ); }
      args.push( t.createNextTandem() );
    }
    // { $phet: <path> }: a value below window.phet (a static enum value: circuitConstructionKitCommon.ResistorType.DOLLAR_BILL)
    const phetValue = p => { const v = walk( window.phet, p ); if ( v === undefined ) { throw new Error( `add: $phet ${p} is undefined` ); } return v; };
    for ( const x of a.args || [] ) { args.push( x && typeof x === 'object' ? ( '$ref' in x ? refs[ x.$ref ] : '$phet' in x ? phetValue( x.$phet ) : new V2( x.$vector[ 0 ], x.$vector[ 1 ] ) ) : x ); }
    const el = make( ...args );
    if ( a.into ) {
      // `into`: a list (add / push), or a model function that takes the element (`addMass`)
      const segs = a.into.split( '.' ), last = segs.pop(), owner = segs.length ? walk( m, segs.join( '.' ) ) : m, l = owner && owner[ last ];
      if ( typeof l === 'function' ) { l.call( owner, el ); }
      else if ( l && ( typeof l.add === 'function' || typeof l.push === 'function' ) ) { ( typeof l.add === 'function' ? l.add : l.push ).call( l, el ); }
      else { throw new Error( `add: into ${a.into} is neither a list nor a model function` ); }
    }
    if ( a.as ) { refs[ a.as ] = el; }
    for ( const [ k, val ] of Object.entries( a.set || {} ) ) {
      if ( !el ) { throw new Error( `add: ${a.factory} returned nothing to set ${k} on` ); }
      const p = walk( el, k );
      if ( !p || typeof p !== 'object' || !( 'value' in p ) ) { throw new Error( `add: ${k} of the new element is not a Property` ); }
      const old = p.value;
      p.value = val && typeof val === 'object' && old && typeof old === 'object' ? new old.constructor( val.x, val.y ) : val;
    }
  }
}

/**
 * In-page: a TEST write like applyModelAdd. Every `call` row calls method `fn` of the model object at `on` (a plain path whose list indices
 * are `.0`; none = the screen model) with `args` (JSON values, `{ $vector: [x, y[, z]] }` with the dot Vector2/Vector3 constructor,
 * `{ $ref: <model path> }` the model object there).
 * @param {{ index: number, call: any }} arg
 */
export function applyModelCall( { index, call } ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const m = list[ index ].model || list[ index ]._model;
  const V2 = sim.display.rootNode.translation.constructor;
  const walk = ( o, p ) => { let v = o; for ( const s of p.split( '.' ) ) { if ( v === null || v === undefined ) { throw new Error( `call: ${p} does not resolve` ); } v = Array.isArray( v ) || !Array.isArray( v._array ) || !/^\d+$/.test( s ) ? v[ s ] : v._array[ s ]; } return v; };
  for ( const c of Array.isArray( call ) ? call : [ call ] ) {
    const target = c.on ? walk( m, c.on ) : m;
    if ( !target || typeof target[ c.fn ] !== 'function' ) { throw new Error( `call: ${c.on || '(model)'}.${c.fn} is not a function` ); }
    const args = ( c.args || [] ).map( x => {
      if ( !x || typeof x !== 'object' ) { return x; }
      if ( '$ref' in x ) { return walk( m, x.$ref ); }
      if ( '$phet' in x ) { const v = walk( window.phet, x.$phet ); if ( v === undefined ) { throw new Error( `call: $phet ${x.$phet} is undefined` ); } return v; }
      const V = x.$vector.length === 3 && window.phet.dot && window.phet.dot.Vector3 ? window.phet.dot.Vector3 : V2;
      return new V( ...x.$vector );
    } );
    // times: the same call that many times in a row (N x stepInTime( dt ) runs the sim's per-step work N times, not once with N x dt)
    for ( let k = 0, n = c.times || 1; k < n; k++ ) { target[ c.fn ]( ...args ); }
  }
}

/** Does this state (or hitbox pose) start from the screen's reset? `reset` when given, else yes exactly when it adds elements. @param {{ add?: any[], reset?: boolean }} st */
export const startsFromReset = st => ( typeof st.reset === 'boolean' ? st.reset : Array.isArray( st.add ) && st.add.length > 0 );

/**
 * The test writes of a state or a hitbox pose, in this order: the screen's reset (when it starts from one), `add`, `call`, `set` (model
 * Properties), `viewSet` (screen-view Properties). @returns {Promise<boolean>} true when something was written
 */
export async function applyWrites( page, index, st ) {
  let wrote = false;
  if ( startsFromReset( st ) || st.add ) { await page.evaluate( applyModelAdd, { index, add: st.add || [], reset: startsFromReset( st ) } ); wrote = true; }
  if ( st.call ) { await page.evaluate( applyModelCall, { index, call: st.call } ); wrote = true; }
  if ( st.set ) { await page.evaluate( applyModelSet, { index, set: st.set } ); wrote = true; }
  if ( st.viewSet ) { await page.evaluate( applyModelSet, { index, set: st.viewSet, root: 'view' } ); wrote = true; }
  return wrote;
}

/**
 * Drives one truth state (an `add` list and/or a `set` object, or a drawer case) and lets the sim and the kit settle.
 * A state with `add` (or `reset: true`) starts from the screen model's reset, so what earlier states created is gone.
 * @param {import('playwright').Page} page
 * @param {number} index - screen index
 * @param {{ name: string, set?: object, add?: any[], reset?: boolean, case?: string }} state
 * @param {{ cases?: any[] }} [env]
 */
export async function applyState( page, index, state, env = {} ) {
  await applyWrites( page, index, state );
  // `click`: a truth node id (or a list) whose centre is clicked, for view-only choices a Property cannot reach (hookes-law's system radio buttons)
  if ( state.click && env.nodes ) {
    for ( const id of Array.isArray( state.click ) ? state.click : [ state.click ] ) {
      const spec = env.nodes[ id ];
      if ( !spec ) { throw new Error( `state ${state.name}: click names unknown node ${JSON.stringify( id )}` ); }
      const b = ( await page.evaluate( probeNodes, { index, specs: { n: spec } } ) ).n;
      if ( !b || !Number.isFinite( b.minX ) ) { throw new Error( `state ${state.name}: click node ${JSON.stringify( id )} has no bounds` ); }
      await page.mouse.click( ( b.minX + b.maxX ) / 2, ( b.minY + b.maxY ) / 2 );
      await page.waitForTimeout( 150 );
    }
  }
  if ( state.case && !state.set ) {
    const c = ( env.cases || [] ).find( x => x.name === state.case );
    if ( !c ) { throw new Error( `state ${state.name}: no case ${JSON.stringify( state.case )} in cases.json` ); }
    await page.evaluate( p => window.bsshsDrawer.apply( p ), c.params );
  }
  await page.waitForTimeout( 500 );
  await frames( page );
}

/**
 * The 2D node a truth object row is compared with: its `node`, or the union of the listed nodes (null when one of them is missing).
 * @param {any} row - truth row @param {Record<string, any>} nodes - probeNodes result
 */
export function rowNodeOf( row, nodes ) {
  const got = nodeIdsOf( row ).map( id => nodes[ id ] );
  if ( got.some( n => !n ) ) { return null; }
  return got.length === 1 ? got[ 0 ] : unionNodes( got );
}

/**
 * The comparison of one truth row at one state.
 * @param {any} row - truth row
 * @param {{ x: number, y: number, visible: boolean, value: number|null }|undefined} scene - kit report entry
 * @param {any} node - probeNodes entry
 * @returns {{ position?: { dist: number }, sample?: { scene: number, node: number }, problem?: string }}
 */
export function compareRowAt( row, scene, node ) {
  if ( !scene ) { return { problem: `scene reports no object "${row.id}" (not registered with kit.register)` }; }
  if ( !node ) { return { problem: `2D node "${row.node}" not found` }; }
  const prop = row.prop || 'position';
  if ( prop === 'position' ) {
    const p = refPoint( node, row.ref || 'center' );
    return { position: { dist: Math.hypot( scene.x - p.x, scene.y - p.y ) } };
  }
  const sceneValue = prop === 'visible' ? ( scene.visible ? 1 : 0 ) : scene.value;
  const nodeValue = prop === 'visible' ? ( node.visible ? 1 : 0 ) : node[ prop ];
  if ( typeof sceneValue !== 'number' ) { return { problem: `scene object "${row.id}" reports no numeric value (kit.register value: ...)` }; }
  return { sample: { scene: sceneValue, node: nodeValue } };
}

/**
 * One pool row (`pool`: every instance against the 2D node of ITS model element, which probePools found by element) or one points
 * row (`prop: "points"`: the set of places, order-free) at one state. Returns `{ empty: true }` when there is nothing to compare now
 * (no element and no instance), `{ problem }` on a count or pairing mismatch, else `{ position: { dist } }` (worst) or `{ samples }`.
 * @param {any} row @param {Record<string, any>} rep - kit report @param {{ pools: Record<string, any[]>, children: Record<string, any[]|null> }} probe
 */
export function comparePoolRowAt( row, rep, probe ) {
  const pool = row.pool ? rep[ row.pool ] : null;
  if ( row.pool && !( pool && pool.pool ) ) { return { problem: `scene reports no pool "${row.pool}" (kit.pool was not called)` }; }
  const nodes = row.pool ? ( probe.pools[ row.pool ] || [] ) : null;
  if ( row.prop === 'points' ) {
    let scenePts, nodePts;
    if ( row.pool ) { scenePts = pool.points; nodePts = nodes.filter( b => b && b.visible ).map( b => refPoint( b, row.ref || 'center' ) ); }
    else {
      const e = rep[ row.id ];
      if ( !e ) { return { problem: `scene reports no object "${row.id}" (not registered with kit.register)` }; }
      if ( !Array.isArray( e.points ) ) { return { problem: `scene object "${row.id}" reports no points (kit.register points: () => [...])` }; }
      scenePts = e.points; nodePts = probe.children[ row.node ];
      if ( !nodePts ) { return { problem: `2D node "${row.node}" not found` }; }
    }
    if ( !scenePts.length && !nodePts.length ) { return { empty: true }; }
    const c = comparePointSets( scenePts, nodePts, row.tol );
    return Number.isFinite( c.worst ) ? { position: { dist: c.worst } } : { problem: c.detail };
  }
  if ( !nodes.length && !pool.instances.length ) { return { empty: true }; }
  if ( nodes.length !== pool.instances.length ) { return { problem: `pool ${row.pool}: the scene shows ${pool.instances.length} instance(s), the model list has ${nodes.length} element(s)` }; }
  const byIndex = new Map( pool.instances.map( i => [ i.index, i ] ) );
  let dist = 0;
  const samples = [];
  for ( let k = 0; k < nodes.length; k++ ) {
    if ( !byIndex.has( k ) ) { return { problem: `pool ${row.pool}: model element ${k} has no scene instance` }; }
    if ( !nodes[ k ] ) { return { problem: `pool ${row.pool}: model element ${k} has no 2D node under the pool parent` }; }
    const r = compareRowAt( { ...row, node: `${row.pool}[${k}]` }, byIndex.get( k ), nodes[ k ] );
    if ( r.problem ) { return { problem: `${r.problem} (instance ${byIndex.get( k ).id})` }; }
    if ( r.position ) { dist = Math.max( dist, r.position.dist ); } else { samples.push( r.sample ); }
  }
  return ( row.prop || 'position' ) === 'position' ? { position: { dist } } : { samples };
}

/** Any truth row at one state: pool and points rows through comparePoolRowAt, the rest through compareRowAt. @param {any} row @param {Record<string, any>} rep @param {any} probe - probeEntry result */
export const compareAnyRowAt = ( row, rep, probe ) => ( row.list ? compareListRowAt( row, rep, probe ) : row.pool || row.prop === 'points' ? comparePoolRowAt( row, rep, probe ) : compareRowAt( row, rep[ row.id ], rowNodeOf( row, probe.nodes ) ) );

/**
 * Summarise per-row, per-state results into pass/fail rows. A pool or points item may be `empty` (nothing there at that state); a row
 * whose every state was empty compares nothing and fails, unless `allowEmpty` (one moment of an operation check, after Reset All).
 * @param {any[]} rows @param {Map<string, any[]>} byRow @param {{ allowEmpty?: boolean }} [o]
 */
export function summariseRows( rows, byRow, o = {} ) {
  return rows.map( row => {
    const all = byRow.get( row.id ) || [];
    const problem = all.find( i => i.problem );
    if ( problem ) { return { id: row.id, ok: false, detail: row.pool || row.list || row.prop === 'points' ? `${problem.problem} at ${problem.state}` : problem.problem }; }
    const items = all.filter( i => !i.empty );
    if ( !items.length && all.length && o.allowEmpty ) { return { id: row.id, ok: true, detail: 'nothing there to compare at this moment' }; }
    if ( !items.length && all.length ) { return { id: row.id, ok: false, detail: `no state had anything to compare (${all.length} state(s), all without ${row.pool ? `pool ${row.pool} instances` : row.list ? `elements of ${row.list}` : 'points'}): add states that create them` }; }
    const prop = row.prop || 'position';
    if ( prop === 'position' || prop === 'points' ) {
      const worst = items.reduce( ( m, i ) => ( i.position.dist > m.dist ? { dist: i.position.dist, state: i.state } : m ), { dist: 0, state: null } );
      return { id: row.id, ok: items.length > 0 && worst.dist <= row.tol, detail: items.length ? `worst ${worst.dist.toFixed( 2 )} px at ${worst.state} (tol ${row.tol})` : 'no states compared' };
    }
    const r = checkRelation( row, items.flatMap( i => ( i.samples || [ i.sample ] ).map( s => ( { ...s, state: i.state } ) ) ) );
    return { id: row.id, ...r };
  } );
}

/**
 * The truth rows of the screen shown right now: scene report against the 2D nodes (kit switched to 2D for the read).
 * @param {import('playwright').Page} page
 * @param {any} entry - truth screen entry
 * @param {string} [name] - label of this moment
 */
export async function rowsNow( page, entry, name = 'now' ) {
  const { rep, lists } = await sceneReport( page, entry ); // list rows: the model read in the same moment as the report
  if ( !rep ) { return [ { id: '(scene)', ok: false, detail: 'the kit shows no scene on this screen' } ]; }
  await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) );
  await frames( page ); await page.waitForTimeout( 150 ); await frames( page );
  const probe = { ...( await probeEntry( page, entry ) ), lists };
  await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) );
  await frames( page ); await page.waitForTimeout( 150 );
  const rows = ( entry.objects || [] ).filter( r => ( r.relation || 'equal' ) === 'equal' ); // monotone/proportional rows need several states (V13)
  const byRow = new Map( rows.map( r => [ r.id, [ { ...compareAnyRowAt( r, rep, probe ), state: name } ] ] ) );
  return summariseRows( rows, byRow, { allowEmpty: true } ); // one moment: a pool with nothing in it now is fine (V13 insists on states that fill it)
}

export { frames, listScreens, selectScreen };
