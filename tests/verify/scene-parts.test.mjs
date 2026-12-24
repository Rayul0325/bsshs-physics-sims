// V15 in the release gate: the operation table split into parts (ops, hitbox, no-cover per screen), each part's time budget from the
// scene's own table, and one scene verdict from its parts (tools/lib/verify-core.mjs v15Parts, mergeSceneParts; docs/verify.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { v15Parts, mergeSceneParts, V15_BUDGET } from '../../tools/lib/verify-core.mjs';
import { REQUIRED_OPS, OTHER_OPS, screenOrbit } from '../../kit3d/truth.mjs';
import { wideSizes, phoneSizes } from '../../tools/check-scene-ops.mjs';

const KINDS = [ ...REQUIRED_OPS, ...OTHER_OPS ];
const sizesOf = row => wideSizes( 'all', true ).length + phoneSizes( row, 'all' ).length;
const plan = truth => v15Parts( truth, { kinds: KINDS, screenOrbit, sizesOf } );
const onlyOf = p => p.args[ p.args.indexOf( '--only' ) + 1 ].split( ',' );
const scene = ( screens, operations, more = {} ) => ( { orbit: 'interactive', screens: screens.map( index => ( { index } ) ), operations, ...more } );
const readTruth = id => JSON.parse( readFileSync( new URL( `../../scenes/${id}/truth.json`, import.meta.url ), 'utf8' ) );

test( 'VP1 the parts\' --only lists are every operation kind exactly once (no operation is left out of the gate)', () => {
  const parts = plan( scene( [ 0, 1 ], [ { op: 'drag' }, { op: 'no-cover' } ] ) );
  const listed = parts.flatMap( p => [ ...new Set( onlyOf( p ) ) ] );
  assert.deepEqual( [ ...new Set( listed ) ].sort(), [ ...KINDS ].sort(), 'every kind is in some part' );
  const nonCover = parts.filter( p => !p.label.startsWith( 'no-cover' ) ).flatMap( onlyOf );
  assert.equal( new Set( nonCover ).size, nonCover.length, 'ops and hitbox share no kind' );
  assert.ok( !nonCover.includes( 'no-cover' ) );
  assert.ok( parts.filter( p => p.label.startsWith( 'no-cover' ) ).every( p => onlyOf( p ).join() === 'no-cover' ) );
} );

test( 'VP2 kinds without no-cover or hitbox are refused (the split would drop them)', () => {
  assert.throws( () => v15Parts( scene( [ 0 ], [] ), { kinds: KINDS.filter( k => k !== 'hitbox' ), screenOrbit, sizesOf } ), /hold no-cover and hitbox/ );
  assert.throws( () => v15Parts( scene( [ 0 ], [] ), { kinds: [ ...KINDS, 'hitbox' ], screenOrbit, sizesOf } ), /hold no-cover and hitbox/ );
} );

test( 'VP3 no-cover: one part per measured screen with --screen; one screen (or a pinned row) runs without it', () => {
  const two = plan( scene( [ 0, 1 ], [ { op: 'no-cover' } ] ) ).filter( p => p.label.startsWith( 'no-cover' ) );
  assert.deepEqual( two.map( p => p.args ), [ [ '--only', 'no-cover', '--screen', '0' ], [ '--only', 'no-cover', '--screen', '1' ] ] );
  const one = plan( scene( [ 0 ], [ { op: 'no-cover' } ] ) ).filter( p => p.label.startsWith( 'no-cover' ) );
  assert.deepEqual( one.map( p => p.args ), [ [ '--only', 'no-cover' ] ] );
  const pinned = plan( scene( [ 0, 1 ], [ { op: 'no-cover', screen: 1 } ] ) ).filter( p => p.label.startsWith( 'no-cover' ) );
  assert.deepEqual( pinned.map( p => p.args ), [ [ '--only', 'no-cover' ] ], 'only screen 1 is measured: one part, no --screen' );
  const na = plan( scene( [ 0, 1 ], [ { op: 'no-cover', na: 'x' } ] ) ).filter( p => p.label.startsWith( 'no-cover' ) );
  assert.deepEqual( na.map( p => [ p.args, p.units ] ), [ [ [ '--only', 'no-cover' ], 0 ] ], 'na: one part that reports the na row' );
} );

test( 'VP4 no-cover budget: (start + poses + states + order re-check) x sizes x views, per screen', () => {
  const sizes = sizesOf( {} );
  assert.equal( sizes, 13, '1280x800, four wide, the open drawer, two 390-wide heights, 375x667, four sideways' );
  const base = plan( scene( [ 0 ], [ { op: 'no-cover' } ] ) ).find( p => p.label === 'no-cover' );
  assert.equal( base.units, 2 * sizes * 2 );
  const states = { states: [ { name: 'a' }, { name: 'b', screen: 1 } ] };
  const withState = plan( scene( [ 0 ], [ { op: 'no-cover', states: [ 'a' ], poses: [ { name: 'p' } ] } ], states ) ).find( p => p.label === 'no-cover' );
  assert.equal( withState.units, 4 * sizes * 2, 'one pose and one state add a pass each' );
  const perScreen = plan( scene( [ 0, 1 ], [ { op: 'no-cover', states: [ 'a', 'b' ] } ], states ) ).filter( p => p.label.startsWith( 'no-cover' ) );
  assert.deepEqual( perScreen.map( p => p.units ), [ 3 * sizes * 2, 4 * sizes * 2 ], 'a state with screen counts on that screen only' );
  const fixedOnly = plan( { ...scene( [ 0 ], [ { op: 'no-cover' } ] ), orbit: 'none' } ).find( p => p.label === 'no-cover' );
  assert.equal( fixedOnly.units, 2 * sizes, 'orbit none: 「고정」 only' );
  const phones = plan( scene( [ 0 ], [ { op: 'no-cover', phones: [ 844 ], landscape: [ [ 844, 390 ] ] } ] ) ).find( p => p.label === 'no-cover' );
  assert.equal( phones.units, 2 * ( 6 + 2 ) * 2, 'the row\'s own phone sizes' );
  assert.equal( base.budgetMs, Math.round( V15_BUDGET.slack * ( V15_BUDGET.startMs + V15_BUDGET.coverPassMs * base.units ) ) );
  assert.ok( withState.budgetMs > base.budgetMs );
} );

test( 'VP5 ops and hitbox budgets: na rows cost nothing, screen-wide ops count each screen, a missing hitbox row is the default one', () => {
  const t = scene( [ 0, 1, 2 ], [ { op: 'drag' }, { op: 'zoom', na: 'no zoom' }, { op: 'resize' }, { op: 'pause', screen: 2 }, { op: 'no-cover' } ] );
  const [ ops, hit ] = plan( t );
  assert.equal( ops.label, 'ops' );
  assert.equal( ops.units, 1 + 3 + 1, 'drag 1, resize on 3 screens, pause pinned to one, zoom na' );
  assert.equal( hit.label, 'hitbox' );
  assert.equal( hit.units, 3 * 2, 'default row: the start pose x (fixed, orbit) on each screen' );
  const posed = plan( { ...t, screens: [ { index: 0 }, { index: 1, orbit: 'observe' } ], operations: [ { op: 'hitbox', poses: [ { name: 'a' }, { name: 'b', screen: 1 } ] } ] } )[ 1 ];
  assert.equal( posed.units, 1 * 2 + 2 * 1, 'screen 0: pose a x (fixed, orbit); screen 1 (observe): poses a, b x fixed only' );
  assert.equal( plan( scene( [ 0 ], [ { op: 'hitbox', na: 'nothing to grab' } ] ) )[ 1 ].units, 0 );
} );

// Measured 2026-11-12 on software GL. Alone (the exact verify command, one browser, load 20-35): friction 1474 s with no-cover 954 s,
// gravity-and-orbits 1584 s with no-cover 1189 s, energy-skate-park 968 s — each over the old single 15 min limit. Below: each part's
// own time in `verify --only V15 --jobs 2` (load 15-36, 2223 s for the three). A budget must hold that time times the gate's slow-down
// (3 checks at once and other sessions at load 40-80 against these runs' 15-36), taken as 3.
const MEASURED_PARTS_S = {
  friction: { 'no-cover': 1039, ops: 411, hitbox: 167 },
  'gravity-and-orbits': { 'no-cover screen 0': 521, 'no-cover screen 1': 553, ops: 193, hitbox: 264 },
  'energy-skate-park': { 'no-cover screen 0': 189, 'no-cover screen 1': 191, 'no-cover screen 2': 264, 'no-cover screen 3': 209, ops: 365, hitbox: 59 }
};
test( 'VP6 the budgets hold the measured part times with room for the gate\'s load', () => {
  const GATE_FACTOR = 3;
  for ( const [ id, measured ] of Object.entries( MEASURED_PARTS_S ) ) {
    const parts = plan( readTruth( id ) );
    assert.deepEqual( parts.map( p => p.label ).sort(), Object.keys( measured ).sort(), `${id}: the parts the gate ran` );
    for ( const p of parts ) { assert.ok( p.budgetMs >= measured[ p.label ] * 1000 * GATE_FACTOR, `${id} ${p.label}: budget ${p.budgetMs} ms, measured ${measured[ p.label ]} s` ); }
  }
} );

test( 'VP7 a scene passes only when every part passed; the error names the failing part', () => {
  const p = ( part, ok, extra = {} ) => ( { part, ok, exitCode: ok ? 0 : 1, ms: 1000, budgetMs: 5000, error: ok ? null : 'bad', ...extra } );
  const all = mergeSceneParts( 'x', [ p( 'ops', true ), p( 'hitbox', true ), p( 'no-cover', true ) ] );
  assert.deepEqual( [ all.ok, all.exitCode, all.ms, all.error, all.parts.length ], [ true, 0, 3000, null, 3 ] );
  const one = mergeSceneParts( 'x', [ p( 'ops', true ), p( 'no-cover screen 1', false, { exitCode: null, error: '[verify] timeout after 5000 ms' } ), p( 'hitbox', true ) ] );
  assert.equal( one.ok, false );
  assert.equal( one.exitCode, 1 );
  assert.equal( one.error, 'no-cover screen 1: [verify] timeout after 5000 ms' );
  const two = mergeSceneParts( 'x', [ p( 'ops', false, { exitCode: 2 } ), p( 'hitbox', false ) ] );
  assert.equal( two.exitCode, 2 );
  assert.equal( two.error, 'ops: bad | hitbox: bad' );
  const none = mergeSceneParts( 'x', [] );
  assert.deepEqual( [ none.ok, none.error ], [ false, 'no V15 part ran' ] );
  for ( const k of [ 'id', 'ok', 'exitCode', 'ms', 'error' ] ) { assert.ok( k in all, `report detail keeps ${k}` ); }
} );
