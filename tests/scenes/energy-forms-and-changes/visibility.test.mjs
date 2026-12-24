// Independent checks for scenes/energy-forms-and-changes/visibility.mjs (which chunks the 3D view draws at all). Reference: PhET's own
// source, energy-forms-and-changes 1.5 (EnergyChunkNode, EnergyChunkLayer, MoveFadeModelElementNode), confirmed in the built HTML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkFade, hiddenChunkIds } from '../../../scenes/energy-forms-and-changes/visibility.mjs';

const close = ( a, b, tol = 1e-9 ) => Math.abs( a - b ) <= tol;
// chunkFade and hiddenChunkIds decide which chunks the 3D view draws at all. The reference is PhET's own source (energy-forms-and-
// changes 1.5): EnergyChunkNode.updateTransparency `t = 1; if ( z < 0 ) t = max( ( 0.1 + z ) / 0.1, 0 )` (checked in the built HTML),
// and the systems screen's EnergyChunkLayers, each a child of one element node that the carousel fades out when it is not selected.
test( 'chunkFade is EnergyChunkNode.updateTransparency: only chunks behind the plane fade, fully at 0.1 m', () => {
  for ( const z of [ 0, 0.01, 0.05, 0.1, 0.3 ] ) { assert.equal( chunkFade( z ), 1, `z = ${z} is in front: opaque` ); }
  assert.ok( close( chunkFade( -0.025 ), 0.75 ) && close( chunkFade( -0.05 ), 0.5 ) && close( chunkFade( -0.1 ), 0 ) );
  assert.equal( chunkFade( -0.4 ), 0 );
} );

test( 'hiddenChunkIds drops exactly the chunks held by a faded element node', () => {
  // the state the QA shots caught: the rider slid away (faded) while its model still holds chunks, the heater's water keeps its
  // thermal chunks after the user picked a bulb, a chunk the generator just took over is listed by both
  const owners = [
    { node: 'biker', lists: [ [ { id: 1 }, { id: 2 }, { id: 9 } ] ] },
    { node: 'faucet', lists: [ [ { id: 3 } ] ] },
    { node: 'generator', lists: [ [ { id: 9 } ], null ] },
    { node: 'heater', lists: [ [], [ { id: 4 } ], [ { id: 5 }, { id: 6 } ] ] },
    { node: 'incBulb', lists: [ [ { id: 7 } ] ] }
  ];
  const on = new Set( [ 'faucet', 'generator', 'incBulb' ] );
  const hidden = hiddenChunkIds( owners, n => on.has( n ) );
  assert.deepEqual( [ ...hidden ].sort( ( a, b ) => a - b ), [ 1, 2, 4, 5, 6 ] );
  assert.ok( !hidden.has( 3 ) && !hidden.has( 7 ) && !hidden.has( 9 ), 'chunks of shown elements stay' );
  assert.ok( !hidden.has( 42 ), 'a chunk in no listed layer is not hidden' );
  assert.equal( hiddenChunkIds( owners, () => true ).size, 0, 'all elements shown: nothing hidden' );
} );
