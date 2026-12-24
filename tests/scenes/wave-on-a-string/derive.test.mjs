// scenes/wave-on-a-string/derive.mjs: the bead placement is PhET's own view transform. Checked against the PhET constants
// (WOASConstants.ts, wave-on-a-string 1.2) and against the sim's own ruler, independently of the scene code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beadLayout, NUMBER_OF_BEADS } from '../../../scenes/wave-on-a-string/derive.mjs';

// WOASConstants: VIEW_ORIGIN_X = 150, VIEW_ORIGIN_Y = 265, SCALE_FROM_ORIGINAL = 1.25, MODEL_UNITS_PER_GAP = 10
// VIEW_END_X = VIEW_ORIGIN_X + SCALE_FROM_ORIGINAL * ( ( NUMBER_OF_BEADS - 1 ) * MODEL_UNITS_PER_GAP ) = 900
test( 'beadLayout: first and last bead sit on the PhET string ends', () => {
  assert.deepEqual( beadLayout( 0, 0 ), { x: 150, y: 265 } );
  assert.deepEqual( beadLayout( NUMBER_OF_BEADS - 1, 0 ), { x: 900, y: 265 } );
  assert.equal( NUMBER_OF_BEADS, 61 );
} );

test( 'beadLayout: equal gaps of 12.5 view units along the string', () => {
  for ( let i = 1; i < NUMBER_OF_BEADS; i++ ) { assert.ok( Math.abs( beadLayout( i, 0 ).x - beadLayout( i - 1, 0 ).x - 12.5 ) < 1e-12 ); }
} );

// The sim's horizontal ruler is 10 cm long and 10 * modelToViewDeltaX( MODEL_UNITS_PER_CM ) = 1000 view units wide, so 1 cm on the
// ruler is 100 view units. A model height of 80 model units (1 cm, MODEL_UNITS_PER_CM) must land 100 view units lower.
test( 'beadLayout: 1 cm of model height is 1 cm on the sim ruler (100 view units), positive down', () => {
  const cm = beadLayout( 7, 80 ).y - beadLayout( 7, 0 ).y;
  assert.ok( Math.abs( cm - 100 ) < 1e-12 );
  assert.ok( beadLayout( 3, -10 ).y < beadLayout( 3, 0 ).y );
} );

// WrenchNode clamps the left end to +-MAX_START_AMPLITUDE_CM * MODEL_UNITS_PER_CM = +-104 model units: 130 view units each way.
test( 'beadLayout: the wrench range (+-1.3 cm) spans 135..395 view units', () => {
  assert.ok( Math.abs( beadLayout( 0, -104 ).y - 135 ) < 1e-12 );
  assert.ok( Math.abs( beadLayout( 0, 104 ).y - 395 ) < 1e-12 );
} );
