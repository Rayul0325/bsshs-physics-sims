// scenes/<id>/truth.json: the table that ties a 3D scene to the PhET sim it replaces on screen. Dev-time discovery
// writes it once; at run time the kit only READS the sim through it (node paths, model read paths, hide list) and
// falls back to 2D when something no longer resolves. The checks V13 to V16 read the copy embedded in the published file.
export const TRUTH_SCHEMA_VERSION = 1;
export const ORBIT_KINDS = Object.freeze( [ 'none', 'observe', 'interactive' ] );
export const HIDE_MODES = Object.freeze( [ 'opacity', 'layer', 'visible', 'children', 'art', 'self' ] );
export const CORNERS = Object.freeze( [ 'top-left', 'top-right', 'bottom-left', 'bottom-right' ] );
/** `origin`: the node's own local (0, 0) in client pixels (a charge's or a sensor's model position, whatever its labels add to the bounds). */
export const REFS = Object.freeze( [ 'center', 'minX', 'maxX', 'minY', 'maxY', 'leftTop', 'rightTop', 'leftBottom', 'rightBottom', 'origin' ] );
export const RELATIONS = Object.freeze( [ 'equal', 'monotone', 'proportional' ] );
/** `points`: an order-free SET of places (count + every nearest distance within tol): the children of `node`, or the instances of a pool. */
export const PROPS = Object.freeze( [ 'position', 'opacity', 'visible', 'width', 'height', 'points' ] );
/** Dotted field names only, no indices, no calls (state `add` factories, tandems, lists; pool `match`). */
export const PLAIN_NAMES = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/;
const FORBIDDEN_NAMES = /(?:^|\.)(?:__proto__|prototype|constructor)(?:\.|$)/;
const plainName = v => typeof v === 'string' && PLAIN_NAMES.test( v ) && !FORBIDDEN_NAMES.test( v );

/**
 * Problems of a state's (or a hitbox pose's) `add` list: the model elements a test creates the way a user would (a charge out
 * of the bin). Every row: `factory` (a model function, plain names), optional `tandem` (a GroupTandem whose createNextTandem() is the
 * first argument), `args` (JSON values, `{ "$ref": <as of an earlier row> }`, `{ "$vector": [x, y] }`), `into` (a list the new element
 * is added to), `as` (name for later `$ref`s), `set` (Properties of the new element, like a state's `set`).
 * @param {any} add @param {string} where @returns {string[]}
 */
export function addProblems( add, where ) {
  if ( !Array.isArray( add ) || !add.length ) { return [ `${where}.add must be a non-empty list` ]; }
  const e = [], names = new Set();
  const argOk = a => a === null || [ 'number', 'string', 'boolean' ].includes( typeof a )
    || ( isObj( a ) && Object.keys( a ).length === 1 && ( ( typeof a.$ref === 'string' && names.has( a.$ref ) ) || ( Array.isArray( a.$vector ) && a.$vector.length === 2 && a.$vector.every( finite ) ) || phetArg( a ) ) );
  add.forEach( ( a, i ) => {
    const w = `${where}.add[${i}]`;
    if ( !isObj( a ) ) { e.push( `${w} must be an object` ); return; }
    for ( const k of Object.keys( a ) ) { if ( ![ 'factory', 'new', 'tandem', 'args', 'into', 'as', 'set' ].includes( k ) ) { e.push( `${w}: unknown key ${JSON.stringify( k )}` ); } }
    // `new`: a constructor below window.phet (the sim's namespace registry, e.g. "balancingAct.Boy") instead of a model factory
    if ( 'new' in a ) { if ( 'factory' in a ) { e.push( `${w}: "factory" and "new" do not go together` ); } else if ( !plainName( a.new ) ) { e.push( `${w}.new must be a plain dotted name of a constructor below window.phet (e.g. "balancingAct.Boy")` ); } }
    else if ( !plainName( a.factory ) ) { e.push( `${w}.factory must be a plain dotted name of a model function (no indices, no calls)` ); }
    for ( const k of [ 'tandem', 'into' ] ) { if ( k in a && !plainName( a[ k ] ) ) { e.push( `${w}.${k} must be a plain dotted name` ); } }
    if ( 'args' in a && !( Array.isArray( a.args ) && a.args.every( argOk ) ) ) { e.push( `${w}.args: numbers, strings, booleans, null, { "$vector": [x, y] }, { "$ref": <an earlier "as"> } or { "$phet": <a plain path below window.phet> } only` ); }
    if ( 'set' in a && !( isObj( a.set ) && Object.keys( a.set ).every( plainName ) ) ) { e.push( `${w}.set must be an object whose keys are plain dotted names of the new element's Properties` ); }
    if ( 'as' in a ) { if ( typeof a.as !== 'string' || !/^[A-Za-z_]\w*$/.test( a.as ) || names.has( a.as ) ) { e.push( `${w}.as must be a new identifier` ); } else { names.add( a.as ); } }
  } );
  return e;
}
/** `{ "$phet": "circuitConstructionKitCommon.ResistorType.DOLLAR_BILL" }`: an add / call argument that is a value below window.phet (a static enum value). */
const phetArg = a => isObj( a ) && Object.keys( a ).length === 1 && plainName( a.$phet );
/** A plain path whose segments may also be list indices (`pullers.0`): the target of a state `call`. */
const PLAIN_INDEXED = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.(?:[A-Za-z_$][A-Za-z0-9_$]*|\d+))*$/;
const plainIndexed = v => typeof v === 'string' && PLAIN_INDEXED.test( v ) && !FORBIDDEN_NAMES.test( v );
/** The most times one `call` row may repeat (`times`): a state is a test write, not a simulation run. */
export const CALL_TIMES_MAX = 10000;
/** The kit's own 「돌려 보기」 pitch range (rad; kit3d/runtime/input.mjs ORBIT_LIMITS): a scene's orbitView.pitchMin / pitchMax may only narrow it. */
export const PITCH_RANGE = Object.freeze( [ -0.25, 1.3 ] );
/**
 * Problems of a state's (or a hitbox pose's) `call`: one row or a list of `{ on, fn, args?, times? }`: the model object at `on` (a plain path,
 * list indices as `.0`, e.g. "pullers.0"; none = the screen model) gets its method `fn` (one plain name) called with `args` (JSON values,
 * `{ "$vector": [x, y] }`, `{ "$ref": <an "as" of the add rows, or a model path> }`), `times` times in a row (default 1). A TEST write, done
 * by the checks only.
 * @param {any} call @param {string} where @returns {string[]}
 */
export function callProblems( call, where ) {
  const MAX_CALL_TIMES = CALL_TIMES_MAX;
  const rows = Array.isArray( call ) ? call : [ call ];
  if ( !rows.length ) { return [ `${where}.call must not be empty` ]; }
  const e = [];
  const argOk = a => a === null || [ 'number', 'string', 'boolean' ].includes( typeof a )
    || ( isObj( a ) && Object.keys( a ).length === 1 && ( plainIndexed( a.$ref ) || ( Array.isArray( a.$vector ) && [ 2, 3 ].includes( a.$vector.length ) && a.$vector.every( finite ) ) || phetArg( a ) ) );
  rows.forEach( ( c, i ) => {
    const w = `${where}.call[${i}]`;
    if ( !isObj( c ) ) { e.push( `${w} must be an object { on, fn, args? }` ); return; }
    for ( const k of Object.keys( c ) ) { if ( ![ 'on', 'fn', 'args', 'times' ].includes( k ) ) { e.push( `${w}: unknown key ${JSON.stringify( k )}` ); } }
    // times: the call is made that many times in a row (N x stepInTime( 0.02 ) runs the sim's per-step work, a thermostat, N times)
    if ( 'times' in c && !( Number.isInteger( c.times ) && c.times >= 1 && c.times <= MAX_CALL_TIMES ) ) { e.push( `${w}.times must be a whole number from 1 to ${MAX_CALL_TIMES}` ); }
    if ( 'on' in c && !plainIndexed( c.on ) ) { e.push( `${w}.on must be a plain model path (names, list indices as .0)` ); }
    if ( typeof c.fn !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test( c.fn ) || FORBIDDEN_NAMES.test( c.fn ) ) { e.push( `${w}.fn must be one plain method name` ); }
    if ( 'args' in c && !( Array.isArray( c.args ) && c.args.every( argOk ) ) ) { e.push( `${w}.args: numbers, strings, booleans, null, { "$vector": [x, y] }, { "$ref": <as or model path> } or { "$phet": <a plain path below window.phet> } only` ); }
  } );
  return e;
}
/**
 * Problems of a model-to-display mapping `{ transform: { sx, sy, ox?, oy? } | mvtNode, frame? }` (V13 list rows, pool matchNear):
 * `transform` maps a model point into `frame`'s local coordinates (default the screen view), `mvtNode` names a node whose
 * modelViewTransform does it (into `frame`, default that node itself, where a CanvasNode paints).
 * @param {any} m @param {string} where @param {Set<string>} nodeIds @returns {string[]}
 */
export function mappingProblems( m, where, nodeIds ) {
  const e = [];
  const hasT = 'transform' in m, hasM = 'mvtNode' in m;
  if ( hasT === hasM ) { e.push( `${where}: give exactly one of "transform" { sx, sy, ox, oy } or "mvtNode"` ); }
  if ( hasT && !( isObj( m.transform ) && finite( m.transform.sx ) && finite( m.transform.sy ) && [ 'ox', 'oy' ].every( k => !( k in m.transform ) || finite( m.transform[ k ] ) ) && Object.keys( m.transform ).every( k => [ 'sx', 'sy', 'ox', 'oy' ].includes( k ) ) ) ) { e.push( `${where}.transform must be { sx, sy, ox?, oy? } numbers` ); }
  if ( hasM && !nodeIds.has( m.mvtNode ) ) { e.push( `${where}.mvtNode must be a known node` ); }
  if ( 'frame' in m && !nodeIds.has( m.frame ) ) { e.push( `${where}.frame must be a known node` ); }
  return e;
}
/** The operation kinds V15 insists on; an inapplicable one is listed with `na: "<reason>"` instead of being left out. */
export const REQUIRED_OPS = Object.freeze( [ 'drag', 'tab-order', 'focus-highlight', 'home-back', 'screens', 'reset-all', 'pause', 'zoom', 'resize', 'touch', 'pinch', 'view-switch', 'no-cover' ] );
export const OTHER_OPS = Object.freeze( [ 'click', 'keyboard', 'hitbox' ] );
const SAFE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray( v );
const finite = v => typeof v === 'number' && Number.isFinite( v );

// ---- readers shared by the kit (browser) and the checks (node): what a per-screen value means --------------------------------------------
/** The turn-around mode of one screen entry: its own `orbit` when it has one, else the top-level one. @param {any} truth @param {any} [screen] @returns {'none'|'observe'|'interactive'} */
export const screenOrbit = ( truth, screen ) => ( screen && screen.orbit ) || truth.orbit;
/** True when some screen allows 「돌려 보기」 (the toggle then has the button, shown screen by screen). @param {any} truth */
export const anyOrbit = truth => truth.orbit !== 'none' || ( truth.screens || [] ).some( s => s && s.orbit && s.orbit !== 'none' );
/**
 * The toggle placement of one screen entry: its own `toggle` when it has one, else the top-level one; on a tall display its `portrait`,
 * on a phone held sideways its `landscape`, in 「돌려 보기」 (`mode` 'orbit') that place's `orbit`.
 * @param {any} truth @param {any} [screen] @param {boolean|string} [form] - the display form (placeForm): 'portrait' (or true), 'landscape', 'landscape-small', 'wide' (or false)
 * @param {string|null} [mode] @returns {{ corner: string, dx?: number, dy?: number }}
 */
export const screenToggle = ( truth, screen, form = false, mode = null ) => {
  const base = ( screen && screen.toggle ) || truth.toggle || { corner: 'top-left', dx: 0, dy: 0 };
  // `toggle.portrait` / `toggle.landscape` (on the screen's toggle or the top-level one): the place on a tall display (a phone held
  // upright) / on a short wide one (a phone held sideways); without one the base place stands
  const key = form === true || form === 'portrait' ? 'portrait' : form === 'landscape' || form === 'landscape-small' ? 'landscape' : null;
  const own = key ? base[ key ] || ( truth.toggle && truth.toggle[ key ] ) : null;
  // `landscape.small` (round 12): the place of a SHORT phone held sideways (display height <= SMALL_LANDSCAPE_MAX_HEIGHT: 667x375, 740x360,
  // 568x320), inside the landscape place in force; without one that landscape place stands
  const place = ( form === 'landscape-small' && own && own.small ) || own || base;
  // `orbit` (inside the place in force: the top-level toggle, a screen's, or a portrait block): the place while 「돌려 보기」 is active
  // (its back button and caption stack more extras by the toggle, so the fixed place may cover a control there). A whole place of
  // its own (corner required), not merged; a place without `orbit` is used in both modes
  return mode === 'orbit' && place.orbit ? place.orbit : place;
};
/** The sides of the 「보기」 button a collapsed toggle's choices may open on (`collapse: { side }`, round 14). */
/**
 * Round 15: the largest `objects[].minCover` (css px²): the V15 no-cover default (an object counts as covered from 4 cells of 4 px = 64 px²
 * under one kit box, tools/check-scene-ops.mjs OBJECT_COVER). A row may only make its object count from LESS (a 3-5 px planet), never loosen it.
 */
export const MIN_COVER_MAX = 64;
export const PICK_SIDES = Object.freeze( [ 'left', 'right', 'up', 'down' ] );
/** The widest a `concepts` place may let a 「개념도」 label grow (css px): `maxWidth` is validated against this range. */
export const CONCEPT_WIDTH_RANGE = Object.freeze( [ 40, 600 ] );
/** The 「개념도」 labels' own place in force (`concepts` of the toggle place screenToggle gives), or null (they stack by the toggle). @param {any} truth @param {any} [screen] @param {boolean} [portrait] @param {string|null} [mode] */
export const screenConcepts = ( truth, screen, form = false, mode = null ) => screenToggle( truth, screen, form, mode ).concepts || null;
/** True for a tall display (a phone held upright): the kit's portrait variants (`portraitZoom`, `orbitView.portrait`, `toggle.portrait`) apply. @param {{ width: number, height: number }} r */
export const isPortrait = r => !!r && r.height > r.width * 1.15;
/** The tallest display (css px) that counts as a phone held sideways (844x390, 740x360, 568x320; a laptop window is taller). */
export const LANDSCAPE_MAX_HEIGHT = 500;
/** True for a phone held sideways: not tall, and at most LANDSCAPE_MAX_HEIGHT high (`toggle.landscape` applies). @param {{ width: number, height: number }} r */
export const isLandscapePhone = r => !!r && !isPortrait( r ) && r.height <= LANDSCAPE_MAX_HEIGHT;
/** The display form the toggle place is chosen for: 'portrait', 'landscape' (a phone held sideways) or 'wide'. @param {{ width: number, height: number }} r */
export const displayForm = r => ( isPortrait( r ) ? 'portrait' : isLandscapePhone( r ) ? 'landscape' : 'wide' );
/**
 * The tallest display (css px) of a phone held sideways that takes `toggle.landscape.small` (round 12): 667x375, 740x360 and 568x320, not
 * 844x390. PhET scales its layout by the display height there (1024x618 layout bounds), so these displays leave the least room above and
 * below the sim's controls.
 */
export const SMALL_LANDSCAPE_MAX_HEIGHT = 375;
/**
 * The form the toggle place is chosen for: displayForm, with 'landscape-small' for a phone held sideways whose display is at most
 * SMALL_LANDSCAPE_MAX_HEIGHT high. @param {{ width: number, height: number }} r
 */
export const placeForm = r => { const f = displayForm( r ); return f === 'landscape' && r.height <= SMALL_LANDSCAPE_MAX_HEIGHT ? 'landscape-small' : f; };
/**
 * The 「돌려 보기」 starting view and turn centre for a display: `orbitView`, with `orbitView.portrait` (and `portraitZoom`) on a tall one.
 * A screen entry's own `orbitView` overrides the top-level one field by field (its `portrait` block too), so one screen may start closer
 * or turn around another point.
 * @param {any} truth @param {boolean} portrait @param {any} [screen] - the truth.screens row shown now
 */
export const orbitViewFor = ( truth, portrait, screen ) => {
  const base = truth.orbitView || {}, own = ( screen && screen.orbitView ) || {};
  const v = { ...base, ...own, ...( base.portrait || own.portrait ? { portrait: { ...( base.portrait || {} ), ...( own.portrait || {} ) } } : {} ) };
  const p = portrait && v.portrait ? v.portrait : {};
  return { yaw: p.yaw ?? v.yaw, pitch: p.pitch ?? v.pitch, zoom: p.zoom ?? ( ( portrait && v.portraitZoom ) || v.zoom ), targetX: p.targetX ?? v.targetX ?? 0, targetY: p.targetY ?? v.targetY ?? 0,
    // the zoom range (a portrait block may set its own: a phone view framed tight around the apparatus must not zoom it off screen)
    ...( ( p.zoomMin ?? v.zoomMin ) !== undefined ? { zoomMin: p.zoomMin ?? v.zoomMin } : {} ), ...( ( p.zoomMax ?? v.zoomMax ) !== undefined ? { zoomMax: p.zoomMax ?? v.zoomMax } : {} ),
    // the pitch range of the turn (a portrait block may narrow it on its own: a phone view whose low pitch puts the camera under the bench)
    ...( ( p.pitchMin ?? v.pitchMin ) !== undefined ? { pitchMin: p.pitchMin ?? v.pitchMin } : {} ), ...( ( p.pitchMax ?? v.pitchMax ) !== undefined ? { pitchMax: p.pitchMax ?? v.pitchMax } : {} ),
    // the point zooming in goes toward (round 10; a portrait block may set its own): world px like targetX / targetY
    ...( ( p.zoomPivot ?? v.zoomPivot ) !== undefined ? { zoomPivot: p.zoomPivot ?? v.zoomPivot } : {} ) };
};
/**
 * The 「개념도」 labels shown on screen `index`: a row with `screen` only there, a row without it on every screen. A row with
 * `when: { read | viewPath, equals }` only while the named model / view value (kit.read, a readPaths or viewPaths name) equals `equals`:
 * `read( name )` gives that value (a scalar copy); without a reader such rows are left out. Labels name what the 3D draws, so the
 * caller passes none in 2D.
 * @param {any} truth @param {number} index @param {( name: string ) => any} [read] @returns {string[]}
 */
export const conceptsFor = ( truth, index, read ) => ( truth.derived || [] ).filter( d => d && d.concept && ( !( 'screen' in d ) || d.screen === index ) && ( !d.when || ( !!read && whenHolds( d.when, read ) ) ) ).map( d => d.concept );
/** True when a `when` condition holds for the reader `read( name )`: the value equals `equals` (scalars, `{ x, y }` compared by parts). @param {{ read?: string, viewPath?: string, equals: any }} w @param {( name: string ) => any} read */
export const whenHolds = ( w, read ) => {
  let v;
  try { v = read( w.read || w.viewPath ); } catch { return false; }
  const e = w.equals;
  if ( v && typeof v === 'object' && e && typeof e === 'object' ) { return [ 'x', 'y', 'z' ].every( k => ( k in e ) === ( k in v ) && ( !( k in e ) || v[ k ] === e[ k ] ) ); }
  return v === e;
};
/** The node ids of a truth object row (`node` is one id or a list of ids: a coil drawn as a back and a front PhET node). @param {any} row @returns {string[]} */
export const nodeIdsOf = row => ( Array.isArray( row && row.node ) ? row.node : [ row && row.node ] );

/**
 * Problems in a truth.json (empty = valid).
 * @param {any} t
 * @param {{ id?: string, deriveExports?: string[] }} [o] - deriveExports: names the sim's derive.mjs exports (cross-checked with `derived`)
 * @returns {string[]}
 */
export function validateTruth( t, o = {} ) {
  const e = [];
  if ( !isObj( t ) ) { return [ 'truth.json must be an object' ]; }
  if ( t.schemaVersion !== TRUTH_SCHEMA_VERSION ) { e.push( `schemaVersion must be ${TRUTH_SCHEMA_VERSION}` ); }
  if ( o.id && t.simId !== o.id ) { e.push( `simId must be ${JSON.stringify( o.id )}, got ${JSON.stringify( t.simId )}` ); }
  if ( !ORBIT_KINDS.includes( t.orbit ) ) { e.push( `orbit must be one of ${ORBIT_KINDS.join( ', ' )}` ); }
  // orbitView (top level, and per screen entry: the same shape, overriding field by field on that screen)
  const orbitViewProblems = ( v, where ) => {
    if ( !isObj( v ) ) { return [ `${where} must be an object { yaw, pitch, zoom, portraitZoom, targetX, targetY }` ]; }
    const out = [];
    for ( const k of [ 'yaw', 'pitch', 'zoom', 'portraitZoom', 'targetX', 'targetY', 'zoomMin', 'zoomMax', 'pitchMin', 'pitchMax' ] ) { if ( k in v && !finite( v[ k ] ) ) { out.push( `${where}.${k} must be a number` ); } }
    // zoomMin / zoomMax: this scene's 「돌려 보기」 zoom range (a large scene keeps the camera outside itself; default 0.45 to 2.6)
    const zMin = v.zoomMin, zMax = v.zoomMax;
    if ( ( 'zoomMin' in v && !( zMin > 0 ) ) || ( 'zoomMax' in v && !( zMax > 0 ) ) || ( finite( zMin ) && finite( zMax ) && zMin > zMax ) ) { out.push( `${where}.zoomMin / zoomMax must be positive and zoomMin <= zoomMax` ); }
    // pitchMin / pitchMax (rad, round 8): this scene's 「돌려 보기」 pitch range, inside the kit's own (PITCH_RANGE), pitchMin < pitchMax;
    // also in the portrait block (the phone view only). The start pitch is clamped into it as well
    const pitchProblems = ( q, at ) => {
      const bad = [];
      for ( const k of [ 'pitchMin', 'pitchMax' ] ) { if ( finite( q[ k ] ) && ( q[ k ] < PITCH_RANGE[ 0 ] || q[ k ] > PITCH_RANGE[ 1 ] ) ) { bad.push( `${at}.${k} must lie in the kit's pitch range ${PITCH_RANGE[ 0 ]} to ${PITCH_RANGE[ 1 ]}` ); } }
      return bad;
    };
    out.push( ...pitchProblems( v, where ) );
    // zoomPivot { x, y } (world px, round 10): zooming in below the start zoom moves toward this point (it keeps its place on screen)
    const pivotProblems = ( q, at ) => ( 'zoomPivot' in q && !( isObj( q.zoomPivot ) && finite( q.zoomPivot.x ) && finite( q.zoomPivot.y ) && Object.keys( q.zoomPivot ).length === 2 ) ? [ `${at}.zoomPivot must be { x, y } (world px)` ] : [] );
    out.push( ...pivotProblems( v, where ) );
    if ( 'portrait' in v ) {
      const p = v.portrait;
      if ( !isObj( p ) ) { out.push( `${where}.portrait must be an object { yaw, pitch, zoom, targetX, targetY, pitchMin, pitchMax } (used on a tall display)` ); }
      else {
        for ( const k of Object.keys( p ) ) { if ( k === 'zoomPivot' ) { continue; } if ( ![ 'yaw', 'pitch', 'zoom', 'targetX', 'targetY', 'pitchMin', 'pitchMax', 'zoomMin', 'zoomMax' ].includes( k ) || !finite( p[ k ] ) ) { out.push( `${where}.portrait.${k}: only yaw, pitch, zoom, targetX, targetY, pitchMin, pitchMax, zoomMin, zoomMax numbers (and zoomPivot)` ); } }
        out.push( ...pivotProblems( p, `${where}.portrait` ) );
        out.push( ...pitchProblems( p, `${where}.portrait` ) );
        // a portrait zoom range: positive, and (merged with the top level's) zoomMin <= zoomMax
        const pzMin = p.zoomMin ?? v.zoomMin, pzMax = p.zoomMax ?? v.zoomMax;
        if ( ( 'zoomMin' in p && !( p.zoomMin > 0 ) ) || ( 'zoomMax' in p && !( p.zoomMax > 0 ) ) || ( finite( pzMin ) && finite( pzMax ) && pzMin > pzMax ) ) { out.push( `${where}.portrait.zoomMin / zoomMax must be positive and zoomMin <= zoomMax` ); }
      }
    }
    // the range in force on each display (the portrait block's own values over the top level's) must not be empty
    for ( const [ q, at ] of [ [ v, where ], ...( isObj( v.portrait ) ? [ [ { pitchMin: v.portrait.pitchMin ?? v.pitchMin, pitchMax: v.portrait.pitchMax ?? v.pitchMax }, `${where}.portrait` ] ] : [] ) ] ) {
      if ( finite( q.pitchMin ) && finite( q.pitchMax ) && !( q.pitchMin < q.pitchMax ) ) { out.push( `${at}: pitchMin must be below pitchMax` ); }
    }
    for ( const k of Object.keys( v ) ) { if ( ![ 'yaw', 'pitch', 'zoom', 'portraitZoom', 'targetX', 'targetY', 'zoomMin', 'zoomMax', 'pitchMin', 'pitchMax', 'zoomPivot', 'portrait' ].includes( k ) ) { out.push( `${where}: unknown key ${JSON.stringify( k )}` ); } }
    return out;
  };
  if ( 'orbitView' in t ) { e.push( ...orbitViewProblems( t.orbitView, 'orbitView' ) ); }
  if ( 'genuine3d' in t && typeof t.genuine3d !== 'boolean' ) { e.push( 'genuine3d must be a boolean' ); }
  if ( 'projection' in t && ![ 'perspective', 'ortho' ].includes( t.projection ) ) { e.push( 'projection must be perspective or ortho' ); }
  // quality: { minPixelRatio }: the scene's pixel-ratio floor under load (a cheap scene that copies PhET's thin line art)
  if ( 'quality' in t && !( isObj( t.quality ) && Object.keys( t.quality ).every( k => k === 'minPixelRatio' ) && finite( t.quality.minPixelRatio ) && t.quality.minPixelRatio >= 0.5 && t.quality.minPixelRatio <= 3 ) ) { e.push( 'quality must be { minPixelRatio: a number from 0.5 to 3 }' ); }
  // fraction / anchor: shared by a toggle place and its `concepts` place
  const placeProblems = ( g, where, nodeIds ) => {
    const out = [ 'dx', 'dy' ].filter( k => k in g && !finite( g[ k ] ) ).map( k => `${where}.${k} must be a number` );
    if ( 'fraction' in g && !( isObj( g.fraction ) && finite( g.fraction.x ) && finite( g.fraction.y ) && g.fraction.x >= 0 && g.fraction.x <= 1 && g.fraction.y >= 0 && g.fraction.y <= 1 && Object.keys( g.fraction ).length === 2 ) ) { out.push( `${where}.fraction must be { x, y } between 0 and 1 (of the display rectangle)` ); }
    if ( 'anchor' in g ) {
      const a = g.anchor;
      // { nav: screens|brand|phet|home, place: left|right, gap? }: beside a navigation-bar part, horizontally (any toggle);
      // { node, place: above|below|left|right, gap? }: next to one of the screen's nodes (a screen entry's toggle only)
      if ( isObj( a ) && 'nav' in a ) {
        if ( ![ 'screens', 'brand', 'phet', 'home' ].includes( a.nav ) || ![ 'left', 'right' ].includes( a.place ) || ( 'gap' in a && !finite( a.gap ) ) || Object.keys( a ).some( k => ![ 'nav', 'place', 'gap' ].includes( k ) ) ) { out.push( `${where}.anchor must be { nav: screens|brand|phet|home, place: left|right, gap? }` ); }
      }
      else if ( !nodeIds ) { out.push( `${where}.anchor goes on a screen entry's toggle (it names one of that screen's nodes), or names a navigation-bar part with "nav"` ); }
      else if ( !isObj( a ) || !nodeIds.has( a.node ) || ![ 'above', 'below', 'left', 'right' ].includes( a.place ) || ( 'gap' in a && !finite( a.gap ) ) || Object.keys( a ).some( k => ![ 'node', 'place', 'gap' ].includes( k ) ) ) { out.push( `${where}.anchor must be { node: <known node>, place: above|below|left|right, gap? }` ); }
      if ( 'fraction' in g ) { out.push( `${where}: anchor and fraction do not go together` ); }
    }
    return out;
  };
  // toggle: corner + dx/dy; `fraction: { x, y }` puts the corner point at that fraction of the display instead of its corner (then dx/dy
  // only); a SCREEN's toggle may have `anchor: { node, place: above|below|left|right, gap? }`: the toggle sits next to that truth node's
  // box, wherever the layout puts it (phone layouts move controls; fixed px offsets do not follow)
  // level: 'base' (top-level or a screen's toggle), 'portrait' / 'landscape' (its place on a tall display / on a phone held sideways),
  // 'small' (a landscape place's `small`: a short phone held sideways), 'orbit' (the 「돌려 보기」 place of any of them)
  // tall: the place is used on a phone only (a portrait or landscape block, or the orbit place inside one)
  const toggleProblems = ( g, where, level = 'base', nodeIds = null, tall = false ) => {
    if ( !isObj( g ) || !CORNERS.includes( g.corner ) ) { return [ `${where}.corner must be one of ${CORNERS.join( ', ' )}` ]; }
    const out = placeProblems( g, where, nodeIds );
    if ( 'portrait' in g ) { out.push( ...( level !== 'base' ? [ `${where}.portrait cannot nest` ] : toggleProblems( g.portrait, `${where}.portrait`, 'portrait', nodeIds, true ) ) ); } // the place on a tall display
    if ( 'landscape' in g ) { out.push( ...( level !== 'base' ? [ `${where}.landscape cannot nest` ] : toggleProblems( g.landscape, `${where}.landscape`, 'landscape', nodeIds, true ) ) ); } // the place on a phone held sideways
    // small (round 12): inside a landscape place only, the place of a short phone held sideways (placeForm 'landscape-small'); a whole
    // place like the others (its own orbit, concepts, back, compact), no portrait / landscape / small inside it
    if ( 'small' in g ) { out.push( ...( level !== 'landscape' ? [ `${where}.small goes only in a landscape place (toggle.landscape.small: the place of a phone held sideways at most ${SMALL_LANDSCAPE_MAX_HEIGHT} px high)` ] : toggleProblems( g.small, `${where}.small`, 'small', nodeIds, true ) ) ); }
    if ( 'orbit' in g ) { out.push( ...( level === 'orbit' ? [ `${where}.orbit cannot nest` ] : toggleProblems( g.orbit, `${where}.orbit`, 'orbit', nodeIds, tall ) ) ); } // the place while 「돌려 보기」 is active
    const known = [ 'corner', 'dx', 'dy', 'portrait', 'landscape', 'small', 'orbit', 'fraction', 'anchor', 'extras', 'concepts', 'compact', 'maxWidth', 'size', 'back', 'info', 'caption', 'collapse' ];
    // collapse (round 13, a phone place): the toggle is one 「보기」 button (toggleSize square) that opens the three choices; true puts them
    // beside the button, a place { corner, dx?, dy?, fraction? | anchor? } puts them there (bsshs-semiconductor 568x320: a 44 px strip free)
    if ( 'collapse' in g ) {
      const c = g.collapse, cw = `${where}.collapse`;
      if ( !tall ) { out.push( `${cw} goes in a portrait place or a landscape place (or their small / orbit): V14 and V15 press the toggle's choices on the wide page` ); }
      // round 14: the choices always open right beside the button (the kit picks the side with room); { side } only chooses the side. The
      // round-13 place keys (corner, dx, dy, fraction, anchor) are still accepted so that a truth written for round 13 loads, but the kit
      // IGNORES them (a menu that opened 150 px away was not read as the button's): drop them
      if ( c === true ) { /* beside the button, the side with room */ }
      else if ( !isObj( c ) ) { out.push( `${cw} must be true or { side: ${PICK_SIDES.join( '|' )} }` ); }
      else {
        if ( 'side' in c && !PICK_SIDES.includes( c.side ) ) { out.push( `${cw}.side must be one of ${PICK_SIDES.join( ', ' )}` ); }
        if ( 'corner' in c && !CORNERS.includes( c.corner ) ) { out.push( `${cw}.corner must be one of ${CORNERS.join( ', ' )} (ignored since round 14: drop it)` ); }
        out.push( ...placeProblems( c, cw, nodeIds ) );
        for ( const k of Object.keys( c ) ) { if ( ![ 'side', 'corner', 'dx', 'dy', 'fraction', 'anchor' ].includes( k ) ) { out.push( `${cw}: unknown key ${JSON.stringify( k )}` ); } }
      }
    }
    for ( const k of Object.keys( g ) ) { if ( !known.includes( k ) ) { out.push( `${where}: unknown key ${JSON.stringify( k )}` ); } }
    // extras: how the caption, back button and concept labels sit by the toggle: stacked (default) or in a row beside it
    if ( 'extras' in g && ![ 'stacked', 'beside' ].includes( g.extras ) ) { out.push( `${where}.extras must be "stacked" or "beside"` ); }
    // size (round 10): "small" draws the toggle's buttons as toggleSize squares (touch targets kept), "normal" (default) as before
    if ( 'size' in g && ![ 'normal', 'small' ].includes( g.size ) ) { out.push( `${where}.size must be "normal" or "small"` ); }
    // maxWidth (round 10): the widest the caption and the 「개념도」 labels stacked by the toggle may be (whole box, css px; they wrap)
    if ( 'maxWidth' in g && !( finite( g.maxWidth ) && g.maxWidth >= CONCEPT_WIDTH_RANGE[ 0 ] && g.maxWidth <= CONCEPT_WIDTH_RANGE[ 1 ] ) ) { out.push( `${where}.maxWidth must be a number of css px from ${CONCEPT_WIDTH_RANGE[ 0 ]} to ${CONCEPT_WIDTH_RANGE[ 1 ]}` ); }
    // compact: true folds the caption and the stacked 「개념도」 labels behind a small 「설명」 button (a phone's top band); a tall-display place only
    if ( 'compact' in g ) { if ( typeof g.compact !== 'boolean' ) { out.push( `${where}.compact must be a boolean` ); } else if ( !tall ) { out.push( `${where}.compact goes in a portrait place or a landscape place (toggle.portrait, toggle.landscape, toggle.landscape.small or their orbit): the checks read the caption and labels on the wide page` ); } }
    // info (round 12): where the 「설명」 button of a compact place sits: "toggle" in the toggle's own row, "back" (default) in the row of
    // 「고정 시점으로」 under it
    if ( 'info' in g ) { if ( ![ 'toggle', 'back' ].includes( g.info ) ) { out.push( `${where}.info must be "toggle" or "back"` ); } else if ( g.compact !== true ) { out.push( `${where}.info goes with compact: true in the same place (only a compact place has the 「설명」 button)` ); } }
    // back (round 12): the 「고정 시점으로」 / 「설명」 row's own place while this place is in force (not stacked by the toggle): corner, dx,
    // dy, fraction or anchor like a toggle
    if ( 'back' in g ) {
      const b = g.back, bw = `${where}.back`;
      if ( !isObj( b ) || !CORNERS.includes( b.corner ) ) { out.push( `${bw}.corner must be one of ${CORNERS.join( ', ' )}` ); }
      else {
        out.push( ...placeProblems( b, bw, nodeIds ) );
        for ( const k of Object.keys( b ) ) { if ( ![ 'corner', 'dx', 'dy', 'fraction', 'anchor' ].includes( k ) ) { out.push( `${bw}: unknown key ${JSON.stringify( k )}` ); } }
      }
    }
    // caption (round 13): the 「돌려 보기」 caption's own place while this place is in force (not stacked by the toggle): corner, dx, dy,
    // fraction or anchor like a toggle, maxWidth (css px, the widest it may grow; it wraps). Folded behind 「설명」 in a compact place as before
    // caption.page (round 14): { page: true } makes the opened caption the FIRST page of the paged 「개념도」 box (`concepts.page` in the
    // same place) instead of a box of its own, so it has no place keys (energy-forms-and-changes screen 1 568x320: no free cell for it)
    const capPaged = isObj( g.caption ) && 'page' in g.caption;
    if ( capPaged ) {
      const c = g.caption, cw = `${where}.caption`;
      if ( typeof c.page !== 'boolean' ) { out.push( `${cw}.page must be a boolean` ); }
      else if ( c.page && !( isObj( g.concepts ) && g.concepts.page === true ) ) { out.push( `${cw}.page goes where the same place has concepts.page: true (the caption opens as the first page of the paged 「개념도」 labels)` ); }
      if ( c.page === true ) { for ( const k of Object.keys( c ) ) { if ( k !== 'page' ) { out.push( `${cw}: a paged caption has no place of its own (it opens in the concepts box): drop ${JSON.stringify( k )}` ); } } }
    }
    if ( 'caption' in g && !( capPaged && g.caption.page === true ) ) {
      const c = g.caption, cw = `${where}.caption`;
      if ( !isObj( c ) || !CORNERS.includes( c.corner ) ) { out.push( `${cw}.corner must be one of ${CORNERS.join( ', ' )}` ); }
      else {
        out.push( ...placeProblems( c, cw, nodeIds ) );
        if ( 'maxWidth' in c && !( finite( c.maxWidth ) && c.maxWidth >= CONCEPT_WIDTH_RANGE[ 0 ] && c.maxWidth <= CONCEPT_WIDTH_RANGE[ 1 ] ) ) { out.push( `${cw}.maxWidth must be a number of css px from ${CONCEPT_WIDTH_RANGE[ 0 ]} to ${CONCEPT_WIDTH_RANGE[ 1 ]}` ); }
        for ( const k of Object.keys( c ) ) { if ( ![ 'corner', 'dx', 'dy', 'fraction', 'anchor', 'maxWidth', 'page' ].includes( k ) ) { out.push( `${cw}: unknown key ${JSON.stringify( k )}` ); } }
      }
    }
    // concepts: the 「개념도」 labels' own place while this place is in force (not stacked by the toggle): corner, dx, dy, fraction or
    // anchor like a toggle, maxWidth (css px, the widest a label may grow). A place without it stacks the labels by the toggle
    if ( 'concepts' in g ) {
      const c = g.concepts, cw = `${where}.concepts`;
      if ( !isObj( c ) || !CORNERS.includes( c.corner ) ) { out.push( `${cw}.corner must be one of ${CORNERS.join( ', ' )}` ); }
      else {
        out.push( ...placeProblems( c, cw, nodeIds ) );
        if ( 'maxWidth' in c && !( finite( c.maxWidth ) && c.maxWidth >= CONCEPT_WIDTH_RANGE[ 0 ] && c.maxWidth <= CONCEPT_WIDTH_RANGE[ 1 ] ) ) { out.push( `${cw}.maxWidth must be a number of css px from ${CONCEPT_WIDTH_RANGE[ 0 ]} to ${CONCEPT_WIDTH_RANGE[ 1 ]}` ); }
        // fold (round 12): true folds the labels in their own place behind the 「설명」 button of a compact place (they open there)
        if ( 'fold' in c ) { if ( typeof c.fold !== 'boolean' ) { out.push( `${cw}.fold must be a boolean` ); } else if ( c.fold && g.compact !== true ) { out.push( `${cw}.fold goes in a compact place (compact: true): the labels fold behind its 「설명」 button` ); } }
        // page (round 13): true shows the folded labels ONE AT A TIME when 「설명」 opens them; each label is a button whose last line reads
        // 「다음 › k/n」 and a press shows the next (a short phone held sideways with room for one label only: energy-forms-and-changes)
        if ( 'page' in c ) { if ( typeof c.page !== 'boolean' ) { out.push( `${cw}.page must be a boolean` ); } else if ( c.page && c.fold !== true ) { out.push( `${cw}.page goes with fold: true (the labels page through behind 「설명」)` ); } }
        for ( const k of Object.keys( c ) ) { if ( ![ 'corner', 'dx', 'dy', 'fraction', 'anchor', 'maxWidth', 'fold', 'page' ].includes( k ) ) { out.push( `${cw}: unknown key ${JSON.stringify( k )}` ); } }
      }
    }
    return out;
  };
  e.push( ...toggleProblems( t.toggle, 'toggle' ) );
  if ( !Array.isArray( t.screens ) || !t.screens.length ) { e.push( 'screens must be a non-empty array' ); }
  const seen = new Set();
  for ( const s of Array.isArray( t.screens ) ? t.screens : [] ) {
    const w = `screens[${s && s.index}]`;
    if ( !isObj( s ) || !Number.isInteger( s.index ) || s.index < 0 ) { e.push( `${w}: index must be an integer >= 0` ); continue; }
    if ( seen.has( s.index ) ) { e.push( `${w}: duplicate index` ); }
    seen.add( s.index );
    if ( 'orbit' in s && !ORBIT_KINDS.includes( s.orbit ) ) { e.push( `${w}.orbit must be one of ${ORBIT_KINDS.join( ', ' )} (it overrides the top-level orbit for this screen)` ); }
    if ( 'orbitView' in s ) { e.push( ...orbitViewProblems( s.orbitView, `${w}.orbitView` ) ); } // this screen's own 「돌려 보기」 start (overrides the top-level one field by field)
    // flatWhen: this screen is shown in 2D (the kit steps aside) while a model (`read`) or view (`viewPath`) value equals `equals`: a circuit's schematic view
    if ( 'flatWhen' in s ) {
      const f = s.flatWhen;
      if ( !isObj( f ) || ( 'read' in f ) === ( 'viewPath' in f ) || !( 'equals' in f ) || Object.keys( f ).some( k => ![ 'read', 'viewPath', 'equals' ].includes( k ) ) ) { e.push( `${w}.flatWhen must be { read: <readPaths name> | viewPath: <viewPaths name>, equals: <value> }` ); }
      else {
        const name = f.read || f.viewPath, key = f.read ? 'readPaths' : 'viewPaths';
        if ( !( isObj( s[ key ] ) && name in s[ key ] ) ) { e.push( `${w}.flatWhen: ${JSON.stringify( name )} is not a ${key} name of this screen` ); }
        if ( !( f.equals === null || [ 'number', 'string', 'boolean' ].includes( typeof f.equals ) ) ) { e.push( `${w}.flatWhen.equals must be a number, string, boolean or null` ); }
      }
    }
    if ( !isObj( s.readPaths ) ) { e.push( `${w}.readPaths must be an object` ); }
    if ( 'optional' in s && !( Array.isArray( s.optional ) && s.optional.every( n => typeof n === 'string' && ( ( isObj( s.readPaths ) && n in s.readPaths ) || ( isObj( s.viewPaths ) && n in s.viewPaths ) ) ) ) ) { e.push( `${w}.optional must be a list of readPaths names (paths that may be unresolved at screen entry without dropping the screen to 2D)` ); }
    for ( const [ n, p ] of Object.entries( s.readPaths || {} ) ) { if ( typeof p !== 'string' || !SAFE_PATH.test( p ) ) { e.push( `${w}.readPaths.${n}: not a plain property path (names and indices only, no calls)` ); } }
    // viewPaths: read-only paths below the SCREEN VIEW (kit.read gives them like readPaths; a name may not be in both)
    if ( 'viewPaths' in s ) {
      if ( !isObj( s.viewPaths ) ) { e.push( `${w}.viewPaths must be an object { name: "path below the screen view" }` ); }
      else { for ( const [ n, p ] of Object.entries( s.viewPaths ) ) { if ( typeof p !== 'string' || !SAFE_PATH.test( p ) ) { e.push( `${w}.viewPaths.${n}: not a plain property path` ); } if ( isObj( s.readPaths ) && n in s.readPaths ) { e.push( `${w}.viewPaths.${n}: the name is also a readPaths name` ); } } }
    }
    if ( !isObj( s.nodes ) ) { e.push( `${w}.nodes must be an object` ); }
    for ( const [ n, spec ] of Object.entries( s.nodes || {} ) ) {
      if ( !isObj( spec ) || !Array.isArray( spec.path ) || !spec.path.every( i => Number.isInteger( i ) && i >= 0 ) ) { e.push( `${w}.nodes.${n}.path must be an array of child indices` ); }
    }
    const nodeIds = new Set( Object.keys( s.nodes || {} ) );
    if ( 'toggle' in s ) { e.push( ...toggleProblems( s.toggle, `${w}.toggle`, 'base', nodeIds ) ); }
    for ( const h of s.hide || [] ) {
      if ( !nodeIds.has( h && h.node ) ) { e.push( `${w}.hide: unknown node ${JSON.stringify( h && h.node )}` ); }
      if ( !HIDE_MODES.includes( h && h.mode ) ) { e.push( `${w}.hide: mode must be one of ${HIDE_MODES.join( ', ' )}` ); }
      if ( h && 'enforce' in h && !( typeof h.enforce === 'boolean' && [ 'opacity', 'layer', 'visible' ].includes( h.mode ) ) ) { e.push( `${w}.hide: enforce must be a boolean on an opacity, layer or visible row` ); }
      // each: for every child of the node, the descendants at these child-index paths (a TrajectoryNode per projectile)
      if ( h && 'each' in h ) {
        if ( !( Array.isArray( h.each ) && h.each.length && h.each.every( q => Array.isArray( q ) && q.every( i => Number.isInteger( i ) && i >= 0 ) ) ) ) { e.push( `${w}.hide: each must be a non-empty list of child-index paths ([[0], [1, 2]])` ); }
        if ( ![ 'opacity', 'visible', 'self' ].includes( h.mode ) || h.enforce ) { e.push( `${w}.hide: each goes with mode opacity, visible or self (no enforce)` ); }
      }
      // fromChild: the children the sim appends to the node at run time, from that index on; match: the children that are instances of a
      // class (a plain "Name" or "namespace.Name" below window.phet); both every frame, with mode opacity, visible or self
      if ( h && 'fromChild' in h && !( Number.isInteger( h.fromChild ) && h.fromChild >= 0 && [ 'opacity', 'visible', 'self' ].includes( h.mode ) && !h.enforce && !( 'each' in h ) ) ) { e.push( `${w}.hide: fromChild must be an index >= 0 on an opacity, visible or self row (no enforce, no each)` ); }
      if ( h && 'match' in h && !( plainName( h.match ) && [ 'opacity', 'visible', 'self' ].includes( h.mode ) && !h.enforce && !( 'each' in h ) && !( 'fromChild' in h ) ) ) { e.push( `${w}.hide: match must be a class name ("CoinNode" or "namespace.CoinNode" below window.phet) on an opacity, visible or self row (no enforce, each or fromChild)` ); }
    }
    for ( const o of s.orbitHide || [] ) {
      // a node id, or { node, fromChild }: the children the sim appends to that node at run time, from that index on
      if ( isObj( o ) ) { if ( !nodeIds.has( o.node ) || !Number.isInteger( o.fromChild ) || o.fromChild < 0 || Object.keys( o ).some( k => ![ 'node', 'fromChild' ].includes( k ) ) ) { e.push( `${w}.orbitHide: an object row is { node: <known node>, fromChild: <index >= 0> }` ); } }
      else if ( !nodeIds.has( o ) ) { e.push( `${w}.orbitHide: unknown node ${JSON.stringify( o )}` ); }
    }
    for ( const y of s.pickYield || [] ) {
      if ( !isObj( y ) || !nodeIds.has( y.node ) || !Array.isArray( y.yieldTo ) || !y.yieldTo.length || !y.yieldTo.every( id => nodeIds.has( id ) ) ) { e.push( `${w}.pickYield: every row needs a known "node" and a non-empty "yieldTo" list of known nodes` ); }
      else if ( 'perChild' in y && typeof y.perChild !== 'boolean' ) { e.push( `${w}.pickYield: perChild must be a boolean (true: holes go into each child's own mouse/touch areas)` ); }
    }
    // pools: model lists whose elements the sim creates while it runs; the instance nodes are children of `parent`, matched by element
    const poolIds = new Set();
    for ( const p of s.pools || [] ) {
      const pw = `${w}.pools[${p && p.id}]`;
      if ( !isObj( p ) || typeof p.id !== 'string' || !/^[A-Za-z_][\w-]*$/.test( p.id ) ) { e.push( `${pw}: id must be a name (letters, digits, _ and -)` ); continue; }
      if ( poolIds.has( p.id ) ) { e.push( `${pw}: duplicate id` ); }
      poolIds.add( p.id );
      if ( typeof p.list !== 'string' || !SAFE_PATH.test( p.list ) ) { e.push( `${pw}.list must be a plain property path of a model list (names and indices only)` ); }
      // parent: one node or a non-empty list of nodes; with matchMap it may be left out (the view's map finds the node)
      const parents = Array.isArray( p.parent ) ? p.parent : 'parent' in p ? [ p.parent ] : [];
      if ( ( Array.isArray( p.parent ) && !p.parent.length ) || parents.some( id => !nodeIds.has( id ) ) || ( !parents.length && !( 'matchMap' in p ) ) ) { e.push( `${pw}.parent must be a known node or a list of known nodes (the layers whose children are the instances' 2D nodes)` ); }
      if ( 'match' in p && !plainName( p.match ) ) { e.push( `${pw}.match must be a plain dotted field name of the child node that holds its model element` ); }
      if ( 'optional' in p && typeof p.optional !== 'boolean' ) { e.push( `${pw}.optional must be a boolean` ); }
      if ( 'depth' in p && !( Number.isInteger( p.depth ) && p.depth >= 1 && p.depth <= 3 ) ) { e.push( `${pw}.depth must be 1, 2 or 3 (children, grandchildren, great-grandchildren of the parent)` ); }
      if ( 'matchMap' in p && !plainName( p.matchMap ) ) { e.push( `${pw}.matchMap must be a plain dotted path below the screen view of a Map from element to node` ); }
      if ( 'matchField' in p && !( isObj( p.matchField ) && plainName( p.matchField.node ) && plainName( p.matchField.el ) && Object.keys( p.matchField ).length === 2 ) ) { e.push( `${pw}.matchField must be { node: <field path of the child>, el: <field path of the element> }` ); }
      if ( 'matchNear' in p ) {
        const m = p.matchNear;
        if ( !isObj( m ) || !plainName( m.at ) ) { e.push( `${pw}.matchNear needs "at" (the element's position field) and a mapping` ); }
        else {
          e.push( ...mappingProblems( m, `${pw}.matchNear`, nodeIds ) );
          if ( 'maxPx' in m && !( finite( m.maxPx ) && m.maxPx > 0 ) ) { e.push( `${pw}.matchNear.maxPx must be a positive number` ); }
          for ( const k of Object.keys( m ) ) { if ( ![ 'at', 'transform', 'mvtNode', 'frame', 'maxPx' ].includes( k ) ) { e.push( `${pw}.matchNear: unknown key ${JSON.stringify( k )}` ); } }
        }
      }
      if ( [ 'match', 'matchMap', 'matchField', 'matchNear' ].filter( k => k in p ).length > 1 ) { e.push( `${pw}: give at most one of match, matchMap, matchField, matchNear` ); }
      for ( const k of Object.keys( p ) ) { if ( ![ 'id', 'list', 'parent', 'match', 'optional', 'depth', 'matchMap', 'matchField', 'matchNear' ].includes( k ) ) { e.push( `${pw}: unknown key ${JSON.stringify( k )}` ); } }
    }
    const objIds = new Set();
    for ( const r of s.objects || [] ) {
      const rw = `${w}.objects[${r && r.id}]`;
      if ( !isObj( r ) || typeof r.id !== 'string' || !r.id ) { e.push( `${rw}: id required` ); continue; }
      if ( objIds.has( r.id ) ) { e.push( `${rw}: duplicate id` ); }
      objIds.add( r.id );
      if ( 'list' in r ) {
        // a list row: the scene's points (kit.register points) against a MODEL list mapped to the display (canvas-painted particles)
        // list: a readPaths name, a viewPaths name (a view-owned list, read below the screen view) or a plain model path
        if ( typeof r.list !== 'string' || !( ( isObj( s.readPaths ) && r.list in s.readPaths ) || ( isObj( s.viewPaths ) && r.list in s.viewPaths ) || SAFE_PATH.test( r.list ) ) ) { e.push( `${rw}.list must be a readPaths name, a viewPaths name or a plain model path of a list` ); }
        if ( r.prop !== 'points' ) { e.push( `${rw}: a list row compares places: prop must be "points"` ); }
        if ( 'node' in r || 'pool' in r ) { e.push( `${rw}: a list row has no "node" or "pool" (the model list is the 2D side)` ); }
        if ( 'at' in r && !plainName( r.at ) ) { e.push( `${rw}.at must be a plain field path of the element's position` ); }
        if ( 'within' in r && !nodeIds.has( r.within ) ) { e.push( `${rw}.within must be a known node (only places inside its bounds count, on both sides)` ); }
        e.push( ...mappingProblems( r, rw, nodeIds ) );
      }
      else if ( 'pool' in r ) {
        // a pool row: every instance against the 2D node of its own model element (no `node`: the pool's parent holds them)
        if ( !poolIds.has( r.pool ) ) { e.push( `${rw}: pool ${JSON.stringify( r.pool )} is not a pools[].id of this screen` ); }
        if ( 'node' in r ) { e.push( `${rw}: a pool row has no "node" (each instance is compared with its own element's node)` ); }
      }
      else {
        const ids = Array.isArray( r.node ) ? r.node : [ r.node ];
        if ( Array.isArray( r.node ) && !r.node.length ) { e.push( `${rw}: node list is empty` ); }
        for ( const id of ids ) { if ( !nodeIds.has( id ) ) { e.push( `${rw}: unknown node ${JSON.stringify( id )}` ); } }
        if ( r.prop === 'points' && Array.isArray( r.node ) ) { e.push( `${rw}: a points row names one node (its children are the set)` ); }
        if ( r.ref === 'origin' && Array.isArray( r.node ) ) { e.push( `${rw}: ref origin needs one node (a union of nodes has no origin)` ); }
      }
      if ( 'prop' in r && !PROPS.includes( r.prop ) ) { e.push( `${rw}: prop must be one of ${PROPS.join( ', ' )}` ); }
      if ( r.prop === 'points' && 'relation' in r && r.relation !== 'equal' ) { e.push( `${rw}: a points row compares places: relation must be equal` ); }
      if ( ( r.prop || 'position' ) === 'position' && !REFS.includes( r.ref || 'center' ) ) { e.push( `${rw}: ref must be one of ${REFS.join( ', ' )}` ); }
      if ( 'relation' in r && !RELATIONS.includes( r.relation ) ) { e.push( `${rw}: relation must be one of ${RELATIONS.join( ', ' )}` ); }
      // grabMargin: PhET's INTENTIONAL grab margin of this (draggable) object for V15 hitbox: px, or "phet-dilation" (measured from PhET's own areas)
      // coverOk (round 12): this registered object (or every instance of this pool) is a background a kit box may lie on (projectile-data-lab's
      // field with its apron and wall): V15 no-cover with objects leaves it out and names it in the pass line
      if ( 'coverOk' in r && typeof r.coverOk !== 'boolean' ) { e.push( `${rw}: coverOk must be a boolean` ); }
      // minCover (round 15): V15 no-cover with objects counts this registered object (every instance of this pool) as covered from this many
      // css px² under one kit box instead of the default 64 (gravity-and-orbits: a 3-5 px planet under the opened 「설명」 labels passed)
      if ( 'minCover' in r && !( finite( r.minCover ) && r.minCover > 0 && r.minCover <= MIN_COVER_MAX ) ) { e.push( `${rw}: minCover must be a number of css px² above 0 and at most ${MIN_COVER_MAX} (the default; it only makes a small object count)` ); }
      if ( 'minCover' in r && r.coverOk === true ) { e.push( `${rw}: minCover and coverOk: true contradict (a background a kit box may cover has no cover threshold)` ); }
      if ( 'grabMargin' in r && !( r.grabMargin === 'phet-dilation' || ( finite( r.grabMargin ) && r.grabMargin >= 0 && r.grabMargin <= 60 ) ) ) { e.push( `${rw}: grabMargin must be a number of px (0 to 60) or "phet-dilation"` ); }
      // grabArea: { kind: "phet-bounds", node }: a PhET child of this object whose WHOLE box PhET makes grabbable on purpose (keplers-laws
      // CueingArrowsNode: mouseArea = localBounds.dilated( 3 ), gaps between the arrows included). V15 hitbox counts a grabbed cell in that
      // box (its own mouse area's box, else its bounds; only while it is shown) as seen
      if ( 'grabArea' in r && !( isObj( r.grabArea ) && r.grabArea.kind === 'phet-bounds' && nodeIds.has( r.grabArea.node ) && Object.keys( r.grabArea ).every( k => [ 'kind', 'node' ].includes( k ) ) ) ) { e.push( `${rw}: grabArea must be { kind: "phet-bounds", node: <known node> }` ); }
      if ( !finite( r.tol ) || r.tol < 0 ) { e.push( `${rw}: tol (client pixels, or the property's own unit) must be a number >= 0` ); }
    }
    for ( const [ n, id ] of Object.entries( s.controls || {} ) ) { if ( !nodeIds.has( id ) ) { e.push( `${w}.controls.${n}: unknown node ${JSON.stringify( id )}` ); } }
  }
  for ( const st of t.states || [] ) {
    if ( !isObj( st ) || typeof st.name !== 'string' || !( isObj( st.set ) || typeof st.case === 'string' || Array.isArray( st.add ) || 'call' in st || isObj( st.viewSet ) || 'click' in st ) ) { e.push( `states: ${JSON.stringify( st && st.name )} needs a name and a "set" object, an "add" list or a "case" name (or a "call" list, a "viewSet" object, a "click" node)` ); continue; }
    if ( 'call' in st ) { e.push( ...callProblems( st.call, `states ${JSON.stringify( st.name )}` ) ); }
    // click: a node id (or a list) of the state's screen(s) whose centre the checks click: a view-only choice (radio buttons of a view Property)
    if ( 'click' in st ) {
      const ids = Array.isArray( st.click ) ? st.click : [ st.click ];
      const on = ( t.screens || [] ).filter( s => isObj( s ) && ( !( 'screen' in st ) || s.index === st.screen ) );
      if ( !ids.length || !ids.every( id => typeof id === 'string' && on.length && on.every( s => isObj( s.nodes ) && id in s.nodes ) ) ) { e.push( `states ${JSON.stringify( st.name )}: click must name a node (or nodes) known on every screen the state applies to` ); }
    }
    // viewSet: Properties of the SCREEN VIEW (which electron model is drawn, a trace checkbox): a test write like set
    if ( 'viewSet' in st && !( isObj( st.viewSet ) && Object.keys( st.viewSet ).every( k => SAFE_PATH.test( k ) ) ) ) { e.push( `states ${JSON.stringify( st.name )}: viewSet must be an object of screen-view Property paths` ); }
    // optional `screen`: the state belongs to that screen only (its set paths or case exist only there)
    if ( 'screen' in st && !( t.screens || [] ).some( s => isObj( s ) && s.index === st.screen ) ) { e.push( `states: ${JSON.stringify( st.name )} has screen ${JSON.stringify( st.screen )}, which is not a screens[].index` ); }
    // `add`: elements created like a user would; such a state starts from the screen's reset (states stay independent)
    if ( 'add' in st ) { e.push( ...addProblems( st.add, `states ${JSON.stringify( st.name )}` ) ); if ( typeof st.case === 'string' ) { e.push( `states ${JSON.stringify( st.name )}: "add" and "case" do not go together (the reset would undo the case)` ); } }
    if ( 'reset' in st && typeof st.reset !== 'boolean' ) { e.push( `states ${JSON.stringify( st.name )}: reset must be a boolean` ); }
  }
  const deriveSeen = new Set();
  for ( const d of t.derived || [] ) {
    if ( !isObj( d ) || typeof d.export !== 'string' ) { e.push( 'derived: every row needs an "export" name' ); continue; }
    if ( 'screen' in d && !( t.screens || [] ).some( s => isObj( s ) && s.index === d.screen ) ) { e.push( `derived ${d.export}: screen ${JSON.stringify( d.screen )} is not a screens[].index` ); }
    deriveSeen.add( d.export );
    const hasCheck = typeof d.test === 'string' && d.test && isObj( d.trend );
    const hasConcept = typeof d.concept === 'string' && d.concept.trim().length > 0;
    if ( !hasCheck && !hasConcept ) { e.push( `derived.${d.export}: needs an independent "test" file AND a "trend", or a "concept" label` ); }
    // when: the concept label is shown only while a model (`read`: a readPaths name) or view (`viewPath`: a viewPaths name) value equals
    // `equals` (a scalar, or { x, y }): one concept per view inside one screen (rutherford's two models). The name must exist on every
    // screen the row applies to (its `screen`, else all screens)
    if ( 'when' in d ) {
      const w = d.when, scalar = v => v === null || [ 'number', 'string', 'boolean' ].includes( typeof v ) || ( isObj( v ) && [ 'x', 'y', 'z' ].some( k => k in v ) && Object.keys( v ).every( k => [ 'x', 'y', 'z' ].includes( k ) && finite( v[ k ] ) ) );
      if ( !isObj( w ) || ( 'read' in w ) === ( 'viewPath' in w ) || !( 'equals' in w ) || Object.keys( w ).some( k => ![ 'read', 'viewPath', 'equals' ].includes( k ) ) ) { e.push( `derived.${d.export}.when must be { read: <readPaths name> | viewPath: <viewPaths name>, equals: <value> }` ); }
      else if ( !hasConcept ) { e.push( `derived.${d.export}: "when" goes with a "concept" label` ); }
      else if ( !scalar( w.equals ) ) { e.push( `derived.${d.export}.when.equals must be a number, string, boolean, null or { x, y }` ); }
      else {
        const name = w.read || w.viewPath, key = w.read ? 'readPaths' : 'viewPaths';
        for ( const s of ( t.screens || [] ).filter( s => isObj( s ) && ( !( 'screen' in d ) || s.index === d.screen ) ) ) {
          if ( !( isObj( s[ key ] ) && name in s[ key ] ) ) { e.push( `derived.${d.export}.when: ${JSON.stringify( name )} is not a ${key} name of screens[${s.index}]` ); }
        }
      }
    }
    if ( isObj( d.trend ) && ![ 'increasing', 'decreasing', 'monotone' ].includes( d.trend.relation ) ) { e.push( `derived.${d.export}.trend.relation must be increasing, decreasing or monotone` ); }
  }
  for ( const name of o.deriveExports || [] ) { if ( !deriveSeen.has( name ) ) { e.push( `derive.mjs exports ${name} but truth.json "derived" has no row for it (V14)` ); } }
  const ops = new Set();
  for ( const op of t.operations || [] ) {
    if ( !isObj( op ) || ![ ...REQUIRED_OPS, ...OTHER_OPS ].includes( op.op ) ) { e.push( `operations: unknown op ${JSON.stringify( op && op.op )}` ); continue; }
    ops.add( op.op );
    if ( 'na' in op && ( typeof op.na !== 'string' || !op.na.trim() ) ) { e.push( `operations.${op.op}: na needs a reason` ); }
    if ( [ 'drag', 'click', 'touch' ].includes( op.op ) ) {
      if ( 'set' in op && !( isObj( op.set ) && Object.keys( op.set ).every( k => SAFE_PATH.test( k ) ) ) ) { e.push( `operations.${op.op}: set must be an object of model Property paths (applied to both pages before the input)` ); }
      if ( 'stepMs' in op && !( finite( op.stepMs ) && op.stepMs >= 0 ) ) { e.push( `operations.${op.op}: stepMs must be a number >= 0` ); }
    }
    if ( op.op === 'hitbox' ) {
      for ( const k of [ 'tolPx', 'maxShare', 'step' ] ) { if ( k in op && !( finite( op[ k ] ) && op[ k ] > 0 ) ) { e.push( `operations.hitbox: ${k} must be a positive number` ); } }
      for ( const v of op.views || [] ) { if ( !( isObj( v ) && [ 'fixed', 'orbit' ].includes( v.mode ) ) ) { e.push( 'operations.hitbox: views[] rows need mode fixed or orbit (and for orbit optional yaw, pitch, zoom)' ); } }
      for ( const q of op.poses || [] ) {
        if ( !( isObj( q ) && typeof q.name === 'string' && ( !( 'set' in q ) || isObj( q.set ) ) ) ) { e.push( 'operations.hitbox: poses[] rows need a name and an optional "set" object' ); continue; }
        if ( 'add' in q ) { e.push( ...addProblems( q.add, `operations.hitbox pose ${JSON.stringify( q.name )}` ) ); }
        if ( 'call' in q ) { e.push( ...callProblems( q.call, `operations.hitbox pose ${JSON.stringify( q.name )}` ) ); }
        if ( 'viewSet' in q && !( isObj( q.viewSet ) && Object.keys( q.viewSet ).every( k => SAFE_PATH.test( k ) ) ) ) { e.push( `operations.hitbox pose ${JSON.stringify( q.name )}: viewSet must be an object of screen-view Property paths` ); }
      }
    }
    // no-cover: poses (the start state, then each in order on the same page: set / add / call / viewSet / click / reset, `screen` limits
    // one to that screen), phones (the 390-wide display heights, default 844 and 740), landscape (a phone held sideways, default
    // [ [ 844, 390 ], [ 740, 360 ] ]), minPx (least overlap that counts, default 2)
    if ( op.op === 'no-cover' ) {
      if ( 'minPx' in op && !( finite( op.minPx ) && op.minPx > 0 ) ) { e.push( 'operations.no-cover: minPx must be a positive number' ); }
      // objects: true also tests the kit's boxes against the scene's registered 3D objects (as the --objects flag does)
      if ( 'objects' in op && typeof op.objects !== 'boolean' ) { e.push( 'operations.no-cover: objects must be a boolean' ); }
      if ( 'phones' in op && !( Array.isArray( op.phones ) && op.phones.length && op.phones.every( h => finite( h ) && h >= 400 ) ) ) { e.push( 'operations.no-cover: phones must be a list of display heights (css px, >= 400) for the 390-wide page' ); }
      // landscape: the sizes of a phone held sideways (default 844x390 and 740x360): [ width, height ] pairs, wider than tall, phone-sized
      if ( 'landscape' in op && !( Array.isArray( op.landscape ) && op.landscape.length && op.landscape.every( q => Array.isArray( q ) && q.length === 2 && q.every( finite ) && q[ 1 ] >= 300 && q[ 0 ] > q[ 1 ] * 1.15 && q[ 0 ] < 1024 ) ) ) {
        e.push( 'operations.no-cover: landscape must be a list of [ width, height ] sizes of a phone held sideways (css px, height >= 300, width > 1.15 x height and < 1024)' );
      }
      // states (round 11): names of truth `states` rows; after the start and the poses the kit's boxes are measured again in each (PhET
      // content that only a state shows: an energy legend, a readout that grows a row, a body moved along its path)
      if ( 'states' in op ) {
        if ( !( Array.isArray( op.states ) && op.states.length && op.states.every( n => typeof n === 'string' ) ) ) { e.push( 'operations.no-cover: states must be a non-empty list of truth "states" names' ); }
        else {
          if ( new Set( op.states ).size !== op.states.length ) { e.push( 'operations.no-cover: states names a state twice' ); }
          for ( const n of op.states ) { if ( !( t.states || [] ).some( st => isObj( st ) && st.name === n ) ) { e.push( `operations.no-cover: states names ${JSON.stringify( n )}, which is not a truth "states" name` ); } }
        }
      }
      for ( const q of op.poses || [] ) {
        const w = `operations.no-cover pose ${JSON.stringify( q && q.name )}`;
        if ( !( isObj( q ) && typeof q.name === 'string' && q.name !== 'start' ) ) { e.push( 'operations.no-cover: poses[] rows need a name (not "start")' ); continue; }
        for ( const k of Object.keys( q ) ) { if ( ![ 'name', 'screen', 'set', 'add', 'call', 'viewSet', 'click', 'reset' ].includes( k ) ) { e.push( `${w}: unknown key ${JSON.stringify( k )}` ); } }
        const on = ( t.screens || [] ).filter( sc => q.screen === undefined || sc.index === q.screen );
        if ( 'screen' in q && !on.length ) { e.push( `${w}: no screen ${JSON.stringify( q.screen )}` ); }
        if ( 'set' in q && !( isObj( q.set ) && Object.keys( q.set ).every( k => SAFE_PATH.test( k ) ) ) ) { e.push( `${w}: set must be an object of model Property paths` ); }
        if ( 'viewSet' in q && !( isObj( q.viewSet ) && Object.keys( q.viewSet ).every( k => SAFE_PATH.test( k ) ) ) ) { e.push( `${w}: viewSet must be an object of screen-view Property paths` ); }
        if ( 'add' in q ) { e.push( ...addProblems( q.add, w ) ); }
        if ( 'call' in q ) { e.push( ...callProblems( q.call, w ) ); }
        if ( 'click' in q ) {
          const ids = Array.isArray( q.click ) ? q.click : [ q.click ];
          if ( !ids.length || !ids.every( id => typeof id === 'string' && on.length && on.every( sc => isObj( sc.nodes ) && id in sc.nodes ) ) ) { e.push( `${w}: click must name a node (or nodes) known on every screen the pose applies to` ); }
        }
      }
    }
  }
  for ( const need of REQUIRED_OPS ) { if ( !ops.has( need ) ) { e.push( `operations: missing "${need}" (list it with na: "<reason>" when it does not apply)` ); } }
  return e;
}
