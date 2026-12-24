// Independent checks of the charge symbols the balloons-and-static-electricity 3D scene draws: the symbols on each body must add
// up to its net charge (number of electrons gained or lost) and, over sweater + balloons, to zero (charge conservation),
// in both display modes that show charges; the neutral wall shows equal numbers of each sign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownCharges, DRAW_OFFSET } from '../../../scenes/balloons-and-static-electricity/derive.mjs';

// a small deterministic generator (no Math.random in this repository)
function lcg( seed ) { let s = seed >>> 0; return () => ( ( s = ( s * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 ); }

const SWEATER_PAIRS = 57, BALLOON_PAIRS = 4, BALLOON_EXTRA = 58; // the PhET 1.5 model's list lengths
const grid = ( n, x0, y0 ) => Array.from( { length: n }, ( _, i ) => ( { x: x0 + ( i % 7 ) * 30, y: y0 + Math.floor( i / 7 ) * 30 } ) );
const sum = list => list.reduce( ( a, c ) => a + c.sign, 0 );

/** A world after `n1` electrons rubbed onto balloon 1 and `n2` onto balloon 2 (picked in a shuffled order from the sweater). */
function world( n1, n2, seed ) {
  const rnd = lcg( seed );
  const sweaterPlus = grid( SWEATER_PAIRS, 50, 50 );
  const sweaterMinus = sweaterPlus.map( p => ( { x: p.x + 8, y: p.y + 8, moved: false } ) );
  const order = sweaterMinus.map( ( _, i ) => i );
  for ( let i = order.length - 1; i > 0; i-- ) { const j = Math.floor( rnd() * ( i + 1 ) ); [ order[ i ], order[ j ] ] = [ order[ j ], order[ i ] ]; }
  order.slice( 0, n1 + n2 ).forEach( i => { sweaterMinus[ i ].moved = true; } );
  const bPlus = grid( BALLOON_PAIRS, 40, 40 ), bMinus = [ ...bPlus.map( p => ( { x: p.x + 8, y: p.y + 8 } ) ), ...grid( BALLOON_EXTRA, 10, 10 ) ];
  return { sweaterPlus, sweaterMinus, bPlus, bMinus, q1: -n1, q2: -n2 };
}

test( 'shownCharges: the drawn symbols on every body add up to its net charge, and sweater + balloons to zero', () => {
  for ( const [ n1, n2, seed ] of [ [ 0, 0, 1 ], [ 1, 0, 2 ], [ 12, 5, 3 ], [ 30, 27, 4 ], [ 57, 0, 5 ], [ 0, 40, 6 ] ] ) {
    const w = world( n1, n2, seed );
    for ( const mode of [ 'all', 'diff' ] ) {
      const sweater = sum( shownCharges( 'sweater', mode, w.sweaterPlus, w.sweaterMinus ) );
      const b1 = sum( shownCharges( 'balloon', mode, w.bPlus, w.bMinus, w.q1 ) );
      const b2 = sum( shownCharges( 'balloon', mode, w.bPlus, w.bMinus, w.q2 ) );
      assert.equal( sweater, n1 + n2, `sweater net charge (+e per electron lost), ${mode}` );
      assert.ok( b1 === -n1, `balloon 1 net charge, ${mode}` );
      assert.ok( b2 === -n2, `balloon 2 net charge, ${mode}` );
      assert.equal( sweater + b1 + b2, 0, 'charge conservation' );
    }
  }
} );

test( 'shownCharges: 「모든 전하」 shows every charge present, 「전하 차이」 only the unpaired ones, 「전하 없음」 none', () => {
  const w = world( 9, 0, 7 );
  const all = shownCharges( 'sweater', 'all', w.sweaterPlus, w.sweaterMinus );
  assert.equal( all.filter( c => c.sign > 0 ).length, SWEATER_PAIRS );
  assert.equal( all.filter( c => c.sign < 0 ).length, SWEATER_PAIRS - 9 );
  const diff = shownCharges( 'sweater', 'diff', w.sweaterPlus, w.sweaterMinus );
  assert.equal( diff.length, 9 );
  assert.ok( diff.every( c => c.sign > 0 && w.sweaterMinus[ c.index ].moved ), 'only plus charges whose partner left' );
  const ball = shownCharges( 'balloon', 'all', w.bPlus, w.bMinus, w.q1 );
  assert.equal( ball.length, 2 * BALLOON_PAIRS + 9 );
  assert.equal( shownCharges( 'balloon', 'diff', w.bPlus, w.bMinus, w.q1 ).length, 9 );
  for ( const kind of [ 'sweater', 'balloon', 'wall' ] ) { assert.equal( shownCharges( kind, 'none', w.bPlus, w.bMinus, -9 ).length, 0 ); }
  // a balloon cannot show more picked-up electrons than its list holds
  assert.equal( shownCharges( 'balloon', 'diff', w.bPlus, w.bMinus, -500 ).length, BALLOON_EXTRA );
} );

test( 'shownCharges: the wall is neutral (54 + and 54 −) and is drawn only in 「모든 전하」, minus charges at their displaced positions', () => {
  const plus = grid( 54, 690, 10 ), minus = plus.map( p => ( { x: p.x - 8 + 3, y: p.y - 8 } ) );
  const all = shownCharges( 'wall', 'all', plus, minus );
  assert.equal( all.length, 108 );
  assert.equal( sum( all ), 0 );
  assert.equal( shownCharges( 'wall', 'diff', plus, minus ).length, 0 );
  const m0 = all.find( c => c.sign < 0 && c.index === 0 );
  assert.deepEqual( [ m0.x, m0.y ], [ minus[ 0 ].x + DRAW_OFFSET.wallMinus, minus[ 0 ].y + DRAW_OFFSET.wallMinus ] );
} );

test( 'shownCharges: sweater and balloon symbols sit at the model position plus PhET\'s 1 px image padding', () => {
  const w = world( 3, 0, 9 );
  const s = shownCharges( 'sweater', 'all', w.sweaterPlus, w.sweaterMinus ).find( c => c.sign > 0 && c.index === 5 );
  assert.deepEqual( [ s.x, s.y ], [ w.sweaterPlus[ 5 ].x + 1, w.sweaterPlus[ 5 ].y + 1 ] );
  const b = shownCharges( 'balloon', 'diff', w.bPlus, w.bMinus, -3 );
  assert.deepEqual( b.map( c => c.index ), [ 4, 5, 6 ] );
} );
