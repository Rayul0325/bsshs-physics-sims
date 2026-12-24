// 1:1 copy of PhET 2D paths into the 3D layer (keplers-laws). The 3D canvas lies under the whole PhET display, so PhET drawings
// that sit UNDER the bodies in 2D (the orbit ellipse, the swept-area sectors, axes, foci and division marks of the orbit layer;
// the cueing arrows around the planet) would be painted OVER the 3D spheres, and the opaque sectors would hide the sun. The scene
// hides those paints (truth.json hide rows) and this module draws the very same shapes, colours, line widths and dashes again in
// the 3D layer, below the spheres. It computes nothing about the orbit: every frame it reads the hidden node's own kite Shape, its
// fill / stroke and its transform. Text stays PhET 2D (never hidden, never copied).
import { trianglesArea } from './derive.mjs';
import { Group, Mesh, MeshBasicMaterial, BufferGeometry, BufferAttribute, Color, DoubleSide, ShapeUtils, Vector2, SRGBColorSpace } from 'three';

/** A scenery paint (Color with 0..255 channels, Property of one, CSS string) as { color, alpha }; null when there is none. */
export function paintOf( p, out = new Color() ) {
  if ( p === null || p === undefined ) { return null; }
  if ( typeof p === 'string' ) {
    const s = p.trim().toLowerCase();
    if ( s === 'transparent' || s === 'none' || s === '' ) { return null; }
    const m = /^rgba?\(([^)]+)\)$/.exec( s );
    if ( m ) { const v = m[ 1 ].split( ',' ).map( Number ); out.setRGB( v[ 0 ] / 255, v[ 1 ] / 255, v[ 2 ] / 255, SRGBColorSpace ); return { color: out, alpha: v.length > 3 ? v[ 3 ] : 1 }; }
    out.setStyle( s ); return { color: out, alpha: 1 };
  }
  if ( typeof p.r === 'number' && typeof p.g === 'number' ) { out.setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); return { color: out, alpha: typeof p.a === 'number' ? p.a : 1 }; }
  if ( p.value !== undefined && p.value !== p ) { return paintOf( p.value, out ); }
  return null; // gradients and patterns are not copied (none in the layers this scene copies)
}

/** Points along one kite segment: a straight segment gives its two ends, a curve is sampled every ~2 px (finer than a 3 px stroke). */
function segmentPoints( seg, first ) {
  const pts = [];
  let len = 0;
  try { len = seg.getArcLength ? seg.getArcLength() : 0; } catch ( e ) { len = 0; }
  if ( !Number.isFinite( len ) || len <= 0 ) { const b = seg.getBounds ? seg.getBounds() : null; len = b && b.isFinite() ? b.width + b.height : 10; }
  let n = Math.min( 720, Math.max( 2, Math.ceil( len / 2 ) ) );
  if ( seg.start && seg.end && Math.abs( len - Math.hypot( seg.end.x - seg.start.x, seg.end.y - seg.start.y ) ) < 1e-6 ) { n = 1; } // straight
  for ( let i = first ? 0 : 1; i <= n; i++ ) { const p = seg.positionAt( i / n ); pts.push( p.x, p.y ); }
  return pts;
}

/**
 * Polylines of a kite Shape in its own coordinates: [{ pts: number[] (x, y pairs), closed }].
 * @param {any} shape
 */
export function shapePolylines( shape ) {
  const out = [];
  for ( const sp of shape.subpaths || [] ) {
    const pts = [];
    ( sp.segments || [] ).forEach( ( seg, k ) => { const p = segmentPoints( seg, k === 0 || pts.length === 0 ); for ( let i = 0; i < p.length; i += 2 ) { const n = pts.length; if ( n >= 2 && Math.abs( pts[ n - 2 ] - p[ i ] ) < 1e-9 && Math.abs( pts[ n - 1 ] - p[ i + 1 ] ) < 1e-9 ) { continue; } pts.push( p[ i ], p[ i + 1 ] ); } } );
    if ( pts.length >= 4 ) { out.push( { pts, closed: !!sp.closed } ); }
  }
  return out;
}

/** Triangles of the filled polylines (each subpath on its own; the copied shapes have no holes). */
export function fillTriangles( lines, out ) {
  for ( const l of lines ) {
    const contour = [];
    for ( let i = 0; i < l.pts.length; i += 2 ) { contour.push( new Vector2( l.pts[ i ], l.pts[ i + 1 ] ) ); }
    if ( contour.length > 2 && contour[ 0 ].distanceTo( contour[ contour.length - 1 ] ) < 1e-9 ) { contour.pop(); }
    if ( contour.length < 3 ) { continue; }
    if ( ShapeUtils.isClockWise( contour ) ) { contour.reverse(); }
    const tris = ShapeUtils.triangulateShape( contour, [] );
    for ( const t of tris ) { for ( const i of t ) { out.push( contour[ i ].x, contour[ i ].y ); } }
  }
}

/** Splits a polyline by a canvas dash pattern (on, off, ...) into open pieces. */
function dashed( pts, closed, dash, offset ) {
  const P = pts.slice();
  if ( closed ) { P.push( pts[ 0 ], pts[ 1 ] ); }
  const total = dash.reduce( ( a, b ) => a + b, 0 );
  if ( !( total > 0 ) ) { return [ { pts: P, closed: false } ]; }
  const pieces = [];
  let k = 0, left = dash[ 0 ], on = true;
  let o = ( ( offset % total ) + total ) % total;
  while ( o > 0 ) { if ( o >= left ) { o -= left; k = ( k + 1 ) % dash.length; left = dash[ k ]; on = !on; } else { left -= o; o = 0; } }
  let cur = on ? [ P[ 0 ], P[ 1 ] ] : null;
  for ( let i = 2; i < P.length; i += 2 ) {
    let ax = P[ i - 2 ], ay = P[ i - 1 ];
    const bx = P[ i ], by = P[ i + 1 ];
    let seg = Math.hypot( bx - ax, by - ay );
    while ( seg > 1e-9 ) {
      const step = Math.min( seg, left ), t = step / seg;
      const nx = ax + ( bx - ax ) * t, ny = ay + ( by - ay ) * t;
      if ( on ) { cur.push( nx, ny ); }
      ax = nx; ay = ny; seg -= step; left -= step;
      if ( left <= 1e-9 ) {
        if ( on && cur && cur.length >= 4 ) { pieces.push( { pts: cur, closed: false } ); }
        k = ( k + 1 ) % dash.length; left = dash[ k ]; on = !on;
        cur = on ? [ ax, ay ] : null;
      }
    }
  }
  if ( on && cur && cur.length >= 4 ) { pieces.push( { pts: cur, closed: false } ); }
  return pieces;
}

/** Triangles of a stroke of width w along the polylines (miter joins up to canvas's limit 10, else bevel; butt or square caps). */
export function strokeTriangles( lines, w, cap, out ) {
  const hw = w / 2;
  for ( const l of lines ) {
    const P = [];
    for ( let i = 0; i < l.pts.length; i += 2 ) { P.push( [ l.pts[ i ], l.pts[ i + 1 ] ] ); }
    if ( l.closed && P.length > 2 && Math.hypot( P[ 0 ][ 0 ] - P[ P.length - 1 ][ 0 ], P[ 0 ][ 1 ] - P[ P.length - 1 ][ 1 ] ) < 1e-9 ) { P.pop(); }
    const n = P.length;
    if ( n < 2 ) { continue; }
    const dir = ( a, b ) => { const dx = b[ 0 ] - a[ 0 ], dy = b[ 1 ] - a[ 1 ], L = Math.hypot( dx, dy ) || 1; return [ dx / L, dy / L ]; };
    if ( !l.closed && cap === 'square' ) { // square caps lengthen both ends by half the width
      const d0 = dir( P[ 1 ], P[ 0 ] ), d1 = dir( P[ n - 2 ], P[ n - 1 ] );
      P[ 0 ] = [ P[ 0 ][ 0 ] + d0[ 0 ] * hw, P[ 0 ][ 1 ] + d0[ 1 ] * hw ]; P[ n - 1 ] = [ P[ n - 1 ][ 0 ] + d1[ 0 ] * hw, P[ n - 1 ][ 1 ] + d1[ 1 ] * hw ];
    }
    const left = [], right = [];
    for ( let i = 0; i < n; i++ ) {
      const prev = l.closed ? P[ ( i - 1 + n ) % n ] : P[ Math.max( 0, i - 1 ) ], next = l.closed ? P[ ( i + 1 ) % n ] : P[ Math.min( n - 1, i + 1 ) ];
      const dIn = i === 0 && !l.closed ? dir( P[ 0 ], P[ 1 ] ) : dir( prev, P[ i ] ), dOut = i === n - 1 && !l.closed ? dir( P[ n - 2 ], P[ n - 1 ] ) : dir( P[ i ], next );
      let mx = -( dIn[ 1 ] + dOut[ 1 ] ), my = dIn[ 0 ] + dOut[ 0 ];
      const ml = Math.hypot( mx, my );
      let scale = hw;
      const cos = ml < 1e-6 ? 0 : ( mx / ml ) * -dIn[ 1 ] + ( my / ml ) * dIn[ 0 ];
      if ( cos >= 0.1 ) { mx /= ml; my /= ml; scale = hw / cos; } // miter up to canvas's limit 10
      else { mx = -dIn[ 1 ]; my = dIn[ 0 ]; } // beyond it (or a full turn back) canvas bevels: no spike along the line
      left.push( [ P[ i ][ 0 ] + mx * scale, P[ i ][ 1 ] + my * scale ] ); right.push( [ P[ i ][ 0 ] - mx * scale, P[ i ][ 1 ] - my * scale ] );
    }
    const m = l.closed ? n : n - 1;
    for ( let i = 0; i < m; i++ ) {
      const j = ( i + 1 ) % n;
      out.push( left[ i ][ 0 ], left[ i ][ 1 ], right[ i ][ 0 ], right[ i ][ 1 ], left[ j ][ 0 ], left[ j ][ 1 ] );
      out.push( right[ i ][ 0 ], right[ i ][ 1 ], right[ j ][ 0 ], right[ j ][ 1 ], left[ j ][ 0 ], left[ j ][ 1 ] );
    }
  }
}

/** Centre of the bounding box of polylines after the matrix m (what scenery's transformed node bounds give). */
function boxCentre( lines, m ) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for ( const l of lines || [] ) {
    for ( let i = 0; i < l.pts.length; i += 2 ) {
      const x = m.m00() * l.pts[ i ] + m.m01() * l.pts[ i + 1 ] + m.m02(), y = m.m10() * l.pts[ i ] + m.m11() * l.pts[ i + 1 ] + m.m12();
      if ( x < x0 ) { x0 = x; } if ( x > x1 ) { x1 = x; } if ( y < y0 ) { y0 = y; } if ( y > y1 ) { y1 = y; }
    }
  }
  return { x: ( x0 + x1 ) / 2, y: ( y0 + y1 ) / 2 };
}

let shapeIds = new WeakMap(), nextShapeId = 1;
const shapeKey = s => { if ( !shapeIds.has( s ) ) { shapeIds.set( s, nextShapeId++ ); } const b = s.bounds || ( s.getBounds && s.getBounds() ); return `${shapeIds.get( s )}:${b ? [ b.minX, b.minY, b.maxX, b.maxY ].map( v => v.toFixed( 3 ) ).join( ',' ) : ''}`; };
const isTextNode = n => !!n && ( '_string' in n || 'stringProperty' in n || ( n.constructor && /text/i.test( n.constructor.name || '' ) && !n._shape ) );
const shapeOf = n => { try { return n.getShape ? n.getShape() : n._shape || null; } catch ( e ) { return null; } };

/**
 * Copies the hidden paint below `rootNode` into `group` (a Group whose local frame is `frameNode`'s local frame: y down, layout px).
 * @param {object} o
 * @param {any} o.rootNode - scenery node whose subtree is copied (the node itself included)
 * @param {any} o.frameNode - scenery node whose local coordinates `group` uses
 * @param {Group} o.group
 * @param {(n: any) => boolean} o.isHidden - the kit hides this node (kit.isHidden: a `children` row zeroes whole subtrees, so a hidden
 *   ancestor also marks everything below it as copied, see `hiddenAbove` in update)
 * @param {Set<any>} [o.selfHidden] - nodes hidden with mode `self` (their fill / stroke are nulled by the kit: `saved` keeps the originals)
 * @param {number} [o.renderOrder] - first renderOrder (each copied paint gets the next 1/1000)
 * @param {boolean} [o.pickable] - the copies are part of the object they hang under in the kit's seen / pick maps (the planet's
 *   cueing arrows: PhET drags the planet by them, so they are what the student sees to grab); otherwise they are `noPick` decoration
 */
export function createMirror( o ) {
  const selfHidden = o.selfHidden || new Set();
  const saved = new Map(); // self-hidden node -> { fill, stroke } as PhET set them (read before the kit nulls them)
  for ( const n of selfHidden ) { saved.set( n, { fill: n._fill !== undefined ? n._fill : n.fill, stroke: n._stroke !== undefined ? n._stroke : n.stroke } ); }
  /** @type {Map<string, { mesh: Mesh, key: string, used: boolean }>} */
  const items = new Map();
  const tmp = new Color();
  const zeroed = n => o.isHidden( n ) && n.opacity === 0;
  let lastCount = 0;
  const points = [], areas = [];
  const painted = new Set(); // nodes whose paint the copy drew in the last update
  const emptyBox = () => ( { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity } );
  const box = { collected: emptyBox(), tracked: emptyBox() };
  /** Grows a frame-coordinate box by the drawn triangle vertices (local xy) after the matrix m. */
  const grow = ( b, tri, m ) => {
    for ( let i = 0; i < ( tri || [] ).length; i += 2 ) {
      const x = m.m00() * tri[ i ] + m.m01() * tri[ i + 1 ] + m.m02(), y = m.m10() * tri[ i ] + m.m11() * tri[ i + 1 ] + m.m12();
      if ( x < b.x0 ) { b.x0 = x; } if ( x > b.x1 ) { b.x1 = x; } if ( y < b.y0 ) { b.y0 = y; } if ( y > b.y1 ) { b.y1 = y; }
    }
  };

  function makeItem() {
    const g = new BufferGeometry();
    g.setAttribute( 'position', new BufferAttribute( new Float32Array( 0 ), 3 ) );
    const mesh = new Mesh( g, new MeshBasicMaterial( { side: DoubleSide, toneMapped: false, depthWrite: true } ) );
    mesh.frustumCulled = false; mesh.userData.noPick = !o.pickable; mesh.matrixAutoUpdate = false;
    o.group.add( mesh );
    return { mesh, key: '', used: false };
  }

  /** One paint (fill or stroke) of node n: geometry in n's local coords, n -> frame matrix on the mesh. */
  function paint( id, n, kind, shape, p, alpha, m, order ) {
    let it = items.get( id );
    if ( !it ) { it = makeItem(); items.set( id, it ); }
    it.used = true;
    const style = kind === 'stroke' ? [ n.lineWidth, n.lineCap, ( n.lineDash || [] ).join( ',' ), n.lineDashOffset ].join( '|' ) : '';
    const key = `${kind}|${shapeKey( shape )}|${style}`;
    if ( key !== it.key ) {
      it.key = key;
      const lines = shapePolylines( shape ), tri = [];
      it.lines = lines;
      it.tri = tri;
      if ( kind === 'fill' ) { fillTriangles( lines, tri ); }
      else {
        const dash = n.lineDash || [];
        const pieces = dash.length ? lines.flatMap( l => dashed( l.pts, l.closed, dash.length % 2 ? dash.concat( dash ) : dash, n.lineDashOffset || 0 ) ) : lines;
        strokeTriangles( pieces, n.lineWidth || 1, n.lineCap || 'butt', tri );
      }
      it.area = kind === 'fill' ? trianglesArea( tri ) : 0;
      const pos = new Float32Array( tri.length / 2 * 3 );
      for ( let i = 0, j = 0; i < tri.length; i += 2, j += 3 ) { pos[ j ] = tri[ i ]; pos[ j + 1 ] = tri[ i + 1 ]; pos[ j + 2 ] = 0; }
      it.mesh.geometry.setAttribute( 'position', new BufferAttribute( pos, 3 ) );
      it.mesh.geometry.computeBoundingSphere();
    }
    const mat = it.mesh.material;
    mat.color.copy( p.color );
    const a = alpha * p.alpha;
    const transparent = a < 0.999;
    if ( mat.transparent !== transparent ) { mat.transparent = transparent; mat.needsUpdate = true; }
    mat.opacity = a;
    it.mesh.renderOrder = ( o.renderOrder || 0 ) + order * 0.001;
    // scenery Matrix3 (a b c / d e f) -> 4x4 in the frame's coordinates
    it.mesh.matrix.set( m.m00(), m.m01(), 0, m.m02(), m.m10(), m.m11(), 0, m.m12(), 0, 0, 1, 0, 0, 0, 0, 1 );
    it.mesh.matrixWorldNeedsUpdate = true;
    it.mesh.visible = true;
  }

  return {
    /** Walks the subtree again and updates the copies. Returns the number of copied paints. */
    update() {
      for ( const it of items.values() ) { it.used = false; }
      points.length = 0; areas.length = 0; painted.clear(); box.collected = emptyBox(); box.tracked = emptyBox();
      const frameInv = o.frameNode.getLocalToGlobalMatrix().inverted();
      let order = 0;
      const walk = ( n, path, alpha, hiddenAbove ) => {
        if ( !n.visible ) { return; }
        const z = zeroed( n );
        const a = alpha * ( z ? 1 : n.opacity );
        const hid = hiddenAbove || z;
        if ( !isTextNode( n ) && ( hid || selfHidden.has( n ) ) ) {
          const shape = ( n._fill !== undefined || n._stroke !== undefined ) ? shapeOf( n ) : null;
          if ( shape && shape.subpaths && shape.subpaths.length ) {
            const sv = saved.get( n );
            const fill = paintOf( sv ? sv.fill : n._fill, tmp.clone() ), stroke = paintOf( sv ? sv.stroke : n._stroke, tmp.clone() );
            if ( fill || stroke ) {
              const m = frameInv.timesMatrix( n.getLocalToGlobalMatrix() );
              painted.add( n );
              if ( fill ) { paint( `${path}|f`, n, 'fill', shape, fill, a, m, order++ ); }
              if ( stroke && n.lineWidth > 0 ) { paint( `${path}|s`, n, 'stroke', shape, stroke, a, m, order++ ); }
              if ( fill && o.collectPoints && o.collectPoints( n ) ) {
                const it = items.get( `${path}|f` );
                points.push( boxCentre( it.lines, m ) );
                areas.push( it.area * Math.abs( m.m00() * m.m11() - m.m01() * m.m10() ) ); // the node -> frame matrix scales areas by |det|
                grow( box.collected, it.tri, m );
              }
              if ( o.boxNodes && o.boxNodes.has( n ) ) { for ( const k of [ 'f', 's' ] ) { const it = items.get( `${path}|${k}` ); if ( it && it.used ) { grow( box.tracked, it.tri, m ); } } }
            }
          }
        }
        n.children.forEach( ( c, i ) => walk( c, `${path}/${i}`, a, hid ) );
      };
      walk( o.rootNode, 'r', 1, false );
      let count = 0;
      for ( const it of items.values() ) { if ( !it.used ) { it.mesh.visible = false; } else { count++; } }
      lastCount = count;
      return count;
    },
    get count() { return lastCount; },
    /** Frame-local centres of the copied fills that `collectPoints` selected (V13 `points` rows). */
    points: () => points.slice(),
    /**
     * Frame-coordinate box { x0, y0, x1, y1 } of the triangles this module builds for `node` and its non-text descendants (fill and
     * stroke, the same shapePolylines / fillTriangles / strokeTriangles path that makes the drawn meshes), whether or not the copy is
     * on screen now. V13 compares it with the node's own bounds, so every copied path's geometry is checked against PhET's node.
     */
    draws( node ) { const has = n => painted.has( n ) || n.children.some( has ); return !!node && has( node ); },
    measure( node ) {
      // scenery's node bounds are boxes of boxes: a node's local bounds are its own paint's box united with each visible child's local
      // box carried through the child's matrix (as a box), and the global bounds are that box carried through the global matrix.
      // The same is done here with the copy's own triangles, so a rotated orbit (whose boxes grow) is compared like for like.
      const boxThrough = ( bx, m ) => {
        const out = emptyBox();
        if ( !( bx.x1 >= bx.x0 ) ) { return out; }
        grow( out, [ bx.x0, bx.y0, bx.x1, bx.y0, bx.x1, bx.y1, bx.x0, bx.y1 ], m );
        return out;
      };
      const unite = ( u, bx ) => { u.x0 = Math.min( u.x0, bx.x0 ); u.y0 = Math.min( u.y0, bx.y0 ); u.x1 = Math.max( u.x1, bx.x1 ); u.y1 = Math.max( u.y1, bx.y1 ); };
      const ident = { m00: () => 1, m01: () => 0, m02: () => 0, m10: () => 0, m11: () => 1, m12: () => 0 };
      const localBox = n => {
        const b = emptyBox();
        if ( !isTextNode( n ) ) {
          const shape = ( n._fill !== undefined || n._stroke !== undefined ) ? shapeOf( n ) : null;
          if ( shape && shape.subpaths && shape.subpaths.length ) {
            const sv = saved.get( n ), fill = paintOf( sv ? sv.fill : n._fill ), stroke = paintOf( sv ? sv.stroke : n._stroke );
            const lines = shapePolylines( shape ), tri = [];
            if ( fill ) { fillTriangles( lines, tri ); }
            // the box of the undashed stroke: scenery's node bounds do not shrink for dash gaps, and the dash is a style of the same line
            if ( stroke && n.lineWidth > 0 ) { strokeTriangles( lines, n.lineWidth, n.lineCap || 'butt', tri ); }
            grow( b, tri, ident );
          }
        }
        for ( const c of n.children ) { unite( b, boxThrough( localBox( c ), c.matrix ) ); } // scenery counts invisible children too
        return b;
      };
      const frameInv = o.frameNode.getLocalToGlobalMatrix().inverted();
      return boxThrough( localBox( node ), frameInv.timesMatrix( node.getLocalToGlobalMatrix() ) );
    },
    /** Frame-coordinate areas of the copied fills that `collectPoints` selected (the drawn triangles, after the node's transform). */
    areas: () => areas.slice(),
    /** Frame-coordinate boxes { x0, y0, x1, y1 } of the drawn triangles: `collected` (collectPoints fills), `tracked` (boxNodes paints). */
    boxes: () => ( { collected: { ...box.collected }, tracked: { ...box.tracked } } ),
    dispose() {
      for ( const it of items.values() ) { it.mesh.geometry.dispose(); it.mesh.material.dispose(); o.group.remove( it.mesh ); }
      items.clear();
    }
  };
}

/** Test hook: forget shape ids (not used at run time). */
export function resetShapeIds() { shapeIds = new WeakMap(); nextShapeId = 1; }
