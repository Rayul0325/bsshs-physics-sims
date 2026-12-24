// Independent tests of scenes/resistance-in-a-wire/derive.mjs against R = ρL/A and PhET's own source constants
// (resistance-in-a-wire be5547cb: ResistanceInAWireConstants, WireShapeConstants, DotsCanvasNode). Expected values are worked out
// here by hand from those constants, not by calling the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wireView, resistanceFromView, impurityDotCount, placeDots, NUMBER_OF_DOTS } from '../../../scenes/resistance-in-a-wire/derive.mjs';

const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

test( 'wireView: PhET length-to-width map (0.1 cm -> 15 px, 20 cm -> 500 px, linear, clamped)', () => {
  close( wireView( 0.1, 7.5 ).widthPx, 15, 1e-9, 'L min' );
  close( wireView( 20, 7.5 ).widthPx, 500, 1e-9, 'L max' );
  close( wireView( 10, 7.5 ).widthPx, 15 + 485 * 9.9 / 19.9, 1e-9, 'L default 10 cm' ); // 256.28 px, the 2D body measured 256.3 px
  close( wireView( 25, 7.5 ).widthPx, 500, 1e-9, 'clamped above' );
  close( wireView( 0, 7.5 ).widthPx, 15, 1e-9, 'clamped below' );
} );

test( 'wireView: PhET area-to-height map (diameter of a circle of area A, 15 cm² -> 180 px), so the drawn face area is proportional to A', () => {
  close( wireView( 10, 15 ).diameterPx, 180, 1e-9, 'A max' );
  close( wireView( 10, 7.5 ).diameterPx, 180 * Math.sqrt( 0.5 ), 1e-9, 'A default' ); // 127.28 px, the 2D end ellipse measured 127.3 px tall (+ stroke)
  close( wireView( 10, 0.01 ).diameterPx, 180 * Math.sqrt( 0.01 / 15 ), 1e-9, 'A min' );
  close( wireView( 10, 7.5 ).endRxPx, 0.4 * 180 * Math.sqrt( 0.5 ) / 2, 1e-9, 'end ellipse x radius' );
  // face area in px² per cm² is the same constant everywhere: pi (180/2)² / 15
  const k = Math.PI * 90 * 90 / 15;
  for ( const A of [ 0.01, 0.5, 2, 7.5, 11, 15 ] ) { const d = wireView( 10, A ).diameterPx; close( Math.PI * d * d / 4 / A, k, 1e-6, `face area / A at ${A}` ); }
} );

test( 'resistanceFromView: the drawn geometry gives back R = ρL/A of the model', () => {
  const rhos = [ 0.01, 0.2, 0.5, 0.77, 1 ], Ls = [ 0.1, 1, 5, 10, 13.3, 20 ], As = [ 0.01, 0.3, 2, 7.5, 15 ];
  for ( const rho of rhos ) {
    for ( const L of Ls ) {
      for ( const A of As ) {
        const v = wireView( L, A );
        const R = rho * L / A;
        close( resistanceFromView( rho, v.widthPx, v.diameterPx ), R, 1e-9 * Math.max( 1, R ), `ρ=${rho} L=${L} A=${A}` );
      }
    }
  }
  // the default state of the sim reads R = 0.5 × 10 / 7.5 = 0.667 Ω (2D readout "0.667")
  const d = wireView( 10, 7.5 );
  close( resistanceFromView( 0.5, d.widthPx, d.diameterPx ), 2 / 3, 1e-12, 'default' );
  // extremes of ResistanceInAWireConstants.RESISTANCE_RANGE: 0.01·0.1/15 and 1·20/0.01
  const lo = wireView( 0.1, 15 ), hi = wireView( 20, 0.01 );
  close( resistanceFromView( 0.01, lo.widthPx, lo.diameterPx ), 0.01 * 0.1 / 15, 1e-15, 'min R' );
  close( resistanceFromView( 1, hi.widthPx, hi.diameterPx ), 2000, 1e-6, 'max R' );
} );

test( 'impurityDotCount: PhET paints dot i while i < 5..100 % of NUMBER_OF_DOTS (579.6) out of 580 centres', () => {
  // NUMBER_OF_DOTS = (500 + 2 × 180 × 0.4) × 180 / 200 = 644 × 0.9
  close( NUMBER_OF_DOTS, 579.6, 1e-9, 'NUMBER_OF_DOTS' );
  const phetLoop = rho => { // DotsCanvasNode.paintCanvas loop over the 580 stored centres
    const t = Math.min( 1, Math.max( 0, ( rho - 0.01 ) / 0.99 ) ), n = 28.98 + t * ( 579.6 - 28.98 );
    let c = 0; for ( let i = 0; i < 580; i++ ) { if ( i < n ) { c++; } } return c;
  };
  for ( const rho of [ 0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.99, 1 ] ) { assert.equal( impurityDotCount( rho ), phetLoop( rho ), `ρ=${rho}` ); }
  assert.equal( impurityDotCount( 0.01 ), 29 );
  assert.equal( impurityDotCount( 1 ), 580 );
  let prev = 0;
  for ( let rho = 0.01; rho <= 1; rho += 0.01 ) { const c = impurityDotCount( rho ); assert.ok( c >= prev ); prev = c; }
  assert.equal( impurityDotCount( NaN ), 0 );
} );

test( 'placeDots: every placed dot is inside the cylinder and its oblique projection x + 0.4 z is the PhET dot', () => {
  // PhET's centres are uniform in the 644 × 180 box (phet.joist.random); a fixed LCG stands in for them here
  let s = 12345; const rnd = () => ( s = ( s * 1103515245 + 12345 ) % 2147483648 ) / 2147483648;
  const centers = []; for ( let i = 0; i < 580; i++ ) { centers.push( { x: ( rnd() - 0.5 ) * 644, y: ( rnd() - 0.5 ) * 180 } ); }
  for ( const [ L, A ] of [ [ 10, 7.5 ], [ 0.1, 15 ], [ 20, 0.01 ], [ 20, 15 ], [ 3, 1 ] ] ) {
    const { widthPx: w, diameterPx: d } = wireView( L, A ), r = d / 2;
    const dots = placeDots( centers, 580, w, d );
    // inside test of PhET's 2D outline (body rectangle plus the two end ellipses of x radius 0.4 r): a dot is drawn iff its centre is in it
    const inOutline = ( x, y ) => Math.abs( y ) < r && ( Math.abs( x ) <= w / 2 || ( ( Math.abs( x ) - w / 2 ) / ( 0.4 * r ) ) ** 2 + ( y / r ) ** 2 <= 1 );
    const placed = new Set( dots.map( p => p.index ) );
    for ( let i = 0; i < centers.length; i++ ) {
      const c = centers[ i ];
      const inside = inOutline( c.x, c.y );
      // the true ellipse and the two-sided interval test agree except within a hair of the boundary
      const nearEdge = Math.abs( Math.abs( c.y ) - r ) < 1e-6;
      if ( !nearEdge ) { assert.equal( placed.has( i ), inside, `L=${L} A=${A} dot ${i} (${c.x.toFixed( 1 )}, ${c.y.toFixed( 1 )}) inside=${inside}` ); }
    }
    for ( const p of dots ) {
      const c = centers[ p.index ];
      close( p.x + 0.4 * p.z, c.x, 1e-9, 'projected x' );
      assert.equal( p.y, c.y );
      assert.ok( Math.hypot( p.y, p.z ) <= r + 1e-9, 'inside the circle' );
      assert.ok( Math.abs( p.x ) <= w / 2 + 1e-9, 'between the end faces' );
      assert.ok( p.radius >= 0 && p.radius <= 2 );
      // no dot pokes through the surface or an end face
      assert.ok( Math.hypot( p.y, p.z ) + p.radius <= r + 1e-9 && Math.abs( p.x ) + p.radius <= w / 2 + 1e-9, `dot ${p.index} stays inside` );
      // a full 2 px dot never pokes through the surface or an end face
      if ( p.radius === 2 ) { assert.ok( Math.hypot( p.y, p.z ) <= r - 2 + 1e-9 && Math.abs( p.x ) <= w / 2 - 2 + 1e-9, 'full dot clear of the surface' ); }
    }
  }
  // count limit: only the first `count` centres are candidates, like PhET's i < n
  const few = placeDots( centers, 29, 500, 180 );
  assert.ok( few.every( p => p.index < 29 ) );
  // deterministic
  assert.deepEqual( placeDots( centers, 300, 256, 127 ), placeDots( centers, 300, 256, 127 ) );
} );

test( 'letterScale: FormulaNode scale 7 / v0 × v + 1 (R from R = ρL/A, A from the area)', async () => {
  const { letterScale, INITIAL } = await import( '../../../scenes/resistance-in-a-wire/derive.mjs' );
  close( INITIAL.resistance, 0.5 * 10 / 7.5, 1e-12, 'default R' );
  close( letterScale( 2 / 3, 2 / 3 ), 8, 1e-12, 'R letter at the default state: 7 + 1' );
  close( letterScale( 7.5, 7.5 ), 8, 1e-12, 'A letter at the default state' );
  // measured in the built sim (theme build, 1280 px): R node scale 9.534 at R = 0.667 Ω with the view scale 1.1918 -> 8.0
  close( 9.534 / 1.1918, letterScale( 2 / 3, INITIAL.resistance ), 0.01, 'built sim R letter' );
  // R = 2000 Ω (ρ 1, L 20, A 0.01): 7 / (2/3) × 2000 + 1 = 21001
  close( letterScale( 1 * 20 / 0.01, INITIAL.resistance ), 21001, 1e-6, 'max R' );
  close( letterScale( 15, INITIAL.area ), 15, 1e-12, 'A max' );
  assert.equal( letterScale( 1, 0 ), 1 );
  let prev = 0; for ( let R = 0; R < 50; R += 0.5 ) { const s = letterScale( R, INITIAL.resistance ); assert.ok( s > prev ); prev = s; }
} );
