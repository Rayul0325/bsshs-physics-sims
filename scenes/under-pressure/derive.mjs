// Physics and geometry helpers of the under-pressure 3D scene (pure functions, no DOM, no model access). Hashed into the
// physics content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Units: model metres (x right, y up, y = 0 is the ground line), pressures in pascals. The numbers that describe a pool come
// from the model through truth.json readPaths (poolDimensions, verticles, volumes); nothing here is a copy of a PhET layout value.
//
// What the scene draws with these: the pool cavity (poolOutline, extruded into the ground), the water body (waterOutline at the
// levels of waterLevels). pressureAt is the hydrostatic pressure the gauges read; the scene draws the needle from the MODEL's
// barometer value and uses pressureAt only as the independent check (V14 trend) that the dial shows p = p_air + rho g h.

/** PhET's reference air pressures (fluid-pressure-and-flow Constants): sea level and 500 ft (150 m), linearly interpolated. */
export const AIR = Object.freeze( { p0: 101325, p150: 99490, h150: 150, gEarth: 9.8 } );

/**
 * Polygon of the pool cavity (the region the water can fill), counter-clockwise is not guaranteed; first point repeated never.
 * kind: 'square' | 'mystery' (same pool) | 'trapezoid' | 'chamber'; d: the pool's model numbers (see truth.json readPaths).
 * The outline is the one PhET's pool art draws (SquarePoolBack, TrapezoidPoolBack cement border, ChamberPoolWaterNode path).
 * @param {string} kind @param {any} d @returns {{x:number,y:number}[]}
 */
export function poolOutline( kind, d ) {
  if ( kind === 'square' || kind === 'mystery' ) {
    return [ { x: d.x1, y: d.y1 }, { x: d.x1, y: d.y2 }, { x: d.x2, y: d.y2 }, { x: d.x2, y: d.y1 } ];
  }
  if ( kind === 'trapezoid' ) {
    return [ { x: d.x1top, y: d.top }, { x: d.x1bottom, y: d.bottom }, { x: d.x4bottom, y: d.bottom }, { x: d.x4top, y: d.top },
      { x: d.x3top, y: d.top }, { x: d.x2middle, y: d.ymiddle }, { x: d.x1middle, y: d.ymiddle }, { x: d.x2top, y: d.top } ];
  }
  if ( kind === 'chamber' ) {
    const top = d.leftOpening.y1;
    return chamberPath( d, top, top );
  }
  throw new Error( `unknown pool ${kind}` );
}

/** The chamber pool's cavity path with the water standing at `leftY` in the left opening and `rightY` everywhere else. */
function chamberPath( d, leftY, rightY ) {
  const lo = d.leftOpening, lc = d.leftChamber, rc = d.rightChamber, ro = d.rightOpening, hp = d.horizontalPassage;
  return [
    { x: lo.x1, y: leftY }, { x: lo.x1, y: lo.y2 }, { x: lc.x1, y: lo.y2 }, { x: lc.x1, y: lc.y2 }, { x: lc.x2, y: lc.y2 },
    { x: lc.x2, y: hp.y2 }, { x: rc.x1, y: hp.y2 }, { x: rc.x1, y: lc.y2 }, { x: rc.x2, y: lc.y2 }, { x: rc.x2, y: lo.y2 },
    { x: ro.x2, y: lo.y2 }, { x: ro.x2, y: rightY }, { x: ro.x1, y: rightY }, { x: ro.x1, y: lo.y2 }, { x: rc.x1, y: lo.y2 },
    { x: rc.x1, y: hp.y1 }, { x: lc.x2, y: hp.y1 }, { x: lc.x2, y: lo.y2 }, { x: lo.x2, y: lo.y2 }, { x: lo.x2, y: leftY }
  ];
}

/**
 * The part of a simple polygon below the horizontal line y = level (Sutherland-Hodgman against one half-plane; for the pools'
 * outlines, whose top edges all lie on y = 0, the result is again a simple polygon).
 * @param {{x:number,y:number}[]} poly @param {number} level
 */
function clipBelow( poly, level ) {
  const out = [];
  for ( let i = 0; i < poly.length; i++ ) {
    const a = poly[ i ], b = poly[ ( i + 1 ) % poly.length ];
    const ina = a.y <= level, inb = b.y <= level;
    if ( ina ) { out.push( { x: a.x, y: a.y } ); }
    if ( ina !== inb ) { const t = ( level - a.y ) / ( b.y - a.y ); out.push( { x: a.x + t * ( b.x - a.x ), y: level } ); }
  }
  // drop repeated points (a vertex exactly on the line)
  return out.filter( ( p, i ) => { const q = out[ ( i + out.length - 1 ) % out.length ]; return out.length < 2 || Math.abs( p.x - q.x ) > 1e-12 || Math.abs( p.y - q.y ) > 1e-12; } );
}

/**
 * Water surface heights (model metres). Pools with faucets: the bottom plus maxHeight * volume / maxVolume (PhET's
 * getWaterHeightAboveY). Chamber: the left opening stands lower by the displacement the weights push, the rest rises by
 * displacement / lengthRatio (the opening widths' ratio: the volume pushed out of the narrow opening fills the wide one).
 * @param {string} kind @param {any} d - pool numbers @param {{ volume?: number, displacement?: number }} s
 * @returns {{ left: number, right: number, top: number }} left: level in the chamber's left opening (= right for other pools)
 */
export function waterLevels( kind, d, s ) {
  if ( kind === 'chamber' ) {
    const base = d.leftOpening.y2 + d.leftWaterHeight, disp = s.displacement || 0;
    const left = base - disp, right = base + disp / d.lengthRatio;
    return { left, right, top: Math.max( left, right ) };
  }
  const bottom = kind === 'trapezoid' ? d.bottom : d.y2;
  const level = bottom + d.maxHeight * ( s.volume || 0 ) / d.maxVolume;
  return { left: level, right: level, top: level };
}

/**
 * Polygon of the water body for the given levels (empty array when there is no water).
 * @param {string} kind @param {any} d @param {{ left: number, right: number }} levels
 */
export function waterOutline( kind, d, levels ) {
  if ( kind === 'chamber' ) { return chamberPath( d, levels.left, levels.right ); }
  const bottom = kind === 'trapezoid' ? d.bottom : d.y2;
  if ( levels.right <= bottom + 1e-9 ) { return []; }
  return clipBelow( poolOutline( kind, d ), levels.right );
}

/** PhET's standard air pressure at height h (m above the ground), linear between 0 m and 150 m. */
function standardAir( h ) { return AIR.p0 + ( AIR.p150 - AIR.p0 ) * h / AIR.h150; }

/** Is (x, y) strictly inside the pool region of the MODEL (the regions PhET's isPointInsidePool tests)? */
function insidePool( kind, d, x, y ) {
  const inRect = r => x > r.x1 && x < r.x2 && y < r.y1 && y > r.y2;
  if ( kind === 'square' || kind === 'mystery' ) { return inRect( d ); }
  if ( kind === 'chamber' ) { return [ d.leftChamber, d.rightChamber, d.horizontalPassage, d.leftOpening, d.rightOpening ].some( inRect ); }
  // trapezoid: the bottom passage, or between the borders of either chamber at that height above the bottom
  if ( inRect( d.passage ) ) { return true; }
  const h = y - d.bottom, H = d.top - d.bottom;
  if ( h <= 0 ) { return false; }
  const lerp = ( a, b ) => a + ( b - a ) * h / H;
  return ( lerp( d.x1bottom, d.x1top ) < x && x < lerp( d.x2bottom, d.x2top ) ) || ( lerp( d.x3bottom, d.x3top ) < x && x < lerp( d.x4bottom, d.x4top ) );
}

/**
 * Pressure (Pa) a gauge reads with its tip at (x, y): above the ground the air; in the pool p_air(surface) + rho g h with h the
 * water above the tip; elsewhere (in the ground) none. Air scales with g / 9.8 and is 0 with the atmosphere off. In the chamber's
 * left opening above the water (under the weights) there is no water column (PhET reads air there).
 * @param {string} kind @param {any} d @param {{ left: number, right: number }} levels
 * @param {{ atmosphere: boolean, gravity: number, density: number }} env @param {number} x @param {number} y
 * @returns {number|null}
 */
export function pressureAt( kind, d, levels, env, x, y ) {
  const air = h => ( env.atmosphere ? standardAir( h ) * env.gravity / AIR.gEarth : 0 );
  if ( y > 0 ) { return air( y ); }
  if ( !insidePool( kind, d, x, y ) ) { return null; }
  let surface = levels.right;
  if ( kind === 'chamber' && d.leftOpening.x1 < x && x < d.leftOpening.x2 ) {
    if ( y > levels.left ) { return air( y ); }
    surface = levels.right; // below the left surface the column reaches up to the free (right) surface
  }
  const h = surface - y;
  return h <= 0 ? air( y ) : air( surface ) + env.density * env.gravity * h;
}
