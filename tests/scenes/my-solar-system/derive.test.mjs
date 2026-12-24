// Independent checks of scenes/my-solar-system/derive.mjs against the values the pinned build (my-solar-system 1.3.15) reports at
// run time, PhET's own constants, and reference data (IAU 2012 au, IAU 2015 nominal solar radius, mean Earth radius).
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelToView, bodyRadius, pathFade, sizeExaggeration, AU_KM } from '../../../scenes/my-solar-system/derive.mjs';

const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

test( 'bodyRadius equals the radii the built sim reports (Body.radiusProperty read in the page)', () => {
  // read from bodies[i].radiusProperty.value of the intro screen at its starting masses 250, 25 and the lab's 0.1
  close( bodyRadius( 250 ), 0.1448909207379104, 1e-12, 'mass 250' );
  close( bodyRadius( 25 ), 0.06725240797889592, 1e-12, 'mass 25' );
  assert.equal( bodyRadius( 0.1 ), 0.03 );
} );

test( 'bodyRadius grows as the cube root of the mass above its 0.03 AU floor', () => {
  // eight times the mass doubles the radius once both are above the floor (0.023 m^(1/3) > 0.03 for m > 2.2185)
  for ( const m of [ 3, 10, 30, 37.5 ] ) { close( bodyRadius( 8 * m ) / bodyRadius( m ), 2, 1e-12, `m = ${m}` ); }
  // the floor: a body of 1e-6 (the sim's minimum) is still drawn 0.03 AU wide
  assert.equal( bodyRadius( 1e-6 ), 0.03 );
  let last = 0;
  for ( let m = 2.3; m <= 300; m += 2.3 ) { const r = bodyRadius( m ); assert.ok( r > last ); last = r; }
} );

test( 'modelToView maps model AU to the screen view as PhET\'s transform does', () => {
  // the intro screen's transform at the default zoom: entries read from view.modelViewTransformProperty (85 px per AU, origin 412, 209)
  const e = [ 85, 0, 0, 0, -85, 0, 412, 209, 1 ];
  assert.deepEqual( modelToView( e, { x: 0, y: 0 } ), { x: 412, y: 209 } );
  // body 2 starts at (2, 0) AU: its BodyNode was found at x 582 (bounds 515..649 around it), y 209
  assert.deepEqual( modelToView( e, { x: 2, y: 0 } ), { x: 582, y: 209 } );
  // y up in the model, down on screen
  assert.deepEqual( modelToView( e, { x: -1, y: 1.5 } ), { x: 327, y: 81.5 } );
} );

test( 'pathFade follows PathsCanvasNode: solid for 85 % of 12 AU, linear fade over the last 15 %', () => {
  const s = 85, L = 20 * 3 / 5 * s; // 1020 px
  assert.equal( pathFade( 0, s ), 1 );
  assert.equal( pathFade( 0.85 * L - 1e-6, s ), 1 );
  close( pathFade( 0.925 * L, s ), 0.5, 1e-12, 'half way through the fade' );
  assert.equal( pathFade( L, s ), 0 );
  assert.equal( pathFade( 2 * L, s ), 0 );
  // zooming in (125 px per AU) keeps the same model length: the fade starts at 0.85 * 12 AU in px
  close( pathFade( 0.85 * 12 * 125 + 0.075 * 12 * 125, 125 ), 0.5, 1e-12, 'zoomed in' );
} );

test( 'sizeExaggeration: the drawn bodies are far larger than real ones (the 「개념도」 label numbers)', () => {
  assert.equal( AU_KM, 149597870.7 );
  // the Sun: 1.9885e30 kg = 198.85 x 10^28 kg; nominal solar radius 695 700 km -> drawn about 29 times too large
  const sun = sizeExaggeration( 198.85, 695700 );
  close( sun, 0.023 * Math.cbrt( 198.85 ) * AU_KM / 695700, 1e-9, 'sun formula' );
  assert.ok( sun > 28.5 && sun < 29.5, `sun ${sun}` );
  // the Earth: 5.9722e24 kg = 5.9722e-4 x 10^28 kg, mean radius 6371.0 km -> on the 0.03 AU floor, about 700 times too large
  const earth = sizeExaggeration( 5.9722e-4, 6371.0 );
  close( earth, 0.03 * AU_KM / 6371.0, 1e-9, 'earth formula' );
  assert.ok( earth > 700 && earth < 710, `earth ${earth}` );
} );
