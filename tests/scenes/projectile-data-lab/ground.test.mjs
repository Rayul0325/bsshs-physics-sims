// Independent check of scenes/projectile-data-lab/ground.mjs: the 3D field must cover exactly PhET's 2D field trapezoid under
// the kit's 「고정」 camera. The reference is a plain pinhole projection (camera on the z axis, z = 0 drawn 1:1) applied to the
// ground points, compared with the 2D trapezoid PhET draws (FieldNode corners measured in the browser on 2026-11-08: top edge
// x = +-410.6 at y = -14, front edge x = +-446.6 at y = 21, field-local px) and with straight-line interpolation of its edges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vanishingPoint, groundPoint, groundOfPoint, project, depthOfFraction, fractionOfDepth } from '../../../scenes/projectile-data-lab/ground.mjs';

const CORNERS = [ { x: -410.6, y: -14 }, { x: 410.6, y: -14 }, { x: 446.6, y: 21 }, { x: -446.6, y: 21 } ];
const near = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) < tol, `${msg}: ${a} vs ${b}` );

test( 'vanishing point lies on both side edges', () => {
  const vp = vanishingPoint( CORNERS );
  near( vp.x, 0, 1e-9, 'symmetric field' );
  // on the left edge: same direction as bottom-left -> top-left
  const [ tl, , , bl ] = CORNERS;
  const cross = ( tl.x - bl.x ) * ( vp.y - bl.y ) - ( tl.y - bl.y ) * ( vp.x - bl.x );
  near( cross, 0, 1e-6, 'collinear with the left edge' );
  near( vp.y, -14 - 35 * 410.6 / 36, 1e-9, 'meets at the expected height' );
} );

test( 'depth and fraction are inverse maps', () => {
  for ( const f of [ -2, -0.5, 0, 0.05, 0.3, 0.8 ] ) { near( fractionOfDepth( depthOfFraction( f ) ), f, 1e-12, `f ${f}` ); }
} );

test( 'ground points project onto the 2D field for several camera placements', () => {
  const vp = vanishingPoint( CORNERS );
  const frontY = 21;
  const tBack = depthOfFraction( ( frontY - -14 ) / ( frontY - vp.y ) );
  // cameras: desktop (centre left of and above the field), phone portrait (far), off-centre
  for ( const g of [ { cam: { x: -44, y: -201 }, ds: 1580 }, { cam: { x: -44, y: -150 }, ds: 4700 }, { cam: { x: 300, y: 60 }, ds: 900 } ] ) {
    const geo = { vp, frontY, cam: g.cam, ds: g.ds };
    // the four corners of the 3D strip project onto the 2D corners
    const pts = [ [ -446.6, tBack, CORNERS[ 0 ] ], [ 446.6, tBack, CORNERS[ 1 ] ], [ 446.6, 0, CORNERS[ 2 ] ], [ -446.6, 0, CORNERS[ 3 ] ] ];
    for ( const [ x, t, want ] of pts ) {
      const q = project( groundPoint( x, t, geo ), g.cam, g.ds );
      near( q.x, want.x, 1e-6, 'corner x' ); near( q.y, want.y, 1e-6, 'corner y' );
    }
    // every metre line: the ground line from metre m at the front to the back edge projects onto PhET's straight line
    // from (front x of m) to (back x of m), both interpolated linearly along the edges as FieldNode draws them
    for ( let m = 0; m <= 100; m += 7 ) {
      const xf = -446.6 + 8.932 * m, xb = -410.6 + 8.212 * m;
      for ( const s of [ 0.25, 0.5, 1 ] ) {
        const q = project( groundPoint( xf, s * tBack, geo ), g.cam, g.ds );
        // on the 2D segment front -> back at the height reached
        const k = ( frontY - q.y ) / 35;
        near( q.x, xf + k * ( xb - xf ), 1e-6, `metre ${m} at ${s}` );
      }
    }
    // a 2D point maps back to the ground point that projects onto it
    for ( const p of [ { x: 0, y: 0 }, { x: -300, y: 10 }, { x: 405, y: -13 }, { x: 120, y: 40 } ] ) {
      const { xFront, t } = groundOfPoint( p, vp, frontY );
      const q = project( groundPoint( xFront, t, geo ), g.cam, g.ds );
      near( q.x, p.x, 1e-6, 'round trip x' ); near( q.y, p.y, 1e-6, 'round trip y' );
    }
  }
} );

test( 'PhET centre line (y = 0) is where its dashes and the landed projectiles are: 0 m at layout x 131, 8.5 px per metre', () => {
  const vp = vanishingPoint( CORNERS );
  // the left edge crosses y = 0 at field x -425, i.e. layout 556 - 425 = 131, the launcher pivot (LauncherNode at x 131)
  const { xFront } = groundOfPoint( { x: -425, y: 0 }, vp, 21 );
  near( xFront, -446.6, 0.05, 'left edge at the centre line is the 0 m front corner' );
  const r = groundOfPoint( { x: -425 + 8.5 * 40, y: 0 }, vp, 21 );
  near( ( r.xFront + 446.6 ) / 8.932, 40, 0.01, '40 m on the centre line is 40 m on the front edge' );
} );
