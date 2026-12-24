// V14 independent references for scenes/projectile-motion/derive.mjs.
// - modelToLayout: points measured in the running 2D sim (projectile-motion 1.0.33 built here): the target node's matrix is
//   (45, 0, 550; 0, 9, 510) for the default target x = 15 m, the cannon's clip node sits at (100, 510) for the model origin.
// - projectileSize: hand-worked from ProjectileObjectViewFactory (maxHeight / maxWidth factors) and the image pixel sizes.
// - customProfile: geometric facts of createCustom, checked with a different method (golden-section search for the teardrop's
//   height, distances to the circle centres for the cap shapes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelToLayout, projectileSize, customProfile, customAspect, MVT, CANNON_LENGTH } from '../../../scenes/projectile-motion/derive.mjs';

const near = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

test( 'modelToLayout matches positions measured in the 2D sim', () => {
  const t = modelToLayout( { x: 15, y: 0 } );
  near( t.x, 550, 1e-9, 'target centre x' ); near( t.y, 510, 1e-9, 'target centre y' );
  const o = modelToLayout( { x: 0, y: 0 } );
  assert.deepEqual( o, { x: 100, y: 510 } );
  // the 10 m cannon of 소개: the height leader line top is at view y 210 (measured: leader line bounds y 210..510)
  near( modelToLayout( { x: 0, y: 10 } ).y, 210, 1e-9, '10 m height' );
  // zoom 2 doubles the scale about the same origin
  near( modelToLayout( { x: 7, y: 2 }, 2 * MVT.scale ).x, 100 + 7 * 60, 1e-9, 'zoomed x' );
  assert.equal( CANNON_LENGTH, 4 );
} );

test( 'projectileSize follows ProjectileObjectViewFactory', () => {
  const car = projectileSize( 'car', 2 );
  near( car.h, 1.5, 1e-12, 'car height = 0.75 d' ); near( car.w, 1.5 * 801 / 239, 1e-12, 'car length from the image aspect' );
  const carL = projectileSize( 'car', 2, true );
  near( carL.h, 3.4, 1e-12, 'crashed car height = 1.7 d' );
  const human = projectileSize( 'human', 0.5 );
  near( human.h, 0.95, 1e-12, 'flying human height = 1.9 d' ); near( human.w, 0.95 * 829 / 376, 1e-12, 'flying human length' );
  const humanL = projectileSize( 'human', 0.5, true );
  near( humanL.w, 0.675, 1e-12, 'standing human width = 1.35 d' ); near( humanL.h, 0.675 * 608 / 258, 1e-12, 'standing human height' );
  const piano = projectileSize( 'piano', 2.2 );
  near( piano.w, 2.42, 1e-12, 'piano width = 1.1 d' ); near( piano.h, 2.42 * 408 / 407, 1e-12, 'piano height' );
  const pk = projectileSize( 'pumpkin', 0.37 );
  near( pk.h, 0.95 * 0.37, 1e-12, 'pumpkin height = 0.95 d' );
  assert.deepEqual( projectileSize( 'baseball', 0.07 ), { w: 0.07, h: 0.07 } );
  assert.deepEqual( projectileSize( 'cannonball', 0.18 ), { w: 0.18, h: 0.18 } );
  assert.deepEqual( projectileSize( null, 1 ), { w: 1, h: 1 } );
  const shell = projectileSize( 'tankShell', 0.15 );
  near( shell.w / shell.h, 293 / 124, 1e-12, 'tank shell aspect' );
} );

test( 'customProfile: sphere at drag coefficient 0.47, centred on the model point', () => {
  for ( const p of customProfile( 0.8, 0.47 ) ) { near( Math.hypot( p.x, p.y ), 0.4, 1e-9, 'distance to the centre' ); }
} );

test( 'customProfile: teardrop at 0.04 (round nose r ahead, half height r, length from the bounds strut)', () => {
  const r = 0.5, m = 4;
  // half height of x = -cos t, y = sin t sin(t/2)^4 found by golden-section search (a different method from sampling)
  const f = t => Math.sin( t ) * Math.pow( Math.sin( t / 2 ), m );
  let a = 0, b = Math.PI; const g = ( Math.sqrt( 5 ) - 1 ) / 2;
  for ( let i = 0; i < 200; i++ ) { const c = b - g * ( b - a ), d = a + g * ( b - a ); if ( f( c ) > f( d ) ) { b = d; } else { a = c; } }
  const k = 1 / f( ( a + b ) / 2 );
  const p = customProfile( 2 * r, 0.04, 400 );
  const xs = p.map( q => q.x ), ys = p.map( q => q.y );
  near( Math.max( ...ys ), r, 2e-4, 'half height' );
  near( Math.max( ...xs ), r, 1e-9, 'nose r ahead of the model point' );
  near( Math.max( ...xs ) - Math.min( ...xs ), 2 * r * k, 5e-5, 'length 2 r k (sampled maximum)' );
  assert.ok( customAspect( 0.04 ) > customAspect( 0.2 ) && customAspect( 0.2 ) > customAspect( 0.47 ), 'slimmer at lower drag' );
} );

test( 'customProfile: above 0.47 the tail is a half circle and the front a circular cap (flat face at 1.17)', () => {
  const r = 0.5;
  for ( const cd of [ 0.6, 0.8, 1 ] ) {
    const a = ( Math.PI / 2 ) * ( 1.17 - cd ) / 0.7, R = r / Math.sin( a ), cx = -r / Math.tan( a ), front = cx + R, c = ( front - r ) / 2;
    const p = customProfile( 2 * r, cd, 64 );
    const tail = p.slice( 0, 65 ), cap = p.slice( 65 );
    for ( const q of tail ) { near( Math.hypot( q.x + c, q.y ), r, 1e-9, `tail circle cd ${cd}` ); }
    for ( const q of cap ) { near( Math.hypot( q.x + c - cx, q.y ), R, 1e-9, `cap circle cd ${cd}` ); }
    near( Math.max( ...p.map( q => q.x ) ) - Math.min( ...p.map( q => q.x ) ), r + front, 1e-9, `length cd ${cd}` );
  }
  const flat = customProfile( 1, 1.1699, 64 );
  near( Math.max( ...flat.map( q => q.x ) ) - Math.min( ...flat.map( q => q.x ) ), 0.5, 2e-3, 'hemisphere length r' );
  assert.ok( customAspect( 0.6 ) > customAspect( 1 ), 'shorter as the drag grows' );
} );
