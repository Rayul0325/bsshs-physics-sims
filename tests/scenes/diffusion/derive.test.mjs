// Independent checks of scenes/diffusion/derive.mjs against values read from the live diffusion model (built page
// build/bsshs-theme/diffusion/diffusion_ko.html, 2026-11-08) and against the 2D drawing PhET makes from the same model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { particleViewRadius, particleDepth } from '../../../scenes/diffusion/derive.mjs';

// live model: modelViewTransform.matrix.entries = [0.04, 0, 0, 0, -0.04, 0, 670, 520, 1]
const PX_PER_PM = 0.04;
const close = ( a, b, eps = 1e-9 ) => Math.abs( a - b ) < eps;

test( 'particleViewRadius: the default particle (125 pm) and the radius spinner range (50..250 pm) in px', () => {
  // live model: particle1Settings.radiusProperty range 50..250, default 125; a particle's _radius follows it (125 -> 250 measured)
  assert.ok( close( particleViewRadius( 125, PX_PER_PM ), 5 ) );
  assert.ok( close( particleViewRadius( 50, PX_PER_PM ), 2 ) );
  assert.ok( close( particleViewRadius( 250, PX_PER_PM ), 10 ) );
  // proportional with no offset: twice the model radius is twice the drawn radius
  assert.ok( close( particleViewRadius( 200, PX_PER_PM ), 2 * particleViewRadius( 100, PX_PER_PM ) ) );
} );

test( 'particleViewRadius: the same scale maps the box to PhET\'s 2D box', () => {
  // live model: container 16000 x 8750 pm, wall 75 pm; the 2D wall rectangle (DiffusionContainerNode child 1) spans layout
  // x 27..673, y 167..523: inner 640 x 350 px plus a 3 px wall on each side
  const s = n => particleViewRadius( n, PX_PER_PM ); // the scale is linear, so it converts any model length
  assert.ok( close( s( 16000 ) + 2 * s( 75 ), 673 - 27 ) );
  assert.ok( close( s( 8750 ) + 2 * s( 75 ), 523 - 167 ) );
  // divider: dividerX -8000 pm, dividerThickness 100 pm -> the solid divider line (lineWidth 4) at layout x 348..352
  assert.ok( close( 670 + s( -8000 ) - s( 100 ) / 2, 348 ) && close( 670 + s( -8000 ) + s( 100 ) / 2, 352 ) );
} );

test( 'particleDepth: every particle lies inside the box, clear of the front and back guide channels, for the largest particle', () => {
  const depth = particleViewRadius( 4000, PX_PER_PM ); // container.depth 4000 pm -> 160 px
  assert.equal( depth, 160 );
  const rMax = particleViewRadius( 250, PX_PER_PM );   // radius spinner range 50..250 pm (live model) -> 10 px
  // the divider guide channels reach 6.6 px in from the front glass and 6 px out from the back panel
  for ( let i = 0; i < 1000; i++ ) {
    const z = particleDepth( i, depth, rMax );
    assert.ok( z + rMax < -6.6 && z - rMax > -depth + 6, `particle ${i} at z ${z}` );
  }
} );

test( 'particleDepth: fixed per particle and spread over the whole free depth (no sheet, no clumps)', () => {
  const depth = 160, rMax = 10, near = -6.6 - rMax - 0.5, far = -depth + 6 + rMax + 0.5;
  assert.equal( particleDepth( 7, depth, rMax ), particleDepth( 7, depth, rMax ) );
  // 40 particles (the panel's usual count) fill 8 equal depth bins with 3..7 each: the golden-ratio sequence leaves no empty bin
  const bins = new Array( 8 ).fill( 0 );
  for ( let i = 0; i < 40; i++ ) { const f = ( particleDepth( i, depth, rMax ) - near ) / ( far - near ); bins[ Math.min( 7, Math.floor( f * 8 ) ) ]++; }
  assert.ok( bins.every( b => b >= 3 && b <= 7 ), bins.join( ',' ) );
  // neighbouring particle numbers land far apart in depth (at least a fifth of the free range)
  for ( let i = 0; i < 100; i++ ) {
    assert.ok( Math.abs( particleDepth( i + 1, depth, rMax ) - particleDepth( i, depth, rMax ) ) > ( near - far ) / 5 );
  }
} );
