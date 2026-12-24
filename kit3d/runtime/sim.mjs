// Read-only access to the running PhET sim (joist of any generation): screens, the 2D scene graph nodes named in
// truth.json, model values, and the hide list. NOTHING in this file writes to the model: model values come out as
// plain numbers/booleans/strings, and the only writes are view state (node opacity/visible, one attribute on the
// display element), which restore() undoes.

export const getSim = () => ( typeof window !== 'undefined' && window.phet && window.phet.joist ? window.phet.joist.sim : null );

/** The sim screens without the home screen (new joist lists the home screen inside `screens`, old joist does not). */
export function simScreens( sim ) {
  return sim.simScreens || ( sim.screens || [] ).filter( s => s !== sim.homeScreen );
}

/**
 * Index (into simScreens) of the screen being shown, or null on the home screen. Works with
 * `selectedScreenProperty` (new), `screenProperty`/`showHomeScreenProperty`/`screenIndexProperty` (old).
 * @param {any} sim
 * @returns {number|null}
 */
export function activeScreenIndex( sim ) {
  const list = simScreens( sim );
  if ( sim.showHomeScreenProperty && sim.showHomeScreenProperty.value ) { return null; }
  const sel = sim.selectedScreenProperty || sim.screenProperty;
  if ( sel && sel.value ) {
    if ( sel.value === sim.homeScreen ) { return null; }
    const i = list.indexOf( sel.value );
    return i < 0 ? null : i;
  }
  if ( sim.screenIndexProperty && list[ sim.screenIndexProperty.value ] ) { return sim.screenIndexProperty.value; }
  return list.length ? 0 : null;
}

/** True when the sim is built, past its splash, and has a display. @param {any} sim */
export function simReady( sim ) {
  if ( !sim || !sim.display || !sim.display.rootNode || !sim.display.domElement ) { return false; }
  if ( document.querySelector( '[id*="splash"]' ) ) { return false; }
  const cc = sim.isConstructionCompleteProperty || sim._isConstructionCompleteProperty;
  return !( cc && cc.value === false );
}

// old scenery's Text (2016-2018: `_text` and `_font`, no `_string`) is text too
const kindOf = n => ( n._image ? 'image' : n._shape || n._rectWidth !== undefined ? 'shape' : 'stringProperty' in n || '_string' in n || ( typeof n._text === 'string' && '_font' in n ) ? 'text' : 'node' );
/** Old scenery Text was recorded as kind "node" before kindOf knew it: such a recorded sig still matches. */
const oldText = n => typeof n._text === 'string' && '_font' in n && !( 'stringProperty' in n || '_string' in n );
/**
 * scenery's Circle (`_radius`) and Line (`_x1`) build their `_shape` only when something asks for it (the `shape` getter,
 * getShape()) and keep it: kindOf says "node" before and "shape" after, so either recorded kind matches such a node
 * (2026-11-12: a read of `shape` elsewhere on the page left three exam scenes in 2D after going home and back).
 */
const lazyShape = n => !n._image && n._rectWidth === undefined && ( '_radius' in n || '_x1' in n );
const kindMatches = ( n, kind ) => kindOf( n ) === kind || ( kind === 'node' && oldText( n ) ) || ( lazyShape( n ) && ( kind === 'node' || kind === 'shape' ) );

/**
 * The node at `entry.path` (child indices below the screen view), or null when the path does not resolve or the
 * node no longer looks like the one found at development time (`entry.sig`: kind and child count).
 * @param {any} view
 * @param {{ path: number[], sig?: { kind?: string, children?: number } }} entry
 */
export function resolveNode( view, entry ) {
  let n = view;
  for ( const i of entry.path ) {
    n = n && n.children && n.children[ i ];
    if ( !n ) { return null; }
  }
  if ( entry.sig ) {
    if ( entry.sig.kind && !kindMatches( n, entry.sig.kind ) ) { return null; }
    if ( entry.sig.children !== undefined && n.children.length !== entry.sig.children ) { return null; }
  }
  return n;
}

const SAFE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;
/** Dotted field names only (no indices, no calls): pool `match` fields. */
const PLAIN_NAMES = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;
/** Path segments of a plain property path (`a.b[0].c` -> [ 'a', 'b', '0', 'c' ]). @param {string} p */
const segmentsOf = p => p.replace( /\[(\d+)\]/g, '.$1' ).split( '.' );

/**
 * Walks `segs` below `model`, read-only. LOST: a property name that is not there; PENDING: a null on the way or an index past
 * the end of a list (the model has not got there yet).
 * @param {any} model @param {string[]} segs
 * @returns {{ state: 'ok'|'pending'|'lost', value?: any }}
 */
function resolveSegments( model, segs ) {
  let v = model;
  for ( const s of segs ) {
    if ( v === null ) { return { state: 'pending' }; }
    if ( v === undefined ) { return { state: 'lost' }; }
    if ( Array.isArray( v ) && /^\d+$/.test( s ) && Number( s ) >= v.length ) { return { state: 'pending' }; }
    v = v[ s ];
    if ( v === undefined ) { return { state: 'lost' }; }
  }
  return { state: 'ok', value: v };
}

/** Longest list `read` copies (a lattice of a few 10 000 cells fits; anything larger is not a value a scene should copy every frame). */
export const MAX_READ_LIST = 200000;
const MAX_RECORD_KEYS = 40;
const isPropertyLike = v => !!v && typeof v === 'object' && typeof v.link === 'function' && 'value' in v;

/**
 * Plain, detached copy of a model value: number/boolean/string, `{x, y[, z]}` vector, or (arrays, typed arrays) a list of those.
 * The copy never holds the live object: writing to it cannot reach the model. Inside a list (`record`) an element may also be a
 * model object such as one particle: its own data fields come out as a plain object, a Property field as the value it holds, a
 * function or accessor is left out. A bare object read outside a list stays null.
 * @param {any} v @param {number} [depth] @param {boolean} [record]
 */
function copyOf( v, depth = 0, record = false ) {
  if ( typeof v === 'number' ) { return Number.isFinite( v ) ? v : null; }
  if ( typeof v === 'boolean' || typeof v === 'string' ) { return v; }
  if ( !v || typeof v !== 'object' ) { return null; }
  // a vector is a value, not a nested record: it is copied at any depth (a particle's position inside a list of records)
  if ( typeof v.x === 'number' && typeof v.y === 'number' && Object.keys( v ).length <= 4 ) { return typeof v.z === 'number' ? { x: v.x, y: v.y, z: v.z } : { x: v.x, y: v.y }; }
  if ( depth > 3 ) { return null; }
  if ( ArrayBuffer.isView( v ) && !( v instanceof DataView ) ) { return v.length <= MAX_READ_LIST ? v.slice() : null; }
  if ( Array.isArray( v ) ) { return v.length <= MAX_READ_LIST ? v.map( e => copyOf( e, depth + 1, true ) ) : null; }
  if ( !record ) { return null; }
  if ( isPropertyLike( v ) ) { return copyOf( v.value, depth + 1, true ); }
  const rec = {};
  for ( const k of Object.keys( v ).slice( 0, MAX_RECORD_KEYS ) ) {
    const d = Object.getOwnPropertyDescriptor( v, k );
    if ( !d || !( 'value' in d ) || typeof d.value === 'function' ) { continue; }
    const c = copyOf( d.value, depth + 1, true );
    if ( c !== null ) { rec[ k ] = c; }
  }
  return rec;
}

/**
 * Read-only model reader. `readPaths` maps a name to a dotted path below the screen model (`magnet.positionProperty.value.x`).
 * Paths contain property names and indices only (no calls). A value is returned as a number, boolean or string,
 * `{x, y}` copy for vectors, a detached copy of a list (`prisms`, `particles`, typed arrays: numbers, vectors, records), or null:
 * scenes never hold a live model object.
 * A path can be unresolved for two reasons. LOST: a property name that is not there (the build changed: the screen falls back to 2D).
 * PENDING: a null on the way (`selected.value` is null) or an index past the end of a list that is empty or still filling
 * (`prisms[0]` before the user adds one): the model just has not got there, `read` gives null until it has. `opts.optional` names
 * paths that may also be lost without dropping the screen (read gives null).
 * @param {any} model
 * @param {Record<string, string>} readPaths
 * @param {{ optional?: string[] }} [opts]
 */
export function makeReader( model, readPaths, opts = {} ) {
  const parts = {};
  for ( const [ name, p ] of Object.entries( readPaths || {} ) ) {
    if ( !SAFE_PATH.test( p ) ) { throw new Error( `readPaths.${name}: ${JSON.stringify( p )} is not a plain property path` ); }
    parts[ name ] = segmentsOf( p );
  }
  const optional = new Set( opts.optional || [] );
  const resolve = segs => resolveSegments( model, segs );
  return {
    names: Object.keys( parts ),
    /** @param {string} name */
    read: ( name, o ) => {
      if ( !parts[ name ] ) { throw new Error( `unknown model read ${name}` ); }
      const r = resolve( parts[ name ] );
      if ( r.state !== 'ok' ) { return null; }
      // { fields: [ 'positionProperty', 'velocity' ] }: a list of records copies only these fields of each element (2 x 1000 particles per
      // frame need their positions, not 40 fields each); a Property field comes out as its value, like a full record
      if ( o && Array.isArray( o.fields ) ) {
        const list = arrayOf( r.value );
        if ( list ) {
          if ( list.length > MAX_READ_LIST ) { return null; }
          return list.map( e => {
            if ( !e || typeof e !== 'object' ) { return copyOf( e, 1, true ); }
            const rec = {};
            for ( const k of o.fields ) { const c = copyOf( e[ k ], 2, true ); if ( c !== null ) { rec[ k ] = c; } }
            return rec;
          } );
        }
      }
      return copyOf( r.value );
    },
    /** The LIVE value at `name` (no copy; undefined when unresolved): for the kit's own accessors that hand out view assets (kit.image), never for scenes. @param {string} name */
    raw: name => { if ( !parts[ name ] ) { throw new Error( `unknown read ${name}` ); } const r = resolve( parts[ name ] ); return r.state === 'ok' ? r.value : undefined; },
    /** Names whose path is LOST (checked at start: the build changed, so the scene falls back to 2D). Pending and optional names are not. */
    unresolved: () => Object.keys( parts ).filter( n => !optional.has( n ) && resolve( parts[ n ] ).state === 'lost' ),
    /** Names that are PENDING right now (a null on the way, an empty or short list). */
    pending: () => Object.keys( parts ).filter( n => resolve( parts[ n ] ).state === 'pending' )
  };
}

/** Detached plain copy of one model list element (a particle, a charge): its data fields, Property fields as their values. @param {any} el */
export const recordOf = el => copyOf( [ el ] )[ 0 ];

/** The live array behind a model list value: a plain array, or the `_array` of an ObservableArray / PhetioGroup (a field, not a call). @param {any} v */
const arrayOf = v => ( Array.isArray( v ) ? v : v && typeof v === 'object' && Array.isArray( v._array ) ? v._array : null );

/** A Property-like value (has `value` and `link`) unwrapped to what it holds; anything else as it is. @param {any} v */
const unwrap = v => ( isPropertyLike( v ) ? v.value : v );
/** Field at a plain dotted path below `o` (numeric segments index lists), undefined when it does not resolve. @param {any} o @param {string} p */
const fieldAt = ( o, p ) => { let v = o; for ( const s of segmentsOf( p ) ) { v = v === null || v === undefined ? undefined : v[ s ]; } return v; };

/**
 * Model point -> display (global) point for a truth mapping `{ transform: { sx, sy, ox, oy } | mvtNode, frame? }`: `transform` maps a
 * model point into the local coordinates of `frame` (default: the screen view), `mvtNode` uses that node's own modelViewTransform
 * (field `modelViewTransform`, `_modelViewTransform` or `mvt`) into the local coordinates of `frame` (default: the mvtNode itself, where a
 * CanvasNode paints). Returns null when the transform cannot be found. Read-only.
 * @param {{ transform?: { sx: number, sy: number, ox?: number, oy?: number }, mvtNode?: string, frame?: string }} m
 * @param {Record<string, any>} nodes - truth node id -> node @param {any} view
 */
export function modelToGlobal( m, nodes, view ) {
  const V2 = view.translation.constructor;
  if ( m.transform ) {
    const f = m.frame ? nodes[ m.frame ] : view, t = m.transform;
    return f ? p => f.localToGlobalPoint( new V2( ( t.ox || 0 ) + t.sx * p.x, ( t.oy || 0 ) + t.sy * p.y ) ) : null;
  }
  const n = nodes[ m.mvtNode ];
  const mvt = n && ( n.modelViewTransform || n._modelViewTransform || n.mvt );
  const f = m.frame ? nodes[ m.frame ] : n;
  if ( !mvt || typeof mvt.modelToViewPosition !== 'function' || !f ) { return null; }
  return p => f.localToGlobalPoint( mvt.modelToViewPosition( new V2( p.x, p.y ) ) );
}

/**
 * One pool of truth.json (`screens[].pools[]`): the objects the model creates while the sim runs (charges dragged out of a bin,
 * circuit parts, balls). The instances are the elements of the model list `spec.list`; the 2D node of an element is found among the
 * CANDIDATES (the children of `parent`, of every node when `parent` is a list, and with `depth: 2` or 3 their children too) by one rule:
 *   `match` (default): the candidate that holds that very element in its field `match` (default: any own data field of the candidate);
 *   `matchMap`: a Map below the screen view (`massesToNodesMap`) from element to node (the node then needs no parent);
 *   `matchField: { node, el }`: the candidate whose field `node` holds the same value as the element's field `el` (Properties unwrapped);
 *   `matchNear: { at, transform | mvtNode, frame?, maxPx? }`: the candidate whose origin is nearest to the element's position `at`
 *     mapped to the display (modelToGlobal), each candidate taken once, nearest pairs first.
 * The match never goes by child index: PhET reorders the children (moveToFront on a drag) and mixes kinds in one layer.
 * Read-only: the elements are compared by identity or value, never written, and leave this module only as detached copies (`recordOf`).
 * @param {any} model
 * @param {{ list: string, match?: string, depth?: number, matchMap?: string, matchField?: { node: string, el: string }, matchNear?: any }} spec
 * @param {any|any[]} parent - the 2D node (or nodes) whose children are the instances' nodes
 * @param {{ view?: any, nodes?: Record<string, any> }} [opts] - the screen view (matchMap, matchNear) and the truth nodes (matchNear)
 */
export function makePoolMatcher( model, spec, parent, opts = {} ) {
  if ( !SAFE_PATH.test( spec.list ) ) { throw new Error( `pools: list ${JSON.stringify( spec.list )} is not a plain property path` ); }
  if ( spec.match !== undefined && !PLAIN_NAMES.test( spec.match ) ) { throw new Error( `pools: match ${JSON.stringify( spec.match )} is not a plain field path` ); }
  if ( spec.matchMap !== undefined && !PLAIN_NAMES.test( spec.matchMap ) ) { throw new Error( `pools: matchMap ${JSON.stringify( spec.matchMap )} is not a plain field path` ); }
  if ( spec.matchField && !( PLAIN_NAMES.test( spec.matchField.node ) && PLAIN_NAMES.test( spec.matchField.el ) ) ) { throw new Error( 'pools: matchField needs plain field paths { node, el }' ); }
  if ( spec.matchNear && !PLAIN_NAMES.test( spec.matchNear.at ) ) { throw new Error( 'pools: matchNear.at must be a plain field path' ); }
  const segs = segmentsOf( spec.list );
  const matchSegs = spec.match ? spec.match.split( '.' ) : null;
  const parents = ( Array.isArray( parent ) ? parent : [ parent ] ).filter( Boolean );
  const depth = Math.max( 1, Math.min( 3, spec.depth || 1 ) );
  const toGlobal = spec.matchNear ? modelToGlobal( spec.matchNear, opts.nodes || {}, opts.view ) : null;
  if ( spec.matchNear && !toGlobal ) { throw new Error( 'pools: matchNear has no usable transform (transform, or an mvtNode with a modelViewTransform)' ); }
  const keys = new WeakMap();
  let next = 0;
  const keyOf = el => { if ( !keys.has( el ) ) { keys.set( el, ++next ); } return keys.get( el ); };
  /** The candidate nodes: children of every parent, down to `depth` levels. */
  const candidates = () => {
    const out = [];
    const walk = ( n, d ) => { for ( const c of n.children || [] ) { out.push( c ); if ( d < depth ) { walk( c, d + 1 ); } } };
    for ( const p of parents ) { walk( p, 1 ); }
    return out;
  };
  /** The element a candidate node stands for, among `set` (null when none). */
  const elementOfChild = ( c, set ) => {
    if ( matchSegs ) {
      let v = c;
      for ( const s of matchSegs ) { v = v === null || v === undefined ? undefined : v[ s ]; }
      return set.has( v ) ? v : null;
    }
    for ( const k of Object.keys( c ) ) {
      const d = Object.getOwnPropertyDescriptor( c, k );
      if ( d && 'value' in d && d.value && typeof d.value === 'object' && set.has( d.value ) ) { return d.value; }
    }
    return null;
  };
  /** element -> node for the elements of `list` by the pool's rule. */
  const pairing = list => {
    const nodeOf = new Map();
    const objs = list.filter( e => e && typeof e === 'object' );
    if ( spec.matchMap ) {
      const map = opts.view ? fieldAt( opts.view, spec.matchMap ) : null;
      if ( map && typeof map.get === 'function' ) { for ( const e of objs ) { const n = map.get( e ); if ( n ) { nodeOf.set( e, n ); } } }
      return nodeOf;
    }
    const cands = candidates();
    if ( spec.matchField ) {
      const used = new Set();
      for ( const e of objs ) {
        const want = unwrap( fieldAt( e, spec.matchField.el ) );
        if ( want === undefined ) { continue; }
        const c = cands.find( x => !used.has( x ) && unwrap( fieldAt( x, spec.matchField.node ) ) === want );
        if ( c ) { used.add( c ); nodeOf.set( e, c ); }
      }
      return nodeOf;
    }
    if ( spec.matchNear ) {
      const V2 = opts.view.translation.constructor;
      const pts = objs.map( e => { const p = unwrap( fieldAt( e, spec.matchNear.at ) ); return p && typeof p.x === 'number' ? toGlobal( p ) : null; } );
      const cps = cands.map( c => c.localToGlobalPoint( new V2( 0, 0 ) ) );
      const pairs = [];
      pts.forEach( ( p, i ) => { if ( p ) { cps.forEach( ( q, j ) => { pairs.push( [ Math.hypot( p.x - q.x, p.y - q.y ), i, j ] ); } ); } } );
      pairs.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
      const doneE = new Set(), doneC = new Set(), maxPx = spec.matchNear.maxPx ?? Infinity;
      for ( const [ d, i, j ] of pairs ) { if ( d > maxPx || doneE.has( i ) || doneC.has( j ) ) { continue; } doneE.add( i ); doneC.add( j ); nodeOf.set( objs[ i ], cands[ j ] ); }
      return nodeOf;
    }
    const set = new Set( objs );
    for ( const c of cands ) { const e = elementOfChild( c, set ); if ( e && !nodeOf.has( e ) ) { nodeOf.set( e, c ); } }
    return nodeOf;
  };
  return {
    /** `ok`, `pending` (a null on the way: the list is not there yet) or `lost` (a property name that is not there, or not a list). */
    state() {
      const r = resolveSegments( model, segs );
      return r.state !== 'ok' ? r.state : arrayOf( r.value ) ? 'ok' : r.value === null ? 'pending' : 'lost';
    },
    /**
     * The elements now, in list order, each with a stable key (same element, same key, for the life of the page) and its 2D node
     * (null while the view has not made it).
     * @returns {{ el: any, key: number, index: number, node: any }[]}
     */
    scan() {
      const r = resolveSegments( model, segs );
      const list = r.state === 'ok' ? arrayOf( r.value ) : null;
      if ( !list ) { return []; }
      const nodeOf = pairing( list );
      return list.map( ( el, index ) => ( { el, key: el && typeof el === 'object' ? keyOf( el ) : -1, index, node: nodeOf.get( el ) || null } ) ).filter( x => x.key > 0 );
    }
  };
}

/** A text node of any scenery generation (new: `stringProperty`/`_string`, 2016: `_text` with a `_font`). */
const isTextNode = n => kindOf( n ) === 'text' || ( typeof n._text === 'string' && '_font' in n );

/**
 * Hide list. Modes: `opacity` / `layer` (opacity 0; a node that is still pickable keeps its listeners; `layer` is the
 * same on a container that later receives new children), `visible` (visible=false: for sim-painted canvases that have
 * no input, so their paint cost goes away), `children` (child-level: every descendant without an input listener and
 * without text goes to opacity 0, listeners and text stay; done again whenever the node's children change, count or identity),
 * `art` (like `children` but it also goes INTO the nodes that carry listeners: every drawing below the node goes to opacity 0
 * except text, so a dragged sensor keeps its value labels while its art is drawn in 3D; done again whenever the node's children
 * change), `self` (the node's OWN drawing only: fill and stroke of a path or rectangle, the picture of an image (imageOpacity 0);
 * its children, text included, stay as they are). Opacity 0 stays pickable.
 * `enforce: true` on an `opacity`/`layer`/`visible` row: the sim restyles that node on every step (a moving particle whose opacity it
 * sets each frame), so the hide is put back by a listener on the node's own opacity/visible Property, in the same moment, not only
 * at the kit's next frame (no one-frame flash). Old scenery without those Properties: the per-frame apply only.
 * `each: [ [0], [1, 2] ]` (with mode opacity, visible or self): for EVERY child of the node, the descendants at these child-index paths
 * are hidden (a TrajectoryNode per projectile: its picture, path and dot layers, not its arrows), redone every frame so children added
 * later are covered; restore() gives each its own saved value back. `from: k`: the node's children from index k on (readouts the sim
 * appends to a layer at run time, 「돌려 보기」 force arrows), every frame. `match: "CoinNode"` (or "namespace.CoinNode"): the node's
 * children that are instances of that class (looked up below window.phet, the sim's namespace registry: built class names are mangled),
 * every frame, wherever the sim moves them among the children.
 * @param {{ node: any, mode: string, enforce?: boolean, each?: number[][], from?: number, match?: string }[]} entries
 */
export function makeHider( entries ) {
  // `vis` is true only where the kit itself writes `visible` (mode `visible`): a node whose `visible` the sim drives
  // (field lines, a coil that appears) must not get a stale flag back when the 2D view is restored.
  /** @type {Map<any, { opacity: number, visible: boolean, vis: boolean, op: boolean, self?: { fill: any, stroke: any, imageOpacity: any } }>} */
  const saved = new Map();
  // reveal( n, on ): the scene shows the 2D node `n` (and everything below it) itself for a while (a gauge's PhET art drawn over a
  // panel): no row hides it, hides( n ) is false, and what the kit had hidden there gets the sim's values back at once
  /** @type {Set<any>} */
  const revealed = new Set();
  const isRevealed = n => {
    if ( !revealed.size ) { return false; }
    const seen = new Set(), todo = [ n ];
    while ( todo.length ) { const a = todo.pop(); if ( !a || seen.has( a ) ) { continue; } seen.add( a ); if ( revealed.has( a ) ) { return true; } todo.push( ...( a.parents || a._parents || [] ) ); }
    return false;
  };
  const remember = n => { if ( !saved.has( n ) ) { saved.set( n, { opacity: n.opacity, visible: n.visible, vis: false, op: false } ); } };
  // `op` is true only where the kit itself writes `opacity`: a mode `visible` node whose opacity the sim drives (a beam whose
  // opacity follows the intensity) must not get its start opacity back when the 2D view is restored.
  const zero = n => { if ( isRevealed( n ) ) { return; } remember( n ); saved.get( n ).op = true; if ( n.opacity !== 0 ) { n.opacity = 0; } };
  const hasListener = n => ( n._inputListeners || [] ).length > 0;
  const isText = n => isTextNode( n );
  /** Hides the parts of `n` that carry neither a listener nor text. Returns true when `n` itself must stay. */
  const hideChildLevel = n => {
    if ( hasListener( n ) || isText( n ) ) { return true; }
    let keep = false;
    const stay = [];
    for ( const c of n.children ) { if ( hideChildLevel( c ) ) { keep = true; stay.push( c ); } }
    if ( !keep ) { zero( n ); return false; }
    // some descendant must stay: hide this node's own drawing by hiding the children that do not stay
    for ( const c of n.children ) { if ( !stay.includes( c ) ) { zero( c ); } }
    return true;
  };
  /** `art`: hides every drawing below `n` that holds no text (listeners or not). Returns true when text stays somewhere below `n`. */
  const hideArt = n => {
    if ( isTextNode( n ) ) { return true; }
    let keep = false;
    for ( const c of n.children ) { if ( hideArt( c ) ) { keep = true; } }
    if ( !keep ) { zero( n ); }
    return keep;
  };
  /**
   * `self`: the node's own fill / stroke / picture, saved once; the children stay. A stroke is blanked to the paint `transparent`, never
   * to null: scenery counts a non-null stroke in the node's bounds (half the line width on every side) and a null one not, so a null
   * stroke shrank the node and a PhET layout box around it laid it out again (masses-and-springs: the SpringHangerNode in its top-aligned
   * HBox moved by half its line width, V12 failed on 25 nodes per screen). The fill does not count in bounds and goes to null.
   */
  const BLANK_STROKE = 'transparent';
  const blankStroke = v => ( v === undefined || v === null ? v : BLANK_STROKE );
  const hideSelf = n => {
    if ( isRevealed( n ) ) { return; }
    remember( n );
    const s = saved.get( n );
    if ( !s.self ) {
      s.self = { fill: n.fill, stroke: n.stroke, imageOpacity: n.imageOpacity };
      // the sim may restyle the node while it is hidden (ShadedSphereNode writes a new gradient on every radius change): its write is
      // kept as the value 2D gets back, and the node stays blank in the same moment (no stale gradient after restore, no one-frame flash)
      const offs = [];
      for ( const [ setter, key ] of [ [ 'setFill', 'fill' ], [ 'setStroke', 'stroke' ] ] ) {
        if ( typeof n[ setter ] !== 'function' ) { continue; }
        const had = Object.prototype.hasOwnProperty.call( n, setter ), own = n[ setter ];
        n[ setter ] = function( v ) { if ( kitWrite ) { return own.apply( this, arguments ); } s.self[ key ] = v; return own.call( this, key === 'stroke' ? blankStroke( v ) : null ); };
        offs.push( () => { if ( had ) { n[ setter ] = own; } else { delete n[ setter ]; } } );
      }
      s.untrackSelf = () => offs.forEach( f => f() );
    }
    kitWrite = true;
    try {
      if ( n.fill !== undefined && n.fill !== null ) { n.fill = null; }
      if ( n.stroke !== undefined && n.stroke !== null && n.stroke !== BLANK_STROKE ) { n.stroke = BLANK_STROKE; }
    }
    finally { kitWrite = false; }
    if ( n._image ) { if ( 'imageOpacity' in n ) { if ( n.imageOpacity !== 0 ) { n.imageOpacity = 0; } } else if ( !n.children.length ) { zero( n ); } } // old scenery: no imageOpacity
  };
  // enforce: listeners on the node's own opacity / visible Property that put the hide back the moment the sim restyles it
  /** @type {Map<any, () => void>} */
  const guards = new Map();
  const guard = ( n, mode ) => {
    if ( guards.has( n ) ) { return; }
    const prop = mode === 'visible' ? n.visibleProperty : n.opacityProperty;
    if ( !prop || typeof prop.lazyLink !== 'function' ) { return; }
    const fix = v => { if ( ( mode === 'visible' ? v : v !== 0 ) && !isRevealed( n ) ) { kitWrite = true; try { if ( mode === 'visible' ) { n.visible = false; } else { n.opacity = 0; } } finally { kitWrite = false; } } };
    prop.lazyLink( fix );
    guards.set( n, () => { prop.unlink( fix ); } );
  };
  // mode `visible`: the sim may drive that flag itself while the kit keeps the node hidden (a field canvas that follows a checkbox).
  // Its writes are tracked (the node's setVisible, which the `visible` setter calls, and its visibleProperty), and restore() gives the
  // value the sim wrote last, else the one saved at the first apply.
  let kitWrite = false;
  const hideVisible = n => {
    if ( isRevealed( n ) ) { return; }
    remember( n );
    const s = saved.get( n );
    // a node whose visibleProperty forwards to an outside Property (a checkbox's: my-solar-system's path canvas follows 「경로」) must not
    // be written: visible=false would untick the checkbox and change the model. It is hidden by opacity 0 instead (one warning)
    const vp = n.visibleProperty;
    if ( vp && vp.targetProperty && vp.targetProperty !== vp.ownedPhetioProperty ) {
      if ( !s.sharedWarned ) { s.sharedWarned = true; console.warn( '[bsshs-kit] hide mode visible: the node\'s visibleProperty is a shared Property (a control\'s); hidden by opacity instead' ); }
      zero( n );
      return;
    }
    s.vis = true;
    if ( !s.untrack ) {
      const offs = [];
      const note = v => { if ( !kitWrite ) { s.simVisible = { v: !!v }; } };
      if ( typeof n.setVisible === 'function' ) {
        const had = Object.prototype.hasOwnProperty.call( n, 'setVisible' ), own = n.setVisible;
        n.setVisible = function( v ) { note( v ); return own.apply( this, arguments ); };
        offs.push( () => { if ( had ) { n.setVisible = own; } else { delete n.setVisible; } } );
      }
      const prop = n.visibleProperty;
      if ( prop && typeof prop.lazyLink === 'function' ) { prop.lazyLink( note ); offs.push( () => prop.unlink( note ) ); }
      s.untrack = () => offs.forEach( f => f() );
    }
    if ( n.visible ) { kitWrite = true; try { n.visible = false; } finally { kitWrite = false; } }
  };
  const visibleNow = s => ( s.simVisible ? s.simVisible.v : s.visible );
  /** One saved node back to what the sim gave it (restore(), reveal()). */
  const putBack = ( n, s ) => {
    if ( s.op ) { n.opacity = s.opacity; }
    if ( s.untrack ) { s.untrack(); }
    if ( s.vis ) { n.visible = visibleNow( s ); }
    if ( s.untrackSelf ) { s.untrackSelf(); }
    if ( s.self ) { if ( s.self.fill !== undefined ) { n.fill = s.self.fill; } if ( s.self.stroke !== undefined ) { n.stroke = s.self.stroke; } if ( n._image && s.self.imageOpacity !== undefined ) { n.imageOpacity = s.self.imageOpacity; } }
    delete n.__bsshsChildrenKids;
  };
  const sameKids = ( n, list ) => !!list && list.length === n.children.length && list.every( ( c, i ) => c === n.children[ i ] );
  /** One hide of `mode` on node `n` (the per-target part of `each` rows). */
  const hideOne = ( n, mode ) => { if ( mode === 'visible' ) { hideVisible( n ); } else if ( mode === 'self' ) { hideSelf( n ); } else { zero( n ); } };
  const at = ( n, path ) => { let v = n; for ( const i of path ) { v = v && v.children && v.children[ i ]; } return v || null; };
  const classes = new Map();
  /** The class named by a `match` row: "namespace.Name" below window.phet, or a bare "Name" found in any namespace there (null: none). @param {string} name */
  const classOf = name => {
    if ( classes.has( name ) ) { return classes.get( name ); }
    const phet = typeof window !== 'undefined' && window.phet;
    let k = null;
    if ( phet && name.includes( '.' ) ) { k = name.split( '.' ).reduce( ( o, s ) => ( o ? o[ s ] : undefined ), phet ) || null; }
    else if ( phet ) { for ( const ns of Object.values( phet ) ) { if ( ns && typeof ns === 'object' && typeof ns[ name ] === 'function' ) { k = ns[ name ]; break; } } }
    classes.set( name, typeof k === 'function' ? k : null );
    return classes.get( name );
  };
  const apply = () => {
    for ( const { node, mode, enforce, each, from, match } of entries ) {
      // `each`: for every child of the node, the descendants at these child paths (TrajectoryNode layers); every frame, so children
      // the sim adds later (a new trajectory) are hidden in the frame they appear
      if ( each ) { for ( const c of node.children ) { for ( const p of each ) { const t = at( c, p ); if ( t ) { hideOne( t, mode ); } } } continue; }
      // `from`: the children from this index on (readouts the sim appends to a layer while it runs, e.g. force arrows)
      if ( from !== undefined ) { node.children.slice( from ).forEach( c => hideOne( c, mode ) ); continue; }
      // `match`: the children that are instances of the named class (a CoinNode the sim adds first and moves later), every frame
      if ( match !== undefined ) { const K = classOf( match ); if ( K ) { for ( const c of node.children ) { if ( c instanceof K ) { hideOne( c, mode ); } } } continue; }
      if ( mode === 'visible' ) { hideVisible( node ); if ( enforce ) { guard( node, 'visible' ); } }
      else if ( mode === 'children' ) { if ( !sameKids( node, node.__bsshsChildrenKids ) ) { hideChildLevel( node ); node.__bsshsChildrenKids = node.children.slice(); } }
      else if ( mode === 'art' ) { if ( !sameKids( node, node.__bsshsArtKids ) ) { for ( const c of node.children ) { hideArt( c ); } node.__bsshsArtKids = node.children.slice(); } }
      else if ( mode === 'self' ) { hideSelf( node ); }
      else { zero( node ); if ( enforce ) { guard( node, 'opacity' ); } }
    }
  };
  return {
    apply,
    restore() {
      for ( const off of guards.values() ) { off(); }
      guards.clear();
      // the child lists a `children` / `art` row saw are forgotten on every entry node (not only the ones that were zeroed: a node that
      // keeps a listener or text is never in `saved`), so the next apply after 2D hides the children again
      for ( const { node, mode } of entries ) { if ( mode === 'art' ) { delete node.__bsshsArtKids; } if ( mode === 'children' ) { delete node.__bsshsChildrenKids; } }
      for ( const [ n, s ] of saved ) { putBack( n, s ); }
      saved.clear();
    },
    /**
     * The scene shows `n` and everything below it itself (on) or gives it back to the hide rows (off). On: what the kit hid there gets
     * the sim's values back now and no row hides it while revealed (hides() is false); off: the next apply() hides it again.
     * @param {any} n @param {boolean} on
     */
    reveal( n, on ) {
      if ( !n ) { return; }
      if ( on ) { revealed.add( n ); } else { revealed.delete( n ); }
      // the child lists `children` / `art` rows saw are forgotten, so the next apply() walks them again (and hides what is no longer revealed)
      for ( const { node } of entries ) { delete node.__bsshsArtKids; delete node.__bsshsChildrenKids; }
      if ( on ) { for ( const [ m, s ] of [ ...saved ] ) { if ( isRevealed( m ) ) { putBack( m, s ); saved.delete( m ); } } }
    },
    /** True while `n` (or an ancestor) is revealed by the scene. @param {any} n */
    revealed: n => isRevealed( n ),
    get count() { return saved.size; },
    /** True while the kit keeps `n` hidden (opacity 0 or visible=false): such a node is not part of what the viewer sees. @param {any} n */
    hides: n => saved.has( n ),
    /** The visible flag a node had before the kit touched it (V12 compares layouts and must count hidden nodes). @param {any} n */
    wasVisible: n => ( saved.has( n ) && saved.get( n ).vis ? visibleNow( saved.get( n ) ) : n.visible ),
    /** The opacity the SIM gave `n`: the saved one while the kit holds it at 0, else what is there (a sim write after the kit's hide). @param {any} n */
    opacityOf: n => ( saved.has( n ) && saved.get( n ).op && n.opacity === 0 ? saved.get( n ).opacity : n.opacity )
  };
}

/**
 * True while one of `hiders` keeps `n` hidden; with `inherited`, also when an ancestor of `n` is hidden (a descendant of a node a
 * `children` row zeroed: drawn at opacity 0 through its parent, though the kit never wrote its own opacity).
 * @param {{ hides: (n: any) => boolean }[]} hiders @param {any} n @param {{ inherited?: boolean }} [o]
 */
export function hiddenIn( hiders, n, o = {} ) {
  const own = m => hiders.some( h => h.hides( m ) );
  if ( !o.inherited ) { return !!n && own( n ); }
  const seen = new Set(), todo = [ n ];
  while ( todo.length ) { const a = todo.pop(); if ( !a || seen.has( a ) ) { continue; } seen.add( a ); if ( own( a ) ) { return true; } todo.push( ...( a.parents || a._parents || [] ) ); }
  return false;
}

/**
 * Pick priority. The hidden 2D node under a grabbable scene object keeps the PhET drag listener, and in the PhET tree it sits
 * ABOVE the sim's controls, but the 3D object is painted UNDER the controls (the canvas is behind the display). Pressing a
 * control that covers the object must press the control, so while the scene runs the node's mouse and touch areas give way to
 * the listed control nodes: the rectangles of their bounds are cut out of the node's OWN areas as PhET set them (a balloon's
 * ellipse stays an ellipse, a wrench's rectangle a rectangle; a node without an own area starts from its bounds; without an own touch
 * area the touch base is PhET's own mouse area, or with no own area at all the bounds dilated by 10, PhET's usual touch area). Only controls that are shown (visible, and every parent visible) cut holes. With no
 * control over the node the areas are exactly PhET's again (null = the art's own shape). View state only; `restore()` puts the saved
 * areas back, and an area PhET itself replaces while the holes are in force becomes the new saved one.
 * `perChild: true` (a layer whose children are the grabbable things, e.g. charges dragged out of a bin): the layer itself is left
 * alone and every CHILD that a control overlaps gets the holes in its own mouse and touch areas (child-local; the base is the
 * child's own area as PhET set it, else its bounds, touch dilated by 10 like PhET's usual touch area). The children stay pickable
 * (their own descendants give way while the areas are in force), a child no control overlaps keeps PhET's areas, and the check
 * runs every frame, so children added, removed or reordered later are handled. The drag listener must sit on the child itself.
 * The yield area is a kite Shape (the class found in the node's subtree, else `window.phet.kite.Shape`) whose bounds are the base
 * area's and whose `containsPoint` (what scenery's picker asks) is "in PhET's area and in no hole".
 * @param {{ node: any, yieldTo: any[], perChild?: boolean }[]} entries
 */
export function makePickYield( entries ) {
  // Scenery tests a node's children before its own mouse/touch area, so the areas alone cannot take a part away: while the
  // areas are in force the children are made unpickable (saved and restored with them).
  /** @type {Map<any, { mouseArea: any, touchArea: any, kids: Map<any, boolean|null>, mine: { mouse: any, touch: any }, key: string|null }>} */
  const saved = new Map();
  const shapeClass = n => { if ( n._shape && n._shape.constructor ) { return n._shape.constructor; } for ( const c of n.children ) { const k = shapeClass( c ); if ( k ) { return k; } } return null; };
  // an Image / Text / lazily drawn Rectangle subtree has no Shape instance to borrow the class from: kite's own
  const kiteShape = () => ( typeof window !== 'undefined' && window.phet && window.phet.kite && typeof window.phet.kite.Shape === 'function' ? window.phet.kite.Shape : null );
  const boxOf = b => ( { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY } );
  const finiteBox = b => Number.isFinite( b.minX ) && Number.isFinite( b.maxX ) && Number.isFinite( b.minY ) && Number.isFinite( b.maxY );
  const dilated = ( b, d ) => ( { minX: b.minX - d, maxX: b.maxX + d, minY: b.minY - d, maxY: b.maxY + d } );
  const inBox = ( b, p ) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
  const overlaps = ( q, b ) => !( q.maxX <= b.minX || q.minX >= b.maxX || q.maxY <= b.minY || q.minY >= b.maxY );
  /** A control cuts a hole only while it is shown: itself and every parent visible (a control inside a hidden panel covers nothing). */
  const shown = n => { for ( let a = n; a; a = a.parents && a.parents[ 0 ] ) { if ( !a.visible ) { return false; } } return true; };
  /** A mouse/touch area as PhET set it (a Shape or a Bounds2) as { box, has( point ) }, or null (none: the art itself is the area). */
  const areaOf = a => {
    if ( a && a.bounds && finiteBox( a.bounds ) && typeof a.containsPoint === 'function' ) { return { box: boxOf( a.bounds ), has: p => a.containsPoint( p ) }; }
    if ( a && finiteBox( a ) ) { const b = boxOf( a ); return { box: b, has: typeof a.containsPoint === 'function' ? p => a.containsPoint( p ) : p => inBox( b, p ) }; }
    return null;
  };
  const boxArea = b => ( { box: b, has: p => inBox( b, p ) } );
  const ids = new WeakMap();
  let nextId = 0;
  const idOf = a => ( a && typeof a === 'object' ? ( ids.has( a ) || ids.set( a, ++nextId ), ids.get( a ) ) : 0 );
  /** Inside a hole (open): a node-local box, or for a rotated node the control box's own four corners in node coordinates (`pts`). */
  const inHole = ( h, p ) => {
    if ( !( p.x > h.minX && p.x < h.maxX && p.y > h.minY && p.y < h.maxY ) ) { return false; }
    if ( !h.pts ) { return true; }
    let sign = 0;
    for ( let i = 0; i < 4; i++ ) {
      const [ ax, ay ] = h.pts[ i ], [ bx, by ] = h.pts[ ( i + 1 ) % 4 ];
      const c = ( bx - ax ) * ( p.y - ay ) - ( by - ay ) * ( p.x - ax );
      if ( c === 0 ) { return false; }
      if ( sign === 0 ) { sign = Math.sign( c ); } else if ( Math.sign( c ) !== sign ) { return false; }
    }
    return true;
  };
  /** PhET's area minus the holes: bounds of the base, containsPoint = in the base and in no hole (open rectangles / quadrilaterals). */
  const yieldShape = ( Shape, area, holes ) => {
    const sh = new Shape(), b = area.box;
    sh.rect( b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY );
    sh.containsPoint = p => area.has( p ) && !holes.some( h => inHole( h, p ) );
    return sh;
  };
  /**
   * The grabbable parts of `n` in its own coordinates: every visible node with its own drawing (finite selfBounds) that is pickable
   * (no pickable:false on the way; the kit's own pickable:false on `n`'s children does not count, their saved values do) and lies
   * under an input listener (on `n` or on the way down).
   */
  const grabParts = ( n, s ) => {
    const out = [];
    const walk = ( m, listened, depth ) => {
      if ( !m.visible || depth > 12 ) { return; }
      const pickable = s && m.parents && m.parents[ 0 ] === n && s.kids.has( m ) ? s.kids.get( m ) : m.pickable;
      if ( m !== n && pickable === false ) { return; }
      const on = listened || ( m._inputListeners || [] ).length > 0;
      const sb = m.selfBounds;
      if ( on && sb && finiteBox( sb ) && sb.maxX > sb.minX && sb.maxY > sb.minY ) {
        const b = m === n ? sb : n.globalToLocalBounds( m.localToGlobalBounds( sb ) );
        out.push( [ b.minX, b.minY, b.maxX, b.maxY ].map( v => Math.round( v * 100 ) / 100 ) );
      }
      for ( const c of m.children || [] ) { walk( c, on, depth + 1 ); }
    };
    walk( n, false, 0 );
    return out;
  };
  const partsArea = parts => {
    const bs = parts.map( ( [ minX, minY, maxX, maxY ] ) => ( { minX, minY, maxX, maxY } ) );
    return { box: { minX: Math.min( ...bs.map( b => b.minX ) ), minY: Math.min( ...bs.map( b => b.minY ) ), maxX: Math.max( ...bs.map( b => b.maxX ) ), maxY: Math.max( ...bs.map( b => b.maxY ) ) }, has: p => bs.some( b => inBox( b, p ) ) };
  };
  const put = ( n, o ) => { n.mouseArea = o.mouseArea; n.touchArea = o.touchArea; for ( const [ c, p ] of o.kids ) { c.pickable = p; } delete n.__bsshsYieldKey; };
  const release = n => { if ( saved.has( n ) ) { put( n, saved.get( n ) ); saved.delete( n ); } };
  /**
   * Puts the holes (node-local rectangles) into `n`'s areas, or gives PhET's areas back when no hole touches them.
   * `area` (pickArea): a provider of the node's NEW base areas (the outline of the 3D object drawn over it), called with PhET's own
   * saved areas; with a provider the areas are always replaced (the outline differs from PhET's picture rectangle), holes or not.
   * @param {any} n @param {{minX:number,maxX:number,minY:number,maxY:number}[]} holes @param {any} Shape @param {boolean} perChild
   * @param {((n: any, mouseArea: any, touchArea: any) => { mouse: { box: any, has: Function }, touch: { box: any, has: Function }, key: string }|null)|null} [area]
   */
  const yieldNode = ( n, holes, Shape, perChild, area = null ) => {
    let s = saved.get( n );
    // PhET replaced an area while the holes were in force: that is PhET's area from now on
    if ( s && n.mouseArea !== s.mine.mouse ) { s.mouseArea = n.mouseArea; s.key = null; }
    if ( s && n.touchArea !== s.mine.touch ) { s.touchArea = n.touchArea; s.key = null; }
    const baseMouse = s ? s.mouseArea : n.mouseArea, baseTouch = s ? s.touchArea : n.touchArea;
    const custom = area ? area( n, baseMouse, baseTouch ) : null;
    let mouse, touch, parts = null;
    if ( custom ) { ( { mouse, touch } = custom ); }
    else {
      const ownMouse = areaOf( baseMouse );
      // perChild without an own mouse area: PhET picks the child's DRAWN, pickable parts under a listener (a sensor's ring, not its
      // arrow or labels, which are pickable:false), so the base is those parts, not the whole bounds
      parts = !ownMouse && perChild ? grabParts( n, s ) : null;
      mouse = ownMouse || ( parts && parts.length ? partsArea( parts ) : boxArea( boxOf( n.localBounds ) ) );
      // no own touch area: PhET's mouse area when there is one, else the bounds dilated by 10 (PhET's usual touch area, MagnetNode's)
      touch = areaOf( baseTouch ) || ( ownMouse && !perChild ? ownMouse : boxArea( dilated( mouse.box, 10 ) ) );
    }
    const hits = !!custom || holes.some( q => overlaps( q, touch.box ) || overlaps( q, mouse.box ) );
    if ( !Shape || !finiteBox( mouse.box ) || !hits ) { release( n ); return; }
    if ( !s ) { s = { mouseArea: n.mouseArea, touchArea: n.touchArea, kids: new Map(), mine: { mouse: null, touch: null }, key: null }; saved.set( n, s ); }
    for ( const c of n.children ) { if ( !s.kids.has( c ) ) { s.kids.set( c, c.pickable ); c.pickable = false; } } // a child added later would catch the press first
    const key = JSON.stringify( [ idOf( baseMouse ), idOf( baseTouch ), holes, parts, custom ? custom.key : null ] );
    if ( s.key === key ) { return; } // same holes as last frame: no new Shape, no scenery invalidation
    s.key = key; n.__bsshsYieldKey = key;
    n.mouseArea = s.mine.mouse = yieldShape( Shape, mouse, holes );
    n.touchArea = s.mine.touch = yieldShape( Shape, touch, holes );
  };
  const r2 = v => Math.round( v * 100 ) / 100;
  /**
   * A control's global box as a hole in `n`'s own coordinates. For a node turned by its transform (a pendulum bob at 170°) the box's
   * bounding box in node coordinates would be a big diagonal square that cuts away visible area, so the hole is the control box's
   * four corners mapped into the node (a quadrilateral); an unturned node keeps the plain box.
   */
  const holeOf = ( n, g ) => {
    if ( typeof n.globalToLocalPoint !== 'function' || !n.translation ) { return boxOf( n.globalToLocalBounds( g ) ); }
    const V = n.translation.constructor;
    const pts = [ [ g.minX, g.minY ], [ g.maxX, g.minY ], [ g.maxX, g.maxY ], [ g.minX, g.maxY ] ].map( ( [ x, y ] ) => { const q = n.globalToLocalPoint( new V( x, y ) ); return [ r2( q.x ), r2( q.y ) ]; } );
    const xs = pts.map( q => q[ 0 ] ), ys = pts.map( q => q[ 1 ] );
    const box = { minX: Math.min( ...xs ), maxX: Math.max( ...xs ), minY: Math.min( ...ys ), maxY: Math.max( ...ys ) };
    const axisAligned = ( pts[ 0 ][ 1 ] === pts[ 1 ][ 1 ] && pts[ 1 ][ 0 ] === pts[ 2 ][ 0 ] ) || ( pts[ 0 ][ 0 ] === pts[ 1 ][ 0 ] && pts[ 1 ][ 1 ] === pts[ 2 ][ 1 ] );
    return axisAligned ? boxOf( n.globalToLocalBounds( g ) ) : { ...box, pts };
  };
  const holesIn = ( n, controls ) => controls.map( g => holeOf( n, g ) );
  return {
    apply() {
      const owned = new Set();
      const claimed = new Set(); // nodes a pickArea entry took: no plain pickYield row writes their areas (two writers would undo each other)
      // pickArea entries first: the nodes they take (pool instances inside a perChild layer) are theirs, the plain rows skip them
      const ordered = [ ...entries.filter( e => e.area ), ...entries.filter( e => !e.area ) ];
      for ( const { node, yieldTo, perChild, area, targets } of ordered ) {
        const controls = yieldTo.filter( shown ).map( c => c.localToGlobalBounds( c.localBounds ) ).filter( finiteBox );
        if ( targets ) { // a dynamic list of nodes (pool instances with a pickArea)
          for ( const t of targets() ) { if ( !t || claimed.has( t ) ) { continue; } owned.add( t ); claimed.add( t ); yieldNode( t, holesIn( t, controls ), shapeClass( t ) || kiteShape(), false, area || null ); }
          continue;
        }
        const Shape = shapeClass( node ) || kiteShape();
        if ( perChild ) {
          for ( const c of node.children ) { if ( claimed.has( c ) ) { continue; } owned.add( c ); yieldNode( c, holesIn( c, controls ), Shape, true ); }
          continue;
        }
        if ( claimed.has( node ) ) { continue; }
        owned.add( node );
        if ( area ) { claimed.add( node ); }
        yieldNode( node, holesIn( node, controls ), Shape, false, area || null );
      }
      // a child that left its layer (a charge put back into the bin) gets PhET's own areas back
      for ( const n of [ ...saved.keys() ] ) { if ( !owned.has( n ) ) { release( n ); } }
    },
    restore() { for ( const [ n, o ] of saved ) { put( n, o ); } saved.clear(); },
    /** True while `n`'s areas are the kit's (holes or a pickArea outline). @param {any} n */
    holds: n => saved.has( n )
  };
}

/** PhET's touch margin of a node in its own units: how far its own touch area reaches past its mouse area (or its bounds); 0 without one. @param {any} n @param {any} mouseArea @param {any} touchArea */
export function touchMargin( n, mouseArea, touchArea ) {
  const box = a => ( a && a.bounds && Number.isFinite( a.bounds.minX ) ? a.bounds : a && Number.isFinite( a.minX ) ? a : null );
  const t = box( touchArea );
  if ( !t ) { return 0; }
  const m = box( mouseArea ) || n.localBounds;
  if ( !m || !Number.isFinite( m.minX ) ) { return 0; }
  const d = ( ( m.minX - t.minX ) + ( t.maxX - m.maxX ) + ( m.minY - t.minY ) + ( t.maxY - m.maxY ) ) / 4;
  return Number.isFinite( d ) && d > 0 ? d : 0;
}

/**
 * True while a PhET popup is open (the PhET menu, a dialog such as About, a combo box list): joist pushes it on `modalNodeStack` and
 * shows the barrier rectangle, older joist only adds it to `topLayer`. The kit's own buttons step aside then (they would sit over a menu
 * item and take its press). Read-only.
 * @param {any} sim
 */
export function phetPopupOpen( sim ) {
  if ( !sim ) { return false; }
  const ms = sim.modalNodeStack;
  const n = !ms ? 0 : typeof ms.length === 'number' ? ms.length : Array.isArray( ms._array ) ? ms._array.length : ms.lengthProperty ? ms.lengthProperty.value : 0;
  if ( n > 0 ) { return true; }
  if ( sim.barrierRectangle && sim.barrierRectangle.visible ) { return true; }
  const top = sim.topLayer;
  return !!top && ( top.children || [] ).some( c => c.visible && c !== sim.barrierRectangle );
}

/** The client rectangle of the PhET navigation bar (null when the sim has none), from the display's client rectangle. @param {any} sim @param {{ left: number, top: number }} rect */
export function navBarRect( sim, rect ) {
  const nb = sim && sim.navigationBar;
  const b = nb && nb.visible !== false && nb.globalBounds;
  return b && Number.isFinite( b.minY ) ? { left: rect.left + b.minX, top: rect.top + b.minY, right: rect.left + b.maxX, bottom: rect.top + b.maxY } : null;
}

/** Attribute that the injected stylesheet turns into a transparent display background (beats joist's inline style). */
export const TRANSPARENT_ATTR = 'data-bsshs3d';
