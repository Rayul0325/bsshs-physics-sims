// Depth packing of scenes/build-an-atom/pack.mjs against the nucleus PhET actually builds: the positions and z-layers come from
// a transcription of shred ParticleAtom.reconfigureNucleus (pinned fa857e5) for every proton/neutron count the sim allows
// (0..10 protons, 0..13 neutrons). Checked: no two nucleons overlap in 3D, and wherever two discs overlap on screen the one in
// PhET's front layer is the nearer one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packNucleus, stackForward, behind, separation } from '../../../scenes/build-an-atom/pack.mjs';

const R = 10;
/** ParticleAtom.reconfigureNucleus for nucleonRadius 10, centre (0, 0): [{ x, y, layer, type }] */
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
  if ( n === 1 ) { set( 0, 0, 0, 1 ); }
  else if ( n === 2 ) { const a = 0.4 * Math.PI; set( 0, R * Math.cos( a ), R * Math.sin( a ), 1 ); set( 1, -R * Math.cos( a ), -R * Math.sin( a ), 1 ); }
  else if ( n === 3 ) { const a = 1.4 * Math.PI, d = R * 1.155; for ( let k = 0; k < 3; k++ ) { set( k, d * Math.cos( a + k * 2 * Math.PI / 3 ), d * Math.sin( a + k * 2 * Math.PI / 3 ), 1 ); } }
  else if ( n === 4 ) {
    const a = 2.8 * Math.PI, d = R * 2 * Math.cos( Math.PI / 3 );
    set( 0, R * Math.cos( a ), R * Math.sin( a ), 1 ); set( 2, -R * Math.cos( a ), -R * Math.sin( a ), 1 );
    set( 1, d * Math.cos( a + Math.PI / 2 ), d * Math.sin( a + Math.PI / 2 ), 2 ); set( 3, -d * Math.cos( a + Math.PI / 2 ), -d * Math.sin( a + Math.PI / 2 ), 2 );
  }
  else if ( n >= 5 ) {
    let pr = 0, num = 1, level = 0, ang = 0, dAng = 0;
    const scale = 2.4 + ( R - 3 ) / ( 10 - 3 ) * ( 1.35 - 2.4 );
    for ( let i = 0; i < n; i++ ) {
      set( i, pr * Math.cos( ang ), pr * Math.sin( ang ), level + 1 );
      num--;
      if ( num > 0 ) { ang += dAng; }
      else { level++; pr += R * scale / level; ang += 2 * Math.PI * 0.2 + level * Math.PI; num = Math.floor( pr * Math.PI / R ); dAng = 2 * Math.PI / num; }
    }
  }
  return out.map( o => ( { ...o, r: R } ) );
}

test( 'every nucleus the sim can build packs without two nucleons overlapping, PhET front layers nearer', () => {
  let configs = 0, overlapsOnScreen = 0;
  for ( let p = 0; p <= 10; p++ ) for ( let n = 0; n <= 13; n++ ) {
    if ( p + n === 0 ) { continue; }
    const nuc = phetNucleus( p, n );
    const z = packNucleus( nuc, { x: 0, y: 0 } );
    configs++;
    for ( let i = 0; i < nuc.length; i++ ) for ( let j = i + 1; j < nuc.length; j++ ) {
      const d3 = Math.hypot( nuc[ i ].x - nuc[ j ].x, nuc[ i ].y - nuc[ j ].y, z[ i ] - z[ j ] );
      assert.ok( d3 >= 2 * R - 1e-9, `p ${p} n ${n}: nucleons ${i} and ${j} overlap in 3D (${d3.toFixed( 3 )})` );
      if ( Math.hypot( nuc[ i ].x - nuc[ j ].x, nuc[ i ].y - nuc[ j ].y ) < 2 * R && nuc[ i ].layer !== nuc[ j ].layer ) {
        overlapsOnScreen++;
        const front = nuc[ i ].layer < nuc[ j ].layer ? i : j, back = front === i ? j : i;
        assert.ok( z[ front ] > z[ back ], `p ${p} n ${n}: layer ${nuc[ front ].layer} is not in front of layer ${nuc[ back ].layer}` );
      }
    }
    const lo = Math.min( ...z ), hi = Math.max( ...z );
    assert.ok( Math.abs( lo + hi ) < 1e-9, 'centred on the atom plane' );
  }
  assert.equal( configs, 11 * 14 - 1 );
  assert.ok( overlapsOnScreen > 100, `layer order was exercised (${overlapsOnScreen} overlapping pairs)` );
} );

test( 'stackForward puts later items in front of every overlapping earlier or fixed sphere, never into them', () => {
  const fixed = [ { x: 0, y: 0, r: 10, z: 5 } ];
  const z = stackForward( [ { x: 12, y: 0, r: 8, base: 0 }, { x: 40, y: 0, r: 8, base: 0 }, { x: 18, y: 6, r: 8, base: 0 } ], fixed );
  assert.ok( Math.hypot( 12, 0, z[ 0 ] - 5 ) >= 18 - 1e-9 && z[ 0 ] > 5 );
  assert.equal( z[ 1 ], 0, 'a sphere overlapping nothing keeps its base' );
  assert.ok( Math.hypot( 6, 6, z[ 2 ] - z[ 0 ] ) >= 16 - 1e-9 && z[ 2 ] > z[ 0 ] );
} );

test( 'behind() keeps a sphere behind and clear of the ones it overlaps', () => {
  const z = behind( { x: 5, y: 0, r: 10, base: 0 }, [ { x: 0, y: 0, r: 10, z: 0 } ] );
  assert.ok( z < 0 && Math.hypot( 5, 0, z ) >= 20 - 1e-9 );
  assert.equal( separation( { x: 0, y: 0, r: 1 }, { x: 3, y: 0, r: 1 } ), 0 );
} );
