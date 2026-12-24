// Independent checks of scenes/gases-intro/derive.mjs against values read from the live gases-intro 1.1.6 model (2026-11-08,
// both screens identical) and against the ideal gas law.
import test from 'node:test';
import assert from 'node:assert/strict';
import { containerBox, particleViewRadius, meanParticleViewRadius, particleLayerZ } from '../../../scenes/gases-intro/derive.mjs';

const PX_PER_PM = 0.04; // modelViewTransform.matrix.entries = [0.04, 0, 0, 0, -0.04, 0, 645, 475, 1] on both screens (live model)
const DEFAULT = { widthPm: 10000, heightPm: 8750, depthPm: 4000, wallPm: 75, pxPerPm: PX_PER_PM };
const close = ( a, b, eps = 1e-9 ) => Math.abs( a - b ) < eps;

test( 'containerBox: the default container (10000 x 8750 x 4000 pm, walls 75 pm) is 400 x 350 x 160 px with 3 px walls', () => {
  const b = containerBox( DEFAULT );
  assert.ok( close( b.innerW, 400 ) && close( b.innerH, 350 ) && close( b.depth, 160 ) && close( b.wall, 3 ) );
  // the 2D wall path (IdealGasLawContainerNode child 2) spans x 242..648 in layout px: 406 = 400 + 2 walls
  assert.ok( close( b.outerW, 648 - 242 ) );
  // the model's own container.volumeProperty for that container is 3.5e11 pm^3
  assert.equal( b.volumePm3, 3.5e11 );
} );

test( 'containerBox: the depth drawn is the depth the pressure uses (P = NkT/V against the model reading)', () => {
  // live model: 100 heavy particles at T = 300 K in the default container -> pressureKilopascalsProperty 1183.248 kPa
  const kB = 1.380649e-23; // J/K (SI, exact since 2019)
  const p = b => 100 * kB * 300 / ( b.volumePm3 * 1e-36 ) / 1000;
  const got = p( containerBox( DEFAULT ) );
  assert.ok( Math.abs( got - 1183.248 ) / 1183.248 < 2e-3, `NkT/V = ${got} kPa vs the model's 1183.248 kPa` );
  // a box drawn half as deep would claim twice the pressure: the check depends on the depth
  assert.ok( Math.abs( p( containerBox( { ...DEFAULT, depthPm: 2000 } ) ) - 1183.248 ) / 1183.248 > 0.5 );
} );

test( 'containerBox: the width range of the movable left wall', () => {
  // container.widthRange is 5000..15000 pm (live model): 200..600 px between the inner faces
  assert.ok( close( containerBox( { ...DEFAULT, widthPm: 5000 } ).innerW, 200 ) );
  assert.ok( close( containerBox( { ...DEFAULT, widthPm: 15000 } ).innerW, 600 ) );
  assert.ok( containerBox( { ...DEFAULT, widthPm: 6000 } ).outerW < containerBox( { ...DEFAULT, widthPm: 14000 } ).outerW );
} );

test( 'particleViewRadius: the two species in px', () => {
  // live model: heavy particle _radius 125 pm (_mass 28), light particle _radius 87.5 pm (_mass 4)
  assert.ok( close( particleViewRadius( 125, PX_PER_PM ), 5 ) );
  assert.ok( close( particleViewRadius( 87.5, PX_PER_PM ), 3.5 ) );
  assert.ok( particleViewRadius( 87.5, PX_PER_PM ) < particleViewRadius( 125, PX_PER_PM ) );
} );

test( 'meanParticleViewRadius: mean over the lists, null when empty, falls as light particles are added', () => {
  const heavy = n => Array.from( { length: n }, () => ( { _radius: 125 } ) );
  const light = n => Array.from( { length: n }, () => ( { _radius: 87.5 } ) );
  assert.equal( meanParticleViewRadius( [ [], null ], PX_PER_PM ), null );
  assert.ok( close( meanParticleViewRadius( [ heavy( 50 ), [] ], PX_PER_PM ), 5 ) );
  // 50 heavy + 30 light: (50 * 5 + 30 * 3.5) / 80 = 4.4375 px; + 100 light: (250 + 350) / 150 = 4 px
  assert.ok( close( meanParticleViewRadius( [ heavy( 50 ), light( 30 ) ], PX_PER_PM ), 4.4375 ) );
  assert.ok( close( meanParticleViewRadius( [ heavy( 50 ), light( 100 ) ], PX_PER_PM ), 4 ) );
  // particles that left through the open top count too (the scene passes the outside lists as well)
  assert.ok( close( meanParticleViewRadius( [ heavy( 1 ), [], heavy( 1 ), light( 2 ) ], PX_PER_PM ), 4.25 ) );
} );

test( 'particleLayerZ: the particle layer is the middle of the box, with room for the largest particle on both sides', () => {
  const depth = containerBox( DEFAULT ).depth;
  const z = particleLayerZ( depth );
  assert.equal( z, -80 );
  const r = particleViewRadius( 125, PX_PER_PM );
  assert.ok( z - r > -depth && z + r < 0 );
} );
