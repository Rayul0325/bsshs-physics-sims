// The mannequins stand where PhET's pictures are: every pose's solid lies inside its picture (a few px of slack for rounding)
// and the lowest point of a standing or kneeling figure is on the picture's bottom edge (PhET puts the floor there).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFigure } from '../../../scenes/forces-and-motion-basics/figure.mjs';
import { POSES, pullerPose, pushFrame, mirrorPose } from '../../../scenes/forces-and-motion-basics/poses.mjs';

const extent = pose => {
  const f = buildFigure( pose ); f.body.computeBoundingBox(); f.joints.computeBoundingBox();
  const b = f.body.boundingBox.clone().union( f.joints.boundingBox ); // y up: picture y = -y
  return { minX: b.min.x, maxX: b.max.x, top: -b.max.y, bottom: -b.min.y };
};
const cases = [ ...Object.entries( POSES ).map( ( [ k, p ] ) => [ k, p ] ), [ 'pullMediumStand', pullerPose( 'medium', false, 70, 195 ) ], [ 'pullMediumLean', pullerPose( 'medium', true, 153, 136 ) ],
  [ 'push7', pushFrame( 7, 82, 137 ) ], [ 'push22', pushFrame( 22, 114, 121 ) ], [ 'pullLargeLeanMirror', mirrorPose( POSES.pullLargeLean ) ] ];

test( 'every mannequin pose stays inside its PhET picture', () => {
  for ( const [ k, p ] of cases ) {
    const e = extent( p );
    assert.ok( e.minX > -4 && e.maxX < p.w + 4 && e.top > -4 && e.bottom < p.h + 1.5, `${k}: x ${e.minX.toFixed( 1 )}..${e.maxX.toFixed( 1 )} of ${p.w}, y ${e.top.toFixed( 1 )}..${e.bottom.toFixed( 1 )} of ${p.h}` );
  }
} );

test( 'the feet (or seat) rest on the picture bottom, where PhET draws the floor', () => {
  for ( const [ k, p ] of cases ) {
    if ( /Hold|Sit/.test( k ) ) { continue; } // sitting figures: checked below with the seat
    const e = extent( p );
    assert.ok( Math.abs( e.bottom - p.h ) < 2.5, `${k}: lowest point ${e.bottom.toFixed( 1 )} vs floor ${p.h}` );
  }
  for ( const k of [ 'girlSit', 'girlHold', 'manSit', 'manHold' ] ) {
    const e = extent( POSES[ k ] );
    assert.ok( Math.abs( e.bottom - POSES[ k ].h ) < 6, `${k}: lowest point ${e.bottom.toFixed( 1 )} vs floor ${POSES[ k ].h}` );
  }
} );
