// V15 drags give every input event an animation frame of its own (tools/check-scene-ops.mjs inputFrame): coalesced moves let
// wave-on-a-string's 50 Hz model drop the end of the drag (2026-11-17, docs/engineering-notes.md 「V15 끌기는 움직임마다 한 프레임」).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mouseDrag, touchDrag } from '../../tools/check-scene-ops.mjs';

/** A page that records its calls; evaluate() stands for the frame wait (inputFrame is the only evaluate in a drag). */
const fakePage = calls => {
  const page = {
    mouse: { move: async () => calls.push( 'move' ), down: async () => calls.push( 'down' ), up: async () => calls.push( 'up' ) },
    waitForTimeout: async ms => calls.push( `wait ${ms}` ),
    evaluate: async () => calls.push( 'frame' ),
    context: () => ( { newCDPSession: async () => ( { send: async ( m, p ) => calls.push( p.type ) } ) } )
  };
  return page;
};

/** Every input after the first press must be followed by a frame before the next input. */
const inputsEachInOwnFrame = ( calls, inputs ) => {
  const seq = calls.filter( c => inputs.includes( c ) || c === 'frame' );
  const firstPress = seq.findIndex( c => c === 'down' || c === 'touchStart' );
  for ( let i = firstPress; i < seq.length; i++ ) {
    if ( inputs.includes( seq[ i ] ) ) { assert.equal( seq[ i + 1 ], 'frame', `${seq[ i ]} at ${i} not followed by a frame: ${seq.join( ',' )}` ); }
  }
};

test( 'DF1 mouseDrag: the press, each of the ten moves and the release get a frame of their own', async () => {
  const calls = [];
  await mouseDrag( fakePage( calls ), { x: 0, y: 0 }, { x: 100, y: 0 }, 30 );
  inputsEachInOwnFrame( calls, [ 'move', 'down', 'up' ] );
  assert.equal( calls.filter( c => c === 'frame' ).length, 12, calls.join( ',' ) );
  assert.equal( calls.filter( c => c === 'wait 30' ).length, 10, 'the pause between moves stays' );
} );

test( 'DF2 touchDrag: touchStart, each of the ten touchMoves and touchEnd get a frame of their own', async () => {
  const calls = [];
  await touchDrag( fakePage( calls ), { x: 0, y: 0 }, { x: 0, y: 90 }, 30 );
  inputsEachInOwnFrame( calls, [ 'touchStart', 'touchMove', 'touchEnd' ] );
  assert.equal( calls.filter( c => c === 'frame' ).length, 12, calls.join( ',' ) );
} );

test( 'DF3 stepMs 0: no pause between the moves, only the settle after the release', async () => {
  const calls = [];
  await mouseDrag( fakePage( calls ), { x: 0, y: 0 }, { x: 100, y: 0 }, 0 );
  assert.deepEqual( calls.filter( c => c.startsWith( 'wait' ) ), [ 'wait 500' ] );
} );
