// Independent check of scenes/keplers-laws/derive.mjs against values read from the pinned PhET build (keplers-laws at
// 4706dbc, solar-system-common at dc46f5a): the BodyNode radius PhET draws, measured in the running sim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyViewRadius } from '../../../scenes/keplers-laws/derive.mjs';

// Measured in the built sim (first-law screen, default state, zoomScaleProperty 100 px/AU):
// sun   radiusProperty 0.13450481595779182 AU -> BodyNode._radius 13.450481595779182 px
// planet radiusProperty 0.08473272446872888 AU -> BodyNode._radius 8.473272446872889 px
const TABLE = [
  { name: 'sun', modelRadius: 0.13450481595779182, zoom: 100, drawn: 13.450481595779182 },
  { name: 'planet', modelRadius: 0.08473272446872888, zoom: 100, drawn: 8.473272446872889 }
];

test( 'bodyViewRadius reproduces the radius PhET BodyNode draws', () => {
  for ( const row of TABLE ) {
    assert.ok( Math.abs( bodyViewRadius( row.modelRadius, row.zoom ) - row.drawn ) < 1e-9, row.name );
  }
} );

test( 'bodyViewRadius scales with the zoom (uniform model-view transform) and with the cube root of the mass', () => {
  // star mass panel: radiusProperty measured 0.1067565431730939 at 100, 0.13450481595779182 at 200, 0.15396957851889898 at 300
  // (mass units of the sim). A uniform-density body has r proportional to m^(1/3): the ratios must be (1/2)^(1/3) and (3/2)^(1/3).
  const r100 = bodyViewRadius( 0.1067565431730939, 100 ), r200 = bodyViewRadius( 0.13450481595779182, 100 ), r300 = bodyViewRadius( 0.15396957851889898, 100 );
  assert.ok( Math.abs( r100 / r200 - Math.cbrt( 0.5 ) ) < 1e-9 );
  assert.ok( Math.abs( r300 / r200 - Math.cbrt( 1.5 ) ) < 1e-9 );
  assert.ok( Math.abs( bodyViewRadius( 0.1345, 50 ) - bodyViewRadius( 0.1345, 100 ) / 2 ) < 1e-12 );
  assert.equal( bodyViewRadius( 0.1, -100 ), 10 ); // the transform's y flip does not change the drawn radius
  assert.equal( bodyViewRadius( NaN, 100 ), 0 );
} );
