// scenes/build-a-nucleus/pack.mjs: the round ball the 「돌려 보기」 view stacks a nucleus into (ballSites), and the stacking helpers.
// Checked independently: no two spheres of the ball touch (pairwise distances), the ball is round (sites fill a sphere of the
// radius that n spheres at the face-centred cubic density 0.7405 need, within one sphere diameter), and the count is exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ballSites, stackForward, separation } from '../../../scenes/build-a-nucleus/pack.mjs';

test( 'ballSites: n spheres, none touching, filling a round ball', () => {
  for ( const n of [ 1, 4, 12, 56, 120, 238, 240 ] ) {
    const r = 10, s = ballSites( n, r );
    assert.equal( s.length, n );
    for ( let i = 0; i < n; i++ ) for ( let j = i + 1; j < n; j++ ) {
      const d = Math.hypot( s[ i ].x - s[ j ].x, s[ i ].y - s[ j ].y, s[ i ].z - s[ j ].z );
      assert.ok( d >= 2 * r - 1e-9, `n ${n}: sites ${i} and ${j} are ${d.toFixed( 3 )} apart` );
    }
    const far = Math.max( ...s.map( p => Math.hypot( p.x, p.y, p.z ) ) ) + r;
    const ideal = Math.cbrt( n / 0.7405 ) * r; // radius of a ball holding n spheres at FCC density
    if ( n >= 12 ) { assert.ok( Math.abs( far - ideal ) <= 2 * r, `n ${n}: ball radius ${far.toFixed( 1 )} vs ${ideal.toFixed( 1 )}` ); }
    const c = s.reduce( ( a, p ) => ( { x: a.x + p.x / n, y: a.y + p.y / n, z: a.z + p.z / n } ), { x: 0, y: 0, z: 0 } );
    if ( n >= 12 ) { assert.ok( Math.hypot( c.x, c.y, c.z ) < r, `n ${n}: ball centred (${JSON.stringify( c )})` ); }
  }
  assert.deepEqual( ballSites( 0, 10 ), [] );
} );

test( 'stackForward puts each sphere in front of the ones its disc overlaps, touching none', () => {
  const items = [ { x: 0, y: 0, r: 10 }, { x: 12, y: 0, r: 10 }, { x: 40, y: 0, r: 10 }, { x: 6, y: 8, r: 8 } ];
  const z = stackForward( items );
  assert.equal( z[ 0 ], 0 ); assert.equal( z[ 2 ], 0 ); // apart on screen: stays on the plane
  for ( let i = 0; i < items.length; i++ ) for ( let j = 0; j < i; j++ ) {
    if ( separation( items[ i ], items[ j ] ) > 0 ) { assert.ok( z[ i ] > z[ j ] ); }
    assert.ok( Math.hypot( items[ i ].x - items[ j ].x, items[ i ].y - items[ j ].y, z[ i ] - z[ j ] ) >= items[ i ].r + items[ j ].r - 1e-9 );
  }
} );
