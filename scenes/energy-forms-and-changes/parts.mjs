// Parts used on both screens: energy-chunk tokens, the heater-cooler (bucket, flame, ice), the burner stand, glass beakers with
// their fluid, insulated cables. All sizes are layout px (the PhET screen's own units); every part is built in the stage of the
// frame that follows its 2D node, y up.
import {
  Group, Mesh, Vector2, Vector3, Matrix4, Quaternion, Color, CylinderGeometry, SphereGeometry, LatheGeometry, TorusGeometry, BoxGeometry,
  CircleGeometry, PlaneGeometry, InstancedMesh, MeshBasicMaterial, Texture, SRGBColorSpace, DynamicDrawUsage, DoubleSide, Object3D
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { imageColour } from './studio.mjs';
import { chunkFade } from './visibility.mjs';

export const CHUNK_TYPES = Object.freeze( [ 'THERMAL', 'ELECTRICAL', 'MECHANICAL', 'LIGHT', 'CHEMICAL' ] );

/**
 * Energy chunks as 3D tokens: one instanced mesh per energy type, faced with PhET's own chunk picture (the 「E」 tile of the
 * sim's legend), drawn over everything like the 2D layer they replace. `images` maps a type name to the image element.
 * update( records, toLayout, on, keep? ): records are the model's chunk list copies; a chunk shows when the model says it is
 * visible, the energy symbols are on and `keep( record )` (default: all) allows it (the systems screen drops chunks whose PhET
 * layer is faded out with its element). Tokens shrink with the chunk's depth as EnergyChunkNode fades it (chunkFade: z < 0 only).
 */
export function makeChunkTokens( st, parent, images, max = 400 ) {
  const { own } = st;
  const group = new Group(); group.name = 'energyChunks'; parent.add( group );
  const W = 19, D = 4; // ENERGY_CHUNK_WIDTH
  const geo = own( new RoundedBoxGeometry( W, W, D, 2, 1.2 ) );
  const meshes = {};
  for ( const type of CHUNK_TYPES ) {
    const img = images[ type ];
    if ( !img ) { continue; }
    const tex = own( new Texture( img ) ); tex.colorSpace = SRGBColorSpace; tex.needsUpdate = true;
    if ( img.complete === false ) { img.addEventListener( 'load', () => { tex.needsUpdate = true; } ); }
    const edge = imageColour( img, 0.05, 0.4, 0.15, 0.6 ) || st.col.surface;
    const face = own( new MeshBasicMaterial( { map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) );
    const side = own( new MeshBasicMaterial( { color: edge, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) );
    const m = new InstancedMesh( geo, [ side, side, side, side, face, face ], max );
    m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage( DynamicDrawUsage ); m.renderOrder = 30; m.userData.noPick = true;
    group.add( m ); meshes[ type ] = m;
  }
  const M = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
  let shown = 0;
  return {
    group,
    get shown() { return shown; },
    update( records, toLayout, on, keep = null ) {
      const counts = {};
      for ( const t of Object.keys( meshes ) ) { counts[ t ] = 0; }
      shown = 0;
      if ( on && Array.isArray( records ) ) {
        for ( const r of records ) {
          if ( !r || !r.visibleProperty || !r.positionProperty ) { continue; }
          if ( keep && !keep( r ) ) { continue; }
          const type = r.energyTypeProperty && r.energyTypeProperty.name;
          const m = meshes[ type ];
          if ( !m || counts[ type ] >= max ) { continue; }
          const fade = chunkFade( r.zPositionProperty || 0 );
          if ( fade <= 0.02 ) { continue; }
          const at = toLayout( r.positionProperty );
          p.set( at.x, -at.y, 0 ); s.setScalar( fade );
          M.compose( p, q, s );
          m.setMatrixAt( counts[ type ]++, M );
          shown++;
        }
      }
      for ( const [ t, m ] of Object.entries( meshes ) ) { m.count = counts[ t ]; m.instanceMatrix.needsUpdate = true; }
    }
  };
}

/** Lathe profile helper: [[r, y], ...] -> LatheGeometry. */
export const lathe = ( pts, seg = 48 ) => new LatheGeometry( pts.map( ( [ r, y ] ) => new Vector2( r, y ) ), seg );

/**
 * The heater-cooler bucket of sceneryPhet (HeaterCoolerBack/Front): a tapered steel pail, open at the top, built in the frame of
 * HeaterCoolerBack (local px of that node: the rim ellipse is centred at (cx, rimY) with half width rTop; the front of the
 * bottom rim at bottomY). Returns the group (stage y up).
 */
export function makeBucket( st, stage, { cx, rimY, rTop, rBottom, bottomY } ) {
  const { mesh, mat } = st;
  const g = new Group(); g.name = 'heaterCooler'; stage.add( g );
  const h = bottomY - rimY;
  const wall = 1.6;
  const body = lathe( [ [ rBottom - 6, 0 ], [ rBottom, 0.5 ], [ rBottom + 0.4, 3 ], [ rTop, h - 2 ], [ rTop + 1.6, h - 0.6 ], [ rTop + 1.6, h ], [ rTop - wall, h ], [ rTop - wall - 0.3, h - 2 ], [ rBottom - wall, 6 ], [ 0, 6 ] ], 64 );
  mesh( body, mat.brushed, g, new Vector3( cx, -bottomY, 0 ) );
  // burner inside: a dark grate at the bottom of the pail (the flame and the ice rise from it)
  mesh( new CylinderGeometry( rBottom - wall - 2, rBottom - wall - 2, 3, 40 ), mat.darkSteel, g, new Vector3( cx, -bottomY + 7.5, 0 ) );
  return g;
}

/**
 * Flame of the heater (three nested teardrops: tip, body, core) in the frame of PhET's flame image (local image px, size w x h,
 * flame base at the bottom of the image). The group's `flicker( t )` animates it slightly; scale is set by the caller.
 */
export function makeFlame( st, stage, w, h ) {
  const { own, mat } = st;
  const holder = new Group(); holder.name = 'flame'; stage.add( holder );
  const g = new Group(); g.position.set( 0, -h, 0 ); holder.add( g ); // origin at the flame base (bottom of PhET's picture)
  const drop = ( rw, hh ) => {
    const pts = [];
    for ( let i = 0; i <= 24; i++ ) { const t = i / 24; const r = rw * Math.sin( Math.PI * Math.pow( t, 0.62 ) ) * ( 1 - 0.35 * t ); pts.push( [ Math.max( 0.01, r ), t * hh ] ); }
    pts[ pts.length - 1 ][ 0 ] = 0.01;
    return lathe( pts, 32 );
  };
  const parts = [ [ 0.5, 1.0, mat.flameTip ], [ 0.4, 0.82, mat.flameOuter ], [ 0.24, 0.55, mat.flameCore ] ];
  const meshes = [];
  for ( const [ rw, hh, m ] of parts ) {
    const o = new Mesh( own( drop( w * rw, h * hh ) ), m ); o.position.set( w / 2, 0, 0 ); o.renderOrder = 4; o.userData.noPick = true; g.add( o ); meshes.push( o );
  }
  // a few side tongues
  for ( const [ dx, s ] of [ [ -0.22, 0.62 ], [ 0.24, 0.68 ], [ -0.05, 0.75 ] ] ) {
    const o = new Mesh( own( drop( w * 0.2, h * s ) ), mat.flameOuter ); o.position.set( w / 2 + dx * w, 0, dx * w * 0.4 ); o.renderOrder = 4; o.userData.noPick = true; g.add( o ); meshes.push( o );
  }
  holder.userData.flicker = t => { meshes.forEach( ( o, i ) => { o.scale.set( 1 + 0.04 * Math.sin( t * 9 + i * 1.7 ), 1 + 0.07 * Math.sin( t * 11 + i * 2.3 ), 1 ); } ); };
  /** keep the flame below `maxH` px above its base (something resting on the stand above it) */
  holder.userData.limit = maxH => { g.scale.y = Math.max( 0.05, Math.min( 1, maxH / h ) ); };
  return holder;
}

/** Ice cubes heaped in the frame of PhET's ice image (local image px w x h, heap base at the bottom of the image). */
export function makeIce( st, stage, w, h ) {
  const { own, mat, shadowed } = st;
  const holder = new Group(); holder.name = 'ice'; stage.add( holder );
  const g = new Group(); holder.add( g );
  const s = Math.min( w, h ) * 0.26;
  const geo = own( new RoundedBoxGeometry( s, s, s, 2, s * 0.18 ) );
  const spots = [ [ 0.2, 0.15, 0.1, 0.3 ], [ 0.42, 0.13, -0.15, -0.4 ], [ 0.64, 0.15, 0.12, 0.8 ], [ 0.82, 0.16, -0.05, -0.2 ], [ 0.32, 0.38, 0.05, 0.6 ], [ 0.55, 0.36, -0.08, -0.7 ], [ 0.74, 0.38, 0.1, 0.2 ], [ 0.44, 0.58, 0, -0.3 ], [ 0.62, 0.6, -0.04, 0.5 ] ];
  for ( const [ u, v, dz, rot ] of spots ) {
    const o = shadowed( new Mesh( geo, mat.ice ), true, false ); o.position.set( u * w, -h + v * h + s / 2, dz * w ); o.rotation.set( rot * 0.4, rot, rot * 0.3 ); o.userData.noPick = true; g.add( o );
  }
  const top = 0.6 * h + s * 1.2; // height of the heap above the bottom of the picture
  /** keep the heap below `maxH` px above the bottom of the picture: the heap sinks into the pail instead of poking through what rests above */
  holder.userData.limit = maxH => { g.position.y = Math.min( 0, maxH - top ); };
  return holder;
}

/**
 * Glass beaker standing at the stage origin (bottom centre), radius r, height h, with the fluid as a cylinder whose height the
 * caller sets (`setLevel( px )`) and an invisible solid stand-in (`proxy`) of the outer glass volume for picking.
 * `fluid` colour and alpha come from the model (the beaker's own fluidColor).
 */
export function makeBeaker( st, stage, { r, h, fluidColor, fluidAlpha } ) {
  const { mesh, mat, own, phys } = st;
  const g = new Group(); g.name = 'beaker'; stage.add( g );
  const glass = mesh( new CylinderGeometry( r, r, h, 72, 1, true ), mat.glass, g, new Vector3( 0, h / 2, 0 ) ); glass.castShadow = false; glass.renderOrder = 6; glass.userData.noPick = true;
  const inner = mesh( new CylinderGeometry( r - 2, r - 2, h - 1, 72, 1, true ), mat.glass, g, new Vector3( 0, h / 2 + 0.5, 0 ) ); inner.castShadow = false; inner.renderOrder = 6; inner.userData.noPick = true;
  const rim = mesh( new TorusGeometry( r - 1, 1.6, 10, 72 ), mat.glassRim, g, new Vector3( 0, h, 0 ) ); rim.rotation.x = Math.PI / 2; rim.castShadow = false; rim.renderOrder = 7; rim.userData.noPick = true;
  // Glass bottom and fluid floor sit a little ABOVE the floor line: the beaker's stage carries the squash of PhET's beaker ellipse,
  // which equals the bench's oblique slope, so a disc at y = 0 lies in the bench top's plane and the two z-fight (sawtooth at the
  // floor). The glass bottom spans y 0.3..0.9 and the fluid starts at FLOOR; a block resting in the beaker (same model y) keeps its
  // bottom at y = 0, hidden inside the 0.9 px glass. The fluid's top stays at the model level.
  const base = mesh( new CylinderGeometry( r, r - 0.6, 0.6, 72 ), mat.glassRim, g, new Vector3( 0, 0.6, 0 ) ); base.castShadow = false; base.renderOrder = 7; base.userData.noPick = true;
  const FLOOR = 1.2;
  // graduation marks on the left front of the glass (as on PhET's beaker), every 1/8 of the height
  const tickMat = own( new MeshBasicMaterial( { color: st.col.text, transparent: true, opacity: 0.55, depthWrite: false } ) );
  const theta = Math.PI * 0.8; // front-left of the glass (+z toward the viewer, -x left)
  for ( let i = 1; i < 10; i++ ) {
    const len = i % 2 ? 7 : 12;
    const t = new Mesh( own( new BoxGeometry( len, 1, 0.6 ) ), tickMat );
    const th = theta - ( len / 2 ) / r; // marks start at the same angle, like the 2D beaker's left-aligned ticks
    t.position.set( Math.cos( th ) * ( r + 0.4 ), h * i / 10, Math.sin( th ) * ( r + 0.4 ) ); t.rotation.y = -th + Math.PI / 2;
    t.renderOrder = 8; t.userData.noPick = true; g.add( t );
  }
  const fm = phys( fluidColor, { roughness: 0.15, transparent: true, opacity: Math.min( 0.9, fluidAlpha ), clearcoat: 0.6, depthWrite: false, envMapIntensity: 1.2 } );
  const fluid = new Mesh( own( new CylinderGeometry( r - 2.2, r - 2.2, 1, 72 ) ), fm ); fluid.renderOrder = 5; fluid.userData.noPick = true; g.add( fluid );
  const proxy = new Mesh( own( new CylinderGeometry( r + 0.5, r + 0.5, h, 48 ) ), mat.proxy ); proxy.position.y = h / 2; proxy.castShadow = false; proxy.name = 'beakerVolume'; g.add( proxy );
  let level = -1;
  return {
    group: g, fluid, proxy,
    setLevel( px ) {
      const v = Math.max( 0.5, Math.min( h - 1, px ) );
      if ( Math.abs( v - level ) < 0.05 ) { return; }
      level = v;
      const top = Math.max( v, FLOOR + 0.5 ), depth = top - FLOOR;
      fluid.scale.y = depth; fluid.position.y = FLOOR + depth / 2;
    }
  };
}

/** Cable (insulated wire) through layout-style points already in stage coordinates. */
export function cable( st, pts, radius = 3.2, m = st.mat.dark ) { return st.roundedTube( pts, 14, radius, m ); }

/** Utility: a lone Object3D holder. */
export const holder = name => { const o = new Object3D(); o.name = name; return o; };
export { Color, CircleGeometry, PlaneGeometry, DoubleSide, SphereGeometry };
