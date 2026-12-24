// Independent checks of scenes/john-travoltage/derive.mjs against hand-computed values and the constants of the PhET sources
// (john-travoltage 1.6: model/Arm.js finger point, view/ElectronNode.js drawing rule, view/SparkNode.js zigzag).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { electronDisplayPosition, fingerPosition, sparkPath } from '../../../scenes/john-travoltage/derive.mjs';

const close = ( a, b, tol = 1e-9, msg = '' ) => assert.ok( Math.abs( a - b ) <= tol, `${msg} ${a} vs ${b}` );
const ARM_PIVOT = { x: 423.6179673321235, y: 229.84969476984 }, LEG_PIVOT = { x: 398, y: 335 };
const FINGER_VECTOR = { x: 534.3076704 - ARM_PIVOT.x, y: 206.6376636 - ARM_PIVOT.y }; // Arm.js: finger - pivot
const LEG_INITIAL = 1.3175443221852239;
const limbs = ( o = {} ) => ( { legAngle: LEG_INITIAL, legInitialAngle: LEG_INITIAL, legPivot: LEG_PIVOT, armAngle: -0.5, armPivot: ARM_PIVOT, ...o } );
const rep = ( k, n ) => Array( n ).fill( k );

test( 'electronDisplayPosition: an electron that was only in the body is drawn at its model place', () => {
  const p = electronDisplayPosition( { x: 350, y: 250 }, rep( 'body', 10 ), limbs( { legAngle: 2.5, armAngle: 1 } ) );
  assert.deepEqual( p, { x: 350, y: 250 } );
  assert.deepEqual( electronDisplayPosition( { x: 1, y: 2 }, [], limbs() ), { x: 1, y: 2 }, 'no history yet = body' );
} );

test( 'electronDisplayPosition: leg electrons turn about the knee by the change from the first angle', () => {
  // (10, 0) from the knee turned by +90 degrees (y down: clockwise on screen) is (0, 10)
  const p = electronDisplayPosition( { x: 408, y: 335 }, rep( 'leg', 10 ), limbs( { legAngle: LEG_INITIAL + Math.PI / 2 } ) );
  close( p.x, 398, 1e-9, 'x' ); close( p.y, 345, 1e-9, 'y' );
  const same = electronDisplayPosition( { x: 420, y: 430 }, rep( 'leg', 10 ), limbs() );
  close( same.x, 420 ); close( same.y, 430 ); // at the first angle the leg is where the model keeps it
} );

test( 'electronDisplayPosition: arm electrons turn about the elbow by the whole arm angle (PhET rule)', () => {
  const p = electronDisplayPosition( { x: ARM_PIVOT.x + 10, y: ARM_PIVOT.y }, rep( 'arm', 10 ), limbs( { armAngle: Math.PI } ) );
  close( p.x, ARM_PIVOT.x - 10, 1e-9 ); close( p.y, ARM_PIVOT.y, 1e-9 );
  const q = electronDisplayPosition( { x: ARM_PIVOT.x + 10, y: ARM_PIVOT.y }, rep( 'arm', 10 ), limbs( { armAngle: -0.5 } ) );
  close( q.x, ARM_PIVOT.x + 10 * Math.cos( -0.5 ), 1e-9 ); close( q.y, ARM_PIVOT.y + 10 * Math.sin( -0.5 ), 1e-9 );
} );

test( 'electronDisplayPosition: a mixed history is blended toward the model place by the share of body entries', () => {
  // 5 leg + 5 body, leg turned by PI: (408, 335) -> (388, 335); halfway back to (408, 335) is (398, 335)
  const p = electronDisplayPosition( { x: 408, y: 335 }, [ ...rep( 'leg', 5 ), ...rep( 'body', 5 ) ], limbs( { legAngle: LEG_INITIAL + Math.PI } ) );
  close( p.x, 398, 1e-9 ); close( p.y, 335, 1e-9 );
  // 3 leg + 3 arm + 4 body: a tie goes to the leg (PhET: inLegCount >= inArmCount), blend 0.4 toward the model place
  const t = electronDisplayPosition( { x: 408, y: 335 }, [ ...rep( 'leg', 3 ), ...rep( 'arm', 3 ), ...rep( 'body', 4 ) ], limbs( { legAngle: LEG_INITIAL + Math.PI } ) );
  close( t.x, 388 + ( 408 - 388 ) * 0.4, 1e-9 ); close( t.y, 335, 1e-9 );
  // more arm than leg: the arm rule
  const a = electronDisplayPosition( { x: ARM_PIVOT.x + 10, y: ARM_PIVOT.y }, [ ...rep( 'arm', 6 ), ...rep( 'body', 4 ) ], limbs( { armAngle: Math.PI } ) );
  close( a.x, ARM_PIVOT.x - 10 + 20 * 0.4, 1e-9 );
} );

test( 'fingerPosition: the finger point of Arm.js at angle 0, turned with the arm', () => {
  const p0 = fingerPosition( ARM_PIVOT, FINGER_VECTOR, 0 );
  close( p0.x, 534.3076704, 1e-9 ); close( p0.y, 206.6376636, 1e-9 );
  const p90 = fingerPosition( ARM_PIVOT, FINGER_VECTOR, Math.PI / 2 );
  close( p90.x, ARM_PIVOT.x - FINGER_VECTOR.y, 1e-9 ); close( p90.y, ARM_PIVOT.y + FINGER_VECTOR.x, 1e-9 );
  // closest approach to the knob = |knob - pivot| - |fingerVector| (the finger runs on a circle around the elbow)
  const knob = { x: 548.4318903113076, y: 257.5894162536105 };
  let best = Infinity;
  for ( let a = -Math.PI; a <= Math.PI; a += 1e-4 ) { const f = fingerPosition( ARM_PIVOT, FINGER_VECTOR, a ); best = Math.min( best, Math.hypot( f.x - knob.x, f.y - knob.y ) ); }
  close( best, Math.hypot( knob.x - ARM_PIVOT.x, knob.y - ARM_PIVOT.y ) - Math.hypot( FINGER_VECTOR.x, FINGER_VECTOR.y ), 1e-3, 'closest approach' );
} );

test( 'sparkPath: 10 equal steps aimed at the knob within +-0.5 rad, ending on the knob, seeded', () => {
  const a = { x: 534, y: 240 }, b = { x: 548.43, y: 257.59 };
  const p = sparkPath( a, b, 42 );
  assert.equal( p.length, 11 );
  assert.deepEqual( p[ 0 ], a ); assert.deepEqual( p[ 10 ], b );
  const step = Math.hypot( b.x - a.x, b.y - a.y ) / 10;
  for ( let i = 0; i < 9; i++ ) {
    const d = { x: p[ i + 1 ].x - p[ i ].x, y: p[ i + 1 ].y - p[ i ].y };
    close( Math.hypot( d.x, d.y ), step, 1e-9, `step ${i}` );
    const aim = Math.atan2( b.y - p[ i ].y, b.x - p[ i ].x ), dev = Math.atan2( Math.sin( Math.atan2( d.y, d.x ) - aim ), Math.cos( Math.atan2( d.y, d.x ) - aim ) );
    assert.ok( Math.abs( dev ) <= 0.5 + 1e-12, `step ${i} turned by ${dev}` );
  }
  assert.deepEqual( sparkPath( a, b, 42 ), p, 'same seed, same path' );
  assert.notDeepEqual( sparkPath( a, b, 43 ), p, 'another seed, another path' );
} );
