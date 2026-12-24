// V14 independent reference for scenes/bending-light/derive.mjs. derive.mjs turns a model prism (vertices / centre + radius,
// relative to its position) into a polygon. This file checks the polygon against the DEFINITION of each shape instead of the
// construction: closed-form areas (equilateral triangle, trapezoid, square, disc, half disc, rectangle minus a half disc) and,
// on a grid of points, "inside the polygon" (ray casting) against the shape's own membership rule (distance to a centre,
// half planes). The model facts (6.5 um prism size, 60 degree triangle, lens width 0.6 x height) are table values read from the
// PhET bending-light 1.2 prism prototypes (see adapters/bending-light/adapter.mjs notes and the 2D art measured in the browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prismOutline, PRISM_TYPES } from '../../../scenes/bending-light/derive.mjs';

const um = 1e-6, A = 6.5 * um, R = A / 2;
const rot = ( q, t ) => ( { x: q.x * Math.cos( t ) - q.y * Math.sin( t ), y: q.x * Math.sin( t ) + q.y * Math.cos( t ) } );
const area = pts => { let s = 0; for ( let i = 0; i < pts.length; i++ ) { const a = pts[ i ], b = pts[ ( i + 1 ) % pts.length ]; s += a.x * b.y - b.x * a.y; } return Math.abs( s ) / 2; };
const inside = ( pts, x, y ) => { let c = false; for ( let i = 0, j = pts.length - 1; i < pts.length; j = i++ ) { const a = pts[ i ], b = pts[ j ]; if ( ( a.y > y ) !== ( b.y > y ) && x < ( b.x - a.x ) * ( y - a.y ) / ( b.y - a.y ) + a.x ) { c = !c; } } return c; };

// prototypes as the model holds them (relative to the prism position), PhET 1.2
const h = A * Math.sqrt( 3 ) / 2;
const PROTO = {
  triangle: { type: 'triangle', points: [ { x: -R, y: -h / 3 }, { x: R, y: -h / 3 }, { x: 0, y: 2 * h / 3 } ], referencePointIndex: 1 },
  trapezoid: { type: 'trapezoid', points: [ { x: -R, y: -h / 2 }, { x: R, y: -h / 2 }, { x: R / 2, y: h / 2 }, { x: -R / 2, y: h / 2 } ], referencePointIndex: 1 },
  square: { type: 'square', points: [ { x: -R, y: R }, { x: R, y: R }, { x: R, y: -R }, { x: -R, y: -R } ], referencePointIndex: 2 },
  circle: { type: 'circle', center: { x: 0, y: 0 }, radius: R },
  semicircle: { type: 'semicircle', points: [ { x: 0, y: R }, { x: 0, y: -R } ], center: { x: 0, y: 0 }, radius: R, referencePointIndex: 1 },
  'diverging-lens': { type: 'diverging-lens', points: [ { x: -0.3 * A, y: R }, { x: 0.3 * A, y: R }, { x: 0.3 * A, y: -R }, { x: -0.3 * A, y: -R } ], center: { x: -0.3 * A, y: 0 }, radius: R, referencePointIndex: 2 }
};
// the shape's own membership rule in the prism's frame (before rotation and translation)
const MEMBER = {
  triangle: ( x, y ) => y >= -h / 3 && y <= 2 * h / 3 - Math.sqrt( 3 ) * Math.abs( x ),
  trapezoid: ( x, y ) => Math.abs( y ) <= h / 2 && Math.abs( x ) <= R - ( R / 2 ) * ( y + h / 2 ) / h,
  square: ( x, y ) => Math.abs( x ) <= R && Math.abs( y ) <= R,
  circle: ( x, y ) => Math.hypot( x, y ) <= R,
  semicircle: ( x, y ) => x <= 0 && Math.hypot( x, y ) <= R,
  'diverging-lens': ( x, y ) => Math.abs( x ) <= 0.3 * A && Math.abs( y ) <= R && Math.hypot( x + 0.3 * A, y ) >= R
};
const AREA = { triangle: Math.sqrt( 3 ) / 4 * A * A, trapezoid: ( A + A / 2 ) / 2 * ( h ), square: A * A, circle: Math.PI * R * R, semicircle: Math.PI * R * R / 2, 'diverging-lens': 0.6 * A * A - Math.PI * R * R / 2 };

/** A prism turned by `t` about its position and moved to `pos`, as the model stores it (points rotated, position separate). */
const pose = ( proto, t, pos ) => ( {
  ...proto, position: pos,
  ...( proto.points ? { points: proto.points.map( q => rot( q, t ) ) } : {} ),
  ...( proto.center ? { center: rot( proto.center, t ) } : {} )
} );

test( 'every prism type has the closed-form area of its definition (within the arc sampling error)', () => {
  for ( const type of PRISM_TYPES ) {
    const o = prismOutline( pose( PROTO[ type ], 0, { x: 3 * um, y: -2 * um } ), 96 );
    const rel = Math.abs( area( o.points ) - AREA[ type ] ) / AREA[ type ];
    assert.ok( rel < 6e-4, `${type}: area ${area( o.points )} vs ${AREA[ type ]} (rel ${rel})` );
  }
} );

test( 'the polygon contains exactly the points of the shape: grid test, rotated and moved, every prism type', () => {
  for ( const type of PRISM_TYPES ) {
    for ( const t of [ 0, 0.7, 2.1, -1.3, Math.PI ] ) {
      const pos = { x: 4.1 * um, y: 1.7 * um };
      const o = prismOutline( pose( PROTO[ type ], t, pos ), 120 );
      let bad = 0, total = 0;
      for ( let i = -40; i <= 40; i++ ) {
        for ( let j = -40; j <= 40; j++ ) {
          const px = ( i + 0.4137 ) * 0.1 * R, py = ( j + 0.2951 ) * 0.1 * R; // a point in the prism's frame (shifted so that no grid point sits on a straight edge)
          const w = rot( { x: px, y: py }, t );
          const inPoly = inside( o.points, w.x + pos.x, w.y + pos.y );
          const inDef = MEMBER[ type ]( px, py );
          total++;
          if ( inPoly !== inDef ) { bad++; }
        }
      }
      // only points hugging a curved edge may disagree (arc sampling): at most 0.4 % of the grid
      assert.ok( bad <= 0.004 * total, `${type} turned ${t}: ${bad} of ${total} grid points disagree` );
    }
  }
} );

test( 'turning a prism turns its outline: area, centroid distance to the position and the knob vertex are kept', () => {
  for ( const type of [ 'triangle', 'trapezoid', 'square', 'semicircle', 'diverging-lens' ] ) {
    const pos = { x: 0, y: 0 };
    const a = prismOutline( pose( PROTO[ type ], 0, pos ), 96 ), b = prismOutline( pose( PROTO[ type ], 1.1, pos ), 96 );
    assert.ok( Math.abs( area( a.points ) - area( b.points ) ) / area( a.points ) < 1e-9, `${type}: area changed by the turn` );
    assert.ok( Math.abs( Math.hypot( a.centroid.x, a.centroid.y ) - Math.hypot( b.centroid.x, b.centroid.y ) ) < 1e-12, `${type}: centroid distance changed` );
    const want = rot( a.reference, 1.1 );
    assert.ok( Math.hypot( b.reference.x - want.x, b.reference.y - want.y ) < 1e-12, `${type}: the knob vertex is not the turned reference vertex` );
  }
} );

test( 'the semicircle bulges to the left of its flat edge and the lens is biten from the left (PhET 2D art)', () => {
  const s = prismOutline( pose( PROTO.semicircle, 0, { x: 0, y: 0 } ), 96 ).points;
  assert.ok( Math.min( ...s.map( q => q.x ) ) < -0.999 * R && Math.max( ...s.map( q => q.x ) ) < 1e-12, 'semicircle must lie left of x = 0' );
  const l = prismOutline( pose( PROTO[ 'diverging-lens' ], 0, { x: 0, y: 0 } ), 96 ).points;
  const midRight = l.filter( q => Math.abs( q.y ) < 0.02 * R );
  assert.ok( midRight.some( q => Math.abs( q.x - ( -0.3 * A + R ) ) < 0.01 * R ), 'the bite reaches x = -0.3A + R at mid height' );
  assert.ok( Math.max( ...l.map( q => q.x ) ) <= 0.3 * A + 1e-12 && Math.min( ...l.map( q => q.x ) ) >= -0.3 * A - 1e-12, 'the lens stays inside its 0.6 A wide rectangle' );
} );

test( 'unknown prism types are refused', () => {
  assert.throws( () => prismOutline( { type: 'hexagon', points: [], position: { x: 0, y: 0 } } ), /unknown prism type/ );
} );
