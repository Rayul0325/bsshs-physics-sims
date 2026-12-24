// scenes/build-a-nucleus/derive.mjs against what the sim builds.
// packNucleus: the nucleus positions and z-layers come from a transcription of shred ParticleAtom.reconfigureNucleus (pinned
// bbcc103, nucleon radius 10, BANParticle layers 0 = front) for nuclei up to the 「붕괴」 screen's maximum (94 protons, 146
// neutrons). Checked: no two nucleons overlap in 3D, and wherever two discs overlap on screen PhET's front layer is the nearer one.
// levelFill: the fill of the three shell-model levels (capacities 2, 6, 6) against an independent count of the ShellModelNucleus
// slots (ALLOWED_PARTICLE_POSITIONS [[2,3],[0..5],[0..5]], filled bottom level first), and PhET's NucleonShellView width rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packNucleus, levelFill, LEVEL_CAPACITY } from '../../../scenes/build-a-nucleus/derive.mjs';

const R = 10;
/** ParticleAtom.reconfigureNucleus for nucleonRadius 10, centre (0, 0): [{ x, y, layer, r }] */
function phetNucleus( protons, neutrons ) {
  const out = [];
  let pi = 0, ni = 0, toAdd = 0;
  const per = neutrons / protons;
  while ( out.length < protons + neutrons ) {
    toAdd += per;
    while ( toAdd >= 1 && ni < neutrons ) { out.push( { type: 'n' } ); ni++; toAdd -= 1; }
    if ( pi < protons ) { out.push( { type: 'p' } ); pi++; }
  }
  const set = ( i, x, y, layer ) => Object.assign( out[ i ], { x, y, layer } );
  const n = out.length;
  if ( n === 1 ) { set( 0, 0, 0, 0 ); }
  else if ( n === 2 ) { const a = 0.4 * Math.PI; set( 0, R * Math.cos( a ), R * Math.sin( a ), 0 ); set( 1, -R * Math.cos( a ), -R * Math.sin( a ), 0 ); }
  else if ( n === 3 ) { const a = 1.4 * Math.PI, d = R * 1.155; for ( let k = 0; k < 3; k++ ) { set( k, d * Math.cos( a + k * 2 * Math.PI / 3 ), d * Math.sin( a + k * 2 * Math.PI / 3 ), 0 ); } }
  else if ( n === 4 ) {
    const a = 2.8 * Math.PI, d = R * 2 * Math.cos( Math.PI / 3 );
    set( 0, R * Math.cos( a ), R * Math.sin( a ), 0 ); set( 2, -R * Math.cos( a ), -R * Math.sin( a ), 0 );
    set( 1, d * Math.cos( a + Math.PI / 2 ), d * Math.sin( a + Math.PI / 2 ), 1 ); set( 3, -d * Math.cos( a + Math.PI / 2 ), -d * Math.sin( a + Math.PI / 2 ), 1 );
  }
  else if ( n >= 5 ) {
    let pr = 0, num = 1, level = 0, ang = 0, dAng = 0;
    const scale = 2.4 + ( R - 3 ) / ( 10 - 3 ) * ( 1.35 - 2.4 );
    for ( let i = 0; i < n; i++ ) {
      set( i, pr * Math.cos( ang ), pr * Math.sin( ang ), level );
      num--;
      if ( num > 0 ) { ang += dAng; }
      else { level++; pr += R * scale / level; ang += 2 * Math.PI * 0.2 + level * Math.PI; num = Math.floor( pr * Math.PI / R ); dAng = 2 * Math.PI / num; }
    }
  }
  return out.map( o => ( { ...o, r: R } ) );
}

function checkNucleus( p, n ) {
  const nuc = phetNucleus( p, n );
  const z = packNucleus( nuc, { x: 0, y: 0 } );
  let overlapsOnScreen = 0;
  for ( let i = 0; i < nuc.length; i++ ) for ( let j = i + 1; j < nuc.length; j++ ) {
    const a = nuc[ i ], b = nuc[ j ];
    const d3 = Math.hypot( a.x - b.x, a.y - b.y, z[ i ] - z[ j ] );
    assert.ok( d3 >= 2 * R - 1e-9, `${p}p ${n}n: nucleons ${i} and ${j} overlap in 3D (${d3.toFixed( 3 )} < ${2 * R})` );
    if ( Math.hypot( a.x - b.x, a.y - b.y ) < 2 * R && a.layer !== b.layer ) {
      overlapsOnScreen++;
      const front = a.layer < b.layer ? i : j, back = front === i ? j : i;
      assert.ok( z[ front ] > z[ back ], `${p}p ${n}n: PhET layer order lost between ${i} and ${j}` );
    }
  }
  const lo = Math.min( ...z ), hi = Math.max( ...z );
  assert.ok( Math.abs( lo + hi ) < 1e-9, 'packed nucleus is centred on z = 0' );
  return overlapsOnScreen;
}

test( 'every nucleus of the 「차트 소개」 range packs without overlap, PhET front layers nearer', () => {
  let configs = 0, overlaps = 0;
  for ( let p = 0; p <= 10; p++ ) for ( let n = 0; n <= 12; n++ ) {
    if ( p + n === 0 ) { continue; }
    overlaps += checkNucleus( p, n ); configs++;
  }
  assert.equal( configs, 142 );
  assert.ok( overlaps > 100, `the check saw overlapping discs (${overlaps})` );
} );

test( 'large nuclei of the 「붕괴」 screen (up to 94 protons, 146 neutrons) pack without overlap', () => {
  for ( const [ p, n ] of [ [ 26, 30 ], [ 50, 70 ], [ 82, 126 ], [ 92, 146 ], [ 94, 146 ] ] ) { assert.ok( checkNucleus( p, n ) > 0 ); }
} );

test( 'a single nucleon sits at the centre and an empty nucleus gives nothing', () => {
  assert.deepEqual( packNucleus( [], { x: 0, y: 0 } ), [] );
  assert.deepEqual( packNucleus( [ { x: 3, y: 4, r: 10, layer: 0 } ], { x: 3, y: 4 } ), [ 0 ] );
} );

/** Independent count: fill the ShellModelNucleus slots one by one, lowest level first, and count per level. */
function slotsHeld( count ) {
  const slots = [ [ 2, 3 ], [ 0, 1, 2, 3, 4, 5 ], [ 0, 1, 2, 3, 4, 5 ] ].map( row => row.map( () => false ) );
  for ( let k = 0; k < count; k++ ) {
    const row = slots.findIndex( r => r.includes( false ) );
    slots[ row ][ slots[ row ].indexOf( false ) ] = true;
  }
  return slots.map( r => r.filter( Boolean ).length );
}

test( 'levelFill matches the ShellModelNucleus slots for 0..14 nucleons', () => {
  assert.deepEqual( LEVEL_CAPACITY, [ 2, 6, 6 ] );
  for ( let c = 0; c <= 14; c++ ) {
    const held = slotsHeld( c );
    for ( let level = 0; level < 3; level++ ) {
      const f = levelFill( c, level );
      assert.equal( f.held, held[ level ], `count ${c} level ${level}` );
      assert.equal( f.fraction, held[ level ] / LEVEL_CAPACITY[ level ] );
      assert.equal( f.full, held[ level ] === LEVEL_CAPACITY[ level ] );
    }
  }
} );

test( 'levelFill gives the level PhET updates the same tint and bold line as NucleonShellView', () => {
  // NucleonShellView: n <= 2 colours level 0 with n / 2 (bold at 2); else level 1 (n - 2) / 6, or level 2 (n - 8) / 6 above 8
  for ( let n = 0; n <= 14; n++ ) {
    const level = n <= 2 ? 0 : n > 8 ? 2 : 1;
    const frac = level === 0 ? n / 2 : level === 1 ? ( n - 2 ) / 6 : ( n - 8 ) / 6;
    const f = levelFill( n, level );
    assert.equal( f.fraction, frac, `n ${n}` );
    assert.equal( f.full, frac === 1, `n ${n}` );
  }
} );
