// scenes/waves-intro/derive.mjs: the water relief is a declared display scale (「개념도」 row in truth.json); this only
// pins that it stays strictly linear through zero (crests and troughs where the model puts them) and gentler than
// PhET's own side view (47 view units for amplitude 5, WaveInterferenceUtils.getWaterSideY).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waterRelief, WATER_RELIEF_PER_AMPLITUDE } from '../../../scenes/waves-intro/derive.mjs';

test( 'waterRelief: linear through zero, odd, gentler than the PhET side view', () => {
  assert.equal( waterRelief( 0 ), 0 );
  assert.equal( waterRelief( -2 ), -waterRelief( 2 ) );
  assert.ok( Math.abs( waterRelief( 3 ) - 3 * waterRelief( 1 ) ) < 1e-12 );
  assert.ok( WATER_RELIEF_PER_AMPLITUDE > 0 && WATER_RELIEF_PER_AMPLITUDE < 47 / 5 );
} );
