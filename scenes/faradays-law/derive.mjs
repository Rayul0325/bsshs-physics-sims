// Physics helpers of the faradays-law 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Units: model pixels (px); the
// magnetic field is in units of mu0 * M (M = magnetisation of the bar, any positive constant: field-line SHAPE and
// the sign / order of the flux do not depend on it).

/** Bar magnet of the sim (FaradaysLawConstants MAGNET_WIDTH x MAGNET_HEIGHT), depth invented (the sim is planar). */
export const MAGNET = Object.freeze( { length: 140, height: 30, depth: 30 } );

/** Radius (px) of the circular cross-section with the same area as the square cross-section of the drawn bar. */
export const MAGNET_RADIUS = Math.sqrt( MAGNET.height * MAGNET.depth / Math.PI );

/** Gauss-Legendre nodes and weights on [-1, 1] by Newton iteration. @param {number} n */
function gaussLegendre( n ) {
  const x = [], w = [];
  for ( let i = 0; i < n; i++ ) {
    let z = Math.cos( Math.PI * ( i + 0.75 ) / ( n + 0.5 ) );
    let dp = 1;
    for ( let it = 0; it < 60; it++ ) {
      let p1 = 1, p2 = 0;
      for ( let j = 0; j < n; j++ ) { const p3 = p2; p2 = p1; p1 = ( ( 2 * j + 1 ) * z * p2 - j * p3 ) / ( j + 1 ); }
      dp = n * ( z * p1 - p2 ) / ( z * z - 1 );
      const dz = p1 / dp;
      z -= dz;
      if ( Math.abs( dz ) < 1e-14 ) { break; }
    }
    x.push( z ); w.push( 2 / ( ( 1 - z * z ) * dp * dp ) );
  }
  return { x, w };
}
const GL = new Map();
const nodesFor = n => { if ( !GL.has( n ) ) { GL.set( n, gaussLegendre( n ) ); } return GL.get( n ); };

/**
 * Field of a uniformly magnetised cylinder (a bar magnet) at a point OUTSIDE it, from the magnetic-pole picture:
 * the magnetisation M (along +x here) is equivalent to a pole density +M on the end face at x = +L/2 (north pole)
 * and -M on the face at x = -L/2; outside the body B = mu0 H with H = sum over the faces of sigma * R / (4 pi |R|^3).
 * The faces are integrated numerically (Gauss-Legendre in the radius, trapezoid in the angle).
 * Axisymmetric coordinates: x along the magnet axis from its centre, rho >= 0 distance from the axis.
 * For the other orientation (north pole at -x) negate both components.
 * @param {number} x @param {number} rho
 * @param {{ length?: number, radius?: number, nr?: number, nphi?: number, includeMagnetisation?: boolean }} [o] - includeMagnetisation false returns H only (no +M term inside the bar)
 * @returns {{ Bx: number, Brho: number }} in units of mu0 * M
 */
export function barMagnetField( x, rho, o = {} ) {
  const L = o.length ?? MAGNET.length, a = o.radius ?? MAGNET_RADIUS, nr = o.nr ?? 16, nphi = o.nphi ?? 48;
  const g = nodesFor( nr );
  let Hx = 0, Hr = 0;
  for ( const [ xs, sigma ] of [ [ L / 2, 1 ], [ -L / 2, -1 ] ] ) {
    const dx = x - xs;
    for ( let i = 0; i < nr; i++ ) {
      const r = a * ( g.x[ i ] + 1 ) / 2; // radial Gauss node on [0, a]
      const wr = g.w[ i ] * a / 2 * r;
      for ( let j = 0; j < nphi; j++ ) {
        const phi = 2 * Math.PI * ( j + 0.5 ) / nphi;
        const dy = rho - r * Math.cos( phi ), dz = -r * Math.sin( phi );
        const d2 = dx * dx + dy * dy + dz * dz;
        const k = sigma * wr * ( 2 * Math.PI / nphi ) / ( 4 * Math.PI * d2 * Math.sqrt( d2 ) );
        Hx += k * dx; Hr += k * dy;
      }
    }
  }
  // inside the body B = mu0 (H + M), M = +1 along x
  if ( o.includeMagnetisation !== false && Math.abs( x ) < L / 2 && rho < a ) { Hx += 1; }
  return { Bx: Hx, Brho: Hr };
}

/**
 * Meridian curves of the magnet's field lines (north pole at +x). Each line is seeded where it crosses the magnet's
 * mid-plane (x = 0) at distance rho0 from the axis and followed in both directions with RK4 along B until it
 * meets a pole face (or a length cap). Rotate a curve around the x axis to get the 3D line.
 * @param {{ crossings?: number[], step?: number, maxLength?: number, length?: number, radius?: number }} [o]
 * @returns {{ rho0: number, points: { x: number, rho: number }[] }[]} points run in the direction of B (north to south outside)
 */
export function fieldLineMeridians( o = {} ) {
  const L = o.length ?? MAGNET.length, a = o.radius ?? MAGNET_RADIUS;
  const crossings = o.crossings ?? [ 24, 34, 50, 76, 120, 190 ];
  const h = o.step ?? 2, cap = o.maxLength ?? 2600;
  const field = ( x, r ) => barMagnetField( x, Math.abs( r ), { length: L, radius: a, nr: 12, nphi: 36 } );
  const dirAt = ( x, r, s ) => { const f = field( x, r ); const m = Math.hypot( f.Bx, f.Brho ) || 1; return { dx: s * f.Bx / m, dr: s * f.Brho * Math.sign( r || 1 ) / m }; };
  const inside = ( x, r ) => Math.abs( x ) <= L / 2 + 1.5 && Math.abs( r ) <= a + 1.5;
  /** One direction from (0, rho0): s = +1 follows B, s = -1 goes against it. */
  const trace = ( rho0, s ) => {
    const pts = [];
    let x = 0, r = rho0, len = 0;
    while ( len < cap ) {
      const k1 = dirAt( x, r, s );
      const k2 = dirAt( x + h / 2 * k1.dx, r + h / 2 * k1.dr, s );
      const k3 = dirAt( x + h / 2 * k2.dx, r + h / 2 * k2.dr, s );
      const k4 = dirAt( x + h * k3.dx, r + h * k3.dr, s );
      x += h / 6 * ( k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx );
      r += h / 6 * ( k1.dr + 2 * k2.dr + 2 * k3.dr + k4.dr );
      len += h;
      if ( r < 0 ) { r = -r; } // reflect through the axis (should not happen for lines that meet the faces)
      if ( inside( x, r ) ) { break; }
      pts.push( { x, rho: r } );
    }
    return pts;
  };
  return crossings.map( rho0 => {
    const fwd = trace( rho0, +1 ), back = trace( rho0, -1 ).reverse();
    return { rho0, points: [ ...back, { x: 0, rho: rho0 }, ...fwd ] };
  } );
}

/** Radius (px) of one turn of the drawn coils (CoilNode images: about 156 px tall). */
export const COIL_RADIUS = 72;

/**
 * Flux through ONE turn of a coil whose axis is the screen x axis (a circle of radius COIL_RADIUS in the plane
 * x = coil.x, centred on the coil), produced by the bar magnet: the integral of Bx over that disk.
 * Positions are layout coordinates (px, y down). Orientation 'NS' = north pole on the left (the sim's default).
 * @param {{ x: number, y: number }} magnet @param {{ x: number, y: number }} coil @param {string} orientation 'NS' | 'SN'
 * @returns {number} flux in units of mu0 * M * px^2 (positive = towards +x of the screen)
 */
export function fluxThroughCoil( magnet, coil, orientation ) {
  const dx = coil.x - magnet.x, dym = magnet.y - coil.y;
  const NR = 12, NT = 32, g = nodesFor( NR );
  // H part (smooth) by polar quadrature over the turn's disk ...
  let flux = 0;
  for ( let i = 0; i < NR; i++ ) {
    const rc = COIL_RADIUS * ( g.x[ i ] + 1 ) / 2, w = g.w[ i ] * COIL_RADIUS / 2 * rc;
    for ( let j = 0; j < NT; j++ ) {
      const th = 2 * Math.PI * ( j + 0.5 ) / NT;
      const rho = Math.hypot( rc * Math.cos( th ) - dym, rc * Math.sin( th ) );
      flux += w * ( 2 * Math.PI / NT ) * barMagnetField( dx, rho, { nr: 8, nphi: 16, includeMagnetisation: false } ).Bx;
    }
  }
  // ... plus M times the area where the turn's disk is cut by the bar (exact overlap of two circles)
  if ( Math.abs( dx ) < MAGNET.length / 2 ) { flux += circleOverlap( COIL_RADIUS, MAGNET_RADIUS, Math.abs( dym ) ); }
  return orientation === 'NS' ? -flux : flux; // the model puts the north pole at -x for NS
}

/** Area shared by two circles of radii r1, r2 whose centres are d apart. */
function circleOverlap( r1, r2, d ) {
  if ( d >= r1 + r2 ) { return 0; }
  if ( d <= Math.abs( r1 - r2 ) ) { return Math.PI * Math.min( r1, r2 ) ** 2; }
  const a1 = Math.acos( ( d * d + r1 * r1 - r2 * r2 ) / ( 2 * d * r1 ) ), a2 = Math.acos( ( d * d + r2 * r2 - r1 * r1 ) / ( 2 * d * r2 ) );
  return r1 * r1 * ( a1 - Math.sin( 2 * a1 ) / 2 ) + r2 * r2 * ( a2 - Math.sin( 2 * a2 ) / 2 );
}

/** PhET BulbNode: the halo is a circle of radius `baseRadius` scaled by `scalePerVolt` * |V| and hidden when that scale is below `hideBelowScale`. */
export const GLOW = Object.freeze( { scalePerVolt: 20, baseRadius: 5, hideBelowScale: 0.1 } );

/** PhET VoltmeterGauge: the needle (length px) follows the model voltage in radians, clamped to +-maxAngle. */
export const NEEDLE = Object.freeze( { maxAngle: Math.PI / 2, length: 53 } );
