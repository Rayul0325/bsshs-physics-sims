// V14 independent reference for scenes/build-an-atom/derive.mjs: the electron-cloud radius rule of shred ElectronCloudView
// (pinned fa857e5), written out here as a table from the source (inner shell 85, outer shell 130 model units, ParticleAtom
// defaults; MAX_ELECTRONS 10; r_min = 0.5 x inner; the radius grows linearly to the outer shell at 10 electrons), not computed
// with derive.mjs's formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudRadius, MAX_ELECTRONS } from '../../../scenes/build-an-atom/derive.mjs';

// n -> radius, by hand: 42.5 + 8.75 n (8.75 = (130 - 42.5) / 10)
const TABLE = [ [ 1, 51.25 ], [ 2, 60 ], [ 3, 68.75 ], [ 4, 77.5 ], [ 5, 86.25 ], [ 6, 95 ], [ 7, 103.75 ], [ 8, 112.5 ], [ 9, 121.25 ], [ 10, 130 ] ];

test( 'cloudRadius reproduces the ElectronCloudView table for the default shells', () => {
  for ( const [ n, r ] of TABLE ) { assert.ok( Math.abs( cloudRadius( n, 85, 130 ) - r ) < 1e-9, `n = ${n}: ${cloudRadius( n, 85, 130 )} vs ${r}` ); }
} );

test( 'no electron, no cloud; a full shell set reaches the outer shell exactly', () => {
  assert.equal( cloudRadius( 0, 85, 130 ), 0 );
  assert.equal( MAX_ELECTRONS, 10 );
  assert.equal( cloudRadius( MAX_ELECTRONS, 85, 130 ), 130 );
  assert.equal( cloudRadius( MAX_ELECTRONS, 40, 70 ), 70 );
} );

test( 'the radius grows strictly with the electron count (the trend V14 checks against the model)', () => {
  for ( let n = 1; n < 10; n++ ) { assert.ok( cloudRadius( n + 1, 85, 130 ) > cloudRadius( n, 85, 130 ) ); }
} );
