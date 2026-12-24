// scenes/bsshs-compton/label-size.mjs: the 「돌려 보기」 labels grow to a readable em on a phone and never shrink.
// The reference here is three.js's own projection: a camera built with the same fov / frustum, a point projected to NDC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, OrthographicCamera, Vector3 } from 'three';
import { unitsPerPx, labelGrow, beyondTip, MIN_EM_PX } from '../../../scenes/bsshs-compton/label-size.mjs';

/** CSS px between two world points as the camera draws them on a canvas of height H (three.js projection, independent of the module). */
const pxBetween = ( cam, a, b, W, H ) => { const p = a.clone().project( cam ), q = b.clone().project( cam ); return Math.hypot( ( p.x - q.x ) * W / 2, ( p.y - q.y ) * H / 2 ); };

test( 'perspective: unitsPerPx matches the projected size of one world unit at that depth', () => {
  for ( const [ fov, depth, H ] of [ [ 30, 1500, 844 ], [ 50, 400, 740 ], [ 24, 2600, 800 ] ] ) {
    const cam = new PerspectiveCamera( fov, 390 / H, 1, 100000 ); cam.position.set( 0, 0, depth ); cam.lookAt( 0, 0, 0 ); cam.updateMatrixWorld( true );
    const px = pxBetween( cam, new Vector3( 0, 0, 0 ), new Vector3( 0, 10, 0 ), 390, H ) / 10;
    assert.ok( Math.abs( unitsPerPx( cam, depth, H ) - 1 / px ) / ( 1 / px ) < 1e-3, `fov ${fov}` );
  }
} );

test( 'orthographic: unitsPerPx is the frustum height over the canvas height (zoom included)', () => {
  const cam = new OrthographicCamera( -195, 195, 422, -422, -5000, 5000 ); cam.zoom = 2; cam.updateProjectionMatrix(); cam.position.set( 0, 0, 1000 ); cam.updateMatrixWorld( true );
  const px = pxBetween( cam, new Vector3( 0, 0, 0 ), new Vector3( 0, 10, 0 ), 390, 844 ) / 10;
  assert.ok( Math.abs( unitsPerPx( cam, 0, 844 ) - 1 / px ) < 1e-9 );
} );

test( 'labelGrow: a 4-5 px label grows to MIN_EM_PX, a label already large enough is left alone, bad input never shrinks', () => {
  const upp = 2.4; // a phone: 11 stage units of em come out 11 / 2.4 = 4.6 px
  const g = labelGrow( 11, upp );
  assert.ok( Math.abs( 11 * g / upp - MIN_EM_PX ) < 1e-9 );
  assert.ok( MIN_EM_PX * 0.85 >= 10, 'Hangul glyphs (~0.85 em) stay >= 10 px' );
  assert.equal( labelGrow( 11, 0.5 ), 1 ); // 22 px em at 1280: unchanged
  for ( const bad of [ 0, -1, NaN, Infinity ] ) { assert.equal( labelGrow( 11, bad ), 1 ); assert.equal( labelGrow( bad, 2 ), 1 ); }
} );

// beyondTip: the plate (axis-aligned on screen, half sizes hw x hh around the returned centre) must not cover any point of the arrow
// from tail to tip, and its nearest point along the arrow's direction lies exactly `gap` px past the tip (QA round 5: the grown plate
// covered the head). Checked by sampling the plate's own rectangle, independent of the support-function formula in the module.
const inPlate = ( c, hw, hh, q ) => Math.abs( q.x - c.x ) <= hw && Math.abs( q.y - c.y ) <= hh;
test( 'beyondTip: a plate of any size, for any arrow direction, never covers the arrow and sits gap px past the tip', () => {
  const tail = { x: 100, y: 200 };
  for ( let a = 0; a < 360; a += 7.5 ) {
    for ( const [ hw, hh, len ] of [ [ 30, 9, 40 ], [ 80, 22, 25 ], [ 5, 5, 90 ], [ 120, 40, 12 ] ] ) {
      const r = a * Math.PI / 180, d = { x: Math.cos( r ), y: Math.sin( r ) };
      const tip = { x: tail.x + d.x * len, y: tail.y + d.y * len };
      const c = beyondTip( tip, { x: tip.x - tail.x, y: tip.y - tail.y }, hw, hh, 4 );
      for ( let t = 0; t <= 1.0001; t += 0.02 ) { assert.ok( !inPlate( c, hw, hh, { x: tail.x + ( tip.x - tail.x ) * t, y: tail.y + ( tip.y - tail.y ) * t } ), `angle ${a} covers the arrow at t=${t}` ); }
      // the plate's corner nearest the tip, projected on the direction, is 4 px past the tip
      let near = Infinity;
      for ( const sx of [ -1, 1 ] ) { for ( const sy of [ -1, 1 ] ) { near = Math.min( near, ( c.x + sx * hw - tip.x ) * d.x + ( c.y + sy * hh - tip.y ) * d.y ); } }
      assert.ok( Math.abs( near - 4 ) < 1e-9, `angle ${a}: near edge ${near}` );
    }
  }
} );

test( 'beyondTip: the arrow head a three.js camera draws stays outside the plate (perspective, orbit-like pose)', () => {
  const cam = new PerspectiveCamera( 30, 390 / 844, 1, 100000 ); cam.position.set( 900, 700, 1200 ); cam.lookAt( 0, 0, 0 ); cam.updateMatrixWorld( true );
  const W = 390, H = 844, px = v => { const p = v.clone().project( cam ); return { x: p.x * W / 2, y: p.y * H / 2 }; };
  const tailW = new Vector3( 12, 0, 0 ), tipW = new Vector3( 12 + 60 * Math.cos( 1 ), -60 * Math.sin( 1 ), 0 );
  const tail = px( tailW ), tip = px( tipW ), hw = 40, hh = 11;
  const c = beyondTip( tip, { x: tip.x - tail.x, y: tip.y - tail.y }, hw, hh );
  for ( let t = 0; t <= 1.0001; t += 0.05 ) { assert.ok( !inPlate( c, hw, hh, px( tailW.clone().lerp( tipW, t ) ) ) ); }
} );

test( 'beyondTip: a zero-length screen direction (arrow pointing at the camera) falls back to the right of the tip', () => {
  const c = beyondTip( { x: 10, y: 10 }, { x: 0, y: 0 }, 20, 6, 4 );
  assert.deepEqual( c, { x: 34, y: 10 } );
} );
