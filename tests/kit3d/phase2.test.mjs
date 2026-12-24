// Defects found while building the reference scene (faradays-law), kept as regression tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHider } from '../../kit3d/runtime/sim.mjs';

const node = ( opts = {}, children = [] ) => ( { children, opacity: 1, visible: true, _inputListeners: [], ...opts } );

test( 'makeHider.restore gives back opacity only; a `visible` the sim itself drives (field lines, a coil that appears) is not overwritten', () => {
  const driven = node( { visible: false } ); // the sim shows it later, e.g. field lines checkbox
  const h = makeHider( [ { node: driven, mode: 'opacity' } ] );
  h.apply();
  driven.visible = true; // the sim's own property link
  assert.equal( h.wasVisible( driven ), true, 'wasVisible reports the sim-driven flag, not the one from the first frame' );
  h.restore();
  assert.equal( driven.opacity, 1 );
  assert.equal( driven.visible, true, 'restore must not put the stale first-frame flag (false) back');
} );

test( 'makeHider.restore still gives back `visible` where the kit itself hid the node (mode visible)', () => {
  const canvas = node();
  const h = makeHider( [ { node: canvas, mode: 'visible' } ] );
  h.apply();
  assert.equal( canvas.visible, false );
  assert.equal( h.wasVisible( canvas ), true );
  h.restore();
  assert.equal( canvas.visible, true );
} );

test( 'makeHider.restore never touches the opacity of a mode `visible` node: the sim drives it (beam opacity follows the intensity)', () => {
  const beam = node( { opacity: 0.23 } );
  const h = makeHider( [ { node: beam, mode: 'visible' } ] );
  h.apply();
  beam.opacity = 0.12; // the sim writes the new intensity while the kit keeps the node invisible
  h.restore();
  assert.equal( beam.visible, true );
  assert.equal( beam.opacity, 0.12, 'restore must not put the stale first-frame opacity back' );
} );
