// Entry of the kit inside a built sim page. `start( sceneModule )` waits for the sim, then per screen: verifies the
// baked 2D nodes and model paths READ-ONLY, hides the 2D art, makes the display transparent while a sim screen is
// shown, draws the scene behind it and keeps the view mode (「고정」, 「돌려 보기」, 「2D」). Any failure (no WebGL,
// context loss, a path that no longer resolves, a scene that throws) restores the 2D page and logs ONE warning.
import { Box3, Color, Group, Vector3 } from 'three';
import { getSim, simScreens, activeScreenIndex, simReady, resolveNode, makeReader, makeHider, hiddenIn, makePickYield, makePoolMatcher, recordOf, phetPopupOpen, navBarRect, touchMargin, TRANSPARENT_ATTR } from './sim.mjs';
import { createWorld, parseCssColor } from './world.mjs';
import { createUi } from './ui.mjs';
import { pictureColour } from './picture.mjs';
import { createInput, ORBIT_LIMITS, pickableMeshes, pickOwners } from './input.mjs';
import { anyOrbit, screenOrbit, conceptsFor, isPortrait, orbitViewFor, whenHolds } from '../truth.mjs';

export const VIEW_KEY_PREFIX = 'bsshs:3d-view:';
const DEFAULT_ORBIT = Object.freeze( { yaw: -0.5, pitch: 0.32, zoom: 1 } );
const FIXED = Object.freeze( { yaw: 0, pitch: 0, zoom: 1 } );
/** CSS px per cell of the outline mask behind a pickArea (the silhouette of the 3D object under the 「고정」 camera). */
export const PICK_AREA_STEP = 3;
/** Samples per side of an outline-mask cell: the mask is rendered at 1 css px and OR-reduced, so a wire 1-2 px thin still marks its cells. */
export const PICK_AREA_FINE = 3;
/** kit.idRender options: step range (css px per cell) and the most samples per cell side. */
export const ID_RENDER = Object.freeze( { step: Object.freeze( [ 0.25, 64 ] ), fineMax: 8 } );

/**
 * kit.originalVisible: the visible flag the sim gave `n`, asked only of the hiders that hold `n`. A hider that does not hold `n`
 * answers with the node's CURRENT flag, which is false when another hider hid it (a `hide` row with mode `visible` is not in the
 * 돌려 보기 hider), so ANDing every hider made V12 count such a node and its subtree as originally invisible. When both hold it,
 * the second one saved the flag the first one had already set to false, so one holder that saw it visible is enough.
 * @param {{ hides: (n: any) => boolean, wasVisible: (n: any) => boolean }[]} hiders @param {any} n
 */
export function originalVisibleIn( hiders, n ) {
  const holders = hiders.filter( h => h.hides( n ) );
  return holders.length ? holders.some( h => h.wasVisible( n ) ) : n.visible;
}

/**
 * @param {{ create: ( kit: any ) => { update?: ( kit: any ) => void, dispose?: () => void } }} sceneModule
 */
export function start( sceneModule ) {
  const data = JSON.parse( document.getElementById( 'bsshs-scene-data' ).textContent );
  const { simId, truth, tokens } = data;
  const storeKey = `${VIEW_KEY_PREFIX}${simId}`;
  const hasOrbit = anyOrbit( truth ); // some screen offers 「돌려 보기」; each screen decides for itself (screens[].orbit overrides truth.orbit)
  const log = { warned: false, notes: new Set() };
  /** A truth problem that does not stop the scene: once, as a console warning and in `__bsshsKit.notes` (round 12). */
  const noteOnce = msg => { if ( !log.notes.has( msg ) ) { log.notes.add( msg ); api.notes.push( msg ); console.warn( `[bsshs-kit] ${simId}: ${msg}` ); } };
  const warn = msg => { if ( !log.warned ) { log.warned = true; console.warn( `[bsshs-kit] ${simId}: 2D fallback: ${msg}` ); } };

  const api = window.__bsshsKit = {
    version: data.version, simId, ready: false, fallback: null, webgl: false, frames: 0,
    mode: 'fixed', screenIndex: null, active: false, popup: false,
    /** True while the screen's `flatWhen` (or a scene's kit.requestFlat) keeps it in 2D whatever the user's mode; `shown` is the mode in force: fixed, orbit or flat. */
    flatWhen: false, shown: 'fixed',
    /**
     * Problems of the truth a scene author should see that do not stop the scene (round 12): a toggle `anchor { nav }` naming a part this
     * joist's navigation bar does not have (the corner place is used instead); round 13: a toggle place that puts the toggle past an edge
     * of the display (kept inside). Each once, also as a console warning; V15 no-cover reports them.
     */
    notes: [],
    state() { return { mode: api.mode, screenIndex: api.screenIndex, active: api.active, fallback: api.fallback, webgl: api.webgl, ready: api.ready, level: world ? world.quality.level : null, orbit: screenState ? screenOrbit( truth, screenState.entry ) : null, flatWhen: api.flatWhen, shown: api.shown }; }
  };
  let world = null;
  let ui = null;
  let input = null;
  let sim = null;
  let mode = 'fixed';
  let screenState = null; // { index, entry, kit, inst, hider, orbitHider, pickYield, nodes, reader, registry }
  let failedScreens = new Set();
  let lastTime = null;
  let orbitSuspended = false; // 「돌려 보기」 was on and the screen shown now does not allow it: the view is 「고정」 until a screen that allows it is shown again

  // 「돌려 보기」 starting view: the kit default, overridden per scene by truth.orbitView { yaw, pitch, zoom, portraitZoom, targetX, targetY, portrait } (a tall
  // phone display has the layout in a band in the middle, so `portraitZoom` brings the camera closer there and `portrait` may move the turn centre; the user can still zoom out)
  const portraitNow = () => !!sim && isPortrait( sim.display.domElement.getBoundingClientRect() );
  const orbitStart = () => {
    const v = orbitViewFor( truth, portraitNow(), screenState && screenState.entry ); // a screen's own orbitView overrides field by field
    const zoom = v.zoom || DEFAULT_ORBIT.zoom;
    return { yaw: v.yaw ?? DEFAULT_ORBIT.yaw, pitch: Math.min( v.pitchMax ?? Infinity, Math.max( v.pitchMin ?? -Infinity, v.pitch ?? DEFAULT_ORBIT.pitch ) ), zoom: Math.min( v.zoomMax ?? Infinity, Math.max( v.zoomMin ?? 0, zoom ) ) };
  };
  // the turn centre a scene asked for (kit.setOrbitTarget, or a direct write to kit.view.targetX/targetY): the kit no longer writes truth's over it
  let sceneTarget = null;
  const lastTarget = { x: 0, y: 0 };
  const target = { ...FIXED };
  const cur = { ...FIXED };

  const readMode = () => {
    let m = null;
    try { m = localStorage.getItem( storeKey ); } catch { /* storage may be blocked: default view */ }
    return m === 'orbit' && hasOrbit || m === 'flat' || m === 'fixed' ? m : 'fixed';
  };

  function failEverything( reason ) {
    api.fallback = reason;
    warn( reason );
    teardownScreen();
    if ( world ) { world.canvas.style.display = 'none'; }
    sim && sim.display.domElement.removeAttribute( TRANSPARENT_ATTR );
    if ( ui ) { ui.show( false ); }
    mode = 'flat'; api.mode = 'flat'; api.active = false;
  }

  /** Drops everything a scene put into the world (followers, geometries); the shared token materials stay. */
  function clearRoot() {
    for ( const f of [ ...world.followers ] ) { world.unfollow( f.obj ); }
    world.root.traverse( o => { if ( o.geometry ) { o.geometry.dispose(); } } );
    world.root.clear();
  }

  function teardownScreen() {
    if ( !screenState ) { return; }
    for ( const p of screenState.pools.values() ) { for ( const i of [ ...p.live.values() ] ) { dropInstance( p, i ); } }
    try { screenState.inst && screenState.inst.dispose && screenState.inst.dispose(); } catch ( e ) { warn( `scene dispose failed: ${e.message}` ); }
    clearRoot();
    screenState.hider.restore();
    screenState.orbitHider.restore();
    screenState.pickYield.restore();
    screenState = null;
  }

  // ---- pools: one scene object per model element the sim creates while it runs (truth screens[].pools, kit.pool) ------------------
  /** Id of a pool instance in report / pickMap / draggables: `<pool>#<key>`, the key stays with its model element for the page's life. */
  const instanceId = ( poolId, key ) => `${poolId}#${key}`;
  function dropInstance( p, i ) {
    try { p.spec.dispose && p.spec.dispose( i.object, i.info ); } catch ( e ) { console.warn( `[bsshs-kit] ${simId}: pool ${p.id} dispose failed: ${e.message}` ); }
    world.unfollow( i.holder );
    i.holder.traverse( o => { if ( o.geometry ) { o.geometry.dispose(); } } );
    p.container.remove( i.holder );
    p.live.delete( i.key );
  }
  /**
   * Brings a pool in line with its model list: a new element gets an object (`spec.create`), a gone one is dropped (`spec.dispose`),
   * every instance follows the 2D node of ITS element (found by element, not by child index) and is hidden while it has none.
   */
  /** Place of `node` among its parent's children (PhET's drawing order: a dragged one moves to the front), -1 without one. */
  const orderOf = node => ( node && node.parents && node.parents[ 0 ] ? node.parents[ 0 ].children.indexOf( node ) : -1 );
  function syncPool( p, kit, hider ) {
    const keep = new Set();
    for ( const { el, key, index, node } of p.matcher.scan() ) {
      keep.add( key );
      const rec = recordOf( el );
      let i = p.live.get( key );
      if ( !i ) {
        const info = { id: instanceId( p.id, key ), key, index, node, order: orderOf( node ), opacity: null, visible: null };
        const object = p.spec.create( rec, info, kit );
        if ( !object || !object.isObject3D ) { throw new Error( `pool ${p.id}: create() must return a three.js object` ); }
        const holder = new Group(); // kit-owned: follows the element's node; the scene's object sits inside it
        holder.add( object );
        p.container.add( holder );
        i = { key, el, holder, object, node: null, info };
        p.live.set( key, i );
      }
      i.el = el; i.info.index = index;
      // the element's paired 2D node and its place among the parent's children (PhET's drawing order: a dragged one moves to the front)
      i.info.node = node; i.info.order = orderOf( node );
      // the node's own opacity and visible flag as the SIM set them (PhET fades a nucleon by its view's opacity; the kit's own hide does not count)
      i.info.opacity = node ? hider.opacityOf( node ) : null; i.info.visible = node ? hider.wasVisible( node ) : null;
      // per-element grabbability: spec.draggable may be a function of the element (a puller at home is grabbable, one on the rope too)
      i.drag = typeof p.spec.draggable === 'function' ? !!p.spec.draggable( rec, i.info ) : !!p.spec.draggable;
      if ( i.node !== node ) {
        if ( p.follow ) { world.unfollow( i.holder ); if ( node ) { world.follow( i.holder, node ); p.container.add( i.holder ); } }
        i.node = node;
      }
      i.holder.visible = !p.follow || !!node;
      if ( p.spec.update ) { p.spec.update( i.object, rec, i.info, kit ); }
    }
    for ( const i of [ ...p.live.values() ] ) { if ( !keep.has( i.key ) ) { dropInstance( p, i ); } }
  }
  /** Registered objects and pool instances of a screen state, as registry entries (pool instances carry `pool` and their list `index`). */
  const entriesOf = s => [ ...s.registry, ...[ ...s.pools.values() ].flatMap( p => [ ...p.live.values() ].map( i => [ i.info.id, {
    object: i.object, anchor: p.spec.anchor || [ 0, 0, 0 ], draggable: !!i.drag, node: i.node, nodes: i.node ? [ i.node ] : [], nodeId: null, nodeIds: [],
    value: p.spec.value ? () => p.spec.value( recordOf( i.el ), i.info ) : null, pool: p.id, index: i.info.index, pickArea: !!p.spec.pickArea && !!i.drag } ] ) ) ];


  // ---- pickArea: press areas from the 3D outline -----------------------------------------------------------------------------------------
  /**
   * The id buffer of the scene objects `only` (all registered objects and pool instances when omitted): which one is seen at each cell of
   * a grid over the canvas (names[ ids[ k ] ], 0 = a solid thing nobody registered, -1 = nothing). Shared by pickMap (V15) and pickArea.
   * @param {number} step @param {string[]} [only]
   */
  function idMapFor( step, only, fine = 1, region = null ) {
    const all = entriesOf( screenState ); // pool instances are objects of their own here (`<pool>#<key>`)
    const names = [ 'other', ...all.map( ( [ id ] ) => id ) ];
    const owner = pickOwners( all ); // a draggable owns its whole object: no later or nested registration takes it
    const idOf = mesh => { const id = owner( mesh ); return id === null ? 1 : names.indexOf( id ) + 1; };
    const meshes = pickableMeshes( world.root ).filter( m => !only || only.includes( names[ idOf( m ) - 1 ] ) );
    const map = world.idBuffer( meshes, idOf, step, fine, region );
    return map && { ...map, names, ids: Array.from( map.ids, v => v - 1 ) };
  }

  // ---- kit.idRender / kit.idAt: the kit's id render for scenes (read-only; one id pass per call) -----------------------------------------
  /** The value at client point (x, y) of an id map, or null outside it. @param {any} map @param {( v: number ) => any} val */
  const idMapAt = ( map, val ) => ( x, y ) => {
    const i = Math.floor( ( x - map.left ) / map.cw ), j = Math.floor( ( y - map.top ) / map.ch );
    return i >= 0 && j >= 0 && i < map.cols && j < map.rows ? val( map.ids[ j * map.cols + i ] ) : null;
  };
  /**
   * kit.idRender( opts ): which scene object is SEEN at each cell of a grid over the canvas, with the camera as it is now (in afterCamera:
   * the camera this frame is drawn with). opts: step (css px per cell, 0.25..64, default 1), fine (1..8 samples per cell side, OR-reduced),
   * region ({ left, top, right, bottom } client px: only that window is drawn and read), only (registered / pool instance ids), classOf
   * (mesh => 0..255: the scene's own classes over every visible mesh, 0 = left out; then `ids` are the classes and `names` is null).
   * @param {any} kit - the screen's kit (a kit of a screen that is gone gets null) @param {any} [o]
   */
  function idRenderFor( kit, o = {} ) {
    if ( !o || typeof o !== 'object' ) { throw new Error( 'kit.idRender( opts ): opts must be an object' ); }
    const step = o.step === undefined ? 1 : o.step, fine = o.fine === undefined ? 1 : o.fine;
    if ( typeof step !== 'number' || !( step >= ID_RENDER.step[ 0 ] && step <= ID_RENDER.step[ 1 ] ) ) { throw new Error( `kit.idRender: step must be a number of css px from ${ID_RENDER.step[ 0 ]} to ${ID_RENDER.step[ 1 ]}` ); }
    if ( !Number.isInteger( fine ) || fine < 1 || fine > ID_RENDER.fineMax ) { throw new Error( `kit.idRender: fine must be an integer from 1 to ${ID_RENDER.fineMax}` ); }
    const r = o.region;
    if ( r !== undefined && r !== null && ![ 'left', 'top', 'right', 'bottom' ].every( k => Number.isFinite( r[ k ] ) ) ) { throw new Error( 'kit.idRender: region must be { left, top, right, bottom } in client px' ); }
    if ( o.classOf !== undefined && typeof o.classOf !== 'function' ) { throw new Error( 'kit.idRender: classOf must be a function( mesh ) -> 0..255' ); }
    if ( o.only !== undefined && !( Array.isArray( o.only ) && o.only.every( x => typeof x === 'string' ) ) ) { throw new Error( 'kit.idRender: only must be a list of registered ids' ); }
    if ( !world || !screenState || screenState.kit !== kit ) { return null; }
    const region = r || null;
    if ( o.classOf ) {
      const cls = new Map();
      world.root.traverseVisible( m => {
        if ( !m.isMesh ) { return; }
        const c = o.classOf( m );
        if ( c === 0 || c === null || c === undefined || c === false ) { return; }
        if ( !Number.isInteger( c ) || c < 1 || c > 255 ) { throw new Error( `kit.idRender: classOf gave ${c} (an integer 0..255)` ); }
        cls.set( m, c );
      } );
      const map = world.idBuffer( [ ...cls.keys() ], m => cls.get( m ), step, fine, region );
      return map && { ...map, names: null, at: idMapAt( map, v => v ) };
    }
    const map = idMapFor( step, o.only, fine, region );
    return map && { ...map, at: idMapAt( map, v => ( v < 0 ? null : map.names[ v ] ) ) };
  }
  // The outline mask of every pickArea object, rendered lazily (at the first press test after the pose changed) and kept until the pose
  // (the objects' world matrices and visibility, the camera, the canvas size) changes again; `outlinePose` runs after each render.
  const outlines = { mask: null, key: 0 };
  const areaIds = () => ( screenState ? entriesOf( screenState ).filter( ( [ , r ] ) => r.pickArea ).map( ( [ id ] ) => id ) : [] );
  function outlinePose() {
    if ( !screenState ) { return; }
    let h = 7;
    const mix = v => { h = ( Math.imul( h, 31 ) + Math.round( v * 64 ) ) | 0; };
    const cam = world.camera;
    for ( const v of cam.matrixWorld.elements ) { mix( v ); }
    for ( const v of cam.projectionMatrix.elements ) { mix( v ); }
    mix( world.view.W ); mix( world.view.H );
    for ( const [ , r ] of entriesOf( screenState ) ) {
      if ( !r.pickArea ) { continue; }
      r.object.traverse( o => { if ( o.isMesh ) { mix( o.visible ? 1 : 0 ); for ( const v of o.matrixWorld.elements ) { mix( v ); } } } );
    }
    if ( h !== outlines.key ) { outlines.key = h; outlines.mask = null; }
  }
  /** Is object `id` seen within `r` cells of display point (gx, gy)? Renders the mask first when it is stale. */
  function outlineHit( id, gx, gy, r ) {
    if ( !screenState ) { return false; }
    if ( !outlines.mask ) { world.root.updateMatrixWorld( true ); outlines.mask = idMapFor( PICK_AREA_STEP, areaIds(), PICK_AREA_FINE ); }
    const m = outlines.mask, want = m.names.indexOf( id );
    if ( want < 1 ) { return false; }
    const ci = Math.floor( gx / m.cw ), cj = Math.floor( gy / m.ch );
    for ( let j = Math.max( 0, cj - r ); j <= Math.min( m.rows - 1, cj + r ); j++ ) {
      for ( let i = Math.max( 0, ci - r ); i <= Math.min( m.cols - 1, ci + r ); i++ ) { if ( m.ids[ j * m.cols + i ] === want ) { return true; } }
    }
    return false;
  }
  const projBox = new Box3();
  /**
   * Area provider (makePickYield `area`) for a pickArea object: the node-local box around the object's projected bounds, and a
   * containsPoint that asks the outline mask (the mouse outline exact, the touch outline dilated by PhET's touch margin or `opts.touch` px).
   * @param {( node: any ) => string|null} idOf - the registration / pool instance id drawn over this node @param {{ touch?: number }} opts
   */
  function outlineArea( idOf, opts ) {
    return ( n, baseMouse, baseTouch ) => {
      const id = idOf( n );
      if ( id === null || !screenState ) { return null; }
      const r = entriesOf( screenState ).find( ( [ k ] ) => k === id );
      if ( !r ) { return null; }
      const V2 = sim.display.rootNode.translation.constructor;
      const o = n.localToGlobalPoint( new V2( 0, 0 ) ), e = n.localToGlobalPoint( new V2( 1, 0 ) );
      const scale = Math.hypot( e.x - o.x, e.y - o.y ) || 1;
      const padPx = Number.isFinite( opts.touch ) ? Math.max( 0, opts.touch ) : touchMargin( n, baseMouse, baseTouch ) * scale;
      projBox.setFromObject( r[ 1 ].object );
      let box = null;
      if ( !projBox.isEmpty() ) {
        const v = new Vector3();
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for ( let k = 0; k < 8; k++ ) {
          v.set( k & 1 ? projBox.max.x : projBox.min.x, k & 2 ? projBox.max.y : projBox.min.y, k & 4 ? projBox.max.z : projBox.min.z );
          const c = world.project( v );
          const gx = c.x - world.view.left, gy = c.y - world.view.top;
          minX = Math.min( minX, gx ); maxX = Math.max( maxX, gx ); minY = Math.min( minY, gy ); maxY = Math.max( maxY, gy );
        }
        const d = padPx + PICK_AREA_STEP * 2;
        const B = n.localBounds.constructor;
        const lb = n.globalToLocalBounds( new B( minX - d, minY - d, maxX + d, maxY + d ) );
        box = { minX: lb.minX, minY: lb.minY, maxX: lb.maxX, maxY: lb.maxY };
      }
      if ( !box || ![ box.minX, box.minY, box.maxX, box.maxY ].every( Number.isFinite ) ) { const b = n.localBounds; box = { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY }; return { mouse: { box, has: () => false }, touch: { box, has: () => false }, key: `${id}:none` }; }
      const rTouch = Math.ceil( padPx / PICK_AREA_STEP );
      const at = p => { const g = n.localToGlobalPoint( p ); return g; };
      const key = `${id}:${[ box.minX, box.minY, box.maxX, box.maxY ].map( q => Math.round( q ) ).join( ',' )}:${rTouch}`;
      return { mouse: { box, has: p => { const g = at( p ); return outlineHit( id, g.x, g.y, 0 ); } }, touch: { box, has: p => { const g = at( p ); return outlineHit( id, g.x, g.y, rTouch ); } }, key };
    };
  }
  const shapeIds = new WeakMap();
  let nextShapeId = 0;
  const idOfShape = sh => { if ( !shapeIds.has( sh ) ) { shapeIds.set( sh, ++nextShapeId ); } return shapeIds.get( sh ); };
  /** kite Shape from node-local polygons (one winding per loop as given). */
  const polyShape = polys => {
    const S = window.phet && window.phet.kite && window.phet.kite.Shape;
    if ( !S ) { return null; }
    const sh = new S();
    for ( const poly of polys ) { if ( poly.length < 3 ) { continue; } sh.moveTo( poly[ 0 ][ 0 ], poly[ 0 ][ 1 ] ); for ( let i = 1; i < poly.length; i++ ) { sh.lineTo( poly[ i ][ 0 ], poly[ i ][ 1 ] ); } sh.close(); }
    return sh;
  };
  /** Area provider for kit.pickArea( nodeId, fn ): the scene's own Shape / polygons, node-local. */
  function shapeArea( fn ) {
    const cache = new WeakMap(); // polygon list -> Shape, so returning the same list again makes no new area
    const asArea = v => {
      if ( !v ) { return null; }
      let sh = v;
      if ( Array.isArray( v ) ) { if ( !cache.has( v ) ) { cache.set( v, polyShape( v ) ); } sh = cache.get( v ); }
      if ( !sh || typeof sh.containsPoint !== 'function' || !sh.bounds ) { return null; }
      const b = sh.bounds;
      return { box: { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY }, has: p => sh.containsPoint( p ), sh };
    };
    return n => {
      const out = fn( n );
      if ( !out ) { return null; }
      const two = !Array.isArray( out ) && typeof out.containsPoint !== 'function' && ( out.mouse || out.touch );
      const mouse = asArea( two ? out.mouse : out ), touch = ( two && asArea( out.touch ) ) || mouse;
      return mouse ? { mouse, touch, key: `shape:${idOfShape( mouse.sh )}:${idOfShape( touch.sh )}` } : null;
    };
  }

  /** Build the per-screen state (verifies the baked truth against the live sim, read-only). Returns null for "stay 2D". */
  function enterScreen( index ) {
    const entry = ( truth.screens || [] ).find( s => s.index === index );
    if ( !entry || failedScreens.has( index ) ) { failedScreens.add( index ); return null; } // a screen without a scene stays 2D
    const screen = simScreens( sim )[ index ];
    const model = screen && ( screen.model || screen._model );
    const view = screen && ( screen.view || screen._view );
    if ( !model || !view ) { failedScreens.add( index ); warn( `screen ${index} has no model or view` ); return null; }
    let reader;
    try { reader = makeReader( model, entry.readPaths, { optional: entry.optional } ); } catch ( e ) { failedScreens.add( index ); warn( e.message ); return null; }
    const lost = reader.unresolved();
    if ( lost.length ) { failedScreens.add( index ); warn( `model path no longer resolves: ${lost.join( ', ' )}` ); return null; }
    // viewPaths: read-only values of the SCREEN VIEW (a view Property such as which electron model is shown), same rules as readPaths
    let viewReader;
    try { viewReader = makeReader( view, entry.viewPaths || {}, { optional: entry.optional } ); } catch ( e ) { failedScreens.add( index ); warn( e.message ); return null; }
    const lostView = viewReader.unresolved();
    if ( lostView.length ) { failedScreens.add( index ); warn( `view path no longer resolves: ${lostView.join( ', ' )}` ); return null; }
    const nodes = {};
    for ( const [ id, spec ] of Object.entries( entry.nodes || {} ) ) {
      nodes[ id ] = resolveNode( view, spec );
      if ( !nodes[ id ] ) { failedScreens.add( index ); warn( `2D node ${id} not found where truth.json says` ); return null; }
    }
    // hide rows: `each` (per child, these child paths), `fromChild` (the children from that index on), `match` (children of that class)
    const hideEntries = ( entry.hide || [] ).map( h => ( { node: nodes[ h.node ], mode: h.mode, enforce: !!h.enforce, ...( h.each ? { each: h.each } : {} ), ...( Number.isInteger( h.fromChild ) ? { from: h.fromChild } : {} ), ...( h.match ? { match: h.match } : {} ) } ) );
    if ( hideEntries.some( h => !h.node ) ) { failedScreens.add( index ); warn( 'hide list names an unknown node' ); return null; }
    // orbitHide rows: a node id, or { node, fromChild } (the children the sim appends to that node at run time, from that index on)
    const orbitHide = ( entry.orbitHide || [] ).map( o => ( typeof o === 'string' ? { node: nodes[ o ], mode: 'opacity' } : { node: nodes[ o.node ], mode: 'opacity', from: o.fromChild } ) );
    if ( orbitHide.some( h => !h.node ) ) { failedScreens.add( index ); warn( 'orbitHide names an unknown node' ); return null; }
    const yields = ( entry.pickYield || [] ).map( y => ( { nodeId: y.node, node: nodes[ y.node ], yieldTo: ( y.yieldTo || [] ).map( id => nodes[ id ] ), perChild: !!y.perChild } ) );
    if ( yields.some( y => !y.node || y.yieldTo.some( n => !n ) ) ) { failedScreens.add( index ); warn( 'pickYield names an unknown node' ); return null; }
    // pools: the list may be empty or not there yet (pending) when the screen opens; only a lost list (the build changed) drops the screen
    const poolDefs = new Map();
    for ( const p of entry.pools || [] ) {
      // parent: one node id or a list (instances spread over several layers); with matchMap the view's map finds the node, no parent needed
      const parentIds = p.parent === undefined ? [] : Array.isArray( p.parent ) ? p.parent : [ p.parent ];
      const parents = parentIds.map( id => nodes[ id ] );
      if ( parents.some( n => !n ) || ( !parents.length && !p.matchMap ) ) { failedScreens.add( index ); warn( `pool ${p.id}: parent node ${JSON.stringify( p.parent )} is not a truth node` ); return null; }
      let matcher;
      try { matcher = makePoolMatcher( model, p, parents, { view, nodes } ); } catch ( e ) { failedScreens.add( index ); warn( e.message ); return null; }
      if ( matcher.state() === 'lost' && !p.optional ) { failedScreens.add( index ); warn( `pool ${p.id}: model list ${p.list} no longer resolves` ); return null; }
      poolDefs.set( p.id, { ...p, matcher, parentIds } );
    }
    const shapeAreas = []; // kit.pickArea( nodeId, fn ) calls of the scene
    const pools = new Map();
    const registry = new Map();
    // flags.flat: the scene asked for 2D (kit.requestFlat); modeListeners: kit.onMode( fn ) subscribers, dropped with the screen
    const flags = { flat: false, shown: null };
    const modeListeners = new Set();
    const kit = {
      screenIndex: index, tokens, materials: world.materials, quality: world.quality, root: world.root, view: world.view,
      instances: world.instances, setInstance: world.setInstance, lineBatch: world.lineBatch, entry,
      renderer: world.renderer, scene: world.scene, lights: world.lights,
      /** The mode in force on this screen: fixed, orbit, or flat (the user's 2D, the screen's `flatWhen`, or kit.requestFlat). */
      get mode() { return flags.shown || mode; },
      /**
       * Subscribes to the mode in force: fn( mode, previous ) on every change (fixed / orbit / flat, flat also when `flatWhen` or
       * requestFlat forces 2D). Returns the unsubscribe; all subscriptions end with the screen. Replaces polling __bsshsKit.mode per frame.
       * @param {( mode: string, previous: string|null ) => void} fn
       */
      onMode: fn => { if ( typeof fn !== 'function' ) { throw new Error( 'kit.onMode( fn ): fn is required' ); } modeListeners.add( fn ); return () => modeListeners.delete( fn ); },
      /** The scene asks for 2D on this screen (true) or lets the user's mode back (false): like truth `flatWhen`, from scene code. @param {boolean} on */
      requestFlat: on => { flags.flat = !!on; },
      /**
       * True while the kit keeps this 2D node hidden (its hide or orbitHide rows): the scene draws it, the viewer does not see the 2D one.
       * `{ inherited: true }`: also when an ANCESTOR is hidden (a descendant of a node a `children` row zeroed).
       * @param {any} n @param {{ inherited?: boolean }} [o]
       */
      isHidden: ( n, o ) => !!api.isHidden && api.isHidden( n, o ),
      /** The opacity the SIM gave this node (the saved one while the kit holds it at 0; else what it has now). @param {any} n */
      hiddenOpacity: n => ( api.hiddenOpacity ? api.hiddenOpacity( n ) : n.opacity ),
      /**
       * The scene shows this 2D node and everything below it itself (on: PhET's art drawn over a panel) or hands it back to the hide rows
       * (off). While revealed no `hide` row hides it (orbitHide rows still do in 「돌려 보기」), kit.isHidden is false and V15 hitbox counts
       * its drawing as the object seen; what the kit had hidden there gets the sim's values back at once.
       * @param {any} n @param {boolean} on
       */
      reveal: ( n, on ) => { if ( api.reveal ) { api.reveal( n, on ); } },
      /**
       * The colour of a PhET picture (a node's first Image, or an image / canvas) as a three.js Color, or null: opaque pixels (alpha >= 200),
       * no outline ink (luma >= 40), optional `whiteCut`, `stat` median (default) | mean | darkHalf, drawn at `size` px (picture.mjs).
       */
      pictureColour,
      read: ( n, o ) => ( n in ( entry.viewPaths || {} ) && !( n in ( entry.readPaths || {} ) ) ? viewReader.read( n, o ) : reader.read( n, o ) ),
      node: id => nodes[ id ],
      /**
       * A view image asset at a viewPaths name, for a texture: the sprite image of a scenery Sprite (`imageProperty.value`), a SpriteImage
       * (`image`, `offset`) or a bare image / canvas element, as { image, width, height, offset: { x, y } }; a list gives its first entry;
       * null while the path is pending or holds no image. The element is the sim's own (read it, do not draw on it).
       * @param {string} name
       */
      image: name => {
        if ( !( name in ( entry.viewPaths || {} ) ) ) { throw new Error( `kit.image: ${name} is not a viewPaths name` ); }
        let v = viewReader.raw( name );
        if ( Array.isArray( v ) ) { v = v[ 0 ]; }
        if ( v && v.imageProperty && typeof v.imageProperty === 'object' && 'value' in v.imageProperty ) { v = v.imageProperty.value; }
        if ( !v || typeof v !== 'object' ) { return null; }
        const el = v.image && typeof v.image === 'object' ? v.image : v;
        const isEl = typeof HTMLImageElement !== 'undefined' && ( el instanceof HTMLImageElement || el instanceof HTMLCanvasElement || ( typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap ) );
        if ( !isEl ) { return null; }
        const o = v.image && v.offset && typeof v.offset.x === 'number' ? { x: v.offset.x, y: v.offset.y } : { x: 0, y: 0 };
        return { image: el, width: el.width, height: el.height, offset: o };
      },
      /** The 3D object takes the 2D node's matrix: node-local x right, y down, z toward the viewer. */
      follow: ( obj, nodeId ) => { if ( !nodes[ nodeId ] ) { throw new Error( `unknown node ${nodeId}` ); } return world.follow( obj, nodes[ nodeId ] ); },
      /** Like follow, floating `z` world units toward the viewer (the node's plane stays the reference for V13). */
      place: ( obj, nodeId, o = {} ) => { if ( !nodes[ nodeId ] ) { throw new Error( `unknown node ${nodeId}` ); } return world.follow( obj, nodes[ nodeId ], { z: o.z || 0 } ); },
      /** Names a scene object for V13: `anchor` is a local point on the node's z=0 plane. */
      register: ( id, object, opts = {} ) => {
        // `node`: one truth node id, or a list (an object drawn from several PhET nodes, e.g. a coil's back and front): a press on any of them grabs it
        // `points`: () => Vector3[] in the object's own coordinates, a SET of places (V13 row prop "points" compares it with the node's children, order-free)
        if ( pools.has( id ) ) { throw new Error( `kit.register: ${id} is a pool id` ); }
        // `pickArea: true` (or { touch: px }): in 「고정」 the hidden 2D node(s) take presses on the OUTLINE of this object as the fixed camera
        //   shows it (its silhouette, recomputed when the pose changes), not on PhET's whole picture rectangle; holes where the truth
        //   pickYield rows of those nodes name controls; PhET's touch margin (own touch area past its mouse area) dilates the touch outline
        const nodeIds = ( Array.isArray( opts.node ) ? opts.node : opts.node ? [ opts.node ] : [] ).filter( n => nodes[ n ] );
        if ( opts.pickArea && !nodeIds.length ) { throw new Error( `kit.register ${id}: pickArea needs a truth node (option node)` ); }
        registry.set( id, { object, anchor: opts.anchor || [ 0, 0, 0 ], draggable: !!opts.draggable, node: nodeIds.length ? nodes[ nodeIds[ 0 ] ] : null, nodes: nodeIds.map( n => nodes[ n ] ), nodeId: nodeIds[ 0 ] || null, nodeIds, value: opts.value || null, points: typeof opts.points === 'function' ? opts.points : null,
          pickArea: opts.pickArea ? ( typeof opts.pickArea === 'object' ? opts.pickArea : {} ) : null } );
        return object;
      },
      /**
       * The press areas of the hidden 2D node `nodeId` in 「고정」 from the scene's own outline: fn( node ) returns a kite Shape, a list of
       * node-local polygons ([[x, y]…]…), or { mouse, touch } of those (touch defaults to mouse); null leaves PhET's areas (with the truth
       * pickYield holes). Called every frame in 「고정」; returning the same Shape object again makes no new area. Holes from the node's
       * pickYield rows, PhET's areas back in 「돌려 보기」, 2D and on leaving the screen (the kit saves and restores them).
       * @param {string} nodeId @param {( node: any ) => any} fn
       */
      pickArea: ( nodeId, fn ) => {
        if ( !nodes[ nodeId ] ) { throw new Error( `kit.pickArea: unknown node ${nodeId}` ); }
        if ( typeof fn !== 'function' ) { throw new Error( 'kit.pickArea( nodeId, fn ): fn is required' ); }
        shapeAreas.push( { nodeId, fn } );
      },
      /**
       * One scene object per element of the truth pool `id` (a model list whose elements the sim creates while it runs). spec:
       *   create( rec, info, kit ) -> Object3D   for a new element (rec: detached copy of the element; info: { id, key, index })
       *   update?( object, rec, info, kit )     every frame;  dispose?( object, info )  when the element is gone or the screen closes
       *   draggable?, anchor? (object-local point, default origin), value?( rec, info ) -> number (V13 value rows, V14 trends)
       *   follow? (default true: the object takes the matrix of the element's own 2D node, like kit.follow; false: the scene places it)
       */
      pool: ( id, spec = {} ) => {
        if ( !poolDefs.has( id ) ) { throw new Error( `kit.pool: truth.json has no pool ${id} on screen ${index}` ); }
        if ( pools.has( id ) || registry.has( id ) ) { throw new Error( `kit.pool: ${id} is already used` ); }
        if ( typeof spec.create !== 'function' ) { throw new Error( `kit.pool ${id}: spec.create( rec, info ) is required` ); }
        const container = new Group();
        world.root.add( container );
        const p = { id, def: poolDefs.get( id ), matcher: poolDefs.get( id ).matcher, spec, container, live: new Map(), follow: spec.follow !== false };
        pools.set( id, p );
        return { id, get count() { return p.live.size; } };
      },
      add: obj => { world.root.add( obj ); return obj; },
      /** The world camera (perspective or orthographic, whichever 「고정」/「돌려 보기」 uses now): read it, do not move it. */
      get camera() { return world.camera; },
      /**
       * The 「돌려 보기」 turn centre in world px (eases in with the turn like truth.orbitView.targetX/targetY, which it replaces on this
       * screen); null gives truth's back. A scene may also write kit.view.targetX/targetY itself: the kit then leaves both alone.
       * @param {number|null} x @param {number} [y]
       */
      setOrbitTarget: ( x, y = 0 ) => { sceneTarget = x === null || x === undefined ? null : { x, y }; },
      /**
       * The kit's id render (read-only, one id pass per call; the camera as it is now, so call it in afterCamera for the frame's camera):
       * { cols, rows, cw, ch, left, top (client px), names, ids, at( x, y ) }. Default: the registered objects and pool instances
       * (`names[ ids[ k ] ]`, 0 = 'other' a solid nobody registered, -1 = nothing; the same owner rule and notion of solid as V15 pickMap).
       * opts: step (css px per cell, default 1), fine, region ({ left, top, right, bottom } client px), only (ids), classOf( mesh ) -> 0..255
       * (the scene's own classes: ids are classes, 0 = nothing, names null). null on a screen that is gone (and during create).
       * @param {{ step?: number, fine?: number, region?: any, only?: string[], classOf?: ( mesh: any ) => number }} [o]
       */
      idRender: o => idRenderFor( kit, o ),
      /** The registered id (or pool instance id) seen at client point (x, y) now, 'other' for an unregistered solid, null for nothing (one 1-cell id pass). */
      idAt: ( x, y ) => {
        if ( !Number.isFinite( x ) || !Number.isFinite( y ) ) { throw new Error( 'kit.idAt( x, y ): client px numbers' ); }
        const m = idRenderFor( kit, { step: 1, region: { left: x, top: y, right: x + 1e-3, bottom: y + 1e-3 } } );
        return m ? m.at( x, y ) : null;
      }
    };
    let inst;
    try { inst = sceneModule.create( kit ); }
    catch ( e ) { failedScreens.add( index ); warn( `scene.create failed: ${e.message}` ); clearRoot(); return null; }
    world.precompile(); // shader programs of what the scene just made, before the first visible frame
    // pickArea: the registrations / pool instances / kit.pickArea nodes whose press areas follow the 3D outline, merged into the one pick
    // writer (makePickYield) with their holes: a plain pickYield row on such a node gives its controls to the outline instead
    const rows = entry.pickYield || [];
    const holesOf = ids => rows.filter( y => ids.includes( y.node ) ).flatMap( y => y.yieldTo.map( id => nodes[ id ] ) );
    const areaEntries = [], taken = new Set();
    for ( const [ id, r ] of registry ) {
      if ( !r.pickArea ) { continue; }
      for ( const nid of r.nodeIds ) { taken.add( nid ); areaEntries.push( { node: nodes[ nid ], yieldTo: holesOf( [ nid ] ), area: outlineArea( () => id, r.pickArea ) } ); }
    }
    for ( const { nodeId, fn } of shapeAreas ) { taken.add( nodeId ); areaEntries.push( { node: nodes[ nodeId ], yieldTo: holesOf( [ nodeId ] ), area: shapeArea( fn ) } ); }
    for ( const p of pools.values() ) {
      if ( !p.spec.pickArea ) { continue; }
      const live = () => [ ...p.live.values() ].filter( i => i.node && i.drag );
      areaEntries.push( { targets: () => live().map( i => i.node ), yieldTo: holesOf( p.def.parentIds ),
        area: outlineArea( n => { const i = live().find( x => x.node === n ); return i ? i.info.id : null; }, typeof p.spec.pickArea === 'object' ? p.spec.pickArea : {} ) } );
    }
    const plainYields = yields.filter( y => y.perChild || !taken.has( y.nodeId ) );
    return { index, entry, kit, screen, inst: inst || {}, hider: makeHider( hideEntries ), orbitHider: makeHider( orbitHide ), pickYield: makePickYield( [ ...areaEntries, ...plainYields ] ), nodes, reader, registry, pools, flags, modeListeners, live: null };
  }

  /** The client box of truth node `id` of a screen state (null when it is not there or has no finite bounds): the toggle's `anchor`. */
  function anchorBox( s, id, r ) {
    // { nav }: a navigation-bar part of joist (any generation seen: screenButtonsContainer, titleText, phetButton, homeButton)
    const nb = sim.navigationBar;
    const nav = id && typeof id === 'object' && id.nav ? id.nav : null;
    const part = nav && nb ? nb[ NAV_PARTS[ nav ] ] : null;
    // round 12: older joist has only homeButton; the anchor then fell back to the corner silently. Missing on a sim with one screen is
    // expected for the screen icons and the home button (no such part there); otherwise the author is told once
    if ( nav && nb && part == null && !( ( nav === 'screens' || nav === 'home' ) && simScreens( sim ).length < 2 ) ) {
      noteOnce( `toggle anchor nav "${nav}": this joist's navigation bar has no ${NAV_PARTS[ nav ]} (the corner place is used)` );
    }
    const n = nav ? nb && nb.visible !== false && part : s.nodes[ id ];
    if ( !n || n.visible === false ) { return null; }
    const b = n.localToGlobalBounds( n.localBounds );
    return Number.isFinite( b.minX ) && b.maxX > b.minX ? { left: r.left + b.minX, top: r.top + b.minY, right: r.left + b.maxX, bottom: r.top + b.maxY } : null;
  }

  /** The navigation-bar part a toggle `anchor { nav }` names, by joist field. */
  const NAV_PARTS = Object.freeze( { screens: 'screenButtonsContainer', brand: 'titleText', phet: 'phetButton', home: 'homeButton' } );

  /** May 「돌려 보기」 run on the screen shown now? (Home or a screen without a scene: yes when any screen offers it, so the remembered choice survives.) */
  const orbitAllowed = () => ( screenState ? screenOrbit( truth, screenState.entry ) !== 'none' : hasOrbit );

  function switchScreen( index ) {
    teardownScreen();
    sceneTarget = null;
    api.screenIndex = index;
    if ( index === null ) { return; }
    screenState = enterScreen( index );
    // a screen with its own orbitView starts 「돌려 보기」 at its own view when it is entered while turning (the others keep the turn as before)
    if ( mode === 'orbit' && screenState && screenState.entry.orbitView ) { Object.assign( target, orbitStart() ); }
    if ( mode === 'orbit' && screenState && !orbitAllowed() ) { orbitSuspended = true; setMode( 'fixed', { persist: false } ); }
    else if ( orbitSuspended && screenState && orbitAllowed() ) { orbitSuspended = false; setMode( 'orbit', { persist: false } ); }
  }

  function setMode( next, { persist = true } = {} ) {
    if ( next === 'orbit' && !orbitAllowed() ) { next = 'fixed'; }
    if ( persist ) { orbitSuspended = false; } // the user chose: no automatic return to 「돌려 보기」
    mode = next; api.mode = next;
    if ( persist ) { try { localStorage.setItem( storeKey, next ); } catch { /* blocked storage: the choice just is not remembered */ } }
    Object.assign( target, next === 'orbit' ? orbitStart() : FIXED );
    if ( next !== 'orbit' && screenState ) { screenState.orbitHider.restore(); }
    if ( next !== 'fixed' && screenState ) { screenState.pickYield.restore(); }
    if ( ui ) { ui.sync(); }
  }
  const resetView = () => setMode( 'fixed' );

  function paintFrame( now ) {
    const dt = lastTime === null ? 16 : now - lastTime;
    lastTime = now;
    const idx = activeScreenIndex( sim );
    if ( idx !== api.screenIndex ) { switchScreen( idx ); }
    // flatWhen (truth screens[].flatWhen { read | viewPath, equals }, read every frame) or the scene's kit.requestFlat: the screen is shown
    // in 2D whatever the user chose (a circuit's schematic view has no 3D), the toggle steps aside, and the user's mode comes back when it
    // no longer holds. Replaces the scenes' setMode( 'flat' ) / setMode( back ) workaround, which lost the user's choice.
    const forcedFlat = !!screenState && ( screenState.flags.flat || ( !!screenState.entry.flatWhen && whenHolds( screenState.entry.flatWhen, n => screenState.kit.read( n ) ) ) );
    api.flatWhen = forcedFlat;
    const active = !!screenState && mode !== 'flat' && !forcedFlat;
    api.active = active;
    const shown = !screenState ? mode : active ? mode : 'flat';
    api.shown = shown;
    // the scene's `deactivate` hook: called once when its screen leaves 「고정」 (for 「돌려 보기」 or 2D) and once when it leaves
    // 「돌려 보기」 for 2D (a PhET popup does not count): view state the scene wrote for the live view goes back without a watcher of its
    // own (the kit calls update() only while active); kit.onMode subscribers hear every change of the mode in force
    if ( screenState ) {
      const prev = screenState.live;
      if ( prev !== shown ) {
        screenState.flags.shown = shown;
        if ( prev !== null && ( prev === 'fixed' || shown === 'flat' ) && screenState.inst.deactivate ) {
          try { screenState.inst.deactivate( screenState.kit ); } catch ( e ) { console.warn( `[bsshs-kit] ${simId}: scene deactivate failed: ${e.message}` ); }
        }
        screenState.live = shown;
        for ( const fn of [ ...screenState.modeListeners ] ) { try { fn( shown, prev ); } catch ( e ) { console.warn( `[bsshs-kit] ${simId}: onMode listener failed: ${e.message}` ); } }
      }
    }
    const host = sim.display.domElement;
    if ( ui ) {
      // a PhET popup (menu, About, a dialog) is drawn over the sim: the kit's buttons step aside so that they never take its press
      const popup = phetPopupOpen( sim );
      api.popup = popup;
      ui.show( !!screenState && !popup && !forcedFlat );
      ui.setScreen( screenState ? screenState.entry : null );
      // 「개념도」 labels name what the 3D draws: none in 2D; a row with `when` only while its model / view value holds (read each frame)
      ui.setConcepts( screenState && mode !== 'flat' ? conceptsFor( truth, screenState.index, n => screenState.kit.read( n ) ) : [] );
      // a screen toggle with `anchor: { node }` follows that node's box (client px) as the layout has it now
      if ( screenState && !popup ) { const r = host.getBoundingClientRect(); ui.place( r, navBarRect( sim, r ), id => anchorBox( screenState, id, r ) ); }
    }
    if ( !active ) {
      if ( world.canvas.style.display !== 'none' ) { world.canvas.style.display = 'none'; }
      if ( host.hasAttribute( TRANSPARENT_ATTR ) ) { host.removeAttribute( TRANSPARENT_ATTR ); }
      if ( screenState ) { screenState.hider.restore(); screenState.orbitHider.restore(); screenState.pickYield.restore(); }
      return;
    }
    const s = screenState;
    if ( !host.hasAttribute( TRANSPARENT_ATTR ) ) { host.setAttribute( TRANSPARENT_ATTR, '' ); }
    const rect = host.getBoundingClientRect();
    Object.assign( world.canvas.style, { display: 'block', position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, zIndex: '0', touchAction: 'none' } );
    world.setViewport( rect );
    // the 3D scene paints the screen colour itself (the display is transparent), read from the screen the sim shows
    const bg = s.screen.backgroundColorProperty ? s.screen.backgroundColorProperty.value : null;
    world.setClear( bg ? parseCssColor( bg, new Color( tokens.canvas ) ) : new Color( tokens.canvas ) );
    s.hider.apply();
    if ( mode === 'orbit' ) { s.orbitHider.apply(); }
    try {
      for ( const p of s.pools.values() ) { syncPool( p, s.kit, s.hider ); }
      s.inst.update && s.inst.update( s.kit );
    }
    catch ( e ) { failedScreens.add( s.index ); warn( `scene.update failed: ${e.message}` ); teardownScreen(); return; }
    // camera easing
    for ( const k of [ 'yaw', 'pitch', 'zoom' ] ) { cur[ k ] += ( target[ k ] - cur[ k ] ) * ( Math.abs( target[ k ] - cur[ k ] ) < 1e-4 ? 1 : 0.18 ); }
    world.view.yaw = cur.yaw; world.view.pitch = cur.pitch; world.view.zoom = cur.zoom;
    const ease = Math.min( 1, Math.hypot( cur.yaw, cur.pitch ) / 0.2 ) * Math.min( 1, Math.max( 0, ( cur.zoom - 0.5 ) / 0.4 ) ); // eases in with the turn (「고정」 stays exactly on the 2D layout) and out when zoomed close (the camera must not move into the scene)
    // a scene that wrote kit.view.targetX/targetY itself in update() owns the turn centre from then on (until the screen changes)
    if ( !sceneTarget && ( world.view.targetX !== lastTarget.x || world.view.targetY !== lastTarget.y ) ) { sceneTarget = { x: world.view.targetX, y: world.view.targetY, direct: true }; }
    if ( sceneTarget && sceneTarget.direct ) { sceneTarget.x = world.view.targetX; sceneTarget.y = world.view.targetY; }
    else {
      const ov = orbitViewFor( truth, isPortrait( rect ), s.entry );
      const tv = sceneTarget || { x: ov.targetX, y: ov.targetY };
      world.view.targetX = world.view.orbiting ? ( tv.x || 0 ) * ease : 0;
      world.view.targetY = world.view.orbiting ? ( tv.y || 0 ) * ease : 0;
      // `orbitView.zoomPivot` (round 10): zoomed in below the start zoom z0, the look-at point moves from the turn centre toward the pivot
      // by 1 - zoom / z0, which keeps the pivot where it was on screen (a dolly toward it), so a framing held tight around the apparatus
      // (bsshs-compton portrait) can still pinch in without pushing it off screen. Eased in with the turn like the turn centre
      const pv = ov.zoomPivot;
      if ( pv && world.view.orbiting ) {
        const z0 = orbitStart().zoom, f = Math.min( 1, cur.zoom / z0 );
        world.view.targetX = pv.x * ease + ( world.view.targetX - pv.x * ease ) * f;
        world.view.targetY = pv.y * ease + ( world.view.targetY - pv.y * ease ) * f;
      }
    }
    lastTarget.x = world.view.targetX; lastTarget.y = world.view.targetY;
    world.view.orbiting = mode === 'orbit' || Math.abs( cur.yaw ) > 1e-3 || Math.abs( cur.pitch ) > 1e-3 || Math.abs( cur.zoom - 1 ) > 1e-3;
    world.view.projection = truth.projection === 'ortho' ? 'ortho' : 'perspective';
    world.placeCamera();
    world.updateFollowers();
    // the scene's `afterCamera( kit, dt )` hook: runs every frame after the camera of THIS frame is placed and the followers moved, right
    // before the render (update() runs before both): screen-space work (callouts, labels kept on screen, kit.idRender) sees the camera the
    // frame is drawn with, not the previous frame's (bsshs-compton wrapped kit.scene.onBeforeRender for this). dt: seconds since the last frame
    if ( s.inst.afterCamera ) {
      try { s.inst.afterCamera( s.kit, dt / 1000 ); }
      catch ( e ) { failedScreens.add( s.index ); warn( `scene.afterCamera failed: ${e.message}` ); teardownScreen(); return; }
    }
    world.render();
    // press areas after the frame is drawn: pool instances made this frame are in, and a pickArea outline sees the pose just shown
    if ( mode === 'fixed' ) { outlinePose(); s.pickYield.apply(); }
    world.noteFrame( dt );
    api.frames++;
  }

  const loop = now => {
    try { if ( api.fallback === null ) { paintFrame( now ); } }
    catch ( e ) { failEverything( `frame failed: ${e.message}` ); }
    if ( api.fallback === null ) { requestAnimationFrame( loop ); }
  };

  function init() {
    sim = getSim();
    try { world = createWorld( { tokens, minPixelRatio: truth.quality && truth.quality.minPixelRatio !== undefined ? truth.quality.minPixelRatio : null } ); api.webgl = true; }
    catch ( e ) { api.fallback = `WebGL unavailable (${e.message})`; warn( api.fallback ); api.ready = true; return; }
    const host = sim.display.domElement;
    host.parentNode.insertBefore( world.canvas, host );
    Object.assign( world.canvas.style, { display: 'none', position: 'fixed', zIndex: '0' } );
    world.canvas.addEventListener( 'webglcontextlost', e => { e.preventDefault(); failEverything( 'WebGL context lost' ); } );
    mode = readMode(); api.mode = mode;
    if ( mode === 'orbit' ) { Object.assign( target, orbitStart() ); Object.assign( cur, orbitStart() ); }
    ui = createUi( { truth, tokens, getMode: () => mode, setMode, resetView, note: noteOnce } );
    ui.show( false ); ui.sync();
    input = createInput( {
      world, display: sim.display, getMode: () => mode, interactive: () => !!screenState && screenOrbit( truth, screenState.entry ) === 'interactive', target,
      zoomLimits: () => { const v = orbitViewFor( truth, portraitNow(), screenState && screenState.entry ); return { min: v.zoomMin, max: v.zoomMax }; },
      pitchLimits: () => { const v = orbitViewFor( truth, portraitNow(), screenState && screenState.entry ); return { min: v.pitchMin, max: v.pitchMax }; },
      draggables: () => ( screenState ? entriesOf( screenState ).filter( ( [ , r ] ) => r.draggable ).map( ( [ id, r ] ) => ( {
        id, node: r.node, nodes: r.nodes, object: r.object, anchor: r.object.localToWorld( new Vector3( ...r.anchor ) ) } ) ) : [] )
    } );
    input.onEscape = resetView;
    input.closeOutside = e => ui.closeOutside( e ); // round 15: an outside press in 「돌려 보기」 closes the open 「보기」 choices (and only that)
    // ---- test and check hooks (read-only views of the kit; forceSlow only burns frame time) ----
    const el0Hidden = () => !ui || ui.el.hidden;
    Object.assign( api, {
      setMode, world, target, cur,
      /**
       * Round 19, for the 수업 서랍 (drawer/runtime.js keeps its open button off these): the client boxes the kit's own boxes take in every
       * state of the screen and size shown now (each mode, 「설명」 folded and unfolded, 「보기」 closed and open). [] while no toggle shows.
       */
      boxesEveryState: () => ( ui && screenState && !el0Hidden() ? ui.everyState() : [] ),
      /** Checks: paint one kit frame NOW (same work as the animation frame), so a report taken right after matches the model as it is. */
      frameNow: () => { if ( api.fallback === null && world ) { paintFrame( performance.now() ); } },
      forceSlow: ms => { world.quality.forcedCostMs = ms; },
      /** V16: back to the start quality level (a machine under load may already have lowered it before the check began). */
      resetQuality: () => world.resetQuality(),
      /** V13: where each registered scene object appears, in client pixels. */
      report() {
        if ( !screenState ) { return null; }
        const out = {};
        world.root.updateMatrixWorld( true );
        const seen = r => { for ( let o = r.object; o; o = o.parent ) { if ( !o.visible ) { return false; } } return true; };
        const at = ( r, local ) => world.project( r.object.localToWorld( local ) );
        for ( const [ id, r ] of screenState.registry ) {
          r.object.updateMatrixWorld( true );
          const p = at( r, new Vector3( ...r.anchor ) );
          out[ id ] = { x: p.x, y: p.y, visible: seen( r ), value: r.value ? r.value() : null };
          if ( r.points ) { out[ id ].points = r.points().map( q => at( r, new Vector3( q.x, q.y, q.z || 0 ) ) ); }
        }
        // a pool reports every instance (its list index pairs it with the model element; the checks find that element's 2D node themselves)
        const inst = entriesOf( screenState ).filter( ( [ , r ] ) => r.pool );
        for ( const p of screenState.pools.values() ) {
          const mine = inst.filter( ( [ , r ] ) => r.pool === p.id ).map( ( [ id, r ] ) => { const q = at( r, new Vector3( ...r.anchor ) ); return { id, index: r.index, x: q.x, y: q.y, visible: seen( r ), value: r.value ? r.value() : null }; } );
          out[ p.id ] = { pool: true, x: null, y: null, visible: true, value: null, instances: mine, points: mine.filter( m => m.visible ).map( m => ( { x: m.x, y: m.y } ) ) };
        }
        return out;
      },
      /** V13: every object below the scene root with its world matrix and the registered object it belongs to (or null). */
      snapshot() {
        if ( !screenState ) { return null; }
        const owner = new Map();
        for ( const [ id, r ] of screenState.registry ) { r.object.traverse( o => { if ( !owner.has( o ) ) { owner.set( o, id ); } } ); }
        for ( const p of screenState.pools.values() ) { p.container.traverse( o => { if ( !owner.has( o ) ) { owner.set( o, p.id ); } } ); } // instances come and go with the model list: the pool owns them
        const rows = [];
        const walk = ( o, p ) => { world.root.updateMatrixWorld( true ); rows.push( { path: p, matrix: o.matrixWorld.toArray(), owner: owner.get( o ) || null, visible: o.visible } ); o.children.forEach( ( c, i ) => walk( c, `${p}/${i}` ) ); };
        world.root.children.forEach( ( c, i ) => walk( c, `${i}` ) );
        return rows;
      },
      /**
       * V15 hitbox: which registered object is SEEN at each cell of a grid over the canvas (`names[ids[k]]`, name 0 =
       * a solid thing that is not registered, -1 = nothing). Same notion of "solid" as the orbit press (pickableMeshes).
       * @param {number} step - css px per cell
       * @param {string[]} [only] - draw just the meshes of these registered objects (their silhouette, nothing in front of them)
       * @param {{ left: number, top: number, right: number, bottom: number }} [region] - client px: only the cells of that window (V15 no-cover objects)
       */
      pickMap( step, only, region ) {
        if ( !screenState ) { return null; }
        return idMapFor( step, only, 1, region || null );
      },
      /** V15 hitbox: what a press at this client point does in 「돌려 보기」 (`control`, `object` + id, `orbit`). */
      decide: ( x, y, pointerType = 'mouse' ) => { const d = input.decide( { clientX: x, clientY: y, pointerType } ); return { kind: d.kind, id: d.id || null }; },
      /** V15 hitbox: the grabbable scene objects of this screen with the truth node id of their hidden 2D node. */
      // a pool instance has no truth node: it comes with { pool, index } and the check finds the element's 2D node itself
      draggables: () => ( screenState ? entriesOf( screenState ).filter( ( [ , r ] ) => r.draggable && ( r.nodeId || ( r.pool && r.node ) ) ).map( ( [ id, r ] ) => ( r.pool ? { id, pool: r.pool, index: r.index } : { id, nodeId: r.nodeId, nodeIds: r.nodeIds } ) ) : [] ),
      /** V15 hitbox: true while the kit keeps this 2D node hidden (opacity 0 or visible=false): it is not something the viewer sees, so it covers nothing. */
      isHidden: ( n, o ) => !!screenState && hiddenIn( [ screenState.hider, screenState.orbitHider ], n, o || {} ),
      /** The opacity the sim gave `n` (kit.hiddenOpacity): the fixed hider's record first, then the orbit hider's. */
      hiddenOpacity: n => ( !screenState ? n.opacity : screenState.hider.hides( n ) ? screenState.hider.opacityOf( n ) : screenState.orbitHider.opacityOf( n ) ),
      /** kit.reveal: lifts the screen's `hide` rows for `n` and its subtree (not orbitHide). */
      reveal: ( n, on ) => { if ( screenState ) { screenState.hider.reveal( n, !!on ); } },
      /** kit.pictureColour (the same function), for checks and tests. */
      pictureColour,
      /** V15 hitbox: true while the scene reveals `n` (or an ancestor) with kit.reveal. */
      revealed: n => !!screenState && screenState.hider.revealed( n ),
      hidden() { return screenState ? screenState.hider.count : 0; },
      /** The visible flag a node had before the kit hid it (V12 counts hidden nodes as present). */
      originalVisible: n => ( screenState ? originalVisibleIn( [ screenState.hider, screenState.orbitHider ], n ) : n.visible ),
      readerNames() { return screenState ? screenState.reader.names : []; }
    } );
    api.ready = true;
    requestAnimationFrame( loop );
  }

  let tries = 0;
  const t = setInterval( () => {
    if ( ++tries > 600 ) { clearInterval( t ); warn( 'sim did not become ready' ); return; }
    let ok = false;
    try { ok = simReady( getSim() ); } catch { ok = false; }
    if ( !ok ) { return; }
    clearInterval( t );
    try { init(); }
    catch ( e ) { warn( `start failed: ${e.message}` ); api.fallback = String( e.message ); api.ready = true; }
  }, 100 );
}
