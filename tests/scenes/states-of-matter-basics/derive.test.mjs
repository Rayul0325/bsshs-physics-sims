// Independent checks of scenes/states-of-matter-basics/derive.mjs against values taken from outside it: the van der Waals radii of
// the elements (nitroglycerin Element.js: Ne 154 pm, Ar 188 pm, O 152 pm, H 120 pm), the particle radii PhET's own canvas uses
// (ParticleImageCanvasNode.particleRadii, read from the built sim: Ne 4.312, Ar 5.264, O 4.256, H 3.36 px), and the particle area
// PhET draws (ParticleContainerNode.particleAreaViewBounds read from the built sim: x 271.05 .. 551.05, y 98 .. 378 px; the canvas
// node's transform matrix [0.028 0 271.05; 0 -0.028 378]).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atomView, particleTransform } from '../../../scenes/states-of-matter-basics/derive.mjs';

const close = ( a, b, tol, what ) => assert.ok( Math.abs( a - b ) <= tol, `${what}: ${a} vs ${b}` );

test( 'particleTransform equals the matrix of PhET\'s particle canvas node', () => {
  const t = particleTransform();
  close( t.sx, 0.028, 1e-12, 'sx' );
  close( t.sy, -0.028, 1e-12, 'sy' );
  close( t.ox, 271.05, 1e-9, 'ox' );
  close( t.oy, 378, 1e-9, 'oy' );
} );

test( 'atomView puts the container corners on PhET\'s particle area bounds', () => {
  const lowerLeft = atomView( { position: { x: 0, y: 0 }, radius: 0 } );
  const upperRight = atomView( { position: { x: 10000, y: 10000 }, radius: 0 } );
  close( lowerLeft.x, 271.05, 1e-9, 'minX' ); close( lowerLeft.y, 378, 1e-9, 'maxY' );
  close( upperRight.x, 551.05, 1e-9, 'maxX' ); close( upperRight.y, 98, 1e-9, 'minY' );
} );

test( 'atomView radius is the van der Waals radius at the view scale (PhET particleRadii)', () => {
  const table = { NEON: [ 154, 4.312 ], ARGON: [ 188, 5.264 ], OXYGEN: [ 152, 4.256 ], HYDROGEN: [ 120, 3.36 ] };
  for ( const [ name, [ pm, px ] ] of Object.entries( table ) ) {
    close( atomView( { position: { x: 5000, y: 5000 }, radius: pm } ).r, px, 1e-9, name );
  }
} );

test( 'atomView is monotone in x and inverted in y (model y up, view y down), and accepts an explicit transform', () => {
  const a = atomView( { position: { x: 1000, y: 1000 }, radius: 154 } ), b = atomView( { position: { x: 2000, y: 2000 }, radius: 154 } );
  assert.ok( b.x > a.x && b.y < a.y );
  close( b.x - a.x, 28, 1e-9, 'dx for 1000 pm' );
  const t = { sx: 0.05, sy: -0.05, ox: 10, oy: 500 };
  const c = atomView( { position: { x: 100, y: 200 }, radius: 100 }, t );
  close( c.x, 15, 1e-12, 'x' ); close( c.y, 490, 1e-12, 'y' ); close( c.r, 5, 1e-12, 'r' );
} );
