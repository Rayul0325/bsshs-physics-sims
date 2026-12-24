// Independent checks of scenes/gravity-and-orbits/derive.mjs. References: positions and drawn widths measured in the live
// 2D sim (gravity-and-orbits 1.6.27, both screens, default state: BodyNode translation and body-renderer width), hand
// computation of PhET's path fade rule, and published body sizes (IAU 2015 Resolution B3, IUGG mean Earth radius,
// NASA lunar fact sheet, ISS truss span).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelToView, viewDiameter, pathFade, sizeExaggeration, REAL_DIAMETER } from '../../../scenes/gravity-and-orbits/derive.mjs';

// Matrix3 entries read from the live model (scene transformProperty) and the 2D numbers measured with them
const E_SUN = [ 1.7536407766990292e-09, 0, 0, 0, -1.7536407766990288e-09, 0, 491.792071197411, 361.25, 1 ];
const E_MOON = [ 5.611650485436859e-07, 0, 0, 0, -5.611650485436894e-07, 0, -82054.50576569528, 361.25, 1 ];
const E_ISS = [ 3.0302912621359227e-05, 0, 0, 0, -3.0302912621359223e-05, 0, 491.792071197411, 361.25, 1 ];
const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

test( 'modelToView puts every body where the live 2D BodyNode stands', () => {
  const cases = [
    [ E_SUN, { x: 0, y: 0 }, { x: 491.792071197411, y: 361.25 } ],
    [ E_SUN, { x: 147098074000, y: 0 }, { x: 749.7492519377023, y: 361.25 } ],
    [ E_SUN, { x: 147098074000, y: 8664560000 }, { x: 749.7492519377023, y: 346.0554742718447 } ],
    [ E_SUN, { x: 147098074000, y: 363300000 }, { x: 749.7492519377023, y: 360.61290230582523 } ], // to-scale moon
    [ E_MOON, { x: 147098074000, y: 0 }, { x: 491.79207119741477, y: 361.25 } ],
    [ E_MOON, { x: 147098074000, y: 363300000 }, { x: 491.79207119741477, y: 157.37873786407766 } ],
    [ E_ISS, { x: 6718045.5, y: 0 }, { x: 695.3684169702266, y: 361.25 } ]
  ];
  for ( const [ e, p, want ] of cases ) {
    const v = modelToView( e, p );
    close( v.x, want.x, 1e-6, 'x' ); close( v.y, want.y, 1e-6, 'y' );
  }
} );

test( 'modelToView is the general affine map (rotation and shear terms too), y up in the model is y down in the view', () => {
  const a = 0.3, s = 2;
  const e = [ s * Math.cos( a ), s * Math.sin( a ), 0, -s * Math.sin( a ), s * Math.cos( a ), 0, 10, -4, 1 ]; // column-major
  const p = { x: 3, y: -7 };
  const v = modelToView( e, p );
  close( v.x, s * ( Math.cos( a ) * 3 - Math.sin( a ) * -7 ) + 10, 1e-12, 'rot x' );
  close( v.y, s * ( Math.sin( a ) * 3 + Math.cos( a ) * -7 ) - 4, 1e-12, 'rot y' );
  // PhET's transforms flip y: a body 1 m "up" in the model is drawn higher on screen (smaller view y)
  assert.ok( modelToView( E_SUN, { x: 0, y: 1e10 } ).y < modelToView( E_SUN, { x: 0, y: 0 } ).y );
} );

test( 'viewDiameter equals the width PhET draws each body with, including the 2 px floor on the to-scale screen', () => {
  const cases = [
    [ 69569999999.99991, E_SUN, 122.0007888349513 ], [ 10193599999.999989, E_SUN, 17.875912621359205 ], [ 2763840000, E_SUN, 4.846782524271845 ],
    [ 191129999.99999982, E_MOON, 107.25547572815458 ], [ 51821999.99999995, E_MOON, 29.08069514563086 ],
    [ 10193599.99999999, E_ISS, 308.8957700970871 ], [ 1819999.9999999986, E_ISS, 55.15130097087375 ],
    [ 1391399999.9999983, E_SUN, 2.4400157766990263 ], [ 12741999.999999989, E_SUN, 2 ], [ 3454800, E_SUN, 2 ], [ 12741999.999999989, E_MOON, 7.150365048543639 ]
  ];
  for ( const [ d, e, w ] of cases ) { close( viewDiameter( d, e ), w, 1e-6, `diameter ${d}` ); }
  assert.equal( viewDiameter( 0, E_SUN ), 2 );
  // mass x 2 at the same density: diameter x 2^(1/3) (live: 10193599999.99999 -> 12843131214.208363 m)
  close( viewDiameter( 12843131214.208363, E_SUN ) / viewDiameter( 10193599999.999989, E_SUN ), Math.cbrt( 2 ), 1e-9, 'cube root' );
} );

test( 'pathFade: solid for the first 85 % of the maximum path length, linear fade to 0 at 100 %, nothing beyond', () => {
  const e = [ 1e-9, 0, 0, 0, -1e-9, 0, 0, 0, 1 ];
  const maxPath = 1e12; // -> L = 1000 view px, solid up to 850 px
  assert.equal( pathFade( 0, maxPath, e ), 1 );
  assert.equal( pathFade( 850, maxPath, e ), 1 );
  close( pathFade( 925, maxPath, e ), 0.5, 1e-12, 'midpoint of the fade' );
  close( pathFade( 970, maxPath, e ), 0.2, 1e-12, '80 % into the fade' );
  close( pathFade( 1000, maxPath, e ), 0, 1e-12, 'end of the fade' );
  assert.equal( pathFade( 5000, maxPath, e ), 0 );
  // zooming in (bigger px per metre) makes the drawn path longer in px, the same length in metres
  assert.equal( pathFade( 1500, maxPath, [ 2e-9, 0, 0, 0, -2e-9, 0, 0, 0, 1 ] ), 1 );
} );

test( 'REAL_DIAMETER is the to-scale screen and agrees with published sizes', () => {
  // to-scale screen, live: star 1391399999.9999983 m, planet 12741999.999999989 m, moon 3454800 m, satellite 91 m
  close( REAL_DIAMETER.star, 1391399999.9999983, 1, 'star' );
  close( REAL_DIAMETER.planet, 12741999.999999989, 1e-3, 'planet' );
  close( REAL_DIAMETER.moon, 3454800, 1e-6, 'moon' );
  close( REAL_DIAMETER.satellite, 91, 1e-9, 'satellite' );
  // published: nominal solar radius 6.957e8 m (IAU 2015 B3), mean Earth radius 6371.0088 km (IUGG), mean lunar radius 1737.4 km
  close( REAL_DIAMETER.star / ( 2 * 6.957e8 ), 1, 1e-12, 'Sun' );
  close( REAL_DIAMETER.planet / ( 2 * 6371.0088e3 ), 1, 1e-5, 'Earth' );
  // PhET's MOON_RADIUS is 1727.4 km: 0.58 % below the published 1737.4 km (a 10 km slip, kept: the scene draws what the model uses)
  close( REAL_DIAMETER.moon / ( 2 * 1737.4e3 ), 1, 0.006, 'Moon' );
  // the space station: PhET 91 m; the real ISS truss is about 109 m long, so the same order of size
  assert.ok( REAL_DIAMETER.satellite > 0.8 * 109 && REAL_DIAMETER.satellite < 109 );
} );

test( 'sizeExaggeration: model screen (live diameters) against the to-scale screen', () => {
  close( sizeExaggeration( 69569999999.99991, 'star' ), 50, 1e-9, 'Sun' );
  close( sizeExaggeration( 10193599999.999989, 'planet' ), 800, 1e-9, 'Earth' );
  close( sizeExaggeration( 2763840000, 'moon' ), 800, 1e-9, 'Moon' );
  close( sizeExaggeration( 191129999.99999982, 'planet' ), 15, 1e-9, 'Earth, Earth-Moon scene' );
  close( sizeExaggeration( 51821999.99999995, 'moon' ), 15, 1e-9, 'Moon, Earth-Moon scene' );
  close( sizeExaggeration( 10193599.99999999, 'planet' ), 0.8, 1e-9, 'Earth, space-station scene' );
  close( sizeExaggeration( 1819999.9999999986, 'satellite' ), 20000, 1e-6, 'space station' );
  close( sizeExaggeration( 1391399999.9999983, 'star' ), 1, 1e-12, 'to scale' );
} );
