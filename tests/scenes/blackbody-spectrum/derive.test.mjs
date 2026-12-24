// V14 independent reference for scenes/blackbody-spectrum/derive.mjs (thermometerColumn).
// The reference values are what the BUILT sim draws, measured in build/bsshs-theme/blackbody-spectrum/blackbody-spectrum_ko.html
// (2026-11-08, scenery graph read in Chrome): the y of the four labelled tick marks the sim prints beside the thermometer
// (BlackbodySpectrumThermometer.createLabeledTick, centred on the mark's temperature), and the fluid node's rectangle and
// clipped bounds at the two ends of the range. Those come from the sim's own objects, not from derive.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thermometerColumn, THERMOMETER } from '../../../scenes/blackbody-spectrum/derive.mjs';

// label marks: { temperature (BlackbodyConstants), centre y of the mark in the thermometer node (px, y down) }
const LABEL_MARKS = [
  { name: '지구', T: 250, y: -14.563247205222511 },
  { name: '전구', T: 3000, y: -117.12846303644466 },
  { name: '태양', T: 5800, y: -221.558500973689 },
  { name: '시리우스 A', T: 9950, y: -376.33873577353336 }
];

test( 'thermometerColumn: the liquid top sits on every labelled mark the sim prints', () => {
  for ( const m of LABEL_MARKS ) {
    assert.ok( Math.abs( thermometerColumn( m.T ).top - m.y ) < 1e-9, `${m.name} ${m.T} K: ${thermometerColumn( m.T ).top} vs ${m.y}` );
  }
} );

test( 'thermometerColumn: ends of the range as the built sim clips them', () => {
  // minimum temperature: the column starts at the flat top of the bulb liquid (zeroLevel bulbTop); the 2D fluid node is then the
  // 1 px overlap only (bounds -12.6984 .. -11.6984 measured)
  const lo = thermometerColumn( THERMOMETER.minTemperature );
  assert.ok( Math.abs( lo.top - -12.698425099200291 ) < 1e-9 );
  assert.ok( Math.abs( lo.visibleBottom - lo.top - 1 ) < 1e-9 );
  // maximum temperature: PhET's rectangle reaches y = -415.5, its clip (the bore's rounded top) ends at -414.5: bounds height 402.8016
  const hi = thermometerColumn( THERMOMETER.maxTemperature );
  assert.ok( Math.abs( hi.unclampedTop - -415.5 ) < 1e-9 );
  assert.ok( Math.abs( hi.top - -414.5 ) < 1e-9 );
  assert.ok( Math.abs( ( hi.visibleBottom - hi.top ) - 402.8015749007997 ) < 1e-9 );
} );

test( 'thermometerColumn: geometry of the glass and bore from first principles', () => {
  const g = thermometerColumn( 5800 );
  // bore 14 px wide (tube 20 minus line 3 minus glass 3), bulb liquid 29 px (35 - 3 - 3); the bore meets the bulb liquid where a
  // circle of radius 14.5 is 7 off-axis: Pythagoras
  assert.equal( g.boreRadius, 7 );
  assert.equal( g.bulbFluidRadius, 14.5 );
  assert.ok( Math.abs( g.fluidBottom + Math.sqrt( 14.5 ** 2 - 7 ** 2 ) ) < 1e-12 );
  // outline: tube 400 tall above the bulb's top edge (17.5), ending in a half circle of radius 10, stroke 3 wide: the 2D path's
  // bounds are y -419 .. 19 (measured), i.e. outline top -417.5 plus half the line
  assert.ok( Math.abs( g.outlineTop - THERMOMETER.lineWidth / 2 - -419 ) < 1e-9 );
  assert.ok( Math.abs( g.glassOuterBulb - 19 ) < 1e-12 );
  // the liquid never reaches into the glass: bore inside the inner wall, bulb liquid inside the inner bulb wall
  assert.ok( g.boreRadius < g.glassInnerTube && g.bulbFluidRadius < g.glassInnerBulb );
} );

test( 'thermometerColumn: linear in temperature (equal steps of T give equal steps of height) below the rounded top', () => {
  const a = thermometerColumn( 1000 ).top, b = thermometerColumn( 4000 ).top, c = thermometerColumn( 7000 ).top;
  assert.ok( Math.abs( ( b - a ) - ( c - b ) ) < 1e-9 );
  assert.ok( c < b && b < a, 'hotter is higher (y down)' );
} );
