// V14 independent reference for scenes/atomic-interactions/derive.mjs.
// derive.mjs turns the model's two force magnitudes into PhET's arrows (signs per atom, 150 / 200 px per 1e-22, short-arrow
// scaling). This file does NOT reuse the model's force formulas: it starts from the Lennard-Jones POTENTIAL
// U(r) = 4 eps [ (sigma/r)^12 - (sigma/r)^6 ] and differentiates it numerically (central differences), splitting U into its
// repulsive (r^-12) and attractive (r^-6) terms. The force on the movable atom is then -dU/dr; the arrows derive.mjs draws must
// agree with it in sign and size, vanish at the potential minimum r = 2^(1/6) sigma and be equal and opposite on the two atoms.
// Table values: PhET source constants (states-of-matter 2a232569) and one model readout of the running sim (Ne-Ne at rest).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnAtomRadius, forceArrows, VIEW, ARROW } from '../../../scenes/atomic-interactions/derive.mjs';

const K_B = 1.38e-23;           // SOMConstants.K_BOLTZMANN
const NE = { sigma: 308, epsK: 35.8 }; // Ne-Ne: SigmaTable 308 pm, InteractionStrengthTable 35.8 K (model readout ljPotentialCalculator)

const U = ( r, { sigma, epsK } ) => 4 * epsK * K_B * ( ( sigma / r ) ** 12 - ( sigma / r ) ** 6 );
const Urep = ( r, { sigma, epsK } ) => 4 * epsK * K_B * ( sigma / r ) ** 12;
const Uatt = ( r, { sigma, epsK } ) => -4 * epsK * K_B * ( sigma / r ) ** 6;
const d = ( f, r, p ) => { const h = r * 1e-5; return ( f( r + h, p ) - f( r - h, p ) ) / ( 2 * h ); }; // central difference
/** magnitudes of the two forces from the potential alone: repulsion pushes apart (-dUrep/dr > 0), attraction pulls together */
const components = ( r, p ) => ( { repulsive: -d( Urep, r, p ), attractive: d( Uatt, r, p ) } );

// The seven atom pairs of the sim: model radii (nitroglycerin Element van der Waals radii Ne 154, Ar 188, O 152 pm; the adjustable
// atom is sigma / 2, default 175 pm) and the pair sigma (SigmaTable: Ne-Ne 308, Ar-Ar 376, O-O 200 ("Hollywooded"), Ne-Ar 343,
// Ne-O / Ar-O = sum of the radii, adjustable 2 x 175 pm).
const PAIRS = [
  { name: 'Ne-Ne', r: [ 154, 154 ], sigma: 308 }, { name: 'Ar-Ar', r: [ 188, 188 ], sigma: 376 }, { name: 'O-O', r: [ 152, 152 ], sigma: 200 },
  { name: 'Ne-Ar', r: [ 154, 188 ], sigma: 343 }, { name: 'Ne-O', r: [ 154, 152 ], sigma: 306 }, { name: 'Ar-O', r: [ 188, 152 ], sigma: 340 },
  { name: 'adjustable', r: [ 175, 175 ], sigma: 350 }, { name: 'adjustable 75', r: [ 37.5, 37.5 ], sigma: 75 }, { name: 'adjustable 500', r: [ 250, 250 ], sigma: 500 }
];
const PX = 0.25; // px per pm (AtomicInteractionsScreenView modelViewTransform)

test( 'drawnAtomRadius: the two 3D balls never pass into each other at PhET\'s drag limit 0.9 sigma (they touch there) and leave a gap at the potential minimum', () => {
  assert.equal( VIEW.dragLimit, 0.9 );
  for ( const p of PAIRS ) {
    const pair = { sigma: p.sigma, sumPm: p.r[ 0 ] + p.r[ 1 ] };
    const R = p.r.map( r => drawnAtomRadius( r, pair ) );
    const atLimit = 0.9 * p.sigma * PX, atMin = 2 ** ( 1 / 6 ) * p.sigma * PX;
    assert.ok( R[ 0 ] + R[ 1 ] <= atLimit + 1e-9, `${p.name}: ${R[ 0 ] + R[ 1 ]} px of balls at ${atLimit} px apart overlap` );
    assert.ok( atMin - ( R[ 0 ] + R[ 1 ] ) > 0.2 * p.sigma * PX * 0.9, `${p.name}: gap at the minimum` );
    // never drawn larger than the model radius, and the ratio of the two model radii is kept
    for ( let i = 0; i < 2; i++ ) { assert.ok( R[ i ] <= p.r[ i ] * PX + 1e-12 ); }
    assert.ok( Math.abs( R[ 0 ] / R[ 1 ] - p.r[ 0 ] / p.r[ 1 ] ) < 1e-12, `${p.name}: radius ratio` );
    // as large as allowed: either touching at the limit, or at the model radius
    const touching = Math.abs( R[ 0 ] + R[ 1 ] - atLimit ) < 1e-9, full = Math.abs( R[ 0 ] - p.r[ 0 ] * PX ) < 1e-12;
    assert.ok( touching || full, `${p.name}: not the largest non-overlapping size` );
  }
  // numbers: neon pair 154 pm -> 154 x 0.25 x 0.9 = 34.65 px (PhET's 2D circle is 48.125 px); oxygen pair 0.9 x 200 / 304
  assert.ok( Math.abs( drawnAtomRadius( 154, { sigma: 308, sumPm: 308 } ) - 34.65 ) < 1e-12 );
  assert.ok( Math.abs( drawnAtomRadius( 152, { sigma: 200, sumPm: 304 } ) - 152 * 0.25 * 0.9 * 200 / 304 ) < 1e-12 );
  assert.ok( Math.abs( drawnAtomRadius( 154, { sigma: 0, sumPm: 0 } ) - 154 * 0.25 ) < 1e-12, 'no pair data yet: model radius' );
} );

test( 'forceArrows: the component formulas the model uses equal the derivatives of the Lennard-Jones potential (model readout reproduced)', () => {
  // running sim, Ne-Ne at rest at the reset position: movableAtom.x = 345.7183108792869 pm, attractiveForce = 1.7148296209482587e-23
  const r0 = 345.7183108792869;
  const c = components( r0, NE );
  assert.ok( Math.abs( c.attractive / 1.7148296209482587e-23 - 1 ) < 1e-6, `attractive ${c.attractive}` );
  assert.ok( Math.abs( c.repulsive / c.attractive - 1 ) < 1e-6, 'at r = 2^(1/6) sigma the two components balance' );
  assert.ok( Math.abs( r0 - NE.sigma * 2 ** ( 1 / 6 ) ) < 1e-9, 'the reset position is the potential minimum' );
} );

test( 'forceArrows: the movable atom\'s total arrow is -dU/dr at 200 px per 1e-22, the fixed atom\'s is equal and opposite', () => {
  for ( const r of [ 0.9 * NE.sigma, 300, 330, 345, 360, 400, 500, 700 ] ) {
    const c = components( r, NE );
    const F = -d( U, r, NE );                    // force on the movable atom along +x (away from the fixed atom)
    const m = forceArrows( { ...c, atom: 'movable' } ), f = forceArrows( { ...c, atom: 'fixed' } );
    const want = F * 200 / 1e-22;
    assert.ok( Math.abs( m.total.tip - want ) <= 1e-6 * Math.max( 1, Math.abs( want ) ), `r ${r}: ${m.total.tip} vs ${want}` );
    assert.ok( Math.abs( f.total.tip + m.total.tip ) < 1e-9 * Math.max( 1, Math.abs( want ) ), 'third law' );
    // components: attraction points from each atom toward the other, repulsion away, 150 px per 1e-22
    assert.ok( m.attractive.tip < 0 && f.attractive.tip > 0 && m.repulsive.tip > 0 && f.repulsive.tip < 0 );
    assert.ok( Math.abs( m.repulsive.length - c.repulsive * 1.5e24 ) < 1e-6 * m.repulsive.length );
    assert.ok( Math.abs( m.attractive.length - c.attractive * 1.5e24 ) < 1e-6 * m.attractive.length );
    // the total pulls the movable atom in beyond the minimum and pushes it out inside
    if ( r > NE.sigma * 2 ** ( 1 / 6 ) + 1 ) { assert.ok( m.total.tip < 0, `r ${r} should attract` ); }
    if ( r < NE.sigma * 2 ** ( 1 / 6 ) - 1 ) { assert.ok( m.total.tip > 0, `r ${r} should repel` ); }
  }
  // at the minimum the total vanishes (no arrow drawn, as PhET's zero-length ArrowShape)
  const rm = NE.sigma * 2 ** ( 1 / 6 );
  const exact = { attractive: 24 * NE.epsK * K_B * NE.sigma ** 6 / rm ** 7, repulsive: 24 * NE.epsK * K_B * NE.sigma ** 6 / rm ** 7 };
  assert.equal( forceArrows( { ...exact, atom: 'movable' } ).total, null );
} );

test( 'forceArrows: DimensionalArrowNode scaling (head 50 x 50, tail 30; below 100 px the head is half the length, widths shrink with it)', () => {
  assert.deepEqual( [ ARROW.headHeight, ARROW.headWidth, ARROW.tailWidth ], [ 50, 50, 30 ] );
  const long = forceArrows( { attractive: 1e-22, repulsive: 0.5e-22, atom: 'fixed' } ).attractive; // 150 px
  assert.deepEqual( [ long.length, long.headHeight, long.headWidth, long.tailWidth ], [ 150, 50, 50, 30 ] );
  const short = forceArrows( { attractive: 0.4e-22 / 1.5, repulsive: 0, atom: 'fixed' } ).attractive; // 40 px
  assert.ok( Math.abs( short.length - 40 ) < 1e-9 && Math.abs( short.headHeight - 20 ) < 1e-9 && Math.abs( short.headWidth - 20 ) < 1e-9 && Math.abs( short.tailWidth - 12 ) < 1e-9 );
  assert.equal( forceArrows( { attractive: 1e-22, repulsive: 0, atom: 'fixed' } ).repulsive, null, 'zero force: no arrow' );
} );
