// V14 independent reference for scenes/rutherford-scattering/derive.mjs.
// nuclearRadius is checked against MEASURED nuclear charge radii (rms, I. Angeli and K. P. Marinova, Atomic Data and
// Nuclear Data Tables 99 (2013) 69), turned into the radius of the uniformly charged sphere with the same rms radius
// (R = sqrt(5/3) r_rms). nucleonLattice is checked numerically from its own points: count, proton count, no two
// nucleons overlapping, and the rms radius of the points against the uniform sphere of radius r0 A^(1/3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nuclearRadius, nucleonLattice, energyLevelRadii, puddingElectrons, R0_FM, NUCLEON_RADIUS_FM, FCC_SPACING_FM } from '../../../scenes/rutherford-scattering/derive.mjs';

// [ name, A, measured rms charge radius (fm) ]
const MEASURED = [
  [ '40Ca', 40, 3.4776 ],
  [ '56Fe', 56, 3.7377 ],
  [ '90Zr', 90, 4.2694 ],
  [ '120Sn', 120, 4.6519 ],
  [ '197Au', 197, 5.4371 ],
  [ '208Pb', 208, 5.5012 ],
  [ '238U', 238, 5.8571 ]
];

test( 'nuclearRadius matches measured charge radii (equivalent uniform sphere)', () => {
  for ( const [ name, A, rms ] of MEASURED ) {
    const Runi = Math.sqrt( 5 / 3 ) * rms;
    const R = nuclearRadius( A );
    const rel = Math.abs( R - Runi ) / Runi;
    // r0 A^(1/3) is an empirical law: within 10 % from calcium up, within 3 % for the heavy nuclei the sim is about (gold)
    assert.ok( rel < 0.10, `${name}: ${R.toFixed( 3 )} fm vs ${Runi.toFixed( 3 )} fm (${( rel * 100 ).toFixed( 1 )} %)` );
    if ( A >= 90 ) { assert.ok( rel < 0.03, `${name}: ${( rel * 100 ).toFixed( 1 )} % off` ); }
  }
} );

test( 'nuclearRadius: eight times the nucleons, twice the radius; default r0 is 1.2 fm', () => {
  assert.ok( Math.abs( nuclearRadius( 8 * 27 ) / nuclearRadius( 27 ) - 2 ) < 1e-12 );
  assert.equal( R0_FM, 1.2 );
  assert.ok( Math.abs( nuclearRadius( 197 ) - 6.98 ) < 0.01 ); // gold, the sim's default nucleus (79 + 118)
} );

test( 'nucleonLattice: A nucleons, Z protons, none overlapping, filling a ball of radius r0 A^(1/3)', () => {
  for ( const [ Z, N ] of [ [ 20, 20 ], [ 79, 118 ], [ 100, 150 ], [ 20, 150 ], [ 100, 20 ] ] ) {
    const A = Z + N;
    const pts = nucleonLattice( A, Z );
    assert.equal( pts.length, A );
    assert.equal( pts.filter( p => p.proton ).length, Z );
    let dmin = Infinity;
    for ( let i = 0; i < pts.length; i++ ) {
      for ( let j = i + 1; j < pts.length; j++ ) {
        dmin = Math.min( dmin, Math.hypot( pts[ i ].x - pts[ j ].x, pts[ i ].y - pts[ j ].y, pts[ i ].z - pts[ j ].z ) );
      }
    }
    assert.ok( dmin >= 2 * NUCLEON_RADIUS_FM, `A=${A}: two nucleons overlap (${dmin.toFixed( 3 )} fm apart)` );
    // a uniform ball of radius R has rms radius sqrt(3/5) R
    const rms = Math.sqrt( pts.reduce( ( s, p ) => s + p.x * p.x + p.y * p.y + p.z * p.z, 0 ) / A );
    const want = Math.sqrt( 3 / 5 ) * nuclearRadius( A );
    assert.ok( Math.abs( rms - want ) / want < 0.06, `A=${A}: rms ${rms.toFixed( 3 )} fm vs ${want.toFixed( 3 )} fm` );
    const cx = pts.reduce( ( s, p ) => s + p.x, 0 ) / A, cy = pts.reduce( ( s, p ) => s + p.y, 0 ) / A;
    assert.ok( Math.hypot( cx, cy ) < 0.5, `A=${A}: centre off by ${Math.hypot( cx, cy ).toFixed( 2 )} fm` );
  }
  // FCC at nuclear density: sqrt(2) / d^3 = 3 / (4 pi r0^3)
  assert.ok( Math.abs( Math.SQRT2 / FCC_SPACING_FM ** 3 - 3 / ( 4 * Math.PI * R0_FM ** 3 ) ) < 1e-12 );
} );

test( 'concept helpers: PhET energy-level circle radii and the pudding electron places', () => {
  const r = energyLevelRadii();
  assert.equal( r.length, 6 );
  assert.ok( Math.abs( r[ 0 ] - 80.92 ) < 0.01 && Math.abs( r[ 5 ] - 120.683 ) < 0.01 ); // AtomCollectionNode, measured in the built sim (120.683)
  const e = puddingElectrons( 80, 200, 150 );
  assert.equal( e.length, 80 );
  assert.ok( e.every( p => ( p.x / 200 ) ** 2 + ( p.y / 150 ) ** 2 <= 1 + 1e-12 ) );
} );
