// V14 independent reference for scenes/wave-interference/derive.mjs (barrierGeometry). The checks use identities that
// do not share a formula with the implementation: the solid pieces plus the slits tile the area exactly, the slit
// width and centre separation are what the sliders say, the picture is symmetric about the area centre, and it does
// not depend on the unit (nm, cm) the scene is measured in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barrierGeometry } from '../../../scenes/wave-interference/derive.mjs';

const near = ( a, b, tol = 1e-9 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );
const SCENES = [ { name: 'light', unitW: 5000, w: 500, d: 1500 }, { name: 'water', unitW: 10, w: 1.5, d: 3 }, { name: 'sound', unitW: 500, w: 90, d: 200 } ];

test( 'one slit: two solid pieces and one opening tile the 500 unit area', () => {
  for ( const s of SCENES ) {
    const g = barrierGeometry( { type: 'ONE_SLIT', slitWidth: s.w, slitSeparation: s.d, waveAreaWidth: s.unitW, latticeX: 75 } );
    const solid = g.segments.reduce( ( t, p ) => t + ( p.y1 - p.y0 ), 0 );
    near( solid + g.gap, 500 );
    near( g.gap, s.w / s.unitW * 500 );
    near( g.segments[ 0 ].y0, 0 ); near( g.segments[ 1 ].y1, 500 );
    near( g.segments[ 1 ].y0 - g.segments[ 0 ].y1, g.gap ); // the opening
    near( ( g.segments[ 0 ].y1 + g.segments[ 1 ].y0 ) / 2, 250 ); // centred
  }
} );

test( 'two slits: openings have the slider width and centre-to-centre separation, symmetric about the centre', () => {
  for ( const s of SCENES ) {
    const g = barrierGeometry( { type: 'TWO_SLITS', slitWidth: s.w, slitSeparation: s.d, waveAreaWidth: s.unitW, latticeX: 75 } );
    const [ a, b, c ] = g.segments;
    const open1 = [ a.y1, b.y0 ], open2 = [ b.y1, c.y0 ];
    near( open1[ 1 ] - open1[ 0 ], s.w / s.unitW * 500 ); near( open2[ 1 ] - open2[ 0 ], s.w / s.unitW * 500 );
    near( ( open2[ 0 ] + open2[ 1 ] ) / 2 - ( open1[ 0 ] + open1[ 1 ] ) / 2, s.d / s.unitW * 500 );
    near( ( open1[ 0 ] + open1[ 1 ] + open2[ 0 ] + open2[ 1 ] ) / 4, 250 ); // symmetric about the centre
    const solid = g.segments.reduce( ( t, p ) => t + ( p.y1 - p.y0 ), 0 );
    near( solid + 2 * g.gap, 500 );
    near( g.separation, s.d / s.unitW * 500 );
  }
} );

test( 'the picture does not depend on the unit: the same fractions of the area give the same view numbers', () => {
  const light = barrierGeometry( { type: 'TWO_SLITS', slitWidth: 500, slitSeparation: 1500, waveAreaWidth: 5000, latticeX: 75 } );
  const water = barrierGeometry( { type: 'TWO_SLITS', slitWidth: 1, slitSeparation: 3, waveAreaWidth: 10, latticeX: 75 } );
  light.segments.forEach( ( p, i ) => { near( p.y0, water.segments[ i ].y0 ); near( p.y1, water.segments[ i ].y1 ); } );
} );

test( 'barrier column: lattice column 20 is the left edge, 131 the right edge, thickness is 1.8197 of 111 cells', () => {
  const at = latticeX => barrierGeometry( { type: 'ONE_SLIT', slitWidth: 1, slitSeparation: 3, waveAreaWidth: 10, latticeX } );
  near( at( 20 ).x, 0 ); near( at( 131 ).x, 500 ); near( at( 75.5 ).x, 250 );
  near( at( 75 ).width * 111 / 500, 1.819672131147541 ); // 111 cells over 500 units
  near( at( 90 ).x - at( 80 ).x, 10 * 500 / 111 ); // ten columns
} );

test( 'NO_BARRIER draws nothing; an unknown type throws', () => {
  assert.deepEqual( barrierGeometry( { type: 'NO_BARRIER', slitWidth: 1, slitSeparation: 3, waveAreaWidth: 10, latticeX: 75 } ).segments, [] );
  assert.throws( () => barrierGeometry( { type: 'THREE_SLITS', slitWidth: 1, slitSeparation: 3, waveAreaWidth: 10, latticeX: 75 } ) );
} );

test( 'a wider slit gives a wider opening and a smaller solid share (trend the scene row relies on)', () => {
  let last = -1;
  for ( const w of [ 0.5, 1, 1.5, 2, 2.5 ] ) {
    const g = barrierGeometry( { type: 'ONE_SLIT', slitWidth: w, slitSeparation: 3, waveAreaWidth: 10, latticeX: 75 } );
    assert.ok( g.gap > last ); last = g.gap;
  }
} );
