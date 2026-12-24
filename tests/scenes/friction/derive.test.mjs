// V14 independent reference for scenes/friction/derive.mjs.
// macroGap: checked against the two source rules it stands for, written out here from the pinned friction 1.6.22 source rather
// than from derive.mjs: BookNode moves the dragged book's view by ModelViewTransform2.createSinglePointScaleMapping( 0, (x, y),
// 0.025 ) of topBookPositionProperty, and FrictionModel calls the books in contact when Math.floor( distance ) <= 0. The scene
// promises that the 3D books touch exactly in contact and never overlap, and that the gap tracks the model like PhET's own view.
// atomDepth: a brute-force geometric check. All 207 lattice sites of FrictionModel (row tables re-typed here), every pair, the
// top book slid anywhere over the bottom one, and both books jiggled by the largest amplitude the model
// allows (+-6 px on x and on y): no two balls of radius 7 ever overlap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macroGap, atomDepth, FLY_LANES, LAYER_STEP } from '../../../scenes/friction/derive.mjs';

const VIEW_SCALE = 0.025;                 // BookNode: createSinglePointScaleMapping( Vector2.ZERO, ( x, y ), model.bookDraggingScaleFactor )
const contact = d => Math.floor( d ) <= 0; // FrictionModel.contactProperty

test( 'macroGap: zero in contact, PhET view scale otherwise, never negative', () => {
  for ( let d = 0; d <= 200; d += 0.25 ) {
    const g = macroGap( d );
    assert.ok( g >= 0, `negative gap at ${d}` );
    assert.ok( Math.abs( g - VIEW_SCALE * d ) < 1e-12, `gap ${g} at distance ${d} is not 0.025 px per model unit` );
    if ( contact( d ) ) { assert.ok( g < VIEW_SCALE, `in contact (d = ${d}) the books are ${g} px apart` ); }
    else { assert.ok( g >= VIEW_SCALE, `apart (d = ${d}) but the gap ${g} px is below one model unit` ); }
  }
  assert.equal( macroGap( 0 ), 0 );
  assert.equal( macroGap( -3 ), 0 ); // the model never goes below 0 (drag bounds); if it did, the books still would not overlap
  assert.ok( Math.abs( macroGap( 25 ) - 0.625 ) < 1e-12 ); // the start pose: 25 model units between the atom rows
} );

test( 'macroGap tracks the dragged book like PhET: the upper book moves 0.025 px per model unit of topBookPosition.y', () => {
  // distance = 25 + 20 * rowsShearedOff - y (FrictionModel: distance -= dy on every move, += 20 when a row shears off)
  for ( const rows of [ 0, 1, 2, 3, 4 ] ) {
    for ( let y = -70; y <= 25 + 20 * rows; y += 5 ) {
      const d = 25 + 20 * rows - y;
      const bottomOfUpperBook = 450 - macroGap( d );        // the scene's 3D book
      const phetNodeBottom = 448 + VIEW_SCALE * y;          // PhET's 2D node of the same book (CoverNode y 209 + 209, binding 30 tall)
      assert.ok( Math.abs( ( bottomOfUpperBook - phetNodeBottom ) - ( 2 - VIEW_SCALE * ( 25 + 20 * rows ) ) ) < 1e-9 );
      assert.ok( Math.abs( bottomOfUpperBook - phetNodeBottom ) <= 1.5, `3D book ${bottomOfUpperBook - phetNodeBottom} px from the 2D node` );
    }
  }
} );

/** FrictionModel row tables: [ offset, count ] per run; top rows from y = 75, bottom rows from y = 200, 20 px apart, x = 50 + 20 ( offset + n ). */
function sites() {
  const TOP = [ [ [ 0, 30 ] ], [ [ 0.5, 29 ] ], [ [ 0, 29 ] ], [ [ 0.5, 5 ], [ 6.5, 8 ], [ 15.5, 5 ], [ 21.5, 5 ], [ 27.5, 1 ] ], [ [ 3, 2 ], [ 8, 1 ], [ 12, 2 ], [ 17, 2 ], [ 24, 2 ] ] ];
  const BOTTOM = [ [ [ 0, 29 ] ], [ [ 0.5, 28 ] ], [ [ 0, 29 ] ] ];
  const out = [];
  for ( const [ rows, y0, top ] of [ [ TOP, 75, true ], [ BOTTOM, 200, false ] ] ) {
    rows.forEach( ( row, r ) => { for ( const [ off, n ] of row ) { for ( let i = 0; i < n; i++ ) { out.push( { x: 50 + 20 * ( off + i ), y: y0 + 20 * r, top, row: r } ); } } } );
  }
  return out;
}

test( 'atomDepth: 207 sites, three layers per book, the top book in front', () => {
  const s = sites();
  assert.equal( s.length, 207 );
  const z = s.map( a => atomDepth( a.x, a.row, a.top ) );
  assert.deepEqual( [ ...new Set( z.filter( ( _, i ) => s[ i ].top ) ) ].sort( ( a, b ) => a - b ), [ 7, 21, 35 ] );
  assert.deepEqual( [ ...new Set( z.filter( ( _, i ) => !s[ i ].top ) ) ].sort( ( a, b ) => a - b ), [ -35, -21, -7 ] );
  assert.equal( LAYER_STEP, 14 );
  for ( const z of Object.values( FLY_LANES ) ) { assert.ok( z - 7 >= 35 + 7, 'a lane of broken-off atoms is in front of every lattice layer' ); }
  assert.ok( Math.abs( FLY_LANES.right - FLY_LANES.left ) >= 14, 'atoms flying left and right never share a depth' );
} );

test( 'atomDepth: no two balls (radius 7) overlap at the largest jiggle, wherever the top book is slid', () => {
  const s = sites(), R = 7, J = 6; // VIBRATION_AMPLITUDE_MAX 12: each coordinate within +-6 of the site
  const z = s.map( a => atomDepth( a.x, a.row, a.top ) );
  // worst-case distance of two jiggled balls: the in-plane gap shrinks by up to 2 J on each axis
  const worst = ( dx, dy, dz ) => Math.hypot( Math.max( 0, Math.abs( dx ) - 2 * J ), Math.max( 0, Math.abs( dy ) - 2 * J ), dz );
  let pairs = 0;
  for ( let i = 0; i < s.length; i++ ) {
    for ( let k = i + 1; k < s.length; k++ ) {
      const dz = z[ i ] - z[ k ];
      if ( s[ i ].top === s[ k ].top ) {
        assert.ok( worst( s[ i ].x - s[ k ].x, s[ i ].y - s[ k ].y, dz ) >= 2 * R - 1e-9, `sites ${i} and ${k} can touch` );
        pairs++;
      }
      else {
        // across the books the top book slides anywhere (x +-600) and drops to contact (its lowest row 20 px above the bottom row 0):
        // only the depth keeps them apart, so it alone must be a full diameter
        assert.ok( Math.abs( dz ) >= 2 * R, `sites ${i} and ${k} share a depth across the books` );
        assert.ok( worst( 0, 0, dz ) >= 2 * R );
        pairs++;
      }
    }
  }
  assert.equal( pairs, 207 * 206 / 2 );
} );
