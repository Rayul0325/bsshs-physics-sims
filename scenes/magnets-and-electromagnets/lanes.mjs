// Depth lanes of the scene (a drawing choice: the PhET model is planar, every z here is invented). The model lets the bar magnet, the
// compass and the coils be dragged anywhere in the plane, also onto each other; a coil is a ring around its axis, so a rigid object that
// crosses the ring's rim must leave the plane z = 0 to stay clear of the wire. Each frame a movable object takes the depth nearest to
// its own lane that no wire point and no solid part of another object blocks. Pure functions (no DOM, no model access); the only
// three.js use is reading geometry bounding boxes in `partBoxes`. World frame = the followed layout frame, px, y up.
import { Box3, Matrix4 } from 'three';
import { SHEAR } from './derive.mjs';

/**
 * The wire centre line as a flat list of points (x, y, z, ...), at most `step` px apart.
 * @param {{ x: number, y: number, z: number }[][]} chains @param {number} [step] @returns {Float32Array}
 */
export function wirePoints( chains, step = 4 ) {
  const out = [];
  for ( const ch of chains ) {
    for ( let i = 0; i + 1 < ch.length; i++ ) {
      const a = ch[ i ], b = ch[ i + 1 ], n = Math.max( 1, Math.ceil( Math.hypot( b.x - a.x, b.y - a.y, b.z - a.z ) / step ) );
      for ( let k = 0; k < n; k++ ) { out.push( a.x + ( b.x - a.x ) * k / n, a.y + ( b.y - a.y ) * k / n, a.z + ( b.z - a.z ) * k / n ); }
    }
    const e = ch[ ch.length - 1 ]; out.push( e.x, e.y, e.z );
  }
  return Float32Array.from( out );
}

/**
 * Coil-local wire points placed in the world: a coil sits on the sheared stage (x' = x - SHEAR * k * z, k = 1 in 「고정」, 0 while turning)
 * and its group is moved by +SHEAR * k * lift in x, so a lift never moves its 「고정」 picture. Points in the coil's unsheared holder (the
 * wire ends) keep their x in both views.
 * @param {Float32Array} local @param {{ x: number, y: number }} pos - model position (y down) @param {number} lift @param {number} k
 * @param {boolean} [sheared] @returns {Float32Array}
 */
export function placeWire( local, pos, lift, k, sheared = true ) {
  const out = new Float32Array( local.length ), sh = sheared ? SHEAR * k : 0;
  for ( let i = 0; i < local.length; i += 3 ) {
    out[ i ] = pos.x + local[ i ] - sh * local[ i + 2 ];
    out[ i + 1 ] = -pos.y + local[ i + 1 ];
    out[ i + 2 ] = lift + local[ i + 2 ];
  }
  return out;
}

/** A whole coil's wire in the world: `p.loop` (sheared stage) and `p.leads` (unsheared holder). @param {{ loop: Float32Array, leads: Float32Array }} p */
export function placeCoil( p, pos, lift, k ) {
  const a = placeWire( p.loop, pos, lift, k ), b = placeWire( p.leads, pos, lift, k, false ), out = new Float32Array( a.length + b.length );
  out.set( a ); out.set( b, a.length );
  return out;
}

/**
 * Bounding boxes of every mesh below `group`, in the group's own frame (its own transform left out). Glass and other unpickable meshes
 * count: they are solid bodies too.
 * @param {any} group @returns {{ x1: number, x2: number, y1: number, y2: number, z1: number, z2: number }[]}
 */
export function partBoxes( group ) {
  const out = [], m = new Matrix4(), b = new Box3();
  group.traverse( o => {
    if ( !o.isMesh || !o.geometry ) { return; }
    if ( !o.geometry.boundingBox ) { o.geometry.computeBoundingBox(); }
    m.identity();
    for ( let n = o; n && n !== group; n = n.parent ) { n.updateMatrix(); m.premultiply( n.matrix ); }
    b.copy( o.geometry.boundingBox ).applyMatrix4( m );
    out.push( { x1: b.min.x, x2: b.max.x, y1: b.min.y, y2: b.max.y, z1: b.min.z, z2: b.max.z } );
  } );
  return out;
}

/** @param {ReturnType<typeof partBoxes>} boxes @returns {ReturnType<typeof partBoxes>} the boxes moved by (dx, dy, dz) */
export const moveBoxes = ( boxes, dx, dy, dz ) => boxes.map( b => ( { x1: b.x1 + dx, x2: b.x2 + dx, y1: b.y1 + dy, y2: b.y2 + dy, z1: b.z1 + dz, z2: b.z2 + dz } ) );

/**
 * Picture footprint of a movable object. `near(x, y, r)`: the point is within r of the footprint; `rect` = its axis-aligned bounds.
 * @param {number} cx @param {number} cy - centre (world, y up) @param {number} hx @param {number} hy - half sizes @param {number} [rot] - turn about z (rad)
 */
export function rectFootprint( cx, cy, hx, hy, rot = 0 ) {
  const c = Math.cos( rot ), s = Math.sin( rot );
  const ax = Math.abs( c ) * hx + Math.abs( s ) * hy, ay = Math.abs( s ) * hx + Math.abs( c ) * hy;
  return {
    rect: { x1: cx - ax, x2: cx + ax, y1: cy - ay, y2: cy + ay },
    near( x, y, r ) { const dx = x - cx, dy = y - cy; const u = c * dx + s * dy, v = -s * dx + c * dy; return Math.abs( u ) < hx + r && Math.abs( v ) < hy + r; }
  };
}

/** @param {number} cx @param {number} cy @param {number} rad */
export function discFootprint( cx, cy, rad ) {
  return { rect: { x1: cx - rad, x2: cx + rad, y1: cy - rad, y2: cy + rad }, near( x, y, r ) { return Math.hypot( x - cx, y - cy ) < rad + r; } };
}

/**
 * Centre depths at which an object (footprint `fp`, half depth `hd`) would touch wire points of radius `r`. A point blocks the depth
 * range where the 3D distance to the object's slab is below r: for a point at picture distance dxy from the footprint's edge, the
 * slab may come no nearer than sqrt(r^2 - dxy^2) in z (here dxy is taken as 0 inside the footprint grown by r: conservative).
 * @param {{ near: Function }} fp @param {number} hd @param {Float32Array} pts @param {number} r @param {number[][]} [out]
 */
export function blockedByWire( fp, hd, pts, r, out = [] ) {
  for ( let i = 0; i < pts.length; i += 3 ) {
    if ( fp.near( pts[ i ], pts[ i + 1 ], r ) ) { out.push( [ pts[ i + 2 ] - r - hd, pts[ i + 2 ] + r + hd ] ); }
  }
  return out;
}

/** Centre depths at which the object would overlap one of the boxes (picture overlap of the footprint's bounds and the box). */
export function blockedByBoxes( fp, hd, boxes, out = [] ) {
  const a = fp.rect;
  for ( const b of boxes ) {
    if ( a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1 ) { out.push( [ b.z1 - hd, b.z2 + hd ] ); }
  }
  return out;
}

/**
 * Lift (added to every point's z) at which wire A (points `a`, the mover) would touch wire B (`b`, fixed); both of radius r. Point pairs
 * nearer than 2r in the picture block lift - z_a + z_b +- sqrt((2r)^2 - dxy^2). B is binned on a picture grid so this stays linear.
 * @param {Float32Array} a @param {Float32Array} b @param {number} r @param {number[][]} [out]
 */
export function blockedWireWire( a, b, r, out = [] ) {
  const cell = 2 * r, grid = new Map(), key = ( i, j ) => i * 100003 + j;
  for ( let q = 0; q < b.length; q += 3 ) {
    const k = key( Math.floor( b[ q ] / cell ), Math.floor( b[ q + 1 ] / cell ) );
    let l = grid.get( k ); if ( !l ) { l = []; grid.set( k, l ); } l.push( q );
  }
  const d2 = cell * cell;
  for ( let p = 0; p < a.length; p += 3 ) {
    const ci = Math.floor( a[ p ] / cell ), cj = Math.floor( a[ p + 1 ] / cell );
    for ( let i = ci - 1; i <= ci + 1; i++ ) {
      for ( let j = cj - 1; j <= cj + 1; j++ ) {
        const l = grid.get( key( i, j ) ); if ( !l ) { continue; }
        for ( const q of l ) {
          const dx = a[ p ] - b[ q ], dy = a[ p + 1 ] - b[ q + 1 ], e = dx * dx + dy * dy;
          if ( e < d2 ) { const h = Math.sqrt( d2 - e ), c = b[ q + 2 ] - a[ p + 2 ]; out.push( [ c - h, c + h ] ); }
        }
      }
    }
  }
  return out;
}

/** Wire points (radius r) against boxes: the lift range in which a point of the mover would enter a box grown by r. */
export function blockedWireBoxes( a, r, boxes, out = [] ) {
  for ( const b of boxes ) {
    let lo = Infinity, hi = -Infinity;
    for ( let p = 0; p < a.length; p += 3 ) {
      if ( a[ p ] > b.x1 - r && a[ p ] < b.x2 + r && a[ p + 1 ] > b.y1 - r && a[ p + 1 ] < b.y2 + r ) {
        lo = Math.min( lo, b.z1 - r - a[ p + 2 ] ); hi = Math.max( hi, b.z2 + r - a[ p + 2 ] );
      }
    }
    if ( lo < hi ) { out.push( [ lo, hi ] ); }
  }
  return out;
}

/**
 * The depth nearest to `pref` inside [lo, hi] that no interval contains (intervals are open; `gap` px of air is kept). Ties go toward the
 * viewer. When nothing is free the preferred depth is kept (the caller's lane), so a scene never jumps for an impossible pose.
 * @param {number} pref @param {number[][]} intervals @param {number} [lo] @param {number} [hi] @param {number} [gap]
 * @returns {number}
 */
export function freeDepth( pref, intervals, lo = -Infinity, hi = Infinity, gap = 1 ) {
  const iv = intervals.map( ( [ a, b ] ) => [ a - gap, b + gap ] ).sort( ( p, q ) => p[ 0 ] - q[ 0 ] );
  const merged = [];
  for ( const v of iv ) { const m = merged[ merged.length - 1 ]; if ( m && v[ 0 ] <= m[ 1 ] ) { m[ 1 ] = Math.max( m[ 1 ], v[ 1 ] ); } else { merged.push( [ v[ 0 ], v[ 1 ] ] ); } }
  const inside = z => merged.some( ( [ a, b ] ) => z > a && z < b );
  const p = Math.min( hi, Math.max( lo, pref ) );
  if ( !inside( p ) ) { return p; }
  let best = null;
  for ( const [ a, b ] of merged ) {
    for ( const c of [ a, b ] ) {
      if ( c < lo || c > hi || inside( c ) ) { continue; }
      if ( best === null || Math.abs( c - pref ) < Math.abs( best - pref ) - 1e-9 || ( Math.abs( Math.abs( c - pref ) - Math.abs( best - pref ) ) <= 1e-9 && c > best ) ) { best = c; }
    }
  }
  return best === null ? pref : best;
}

/** Lift range in which mover boxes (at lift 0) would touch wire points of radius r or overlap fixed boxes. */
export function blockedBoxes( boxes, pts, r, fixed, out = [] ) {
  for ( const b of boxes ) {
    if ( pts ) {
      for ( let i = 0; i < pts.length; i += 3 ) {
        if ( pts[ i ] > b.x1 - r && pts[ i ] < b.x2 + r && pts[ i + 1 ] > b.y1 - r && pts[ i + 1 ] < b.y2 + r ) { out.push( [ pts[ i + 2 ] - r - b.z2, pts[ i + 2 ] + r - b.z1 ] ); }
      }
    }
    for ( const f of fixed ) { if ( b.x1 < f.x2 && b.x2 > f.x1 && b.y1 < f.y2 && b.y2 > f.y1 ) { out.push( [ f.z1 - b.z2, f.z2 - b.z1 ] ); } }
  }
  return out;
}

/**
 * Depth of a slab-shaped object (footprint `fp`, half depth `hd`): nearest to `pref`, not below `lo`, clear of the wires (radius r) and solids.
 * @param {{ near: Function, rect: object }} fp @param {number} hd @param {(Float32Array|null)[]} wires @param {number} r @param {object[]} solids @param {number} pref @param {number} lo
 */
export function slabDepth( fp, hd, wires, r, solids, pref, lo ) {
  const iv = blockedByBoxes( fp, hd, solids );
  for ( const w of wires ) { if ( w ) { blockedByWire( fp, hd, w, r, iv ); } }
  return freeDepth( pref, iv, lo );
}

/**
 * Lift of a coil that carries a supply on top (the electromagnet), against a fixed coil's wire and solids. First choice: the coil takes the
 * nearest clear depth (ties toward the viewer) and only its supply moves on by `tail` (toward or away from the viewer) where it would cut
 * the fixed wire or solids, the coil's wire ends leaning by `tail` to reach it; this holds only if the leaning wire ends are clear too. Otherwise coil and supply move together
 * (tail 0) to the nearest depth where both are clear. Depends on the pose only, so the answer never alternates between frames.
 * @param {{ pointsFor: (tail: number) => { loop: Float32Array, leads: Float32Array }, pos: {x:number,y:number}, k: number, supply: object[]|null, wire: Float32Array, solids: object[], r: number, lo: number, supplyLo: number }} o
 *   pointsFor: coil-local wire points for a given lean of the wire ends; supply: the supply's boxes in the world at lift 0 (or null);
 *   lo: lowest lift of the coil, supplyLo: lowest depth of the supply (both keep them in front of the needle sheet)
 * @returns {{ lift: number, tail: number }}
 */
export function suppliedCoilLift( o ) {
  const wireIv = tail => { const w = placeCoil( o.pointsFor( tail ), o.pos, 0, o.k ); return [ ...blockedWireWire( w, o.wire, o.r ), ...blockedWireBoxes( w, o.r, o.solids ) ]; };
  const iv0 = wireIv( 0 ), lift0 = freeDepth( 0, iv0, o.lo );
  if ( !o.supply ) { return { lift: lift0, tail: 0 }; }
  const supplyIv = blockedBoxes( o.supply, o.wire, o.r, o.solids );
  const tail = Math.round( 2 * ( freeDepth( lift0, supplyIv, o.supplyLo ) - lift0 ) ) / 2;
  if ( tail === 0 ) { return { lift: lift0, tail: 0 }; }
  const ivT = wireIv( tail ), clear = ( iv, z ) => !iv.some( ( [ a, b ] ) => z > a && z < b );
  if ( clear( ivT, lift0 ) && clear( supplyIv, lift0 + tail ) ) { return { lift: lift0, tail }; }
  return { lift: freeDepth( 0, [ ...iv0, ...supplyIv ], Math.max( o.lo, o.supplyLo ) ), tail: 0 };
}
