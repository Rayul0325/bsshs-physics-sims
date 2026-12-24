// V14 independent reference for scenes/faradays-law/derive.mjs. derive.mjs computes the bar magnet's field from the
// magnetic-POLE picture (pole density on the two end faces). This file computes the same magnet from the CURRENT
// picture instead: a uniformly magnetised cylinder is equivalent to a surface current K = M per unit length around
// its side (a solenoid), integrated here with the Biot-Savart law and a different quadrature (Simpson along the
// axis, trapezoid around it). Agreement of two formulations that share no formula is the check; the PhET-source
// facts (glow, needle) are table values read from the pinned faradays-law 1.4.24 source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barMagnetField, fieldLineMeridians, fluxThroughCoil, GLOW, NEEDLE, MAGNET, MAGNET_RADIUS, COIL_RADIUS } from '../../../scenes/faradays-law/derive.mjs';

const L = MAGNET.length, a = MAGNET_RADIUS;

/** Biot-Savart field of the equivalent solenoid (K = 1 around the cylinder, magnetisation +x), point (x, rho, 0). */
function solenoidField( x, rho, nAxial = 240, nPhi = 480 ) {
  let Bx = 0, Br = 0;
  const h = L / nAxial;
  for ( let i = 0; i <= nAxial; i++ ) {
    const xs = -L / 2 + i * h;
    const wS = ( i === 0 || i === nAxial ) ? 1 : ( i % 2 ? 4 : 2 ); // Simpson weights
    for ( let j = 0; j < nPhi; j++ ) {
      const phi = 2 * Math.PI * ( j + 0.5 ) / nPhi;
      const Rx = x - xs, Ry = rho - a * Math.cos( phi ), Rz = -a * Math.sin( phi );
      const d3 = Math.pow( Rx * Rx + Ry * Ry + Rz * Rz, 1.5 );
      const w = wS * h / 3 * ( 2 * Math.PI / nPhi ) * a / ( 4 * Math.PI * d3 );
      Bx += w * ( a - rho * Math.cos( phi ) ); // K x R = ( a - rho cos, cos * Rx, sin * Rx ) for K = ( 0, -sin, cos )
      Br += w * Math.cos( phi ) * Rx;
    }
  }
  return { Bx, Br };
}

const POINTS = [ [ 0, 30 ], [ 0, 60 ], [ 0, 120 ], [ 90, 0 ], [ 90, 20 ], [ -90, 20 ], [ 150, 10 ], [ 60, 24 ], [ -60, 24 ], [ 40, 50 ], [ 200, 90 ], [ 300, 150 ], [ 80, 60 ], [ 10, 8 ], [ 0, 3 ], [ 30, 12 ] ];

test( 'barMagnetField (pole picture) equals the Biot-Savart field of the equivalent solenoid, inside and outside the bar', () => {
  for ( const [ x, rho ] of POINTS ) {
    const f = barMagnetField( x, rho ), s = solenoidField( x, rho );
    const scale = Math.max( Math.hypot( s.Bx, s.Br ), 0.02 );
    assert.ok( Math.abs( f.Bx - s.Bx ) / scale < 2e-3, `Bx at (${x}, ${rho}): ${f.Bx} vs ${s.Bx}` );
    assert.ok( Math.abs( f.Brho - s.Br ) / scale < 2e-3, `Brho at (${x}, ${rho}): ${f.Brho} vs ${s.Br}` );
  }
} );

test( 'barMagnetField: far field is a dipole (1/r^3), on-axis field points along the magnetisation, equator opposes it', () => {
  const r1 = Math.abs( barMagnetField( 3000, 0 ).Bx ), r2 = Math.abs( barMagnetField( 6000, 0 ).Bx );
  assert.ok( Math.abs( r1 / r2 - 8 ) < 0.05, `ratio ${r1 / r2} for a doubled distance` );
  assert.ok( barMagnetField( 100, 0 ).Bx > 0 && barMagnetField( 0, 80 ).Bx < 0 );
  assert.ok( Math.abs( barMagnetField( 4000, 0 ).Bx / barMagnetField( 0, 4000 ).Bx + 2 ) < 0.05, 'on-axis = 2 x equatorial in magnitude, opposite in sign (far field)' );
} );

test( 'fieldLineMeridians: every line follows the Biot-Savart field direction, runs north to south and ends on the bar', () => {
  const lines = fieldLineMeridians();
  assert.ok( lines.length >= 5 );
  for ( const line of lines ) {
    const p = line.points;
    assert.ok( p.length > 20, `line ${line.rho0} has ${p.length} points` );
    assert.ok( p[ 0 ].x > 0 && p[ p.length - 1 ].x < 0, `line ${line.rho0} runs from the +x (north) end to the -x end` );
    const touches = q => Math.abs( q.x ) <= L / 2 + 4 && q.rho <= a + 4;
    assert.ok( touches( p[ 0 ] ) && touches( p[ p.length - 1 ] ), `line ${line.rho0} starts and ends on the bar` );
    for ( let i = 3; i < p.length - 3; i += Math.ceil( p.length / 12 ) ) {
      const t = { x: p[ i + 1 ].x - p[ i - 1 ].x, r: p[ i + 1 ].rho - p[ i - 1 ].rho };
      const s = solenoidField( p[ i ].x, p[ i ].rho, 160, 320 );
      const cos = ( t.x * s.Bx + t.r * s.Br ) / ( Math.hypot( t.x, t.r ) * Math.hypot( s.Bx, s.Br ) );
      assert.ok( cos > 0.995, `line ${line.rho0} point ${i}: tangent vs field cos ${cos}` );
    }
  }
} );

/** Independent flux through a vertical circular turn: Cartesian midpoint grid of Bx from the solenoid integral. */
function fluxByGrid( magnet, coil, n = 64 ) {
  const dx = coil.x - magnet.x, dym = magnet.y - coil.y;
  let flux = 0;
  const h = 2 * COIL_RADIUS / n;
  for ( let i = 0; i < n; i++ ) {
    for ( let j = 0; j < n; j++ ) {
      const y = -COIL_RADIUS + ( i + 0.5 ) * h, z = -COIL_RADIUS + ( j + 0.5 ) * h;
      if ( y * y + z * z > COIL_RADIUS * COIL_RADIUS ) { continue; }
      const rho = Math.hypot( y - dym, z );
      flux += solenoidField( dx, rho, 36, 90 ).Bx * h * h;
    }
  }
  return flux;
}

test( 'fluxThroughCoil equals the flux integrated from the solenoid (current) picture, sign follows the orientation', () => {
  const coil = { x: 448, y: 310 };
  for ( const m of [ { x: 647, y: 200 }, { x: 560, y: 310 }, { x: 448, y: 250 }, { x: 300, y: 330 }, { x: 700, y: 120 } ] ) {
    const f = fluxThroughCoil( m, coil, 'SN' ), ref = fluxByGrid( m, coil );
    assert.ok( Math.abs( f - ref ) / Math.max( Math.abs( ref ), 1 ) < 0.04, `magnet at (${m.x}, ${m.y}): ${f} vs ${ref}` );
    assert.equal( fluxThroughCoil( m, coil, 'NS' ), -f, 'flipping the magnet reverses the flux' );
  }
  // PhET Coil.js: orientation NS gives sign -1, and a magnet to the right of the coil on its axis gives a negative field
  assert.ok( fluxThroughCoil( { x: 700, y: 310 }, coil, 'NS' ) < 0 );
  assert.ok( fluxThroughCoil( { x: 200, y: 310 }, coil, 'NS' ) < 0, 'on the left side along the axis the sign is the same (axial field along the magnetisation)' );
  assert.ok( fluxThroughCoil( { x: 448, y: 60 }, coil, 'NS' ) > 0, 'above the coil the field through it is reversed (3 cos^2 - 1 < 0)' );
} );

test( 'GLOW and NEEDLE constants equal the PhET 1.4.24 source (BulbNode.js: Circle( 5 ), scale 20 * |V|, hidden below 0.1; VoltmeterGauge.js: +-PI/2, ArrowNode length 53)', () => {
  assert.deepEqual( { ...GLOW }, { scalePerVolt: 20, baseRadius: 5, hideBelowScale: 0.1 } );
  assert.equal( NEEDLE.maxAngle, Math.PI / 2 );
  assert.equal( NEEDLE.length, 53 );
  assert.equal( GLOW.baseRadius * GLOW.scalePerVolt * 1, 100, 'a volt gives a 100 px halo radius' );
} );
