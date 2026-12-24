// Independent check that the 3D copy of PhET's swept-area sectors keeps Kepler's second law: the triangles the scene draws for a
// sector (scenes/keplers-laws/mirror.mjs: kite Shape -> polylines -> triangles) have the sector's true area, and equal-time sectors
// stay equal. Reference: the exact ellipse sector area from the focus, pi a b / N for N equal-time divisions (Kepler's equation
// M = E - e sin E, divisions at M = 2 pi k / N), independent of the scene code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { trianglesArea } from '../../../scenes/keplers-laws/derive.mjs';
import { shapePolylines, fillTriangles } from '../../../scenes/keplers-laws/mirror.mjs';

/** Kite-like straight segment (the fields mirror.mjs reads). */
const line = ( p, q ) => ( { start: p, end: q, positionAt: t => ( { x: p.x + ( q.x - p.x ) * t, y: p.y + ( q.y - p.y ) * t } ), getArcLength: () => Math.hypot( q.x - p.x, q.y - p.y ) } );
/** Kite-like elliptical arc between eccentric anomalies E0..E1 of the ellipse centred so that the focus is at the origin. */
function arc( a, b, e, E0, E1 ) {
  const at = E => ( { x: a * ( Math.cos( E ) - e ), y: b * Math.sin( E ) } );
  let len = 0;
  for ( let i = 0; i < 4000; i++ ) { const p = at( E0 + ( E1 - E0 ) * i / 4000 ), q = at( E0 + ( E1 - E0 ) * ( i + 1 ) / 4000 ); len += Math.hypot( q.x - p.x, q.y - p.y ); }
  return { start: at( E0 ), end: at( E1 ), positionAt: t => at( E0 + ( E1 - E0 ) * t ), getArcLength: () => len };
}
/** Eccentric anomaly for mean anomaly M (Newton). */
function solveKepler( M, e ) {
  let E = e < 0.8 ? M : Math.PI;
  for ( let i = 0; i < 60; i++ ) { E -= ( E - e * Math.sin( E ) - M ) / ( 1 - e * Math.cos( E ) ); }
  return E;
}
/** Drawn area of one sector: focus -> P(E0) -> arc -> P(E1) -> focus, through the scene's own triangulation. */
function drawnSectorArea( a, b, e, E0, E1 ) {
  const F = { x: 0, y: 0 }, ar = arc( a, b, e, E0, E1 );
  const shape = { subpaths: [ { closed: true, segments: [ line( F, ar.start ), ar, line( ar.end, F ) ] } ] };
  const tri = [];
  fillTriangles( shapePolylines( shape ), tri );
  return trianglesArea( tri );
}

test( 'trianglesArea is exact on simple figures', () => {
  assert.equal( trianglesArea( [ 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1 ] ), 1 );
  assert.equal( trianglesArea( [ 0, 0, 0, 2, 3, 0 ] ), 3 ); // orientation does not matter
  assert.equal( trianglesArea( [] ), 0 );
} );

test( 'drawn equal-time sectors have area pi a b / N and stay equal (several eccentricities and division counts)', () => {
  const a = 150; // layout px, PhET's default orbit is about this size at the default zoom
  for ( const e of [ 0, 0.33, 0.6, 0.85, 0.95 ] ) {
    const b = a * Math.sqrt( 1 - e * e );
    for ( const N of [ 2, 3, 4, 6, 8 ] ) {
      const want = Math.PI * a * b / N, got = [];
      for ( let k = 0; k < N; k++ ) {
        const E0 = solveKepler( 2 * Math.PI * k / N, e ), E1 = k === N - 1 ? 2 * Math.PI : solveKepler( 2 * Math.PI * ( k + 1 ) / N, e );
        got.push( drawnSectorArea( a, b, e, E0, E1 ) );
      }
      for ( const g of got ) { assert.ok( Math.abs( g - want ) / want < 2e-3, `e ${e} N ${N}: drawn ${g.toFixed( 2 )} vs ${want.toFixed( 2 )}` ); }
      const spread = ( Math.max( ...got ) - Math.min( ...got ) ) / want;
      assert.ok( spread < 2e-3, `e ${e} N ${N}: sectors differ by ${( spread * 100 ).toFixed( 3 )} %` );
    }
  }
} );

test( 'a sector drawn from the model numbers of the pinned build matches PhET\'s own shape area', () => {
  // second-law screen, default state: a = 1.499899375665671 AU, b = 1.414071250914424 AU, 4 divisions, engine.segmentArea
  // 1.6658016907843414 AU^2; PhET's area path getArea() measured 16658 px^2 at 100 px/AU for each of the 4 sectors
  const A = 1.499899375665671 * 100, B = 1.414071250914424 * 100, e = Math.sqrt( 1 - ( B / A ) ** 2 ), N = 4;
  for ( let k = 0; k < N; k++ ) {
    const E0 = solveKepler( 2 * Math.PI * k / N, e ), E1 = k === N - 1 ? 2 * Math.PI : solveKepler( 2 * Math.PI * ( k + 1 ) / N, e );
    const g = drawnSectorArea( A, B, e, E0, E1 );
    assert.ok( Math.abs( g - 16658.016907843414 ) / 16658 < 2e-3, `sector ${k}: ${g.toFixed( 1 )} px^2` );
  }
} );
