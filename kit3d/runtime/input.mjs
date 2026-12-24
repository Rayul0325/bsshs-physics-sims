// Pointer, touch and wheel input of the 「돌려 보기」 view. In 「고정」 the kit listens to nothing: the 3D canvas sits
// BEHIND the transparent sim display, so every pointer goes to the sim exactly as in the 2D build (this is why a fixed
// drag ends at the same coordinates as in 2D). While rotating, window capture listeners take the pointer:
//  - observe (default): the sim is not draggable; one finger/mouse rotates, two fingers/wheel zoom;
//  - interactive (truth.orbit): a press on a sim control passes through; a press on a registered draggable scene object
//    is raycast to the z=0 plane and bridged to the sim as synthetic pointer events at the 2D node's client position.
//    What is grabbed is what is SEEN: the ray runs against every visible pickable mesh (pickableMeshes), the nearest hit
//    decides, and only that hit's owner can be grabbed (an object behind a wire, or a field line, never is).
import { Raycaster, Vector2, Vector3, Plane } from 'three';

export const ORBIT_LIMITS = Object.freeze( { yaw: 1.35, pitchMin: -0.25, pitchMax: 1.3, zoomMin: 0.45, zoomMax: 2.6 } );
const clamp = ( v, lo, hi ) => Math.min( hi, Math.max( lo, v ) );

/**
 * The meshes under `root` that a viewer sees as solid things: every ancestor visible, the mesh itself visible, not
 * flagged `userData.noPick` (backdrop, shadows, halos, field lines) and not see-through (unless `userData.solidPick`). Shared by the orbit press
 * and by the check's id buffer, so "visible" means the same thing in both.
 * @param {any} root
 */
export function pickableMeshes( root ) {
  const solid = m => !m.transparent || ( m.opacity >= 0.9 && !m.map ); // a decal (textured, transparent) is part of the mesh below it
  const out = [];
  // `userData.solidPick` (on the mesh or an ancestor): a see-through part that IS the thing (a polarizer film, a water bucket's glass)
  // counts as solid: it is seen and grabbed like an opaque one
  const walk = ( o, forced ) => {
    if ( !o.visible || ( o.userData && o.userData.noPick ) ) { return; }
    const f = forced || !!( o.userData && o.userData.solidPick );
    if ( o.isMesh && o.material && ( f || solid( o.material ) ) ) { out.push( o ); }
    for ( const c of o.children ) { walk( c, f ); }
  };
  walk( root, false );
  return out;
}

/**
 * Who owns a mesh when the answer decides a press or a silhouette (V15 hitbox `pickMap`). The rule: a grabbable (draggable)
 * registration owns the whole object, so (1) a second `kit.register` of the same object never takes it away from a draggable and
 * (2) a mesh below a draggable belongs to that draggable even when a plain registration sits nearer to it; among draggables the
 * nearest ancestor wins, among plain registrations the nearest (the later registration of one object wins). The visibility and
 * value rows (V13) read their own id from `kit.report()`, not from here.
 * @param {Iterable<[ string, { object: any, draggable?: boolean } ]>} entries - the registry (id, registration)
 * @returns {(mesh: any) => string|null} the owning id, or null for a solid thing nobody registered
 */
export function pickOwners( entries ) {
  const byObject = new Map();
  for ( const [ id, r ] of entries ) {
    const prev = byObject.get( r.object );
    if ( prev && prev.draggable && !r.draggable ) { continue; }
    byObject.set( r.object, { id, draggable: !!r.draggable } );
  }
  return mesh => {
    let plain = null;
    for ( let n = mesh; n; n = n.parent ) {
      const o = byObject.get( n );
      if ( !o ) { continue; }
      if ( o.draggable ) { return o.id; }
      if ( plain === null ) { plain = o.id; }
    }
    return plain;
  };
}

/**
 * @param {{ world: any, display: any, getMode: () => string, interactive: boolean|(() => boolean),
 *           draggables: () => { id: string, object: any, anchor: any, node?: any, nodes?: any[] }[], target: { yaw: number, pitch: number, zoom: number } }} o
 *   interactive: whether the CURRENT screen lets the user grab scene objects while turning (truth `orbit: "interactive"`, per screen)
 *   zoomLimits (optional): () => { min, max } of this scene (truth orbitView.zoomMin / zoomMax)
 *   pitchLimits (optional): () => { min, max } of this scene (truth orbitView.pitchMin / pitchMax, the portrait block's on a phone)
 */
export function createInput( { world, display, getMode, interactive, draggables, target, zoomLimits, pitchLimits } ) {
  // pitchLimits(): the scene's own { min, max } (truth orbitView.pitchMin / pitchMax, its portrait block on a phone), else ORBIT_LIMITS
  const pl = () => { const q = pitchLimits ? pitchLimits() : null; return { min: q && Number.isFinite( q.min ) ? q.min : ORBIT_LIMITS.pitchMin, max: q && Number.isFinite( q.max ) ? q.max : ORBIT_LIMITS.pitchMax }; };
  // zoomLimits(): the scene's own { min, max } (truth orbitView.zoomMin / zoomMax: a large scene keeps the camera outside itself), else ORBIT_LIMITS
  const zl = () => { const z = zoomLimits ? zoomLimits() : null; return { min: z && Number.isFinite( z.min ) ? z.min : ORBIT_LIMITS.zoomMin, max: z && Number.isFinite( z.max ) ? z.max : ORBIT_LIMITS.zoomMax }; };
  const ray = new Raycaster();
  const ndc = new Vector2();
  const plane = new Plane( new Vector3( 0, 0, 1 ), 0 );
  const hit = new Vector3();
  const V2 = display.rootNode.translation.constructor; // scenery Vector2
  const touches = new Map();
  let pinch = null;
  let drag = null;

  const inKitUi = e => e.target && e.target.closest && e.target.closest( '[data-bsshs-kit="ui"]' );
  const setRay = e => {
    const r = world.canvas.getBoundingClientRect();
    ndc.set( ( ( e.clientX - r.left ) / r.width ) * 2 - 1, -( ( e.clientY - r.top ) / r.height ) * 2 + 1 );
    ray.setFromCamera( ndc, world.camera );
  };
  const planeHit = e => { setRay( e ); return ray.ray.intersectPlane( plane, hit ) ? hit.clone() : null; };
  const toClient = p => ( { x: world.view.left + world.view.W / 2 + p.x, y: world.view.top + world.view.H / 2 - p.y } );

  /** Is the press on a sim control (anything of the 2D tree that is not a registered draggable's node)? */
  const overSimControl = ( e, ownNodes ) => {
    const r = display.domElement.getBoundingClientRect();
    const p = new V2( e.clientX - r.left, e.clientY - r.top ), mouse = e.pointerType !== 'touch', touch = e.pointerType === 'touch';
    // Node.hitTest in newer scenery; the 2016 generation (charges-and-fields) only has the node's picker (trailUnderPoint)
    const trail = display.rootNode.hitTest ? display.rootNode.hitTest( p, mouse, touch ) : display.rootNode._picker.hitTest( p, mouse, touch );
    return !!trail && !trail.nodes.some( n => ownNodes.includes( n ) );
  };

  const synth = ( type, e, p ) => {
    const c = toClient( p );
    const ev = new PointerEvent( type, { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true,
      button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: c.x, clientY: c.y, view: window } );
    ev.__bsshsKit = true;
    display.domElement.dispatchEvent( ev );
  };

  const ownerOf = ( mesh, objs ) => objs.find( d => { for ( let n = mesh; n; n = n.parent ) { if ( n === d.object ) { return true; } } return false; } );

  /**
   * What a primary press at this point does in 「돌려 보기」: `control` (a sim control keeps it), `object` (a registered
   * draggable is grabbed: the nearest visible solid mesh under the pointer belongs to it) or `orbit` (rotate the camera).
   * @param {{ clientX: number, clientY: number, pointerType?: string }} e
   * @param {{ joining?: boolean }} [o]
   */
  const decide = ( e, { joining = false } = {} ) => {
    if ( !( typeof interactive === 'function' ? interactive() : interactive ) ) { return { kind: 'orbit' }; }
    const objs = draggables();
    if ( !joining && overSimControl( e, objs.flatMap( d => d.nodes || [ d.node ] ).filter( Boolean ) ) ) { return { kind: 'control' }; }
    setRay( e );
    const hits = ray.intersectObjects( pickableMeshes( world.root ), false );
    const d = hits.length ? ownerOf( hits[ 0 ].object, objs ) : null;
    const P = d && planeHit( e );
    return d && P ? { kind: 'object', id: d.id, anchor: d.anchor, P } : { kind: 'orbit' };
  };

  const onDown = e => {
    if ( getMode() !== 'orbit' || e.__bsshsKit || inKitUi( e ) ) { return; }
    const joining = e.pointerType === 'touch' && touches.size >= 1; // a second finger joins the running gesture (pinch), wherever it lands
    const act = decide( e, { joining } );
    if ( act.kind === 'control' ) { return; } // the sim's own control keeps the press
    e.stopImmediatePropagation(); e.preventDefault();
    // round 15: a press the kit would take (turn, grab) while the kit's open 「보기」 choices are shown only closes them (round-18 QA: this
    // window capture listener stopped the press before the toggle's own outside-tap listener on document, so in 「돌려 보기」 the choices
    // stayed open). Stopped here, the closing press turns nothing and grabs nothing (no drag starts). A press on a sim control (above) is
    // not stopped: the toggle's document listener closes the choices and the sim gets the press, as in 「고정」
    if ( api.closeOutside( e ) ) { return; }
    if ( e.pointerType === 'touch' ) {
      touches.set( e.pointerId, { x: e.clientX, y: e.clientY } );
      if ( touches.size === 2 ) { const [ a, b ] = [ ...touches.values() ]; pinch = { d0: Math.hypot( a.x - b.x, a.y - b.y ), z0: target.zoom }; drag = null; return; }
    }
    if ( act.kind === 'object' ) {
      drag = { type: 'object', id: e.pointerId, off: act.anchor.clone().sub( act.P ) };
      synth( 'pointerdown', e, act.anchor );
      return;
    }
    drag = { type: 'orbit', id: e.pointerId, x: e.clientX, y: e.clientY, yaw: target.yaw, pitch: target.pitch };
  };
  const onMove = e => {
    if ( getMode() !== 'orbit' || e.__bsshsKit ) { return; }
    if ( e.pointerType === 'touch' && touches.has( e.pointerId ) ) { touches.set( e.pointerId, { x: e.clientX, y: e.clientY } ); }
    if ( pinch && touches.size === 2 ) {
      const [ a, b ] = [ ...touches.values() ];
      target.zoom = clamp( pinch.z0 * pinch.d0 / ( Math.hypot( a.x - b.x, a.y - b.y ) || 1 ), zl().min, zl().max );
      e.stopImmediatePropagation(); return;
    }
    if ( !drag || drag.id !== e.pointerId ) { return; }
    e.stopImmediatePropagation(); e.preventDefault();
    if ( drag.type === 'orbit' ) {
      target.yaw = clamp( drag.yaw - ( e.clientX - drag.x ) * 0.006, -ORBIT_LIMITS.yaw, ORBIT_LIMITS.yaw );
      target.pitch = clamp( drag.pitch + ( e.clientY - drag.y ) * 0.006, pl().min, pl().max );
    }
    else { const P = planeHit( e ); if ( P ) { synth( 'pointermove', e, P.add( drag.off ) ); } }
  };
  const onUp = e => {
    if ( getMode() !== 'orbit' || e.__bsshsKit ) { return; }
    touches.delete( e.pointerId ); if ( touches.size < 2 ) { pinch = null; }
    if ( !drag || drag.id !== e.pointerId ) { return; }
    e.stopImmediatePropagation();
    if ( drag.type === 'object' ) { const P = planeHit( e ); if ( P ) { synth( 'pointerup', e, P.add( drag.off ) ); } }
    drag = null;
  };
  const onWheel = e => {
    if ( getMode() !== 'orbit' || inKitUi( e ) ) { return; }
    e.preventDefault();
    target.zoom = clamp( target.zoom * Math.exp( e.deltaY * 0.0012 ), zl().min, zl().max );
  };
  const onKey = e => { if ( getMode() === 'orbit' && e.key === 'Escape' ) { api.onEscape(); } };

  const opts = { capture: true };
  window.addEventListener( 'pointerdown', onDown, opts );
  window.addEventListener( 'pointermove', onMove, opts );
  window.addEventListener( 'pointerup', onUp, opts );
  window.addEventListener( 'pointercancel', onUp, opts );
  window.addEventListener( 'wheel', onWheel, { capture: true, passive: false } );
  window.addEventListener( 'keydown', onKey );
  const api = {
    onEscape() {},
    /** Round 15: closes the kit's open 「보기」 choices when this press is outside the kit; true when it did (boot wires the toggle's; called with the press). */
    closeOutside() { return false; },
    decide,
    dispose() {
      window.removeEventListener( 'pointerdown', onDown, opts ); window.removeEventListener( 'pointermove', onMove, opts );
      window.removeEventListener( 'pointerup', onUp, opts ); window.removeEventListener( 'pointercancel', onUp, opts );
      window.removeEventListener( 'wheel', onWheel, opts ); window.removeEventListener( 'keydown', onKey );
    }
  };
  return api;
}
