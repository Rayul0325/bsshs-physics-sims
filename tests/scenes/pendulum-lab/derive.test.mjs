// V14 independent reference for scenes/pendulum-lab/derive.mjs. derive.mjs places the bob with sin/cos of the model angle; this file
// checks it three other ways that share no formula with it: (1) turning the hanging position (0, -L) by θ with a rotation matrix built
// from the half-angle (tangent) substitution, (2) the energy the sim itself reports (PhET's potentialEnergy = m g (L + y), i.e. the bob
// is h = L (1 - cos θ) above its lowest point), and (3) table values recorded from the built pendulum-lab 1.0.34 (model position and
// the 2D bob node's centre in layout px, read in the page with the clock stopped).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bobCentre, toLayout, MVT } from '../../../scenes/pendulum-lab/derive.mjs';

// recorded 2026-11-08 from build/bsshs-theme/pendulum-lab/pendulum-lab_ko.html, screen 0, pendulum 1 (g = 9.81)
const TABLE = [
  { L: 0.7, th: 0.6, m: 1, pos: [ 0.39524973137652475, -0.5777349304367748 ], pe: 1.1994203324152388, layout: [ 695.6573939779643, 283.4512684285164 ] },
  { L: 1.0, th: -0.9, m: 0.5, pos: [ -0.7833269096274833, -0.6216099682706646 ], pe: 1.8560031056323913, layout: [ 148.01802244377083, 303.83831608366216 ] },
  { L: 0.3, th: 2.5, m: 1.5, pos: [ 0.17954164323118693, 0.2403430846640801 ], pe: 7.9511484908319385, layout: [ 595.4261169299803, -96.67821528000113 ] },
  { L: 0.45, th: -1.4, m: 0.1, pos: [ -0.44345237849480706, -0.07648521430510849 ], pe: 0.3664180047666886, layout: [ 305.94468427835284, 50.539746195907604 ] }
];

/** (0, -L) turned by θ (counter-clockwise, y up) with the rational rotation matrix of t = tan(θ/2). */
function turned( L, th ) {
  const t = Math.tan( th / 2 ), d = 1 + t * t;
  const c = ( 1 - t * t ) / d, s = 2 * t / d;
  return { x: -s * -L, y: c * -L }; // [c -s; s c] (0, -L)
}

test( 'bobCentre equals the hanging point turned by the angle (rotation matrix from tan(θ/2))', () => {
  for ( const L of [ 0.1, 0.37, 0.7, 1 ] ) {
    for ( const th of [ -3.0, -1.2, -0.4, 0, 0.25, 1.0, 2.2, 3.1 ] ) {
      const a = bobCentre( L, th ), b = turned( L, th );
      assert.ok( Math.abs( a.x - b.x ) < 1e-12 && Math.abs( a.y - b.y ) < 1e-12, `L ${L} θ ${th}: ${JSON.stringify( a )} vs ${JSON.stringify( b )}` );
      assert.ok( Math.abs( Math.hypot( a.x, a.y ) - L ) < 1e-12, 'the bob stays on the circle of radius L' );
    }
  }
} );

test( 'bob height above its lowest point matches the potential energy the sim reports (m g h)', () => {
  for ( const r of TABLE ) {
    const p = bobCentre( r.L, r.th );
    const h = r.L + p.y; // the lowest point is (0, -L)
    assert.ok( Math.abs( r.m * 9.81 * h - r.pe ) < 1e-9, `${JSON.stringify( r )}: m g h = ${r.m * 9.81 * h}` );
  }
} );

test( 'bobCentre and toLayout reproduce the model position and the 2D bob node of the built sim', () => {
  for ( const r of TABLE ) {
    const p = bobCentre( r.L, r.th );
    assert.ok( Math.abs( p.x - r.pos[ 0 ] ) < 1e-12 && Math.abs( p.y - r.pos[ 1 ] ) < 1e-12, `model position ${JSON.stringify( r )}` );
    const q = toLayout( p );
    assert.ok( Math.abs( q.x - r.layout[ 0 ] ) < 1e-6 && Math.abs( q.y - r.layout[ 1 ] ) < 1e-6, `layout ${JSON.stringify( q )} vs ${r.layout}` );
  }
  assert.deepEqual( toLayout( { x: 0, y: 0 } ), { x: 512, y: 15 } ); // the pivot
  assert.ok( Math.abs( MVT.pxPerMetre * 1.33 - 618 ) < 1e-9 );
} );
