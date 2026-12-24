// V14 independent reference for scenes/bsshs-polarization/derive.mjs. Nothing here shares code with derive.mjs or the sim:
//   - Malus's law written as a projection of the field vector on the polarizer axis (E_out = (E_in · a) a), against
//     I = I₀ cos²θ, through chains of polarizers (the drawer cases of adapters/bsshs-polarization/cases.json);
//   - Snell's law n₁ sin θ₁ = n₂ sin θ₂, the law of reflection, Brewster's angle tan θ_B = n₂/n₁ (reflected ⟂ refracted);
//   - Fresnel's power reflectances from the textbook form Rₛ = sin²(θ₁−θ₂)/sin²(θ₁+θ₂), Rₚ = tan²(θ₁−θ₂)/tan²(θ₁+θ₂)
//     (a different form from the sim's amplitude coefficients), with the table value R = 0.04 at normal incidence for n = 1.5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fieldVector, rayGeometry, rayFields, FIELD_MAX_PX, DARK_INTENSITY } from '../../../scenes/bsshs-polarization/derive.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '../../..' );
const D = Math.PI / 180;
const near = ( a, b, tol = 1e-9, msg = '' ) => assert.ok( Math.abs( a - b ) <= tol, `${msg} ${a} vs ${b}` );
const dot = ( a, b ) => a.x * b.x + a.y * b.y + ( a.z || 0 ) * ( b.z || 0 );

/** Malus by hand: unpolarized → I/2 along the axis, polarized → I cos²(d − a). */
function malusChain( source, axes ) {
  const out = [];
  let I = source.intensity, d = source.direction;
  for ( const a of axes ) {
    I = d === null ? I / 2 : I * Math.cos( ( d - a ) * D ) ** 2;
    d = a;
    out.push( { intensity: I, direction: d } );
  }
  return out;
}

test( 'field direction convention: 0° up, 90° to the right of the light, transverse to the beam, unit length', () => {
  const up = fieldVector( 0, 100, 100 ).dir, right = fieldVector( 90, 100, 100 ).dir;
  near( up.y, 1 ); near( up.z, 0 ); near( right.z, 1 ); near( right.y, 0, 1e-12 );
  for ( const d of [ 0, 17, 45, 60, 90, 120, 179 ] ) {
    const v = fieldVector( d, 50, 100 ).dir;
    near( v.x, 0, 0, 'no component along the beam' );
    near( Math.hypot( v.y, v.z ), 1, 1e-12, 'unit' );
  }
  // 0° and 180° are the same physical axis (the field oscillates: ±v)
  const a = fieldVector( 0, 1, 1 ).dir, b = fieldVector( 180, 1, 1 ).dir;
  near( Math.abs( dot( a, b ) ), 1, 1e-12 );
  assert.equal( fieldVector( null, 40, 100 ).dir, null );
} );

test( 'amplitude is √(I/I_max): E² ∝ I, zero below the dark threshold', () => {
  near( fieldVector( 0, 100, 100 ).amp, 1 );
  near( fieldVector( 0, 25, 100 ).amp, 0.5 );
  assert.equal( fieldVector( 0, DARK_INTENSITY / 2, 100 ).amp, 0 );
  for ( const I of [ 1, 9, 30, 64 ] ) { near( fieldVector( 30, I, 100 ).amp ** 2, I / 100, 1e-12 ); }
  assert.equal( FIELD_MAX_PX, 27 - 4 ); // the sim's field windows: radius 27, arrow up to 4 px short of the rim
} );

test( 'Malus as a projection: the field after an ideal polarizer is the projection of the field before on its axis', () => {
  const I0 = 100;
  for ( const [ d, a ] of [ [ 0, 60 ], [ 20, 50 ], [ 0, 120 ], [ 35, 35 ], [ 0, 90 ], [ 10, 170 ] ] ) {
    const before = fieldVector( d, I0, I0 ), axis = fieldVector( a, 1, 1 ).dir;
    const projected = Math.abs( before.amp * dot( before.dir, axis ) );
    const Iout = I0 * Math.cos( ( d - a ) * D ) ** 2; // I = I₀ cos²θ
    near( fieldVector( a, Iout, I0 ).amp, projected, 1e-9, `d=${d} a=${a}` );
  }
} );

test( 'chains of polarizers from the drawer cases: every stretch drawn with I = I₀cos²θ amplitudes and the axis direction', () => {
  const cases = JSON.parse( readFileSync( path.join( ROOT, 'adapters/bsshs-polarization/cases.json' ), 'utf8' ) ).filter( c => c.params.screen === 'polarizers' );
  assert.ok( cases.length >= 10 );
  for ( const c of cases ) {
    const p = c.params;
    const source = { intensity: p.sourceIntensity, direction: p.light === 'polarized' ? p.sourceAngle : null };
    const axes = [ p.p1, p.p2, p.p3 ].filter( a => a !== null && a !== undefined );
    const chain = malusChain( source, axes );
    let prev = fieldVector( source.direction, source.intensity, 100 );
    chain.forEach( ( s, i ) => {
      const f = fieldVector( s.direction, s.intensity, 100 );
      near( Math.hypot( f.dir.y, f.dir.z ), 1, 1e-12 );
      if ( prev.dir ) { near( f.amp, Math.abs( prev.amp * dot( prev.dir, f.dir ) ), 1e-9, `${c.name} stage ${i}` ); }
      else { near( f.amp ** 2, prev.amp ** 2 / 2, 1e-9, `${c.name} unpolarized stage ${i}` ); }
      prev = f;
    } );
    // the detector value the case records
    if ( c.expect.transmittedIntensity ) { near( ( prev.amp ** 2 ) * 100, c.expect.transmittedIntensity.value, 1e-6 * Math.max( 1, c.expect.transmittedIntensity.value ), c.name ); }
  }
} );

/** Snell by hand. */
const snell = ( t1, n1, n2 ) => Math.asin( n1 * Math.sin( t1 * D ) / n2 ) / D;
/** Fresnel, sine/tangent form (Hecht 4.42, 4.43 squared). */
function fresnel( t1, n1, n2 ) {
  if ( t1 === 0 ) { const r = ( n1 - n2 ) / ( n1 + n2 ); return { s: r * r, p: r * r }; }
  const t2 = snell( t1, n1, n2 ), a = ( t1 - t2 ) * D, b = ( t1 + t2 ) * D;
  if ( Math.abs( b - Math.PI / 2 ) < 1e-12 ) { return { s: Math.sin( a ) ** 2 / Math.sin( b ) ** 2, p: 0 }; }
  return { s: Math.sin( a ) ** 2 / Math.sin( b ) ** 2, p: Math.tan( a ) ** 2 / Math.tan( b ) ** 2 };
}

test( 'ray geometry: law of reflection, Snell, and reflected ⟂ refracted exactly at Brewster', () => {
  for ( const n2 of [ 1.33, 1.5, 2.42 ] ) {
    for ( const t1 of [ 0, 10, 30, 45, 60, 80, 89 ] ) {
      const t2 = snell( t1, 1, n2 ), g = rayGeometry( t1, t2 );
      const normalUp = { x: 0, y: 1 };
      // law of reflection: the reflected ray is the mirror image of the incoming one in the surface
      near( g.reflected.x, g.incident.x, 1e-12 ); near( g.reflected.y, -g.incident.y, 1e-12 );
      // angles from the normal
      near( Math.acos( dot( g.reflected, normalUp ) ) / D, t1, 1e-9 );
      near( Math.acos( -dot( g.refracted, normalUp ) ) / D, t2, 1e-9 );
      // Snell: tangential components scale by n₁/n₂
      near( 1 * g.incident.x, n2 * g.refracted.x, 1e-12 );
    }
    const tB = Math.atan( n2 ) / D, g = rayGeometry( tB, snell( tB, 1, n2 ) );
    near( dot( g.reflected, g.refracted ), 0, 1e-12, 'perpendicular at Brewster' );
  }
} );

test( 'ray fields against Fresnel: energy is conserved, p vanishes at Brewster, R = 0.04 at normal incidence for n = 1.5', () => {
  for ( const n2 of [ 1, 1.33, 1.5, 2.42 ] ) {
    for ( const t1 of [ 0, 20, 45, 56.309932474020215, 70, 89 ] ) {
      const R = fresnel( t1, 1, n2 );
      for ( const light of [ 'unpolarized', 's', 'p' ] ) {
        const f = rayFields( light, R.s, R.p );
        near( f.incident.power, 1, 1e-12 );
        near( f.reflected.power + f.refracted.power, 1, 1e-12, 'energy' );
        near( f.reflected.s ** 2 + f.reflected.p ** 2, f.reflected.power, 1e-12 );
        if ( light === 's' ) { assert.equal( f.reflected.p, 0 ); assert.equal( f.refracted.p, 0 ); }
        if ( light === 'p' ) { assert.equal( f.reflected.s, 0 ); }
      }
    }
  }
  const tB = Math.atan( 1.5 ) / D, RB = fresnel( tB, 1, 1.5 );
  near( rayFields( 'unpolarized', RB.s, RB.p ).reflected.p, 0, 1e-7, 'no p reflection at Brewster' );
  const R0 = fresnel( 0, 1, 1.5 );
  near( rayFields( 's', R0.s, R0.p ).reflected.power, 0.04, 1e-12 );
  near( rayFields( 'unpolarized', R0.s, R0.p ).reflected.s, Math.sqrt( 0.02 ), 1e-12 );
} );
