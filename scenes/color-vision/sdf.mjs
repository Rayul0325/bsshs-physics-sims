// Smooth signed-distance shapes and a surface-nets mesher for the color-vision scene: the mannequin bust and the brain are
// built from a few ellipsoids and capsules blended with a smooth minimum, then turned into one closed, watertight mesh (no
// seams, no cut faces) with normals from the field gradient. Pure geometry, no three.js objects: scene.mjs makes the buffers.

const len3 = ( x, y, z ) => Math.sqrt( x * x + y * y + z * z );

/** Polynomial smooth minimum (Inigo Quilez): equals min(a, b) once |a - b| >= k. */
export function smin( a, b, k ) {
  if ( k <= 0 ) { return Math.min( a, b ); }
  const h = Math.max( k - Math.abs( a - b ), 0 ) / k;
  return Math.min( a, b ) - h * h * k * 0.25;
}
/** Smooth maximum (intersection, and subtraction as smax(a, -b)). */
export const smax = ( a, b, k ) => -smin( -a, -b, k );

/** Ellipsoid (approximate distance, exact sign). */
export function ellipsoid( c, r ) {
  const R = Math.max( r[ 0 ], r[ 1 ], r[ 2 ] );
  return {
    bound: { c, R },
    f( x, y, z ) {
      const px = x - c[ 0 ], py = y - c[ 1 ], pz = z - c[ 2 ];
      const k0 = len3( px / r[ 0 ], py / r[ 1 ], pz / r[ 2 ] );
      const k1 = len3( px / ( r[ 0 ] * r[ 0 ] ), py / ( r[ 1 ] * r[ 1 ] ), pz / ( r[ 2 ] * r[ 2 ] ) );
      return k1 > 1e-9 ? k0 * ( k0 - 1 ) / k1 : -Math.min( r[ 0 ], r[ 1 ], r[ 2 ] );
    }
  };
}

/** Capsule from a to b whose radius goes linearly from ra to rb (a round cone, close enough for small radius changes). */
export function capsule( a, b, ra, rb = ra ) {
  const d = [ b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] ], L2 = d[ 0 ] * d[ 0 ] + d[ 1 ] * d[ 1 ] + d[ 2 ] * d[ 2 ];
  const c = [ ( a[ 0 ] + b[ 0 ] ) / 2, ( a[ 1 ] + b[ 1 ] ) / 2, ( a[ 2 ] + b[ 2 ] ) / 2 ];
  return {
    bound: { c, R: Math.sqrt( L2 ) / 2 + Math.max( ra, rb ) },
    f( x, y, z ) {
      const px = x - a[ 0 ], py = y - a[ 1 ], pz = z - a[ 2 ];
      const t = Math.max( 0, Math.min( 1, ( px * d[ 0 ] + py * d[ 1 ] + pz * d[ 2 ] ) / L2 ) );
      return len3( px - d[ 0 ] * t, py - d[ 1 ] * t, pz - d[ 2 ] * t ) - ( ra + ( rb - ra ) * t );
    }
  };
}

export const sphere = ( c, r ) => ellipsoid( c, [ r, r, r ] );

/**
 * Field from a list of parts: { shape, k, op: 'add' (smooth union, default) | 'sub' (smooth subtraction) | 'cut' (smooth
 * intersection with the shape) }. Parts are applied in order; a part whose bounding sphere is farther than its blend radius
 * from the point cannot change the value and is skipped.
 * @param {{ shape: { f: Function, bound: { c: number[], R: number } }, k?: number, op?: string }[]} parts
 * @param {( x: number, y: number, z: number ) => number} [detail] small displacement added at the end (folds of the brain)
 */
export function field( parts, detail ) {
  return ( x, y, z ) => {
    let d = Infinity;
    for ( const p of parts ) {
      const k = p.k || 0, op = p.op || 'add', b = p.shape.bound;
      const lb = len3( x - b.c[ 0 ], y - b.c[ 1 ], z - b.c[ 2 ] ) - b.R;
      if ( op === 'add' ) { if ( lb > d + k ) { continue; } d = smin( d, p.shape.f( x, y, z ), k ); }
      else if ( op === 'sub' ) { if ( lb > -d + k ) { continue; } d = smax( d, -p.shape.f( x, y, z ), k ); }
      else { d = smax( d, p.shape.f( x, y, z ), k ); }
    }
    return detail ? d + detail( x, y, z ) : d;
  };
}

/**
 * Naive surface nets: one vertex per grid cell the surface crosses (the mean of the edge crossings), one quad per crossed
 * grid edge. Closed surfaces give watertight meshes. Normals are the normalised gradient of the field.
 * @param {( x: number, y: number, z: number ) => number} f negative inside
 * @param {{ min: number[], max: number[] }} box
 * @param {number} cell grid spacing
 * @returns {{ positions: Float32Array, normals: Float32Array, indices: Uint32Array }}
 */
export function surfaceNets( f, box, cell ) {
  const [ x0, y0, z0 ] = box.min;
  const nx = Math.ceil( ( box.max[ 0 ] - x0 ) / cell ) + 1, ny = Math.ceil( ( box.max[ 1 ] - y0 ) / cell ) + 1, nz = Math.ceil( ( box.max[ 2 ] - z0 ) / cell ) + 1;
  const at = ( i, j, k ) => i + nx * ( j + ny * k );
  const v = new Float32Array( nx * ny * nz );
  for ( let k = 0; k < nz; k++ ) { for ( let j = 0; j < ny; j++ ) { for ( let i = 0; i < nx; i++ ) { v[ at( i, j, k ) ] = f( x0 + i * cell, y0 + j * cell, z0 + k * cell ); } } }
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const vid = new Int32Array( cx * cy * cz ).fill( -1 );
  const cat = ( i, j, k ) => i + cx * ( j + cy * k );
  const pos = [];
  const corners = [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ], [ 1, 1, 0 ], [ 0, 0, 1 ], [ 1, 0, 1 ], [ 0, 1, 1 ], [ 1, 1, 1 ] ];
  const edges = [ [ 0, 1 ], [ 2, 3 ], [ 4, 5 ], [ 6, 7 ], [ 0, 2 ], [ 1, 3 ], [ 4, 6 ], [ 5, 7 ], [ 0, 4 ], [ 1, 5 ], [ 2, 6 ], [ 3, 7 ] ];
  const cv = new Float64Array( 8 );
  for ( let k = 0; k < cz; k++ ) {
    for ( let j = 0; j < cy; j++ ) {
      for ( let i = 0; i < cx; i++ ) {
        let inside = 0;
        for ( let c = 0; c < 8; c++ ) { const o = corners[ c ]; cv[ c ] = v[ at( i + o[ 0 ], j + o[ 1 ], k + o[ 2 ] ) ]; if ( cv[ c ] < 0 ) { inside++; } }
        if ( inside === 0 || inside === 8 ) { continue; }
        let sx = 0, sy = 0, sz = 0, n = 0;
        for ( const [ a, b ] of edges ) {
          if ( ( cv[ a ] < 0 ) === ( cv[ b ] < 0 ) ) { continue; }
          const t = cv[ a ] / ( cv[ a ] - cv[ b ] ), oa = corners[ a ], ob = corners[ b ];
          sx += oa[ 0 ] + ( ob[ 0 ] - oa[ 0 ] ) * t; sy += oa[ 1 ] + ( ob[ 1 ] - oa[ 1 ] ) * t; sz += oa[ 2 ] + ( ob[ 2 ] - oa[ 2 ] ) * t; n++;
        }
        vid[ cat( i, j, k ) ] = pos.length / 3;
        pos.push( x0 + ( i + sx / n ) * cell, y0 + ( j + sy / n ) * cell, z0 + ( k + sz / n ) * cell );
      }
    }
  }
  const idx = [];
  const P = q => [ pos[ q * 3 ], pos[ q * 3 + 1 ], pos[ q * 3 + 2 ] ];
  // a quad around a crossed grid edge, wound so its normal points from the inside end of the edge to the outside end
  const quad = ( a, b, c, d, axis, dir ) => {
    if ( a < 0 || b < 0 || c < 0 || d < 0 ) { return; }
    const pa = P( a ), pb = P( b ), pc = P( c );
    const u = [ pb[ 0 ] - pa[ 0 ], pb[ 1 ] - pa[ 1 ], pb[ 2 ] - pa[ 2 ] ], w = [ pc[ 0 ] - pa[ 0 ], pc[ 1 ] - pa[ 1 ], pc[ 2 ] - pa[ 2 ] ];
    const nrm = [ u[ 1 ] * w[ 2 ] - u[ 2 ] * w[ 1 ], u[ 2 ] * w[ 0 ] - u[ 0 ] * w[ 2 ], u[ 0 ] * w[ 1 ] - u[ 1 ] * w[ 0 ] ];
    if ( nrm[ axis ] * dir >= 0 ) { idx.push( a, b, c, a, c, d ); } else { idx.push( a, c, b, a, d, c ); }
  };
  for ( let k = 0; k < nz; k++ ) {
    for ( let j = 0; j < ny; j++ ) {
      for ( let i = 0; i < nx; i++ ) {
        const s = v[ at( i, j, k ) ] < 0;
        if ( i < cx && j > 0 && k > 0 && j < cy && k < cz ) { // x edge
          const e = v[ at( i + 1, j, k ) ] < 0;
          if ( s !== e ) { quad( vid[ cat( i, j - 1, k - 1 ) ], vid[ cat( i, j, k - 1 ) ], vid[ cat( i, j, k ) ], vid[ cat( i, j - 1, k ) ], 0, s ? 1 : -1 ); }
        }
        if ( j < cy && i > 0 && k > 0 && i < cx && k < cz ) { // y edge
          const e = v[ at( i, j + 1, k ) ] < 0;
          if ( s !== e ) { quad( vid[ cat( i - 1, j, k - 1 ) ], vid[ cat( i, j, k - 1 ) ], vid[ cat( i, j, k ) ], vid[ cat( i - 1, j, k ) ], 1, s ? 1 : -1 ); }
        }
        if ( k < cz && i > 0 && j > 0 && i < cx && j < cy ) { // z edge
          const e = v[ at( i, j, k + 1 ) ] < 0;
          if ( s !== e ) { quad( vid[ cat( i - 1, j - 1, k ) ], vid[ cat( i, j - 1, k ) ], vid[ cat( i, j, k ) ], vid[ cat( i - 1, j, k ) ], 2, s ? 1 : -1 ); }
        }
      }
    }
  }
  const positions = new Float32Array( pos ), normals = new Float32Array( pos.length ), h = cell * 0.5;
  // the cell vertex (mean of the edge crossings) can sit up to half a cell off the surface where it bends sharply (eye sockets,
  // ears): two Newton steps along the field gradient put every vertex on the zero set, so creases read as one clean surface
  for ( let q = 0; q < positions.length; q += 3 ) {
    for ( let it = 0; it < 2; it++ ) {
      const x = positions[ q ], y = positions[ q + 1 ], z = positions[ q + 2 ];
      const d = f( x, y, z );
      const gx = ( f( x + h, y, z ) - f( x - h, y, z ) ) / ( 2 * h ), gy = ( f( x, y + h, z ) - f( x, y - h, z ) ) / ( 2 * h ), gz = ( f( x, y, z + h ) - f( x, y, z - h ) ) / ( 2 * h );
      const g2 = gx * gx + gy * gy + gz * gz;
      if ( g2 < 1e-8 ) { break; }
      let sx = d * gx / g2, sy = d * gy / g2, sz = d * gz / g2;
      const sl = len3( sx, sy, sz ), cap = cell * 0.5;
      if ( sl > cap ) { sx *= cap / sl; sy *= cap / sl; sz *= cap / sl; }
      positions[ q ] = x - sx; positions[ q + 1 ] = y - sy; positions[ q + 2 ] = z - sz;
    }
  }
  for ( let q = 0; q < positions.length; q += 3 ) {
    const x = positions[ q ], y = positions[ q + 1 ], z = positions[ q + 2 ];
    const gx = f( x + h, y, z ) - f( x - h, y, z ), gy = f( x, y + h, z ) - f( x, y - h, z ), gz = f( x, y, z + h ) - f( x, y, z - h );
    const L = len3( gx, gy, gz ) || 1;
    normals[ q ] = gx / L; normals[ q + 1 ] = gy / L; normals[ q + 2 ] = gz / L;
  }
  // a folded quad can leave one triangle facing inwards (a see-through speck): turn every triangle to face along the gradient
  const indices = new Uint32Array( idx );
  for ( let t = 0; t < indices.length; t += 3 ) {
    const a = indices[ t ] * 3, b = indices[ t + 1 ] * 3, c = indices[ t + 2 ] * 3;
    const ux = positions[ b ] - positions[ a ], uy = positions[ b + 1 ] - positions[ a + 1 ], uz = positions[ b + 2 ] - positions[ a + 2 ];
    const vx = positions[ c ] - positions[ a ], vy = positions[ c + 1 ] - positions[ a + 1 ], vz = positions[ c + 2 ] - positions[ a + 2 ];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const d = nx * ( normals[ a ] + normals[ b ] + normals[ c ] ) + ny * ( normals[ a + 1 ] + normals[ b + 1 ] + normals[ c + 1 ] ) + nz * ( normals[ a + 2 ] + normals[ b + 2 ] + normals[ c + 2 ] );
    if ( d < 0 ) { const tmp = indices[ t + 1 ]; indices[ t + 1 ] = indices[ t + 2 ]; indices[ t + 2 ] = tmp; }
  }
  return { positions, normals, indices };
}
