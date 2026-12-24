// V14 independent reference for scenes/under-pressure/derive.mjs. The pool numbers below are table values read from the pinned
// fluid-pressure-and-flow source (46c9948, under-pressure 1.1.35: SquarePoolModel, TrapezoidPoolModel, ChamberPoolModel constants).
// The checks do not reuse derive.mjs's formulas: areas are integrated strip by strip from the model's own region definitions
// (PhET isPointInsidePool logic written out here), the air pressure is compared with the 1976 US Standard Atmosphere barometric
// formula, the water column with p = rho g h, and the chamber with volume conservation and Pascal's principle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poolOutline, waterLevels, waterOutline, pressureAt } from '../../../scenes/under-pressure/derive.mjs';

// ---- pinned model numbers ------------------------------------------------------------------------------------------------
const MAXH = 3;
const SQUARE = { x1: 2.3, y1: 0, x2: 6, y2: -MAXH, maxHeight: MAXH, maxVolume: MAXH };
const WT = 0.7, WB = 3.15, LC = 3.2, SEP = 3.22; // TrapezoidPoolModel: width at top / bottom, left chamber top centre, separation
const lerp = ( a, b, t ) => a + ( b - a ) * t;
const leftL = h => lerp( LC - WB / 2, LC - WT / 2, h / MAXH ), leftR = h => lerp( LC + WB / 2, LC + WT / 2, h / MAXH );
const rightL = h => lerp( LC + SEP - WT / 2, LC + SEP - WB / 2, h / MAXH ), rightR = h => lerp( LC + SEP + WT / 2, LC + SEP + WB / 2, h / MAXH );
const PASS_H = 0.21;
const TRAP = {
  x1top: leftL( MAXH ), x2top: leftR( MAXH ), x3top: rightL( MAXH ), x4top: rightR( MAXH ), x1middle: leftR( PASS_H ), x2middle: rightL( PASS_H ),
  x1bottom: leftL( 0 ), x2bottom: leftR( 0 ), x3bottom: rightL( 0 ), x4bottom: rightR( 0 ), ymiddle: -MAXH + PASS_H, top: 0, bottom: -MAXH,
  passage: { x1: 4, y1: -MAXH + PASS_H, x2: 6, y2: -MAXH }, maxHeight: MAXH, maxVolume: MAXH
};
const PS = 0.5, ROW = 2.3, LOW = 0.5, CH = 1.3, LCX = 1.55, LCW = 2.8, RCX = 6.27, RCW = 1.1; // ChamberPoolModel
const CHAMBER = {
  leftChamber: { x1: LCX, y1: -( MAXH - CH ), x2: LCX + LCW, y2: -MAXH },
  rightChamber: { x1: RCX, y1: -( MAXH - CH ), x2: RCX + RCW, y2: -MAXH },
  horizontalPassage: { x1: LCX + LCW, y1: -( MAXH - PS * 1.5 ), x2: RCX, y2: -( MAXH - PS / 2 ) },
  leftOpening: { x1: LCX + LCW / 2 - LOW / 2, y1: 0, x2: LCX + LCW / 2 + LOW / 2, y2: -( MAXH - CH ) },
  rightOpening: { x1: RCX + RCW / 2 - ROW / 2, y1: 0, x2: RCX + RCW / 2 + ROW / 2, y2: -( MAXH - CH ) },
  leftWaterHeight: 2.3 - CH, lengthRatio: ROW / LOW
};

// ---- independent helpers ---------------------------------------------------------------------------------------------------
const shoelace = poly => Math.abs( poly.reduce( ( s, p, i ) => { const q = poly[ ( i + 1 ) % poly.length ]; return s + p.x * q.y - q.x * p.y; }, 0 ) ) / 2;
/** Even-odd ray test (strict interior for points off the boundary). */
const inPoly = ( poly, x, y ) => { let c = false; for ( let i = 0, j = poly.length - 1; i < poly.length; j = i++ ) { const a = poly[ i ], b = poly[ j ]; if ( ( a.y > y ) !== ( b.y > y ) && x < ( b.x - a.x ) * ( y - a.y ) / ( b.y - a.y ) + a.x ) { c = !c; } } return c; };
const inRect = ( r, x, y ) => x > r.x1 && x < r.x2 && y < r.y1 && y > r.y2;
/** Length of the union of intervals. */
const unionLength = iv => { const s = iv.filter( ( [ a, b ] ) => b > a ).sort( ( p, q ) => p[ 0 ] - q[ 0 ] ); let L = 0, cur = null; for ( const [ a, b ] of s ) { if ( !cur || a > cur[ 1 ] ) { if ( cur ) { L += cur[ 1 ] - cur[ 0 ]; } cur = [ a, b ]; } else { cur[ 1 ] = Math.max( cur[ 1 ], b ); } } return cur ? L + cur[ 1 ] - cur[ 0 ] : 0; };
/** Area below `level` of the trapezoid pool as PhET's art draws it (two chambers plus the bottom strip between them), by strips. */
function trapezoidAreaBelow( level, n = 20000 ) {
  let A = 0; const lo = -MAXH, hi = Math.min( level, 0 ), dy = ( hi - lo ) / n;
  for ( let k = 0; k < n; k++ ) {
    const y = lo + ( k + 0.5 ) * dy, h = y + MAXH;
    const iv = [ [ leftL( h ), leftR( h ) ], [ rightL( h ), rightR( h ) ] ];
    if ( h < PASS_H ) { iv.push( [ leftR( h ), rightL( h ) ] ); }
    A += unionLength( iv ) * dy;
  }
  return A;
}
/** US Standard Atmosphere 1976, troposphere: P = P0 (1 - L h / T0)^(g M / (R L)). */
const usStandard = h => 101325 * Math.pow( 1 - 0.0065 * h / 288.15, 9.80665 * 0.0289644 / ( 8.3144598 * 0.0065 ) );

// ---- poolOutline -------------------------------------------------------------------------------------------------------------
test( 'poolOutline: square and chamber outlines contain exactly the points PhET\'s model counts as inside the pool', () => {
  for ( const [ kind, d, inside ] of [
    [ 'square', SQUARE, ( x, y ) => inRect( SQUARE, x, y ) ],
    [ 'chamber', CHAMBER, ( x, y ) => [ CHAMBER.leftChamber, CHAMBER.rightChamber, CHAMBER.horizontalPassage, CHAMBER.leftOpening, CHAMBER.rightOpening ].some( r => inRect( r, x, y ) ) ]
  ] ) {
    const poly = poolOutline( kind, d );
    let n = 0;
    for ( let x = 0.013; x < 9; x += 0.05 ) { for ( let y = -3.4; y < 0.4; y += 0.0471 ) { assert.equal( inPoly( poly, x, y ), inside( x, y ), `${kind} (${x.toFixed( 3 )}, ${y.toFixed( 3 )})` ); n++; } }
    assert.ok( n > 10000 );
  }
} );

test( 'poolOutline: trapezoid outline has the area of the two chambers plus the bottom strip and holds every model-inside point', () => {
  const poly = poolOutline( 'trapezoid', TRAP );
  assert.ok( Math.abs( shoelace( poly ) - trapezoidAreaBelow( 0 ) ) < 1e-4, `${shoelace( poly )} vs ${trapezoidAreaBelow( 0 )}` );
  // every point PhET's model calls inside (TrapezoidPoolModel.isPointInsidePool, written out) is inside the drawn outline
  const modelInside = ( x, y ) => {
    if ( inRect( TRAP.passage, x, y ) ) { return true; }
    const h = y + MAXH; if ( h <= 0 ) { return false; }
    return ( leftL( h ) < x && x < leftR( h ) ) || ( rightL( h ) < x && x < rightR( h ) );
  };
  for ( let x = 0.013; x < 9; x += 0.03 ) { for ( let y = -2.999; y < 0; y += 0.0331 ) { if ( modelInside( x, y ) ) { assert.ok( inPoly( poly, x, y ), `(${x}, ${y})` ); } } }
} );

// ---- waterLevels --------------------------------------------------------------------------------------------------------------
test( 'waterLevels: an empty pool has its surface on the bottom, a full one at the ground, linear in between', () => {
  for ( const [ kind, d, bottom ] of [ [ 'square', SQUARE, -3 ], [ 'mystery', SQUARE, -3 ], [ 'trapezoid', TRAP, -3 ] ] ) {
    assert.equal( waterLevels( kind, d, { volume: 0 } ).top, bottom );
    assert.ok( Math.abs( waterLevels( kind, d, { volume: 3 } ).top ) < 1e-12 );
    assert.ok( Math.abs( waterLevels( kind, d, { volume: 1.5 } ).top - ( bottom + 1.5 ) ) < 1e-12 );
  }
} );

test( 'waterLevels: chamber conserves water (the narrow side drops what the wide side rises) and the level difference balances the weights', () => {
  const w = CHAMBER.leftOpening.x2 - CHAMBER.leftOpening.x1, W = CHAMBER.rightOpening.x2 - CHAMBER.rightOpening.x1;
  const rest = waterLevels( 'chamber', CHAMBER, { displacement: 0 } );
  assert.ok( Math.abs( rest.left - rest.right ) < 1e-12, 'no weights: both surfaces at the same height' );
  assert.ok( Math.abs( rest.left - ( -0.7 ) ) < 1e-12, 'default surface 2.3 m above the bottom' );
  for ( const disp of [ 0.1, 0.41, 0.82 ] ) {
    const L = waterLevels( 'chamber', CHAMBER, { displacement: disp } );
    assert.ok( Math.abs( ( rest.left - L.left ) * w - ( L.right - rest.right ) * W ) < 1e-12, `volume conserved at ${disp}` );
    // PhET MassModel equilibrium: rho g h = m g with h = d + d / ratio, i.e. the column difference carries the stack (per unit area)
    const rho = 1000, m = rho * ( disp + disp / CHAMBER.lengthRatio );
    assert.ok( Math.abs( rho * ( L.right - L.left ) - m ) < 1e-9 );
  }
} );

// ---- waterOutline -------------------------------------------------------------------------------------------------------------
test( 'waterOutline: the water body has the cross-section area integrated from the pool shape below the surface', () => {
  for ( const v of [ 0, 0.1, 0.21, 0.6, 1.5, 2.6, 3 ] ) {
    const sq = waterOutline( 'square', SQUARE, waterLevels( 'square', SQUARE, { volume: v } ) );
    assert.ok( Math.abs( ( sq.length ? shoelace( sq ) : 0 ) - ( SQUARE.x2 - SQUARE.x1 ) * v ) < 1e-9, `square ${v}` );
    const tr = waterOutline( 'trapezoid', TRAP, waterLevels( 'trapezoid', TRAP, { volume: v } ) );
    assert.ok( Math.abs( ( tr.length ? shoelace( tr ) : 0 ) - trapezoidAreaBelow( -3 + v ) ) < 2e-4, `trapezoid ${v}: ${tr.length ? shoelace( tr ) : 0} vs ${trapezoidAreaBelow( -3 + v )}` );
  }
  for ( const disp of [ 0, 0.3, 0.6 ] ) {
    const L = waterLevels( 'chamber', CHAMBER, { displacement: disp } );
    const c = CHAMBER, area = r => ( r.x2 - r.x1 ) * ( r.y1 - r.y2 );
    const expect = area( c.leftChamber ) + area( c.rightChamber ) + area( c.horizontalPassage ) +
      ( c.leftOpening.x2 - c.leftOpening.x1 ) * ( L.left - c.leftOpening.y2 ) + ( c.rightOpening.x2 - c.rightOpening.x1 ) * ( L.right - c.rightOpening.y2 );
    assert.ok( Math.abs( shoelace( waterOutline( 'chamber', CHAMBER, L ) ) - expect ) < 1e-9, `chamber ${disp}` );
  }
} );

// ---- pressureAt ---------------------------------------------------------------------------------------------------------------
const EARTH = { atmosphere: true, gravity: 9.8, density: 1000 };
test( 'pressureAt: the water adds rho g h below the surface (any fluid, any planet)', () => {
  for ( const env of [ EARTH, { atmosphere: true, gravity: 24.9, density: 1420 }, { atmosphere: false, gravity: 3.71, density: 700 } ] ) {
    const L = waterLevels( 'square', SQUARE, { volume: 2.4 } );
    const top = pressureAt( 'square', SQUARE, L, env, 4, L.top - 1e-9 );
    for ( const h of [ 0.1, 0.5, 1.2, 2.3 ] ) {
      const p = pressureAt( 'square', SQUARE, L, env, 4, L.top - h );
      assert.ok( Math.abs( p - top - env.density * env.gravity * ( h - 1e-9 ) ) < 1e-6, `${JSON.stringify( env )} h ${h}` );
    }
  }
  // 1 m of water on Earth: 9.8 kPa; 3 m: 29.4 kPa (atmosphere off)
  const L = waterLevels( 'square', SQUARE, { volume: 3 } );
  assert.ok( Math.abs( pressureAt( 'square', SQUARE, L, { ...EARTH, atmosphere: false }, 4, -1 ) - 9800 ) < 1e-6 );
  assert.ok( Math.abs( pressureAt( 'square', SQUARE, L, { ...EARTH, atmosphere: false }, 4, -2.9999999 ) - 29400 ) < 1e-2 );
} );

test( 'pressureAt: air above the ground follows the standard atmosphere (within 0.1% up to 150 m), is 0 without atmosphere', () => {
  const L = waterLevels( 'square', SQUARE, { volume: 1 } );
  for ( const h of [ 1e-6, 1, 5, 30, 80, 150 ] ) {
    const p = pressureAt( 'square', SQUARE, L, EARTH, 1, h );
    assert.ok( Math.abs( p / usStandard( h ) - 1 ) < 1e-3, `${h} m: ${p} vs ${usStandard( h )}` );
    assert.equal( pressureAt( 'square', SQUARE, L, { ...EARTH, atmosphere: false }, 1, h ), 0 );
  }
  assert.equal( pressureAt( 'square', SQUARE, L, EARTH, 1, -1 ), null, 'in the ground: no reading' );
} );

test( 'pressureAt: Pascal - at equal depth the chamber pool reads the same everywhere; under the weights there is no water column', () => {
  const L = waterLevels( 'chamber', CHAMBER, { displacement: 0.4 } );
  const y = -2.5;
  const pl = pressureAt( 'chamber', CHAMBER, L, EARTH, 2.0, y ), pr = pressureAt( 'chamber', CHAMBER, L, EARTH, 6.8, y ), pp = pressureAt( 'chamber', CHAMBER, L, EARTH, 5.0, y );
  assert.ok( Math.abs( pl - pr ) < 1e-9 && Math.abs( pl - pp ) < 1e-9 );
  const airAt = h => 101325 + ( 99490 - 101325 ) * h / 150; // PhET's sea-level and 500 ft values, linear
  assert.ok( Math.abs( pl - ( airAt( L.right ) + 1000 * 9.8 * ( L.right - y ) ) ) < 1e-6 );
  // in the left opening above the pushed-down surface (where the weights are) the gauge reads air
  const xL = ( CHAMBER.leftOpening.x1 + CHAMBER.leftOpening.x2 ) / 2;
  assert.ok( Math.abs( pressureAt( 'chamber', CHAMBER, L, EARTH, xL, L.left + 0.05 ) - airAt( L.left + 0.05 ) ) < 1e-6 );
  // just below that surface the column reaches up to the free surface on the right
  const below = pressureAt( 'chamber', CHAMBER, L, EARTH, xL, L.left - 0.01 );
  assert.ok( below > 101325 + 1000 * 9.8 * ( L.right - L.left ) );
} );
