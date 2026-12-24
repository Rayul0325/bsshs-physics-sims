// Independent checks of scenes/gas-properties/derive.mjs against PhET's own constants and the ideal gas law.
import test from 'node:test';
import assert from 'node:assert/strict';
import { containerBox, particleViewRadius, particleLayerZ } from '../../../scenes/gas-properties/derive.mjs';

const PX_PER_PM = 0.04; // ModelViewTransform2 of every gas-properties screen: 1000 pm -> 40 px (read from the live model: matrix.entries[0])

test( 'containerBox: the Ideal screen container (10000 x 8750 x 4000 pm, walls 75 pm) is 400 x 350 x 160 px with 3 px walls', () => {
  const b = containerBox( { widthPm: 10000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } );
  assert.ok( Math.abs( b.innerW - 400 ) < 1e-9 && Math.abs( b.innerH - 350 ) < 1e-9 && Math.abs( b.depth - 160 ) < 1e-9 && Math.abs( b.wall - 3 ) < 1e-9 );
  // the 2D wall path of that screen spans x 242..648 (406 px = 400 + 2 walls of 3 px)
  assert.ok( Math.abs( b.outerW - 406 ) < 1e-9 );
  // the model's own volumeProperty for that container is 3.5e11 pm^3 (read from the live model, 2026-11-08)
  assert.equal( b.volumePm3, 3.5e11 );
} );

test( 'containerBox: the depth the scene draws is the depth the pressure uses (ideal gas law against the model reading)', () => {
  // live model, Ideal screen, 2026-11-08: N = 100 heavy particles at T = 300 K in the default container -> 1183.248 kPa
  const b = containerBox( { widthPm: 10000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } );
  const kB = 1.380649e-23; // J/K (CODATA, exact since 2019)
  const V = b.volumePm3 * 1e-36; // pm^3 -> m^3
  const pKPa = 100 * kB * 300 / V / 1000;
  assert.ok( Math.abs( pKPa - 1183.248 ) / 1183.248 < 2e-3, `P = NkT/V = ${pKPa} kPa vs the model's 1183.248 kPa` );
  // a box drawn half as deep would claim twice the pressure: the check really depends on the depth
  const half = containerBox( { widthPm: 10000, heightPm: 8750, depthPm: 2000, wallPm: 75, pxPerPm: PX_PER_PM } );
  assert.ok( Math.abs( 100 * kB * 300 / ( half.volumePm3 * 1e-36 ) / 1000 - 1183.248 ) / 1183.248 > 0.5 );
} );

test( 'containerBox: width range and the Diffusion container', () => {
  // IdealGasLawContainer.widthRange is 5000..15000 pm (live model): the left wall moves between 200 and 600 px from the right wall
  assert.ok( Math.abs( containerBox( { widthPm: 5000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } ).innerW - 200 ) < 1e-9 );
  assert.ok( Math.abs( containerBox( { widthPm: 15000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } ).innerW - 600 ) < 1e-9 );
  // Diffusion: 16000 x 8750 pm; its 2D border rectangle spans x 27..673 (646 px = 640 + 2 * 3)
  const d = containerBox( { widthPm: 16000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } );
  assert.ok( Math.abs( d.outerW - 646 ) < 1e-9 );
} );

test( 'particleViewRadius: PhET particle radii in px', () => {
  // GasPropertiesConstants: heavy 125 pm, light 62.5 pm; diffusion settings radius range 50..250 pm (default 125)
  assert.ok( Math.abs( particleViewRadius( 125, PX_PER_PM ) - 5 ) < 1e-12 );
  assert.ok( Math.abs( particleViewRadius( 62.5, PX_PER_PM ) - 2.5 ) < 1e-12 );
  assert.ok( Math.abs( particleViewRadius( 200, PX_PER_PM ) - 8 ) < 1e-12 );
  assert.ok( particleViewRadius( 80, PX_PER_PM ) < particleViewRadius( 200, PX_PER_PM ) );
} );

test( 'particleLayerZ: the particle layer is behind the thermometer bulb and inside the box with room for the largest particle', () => {
  const depth = containerBox( { widthPm: 10000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM } ).depth;
  const rMax = particleViewRadius( 250, PX_PER_PM ); // largest diffusion particle, 10 px
  const bulbBack = 16 + 14; // the scene's thermometer axis is 16 px behind the front, bulb glass radius 14
  const z = particleLayerZ( depth, bulbBack + rMax + 4 );
  assert.equal( z, -44 );
  assert.ok( z + rMax < -bulbBack, 'a particle never reaches the thermometer bulb' );
  assert.ok( z - rMax > -depth && z + rMax < 0, 'a particle stays between the front glass and the back panel' );
  // never deeper than half the chamber, however much clearance is asked for
  assert.equal( particleLayerZ( depth, 500 ), -80 );
} );
