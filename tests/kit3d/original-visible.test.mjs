// kit.originalVisible (what V12 counts as present): asked only of the hiders that hold the node (gate V12, 2026-11-12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHider } from '../../kit3d/runtime/sim.mjs';
import { originalVisibleIn } from '../../kit3d/runtime/boot.mjs';

const node = ( opts = {}, children = [] ) => ( { children, opacity: 1, visible: true, _inputListeners: [], ...opts } );

test( 'OV1 a node only the fixed hider hid (mode visible) was visible: the orbit hider that does not hold it is not asked', () => {
  const canvas = node(), other = node();
  const hider = makeHider( [ { node: canvas, mode: 'visible' } ] );
  const orbit = makeHider( [ { node: other, mode: 'visible' } ] );
  hider.apply(); orbit.apply();
  assert.equal( canvas.visible, false, 'the kit hid it' );
  assert.equal( originalVisibleIn( [ hider, orbit ], canvas ), true );
  orbit.restore(); // 고정: the orbit hider holds nothing
  assert.equal( originalVisibleIn( [ hider, orbit ], canvas ), true );
} );

test( 'OV2 a node only the orbit hider hid was visible', () => {
  const lamp = node();
  const hider = makeHider( [] ), orbit = makeHider( [ { node: lamp, mode: 'visible' } ] );
  hider.apply(); orbit.apply();
  assert.equal( originalVisibleIn( [ hider, orbit ], lamp ), true );
} );

test( 'OV3 both hiders hold the node: the first one saw it visible, the second saw the first one\'s false', () => {
  const beam = node();
  const hider = makeHider( [ { node: beam, mode: 'visible' } ] ), orbit = makeHider( [ { node: beam, mode: 'visible' } ] );
  hider.apply(); orbit.apply(); // the frame order in boot.mjs
  assert.equal( originalVisibleIn( [ hider, orbit ], beam ), true );
} );

test( 'OV4 a node the sim itself keeps invisible stays invisible, held or not', () => {
  const off = node( { visible: false } ), loose = node( { visible: false } );
  const hider = makeHider( [ { node: off, mode: 'visible' } ] ), orbit = makeHider( [ { node: off, mode: 'visible' } ] );
  hider.apply(); orbit.apply();
  assert.equal( originalVisibleIn( [ hider, orbit ], off ), false );
  assert.equal( originalVisibleIn( [ hider, orbit ], loose ), false, 'a node no hider holds answers with its own flag' );
  assert.equal( originalVisibleIn( [ hider, orbit ], node() ), true );
} );
