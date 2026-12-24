// V14 independent reference for scenes/states-of-matter/derive.mjs.
// - atomDiscRadius: rebuilt here from the way ParticleImageCanvasNode paints an atom (a 32 px tile with an arc of radius
//   16 x 0.95, drawImage'd into a square of side 2 x modelToViewDeltaX( radius )) and from van der Waals radii (Bondi 1964:
//   Ne 154 pm, Ar 188 pm, O 152 pm, H 120 pm, the values PhET's Element table gives the model) and the container's model-view
//   scale (VIEW_CONTAINER_WIDTH 280 px over PARTICLE_CONTAINER_WIDTH 10000 pm = 0.028 px/pm, model readout of the 1.2.22 build).
// - atomDepth: concept only (「개념도」 row); checked here only for PhET's painting order.
// - drawnAtomRadius / forceArrows (상호작용 screen): the forces are NOT recomputed with the model's formulas; this file starts from
//   the Lennard-Jones POTENTIAL U(r) = 4 eps [ (sigma/r)^12 - (sigma/r)^6 ] and differentiates it numerically. Table values:
//   states-of-matter 1.2.22 source constants and one model readout (Ne-Ne at rest after reset: x = 345.7183108792869 pm,
//   attractiveForce = repulsiveForce = 1.7148296209482587e-23, sigma 308 pm, epsilon 35.8 K).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atomDiscRadius, atomDepth, drawnAtomRadius, forceArrows, VIEW, ARROW, DISC } from '../../../scenes/states-of-matter/derive.mjs';

const close = ( a, b, tol = 1e-12 ) => Math.abs( a - b ) <= tol * Math.max( 1, Math.abs( b ) );

test( 'atomDiscRadius: the painted disc of ParticleImageCanvasNode (tile 32 px, arc 16 x 0.95 px, stretched to 2 x view radius)', () => {
  assert.deepEqual( [ DISC.tile, DISC.arcFraction ], [ 32, 0.95 ] );
  const pxPerPm = 280 / 10000; // VIEW_CONTAINER_WIDTH / PARTICLE_CONTAINER_WIDTH
  // the canvas step by step: the tile disc (radius 15.2 px in a 32 px tile) drawn into a square of side 2 x r_view
  const painted = rPm => { const rView = rPm * pxPerPm; const scale = ( 2 * rView ) / 32; return 32 / 2 * 0.95 * scale; };
  for ( const [ el, rPm ] of [ [ 'Ne', 154 ], [ 'Ar', 188 ], [ 'O', 152 ], [ 'H', 120 ] ] ) {
    assert.ok( close( atomDiscRadius( rPm, pxPerPm ), painted( rPm ) ), `${el}` );
  }
  // neon: 154 pm -> 4.312 px view radius -> 4.0964 px disc
  assert.ok( Math.abs( atomDiscRadius( 154, pxPerPm ) - 4.0964 ) < 1e-9 );
  // argon is larger than neon, oxygen and hydrogen smaller (van der Waals order); proportional to the radius
  assert.ok( atomDiscRadius( 188, pxPerPm ) > atomDiscRadius( 154, pxPerPm ) && atomDiscRadius( 152, pxPerPm ) > atomDiscRadius( 120, pxPerPm ) );
  assert.ok( close( atomDiscRadius( 300, pxPerPm ) / atomDiscRadius( 150, pxPerPm ), 2 ) );
} );

test( 'atomDepth: PhET paints renderBelowOxygen hydrogens first (behind), other atoms after (oxygen in the sheet, other H in front)', () => {
  assert.equal( atomDepth( { atomType: { name: 'HYDROGEN' }, renderBelowOxygen: true }, 1.6 ), -1.6 );
  assert.equal( atomDepth( { atomType: { name: 'HYDROGEN' }, renderBelowOxygen: false }, 1.6 ), 1.6 );
  assert.equal( atomDepth( { atomType: { name: 'OXYGEN' } }, 1.6 ), 0 );
  assert.equal( atomDepth( { atomType: 'NEON' }, 1.6 ), 0 );
} );

const K_B = 1.38e-23;           // SOMConstants.K_BOLTZMANN
const NE = { sigma: 308, epsK: 35.8 };
const U = ( r, { sigma, epsK } ) => 4 * epsK * K_B * ( ( sigma / r ) ** 12 - ( sigma / r ) ** 6 );
const Urep = ( r, { sigma, epsK } ) => 4 * epsK * K_B * ( sigma / r ) ** 12;
const Uatt = ( r, { sigma, epsK } ) => -4 * epsK * K_B * ( sigma / r ) ** 6;
const d = ( f, r, p ) => { const h = r * 1e-5; return ( f( r + h, p ) - f( r - h, p ) ) / ( 2 * h ); };
const components = ( r, p ) => ( { repulsive: -d( Urep, r, p ), attractive: d( Uatt, r, p ) } );

test( 'drawnAtomRadius: ParticleNode draws radius x 0.25 px/pm x 1.25 (neon 154 pm -> 48.125 px)', () => {
  assert.equal( VIEW.pxPerPm, 0.25 );
  assert.equal( VIEW.overlap, 1.25 );
  assert.ok( Math.abs( drawnAtomRadius( 154 ) - 48.125 ) < 1e-12 );
  assert.ok( Math.abs( drawnAtomRadius( 175 ) - 54.6875 ) < 1e-12 );
  assert.ok( Math.abs( drawnAtomRadius( 300 ) / drawnAtomRadius( 150 ) - 2 ) < 1e-12 );
} );

test( 'forceArrows: the model readout at rest equals the derivatives of the Lennard-Jones potential', () => {
  const r0 = 345.7183108792869;
  const c = components( r0, NE );
  assert.ok( Math.abs( c.attractive / 1.7148296209482587e-23 - 1 ) < 1e-6, `attractive ${c.attractive}` );
  assert.ok( Math.abs( c.repulsive / c.attractive - 1 ) < 1e-6 );
  assert.ok( Math.abs( r0 - NE.sigma * 2 ** ( 1 / 6 ) ) < 1e-9, 'the reset position is the potential minimum' );
} );

test( 'forceArrows: the movable atom\'s total arrow is -dU/dr at 200 px per 1e-22, the fixed atom\'s is equal and opposite', () => {
  for ( const r of [ 0.9 * NE.sigma, 300, 330, 345, 360, 400, 500, 700 ] ) {
    const c = components( r, NE );
    const F = -d( U, r, NE );
    const m = forceArrows( { ...c, atom: 'movable' } ), f = forceArrows( { ...c, atom: 'fixed' } );
    const want = F * 200 / 1e-22;
    assert.ok( Math.abs( m.total.tip - want ) <= 1e-6 * Math.max( 1, Math.abs( want ) ), `r ${r}: ${m.total.tip} vs ${want}` );
    assert.ok( Math.abs( f.total.tip + m.total.tip ) < 1e-9 * Math.max( 1, Math.abs( want ) ), 'third law' );
    assert.ok( m.attractive.tip < 0 && f.attractive.tip > 0 && m.repulsive.tip > 0 && f.repulsive.tip < 0 );
    assert.ok( Math.abs( m.repulsive.length - c.repulsive * 1.5e24 ) < 1e-6 * m.repulsive.length );
    assert.ok( Math.abs( m.attractive.length - c.attractive * 1.5e24 ) < 1e-6 * m.attractive.length );
    if ( r > NE.sigma * 2 ** ( 1 / 6 ) + 1 ) { assert.ok( m.total.tip < 0, `r ${r} should attract` ); }
    if ( r < NE.sigma * 2 ** ( 1 / 6 ) - 1 ) { assert.ok( m.total.tip > 0, `r ${r} should repel` ); }
  }
  const rm = NE.sigma * 2 ** ( 1 / 6 );
  const exact = { attractive: 24 * NE.epsK * K_B * NE.sigma ** 6 / rm ** 7, repulsive: 24 * NE.epsK * K_B * NE.sigma ** 6 / rm ** 7 };
  assert.equal( forceArrows( { ...exact, atom: 'movable' } ).total, null );
} );

test( 'forceArrows: DimensionalArrowNode scaling (head 50 x 50, tail 30; below 100 px the head is half the length)', () => {
  assert.deepEqual( [ ARROW.headHeight, ARROW.headWidth, ARROW.tailWidth ], [ 50, 50, 30 ] );
  const long = forceArrows( { attractive: 1e-22, repulsive: 0.5e-22, atom: 'fixed' } ).attractive;
  assert.deepEqual( [ long.length, long.headHeight, long.headWidth, long.tailWidth ], [ 150, 50, 50, 30 ] );
  const short = forceArrows( { attractive: 0.4e-22 / 1.5, repulsive: 0, atom: 'fixed' } ).attractive;
  assert.ok( Math.abs( short.length - 40 ) < 1e-9 && Math.abs( short.headHeight - 20 ) < 1e-9 && Math.abs( short.headWidth - 20 ) < 1e-9 && Math.abs( short.tailWidth - 12 ) < 1e-9 );
  assert.equal( forceArrows( { attractive: 1e-22, repulsive: 0, atom: 'fixed' } ).repulsive, null );
} );
