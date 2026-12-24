// V13 reads the scene report and the 2D nodes a few hundred ms apart. While the sim still runs (wave-on-a-string's string after the
// wrench: on SwiftShader the wave was still travelling and the string row failed with 164 px, 2026-11-12) the two sides were two
// moments. tools/check-scene-truth.mjs now takes such a read again with the sim clock stopped (positionChanged, settleRetries).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, WORK, scenePage, skipFor } from './helpers.mjs';
import { checkSceneTruth, positionChanged } from '../../tools/check-scene-truth.mjs';

test( 'V13M1 positionChanged names the position, points and pool rows whose scene object moved more than the row tol between two reports', () => {
  const rows = [ { id: 'a', tol: 2 }, { id: 's', prop: 'points', tol: 2 }, { id: 'v', prop: 'visible', tol: 0.5 }, { id: 'p', pool: 'pp', tol: 1 }, { id: 'gone', tol: 1 } ];
  const r0 = { a: { x: 10, y: 10 }, s: { x: 0, y: 0, points: [ { x: 0, y: 0 }, { x: 5, y: 0 } ] }, v: { x: 0, y: 0, visible: true },
    pp: { pool: true, instances: [ { id: 'pp#0', x: 1, y: 1 } ] } };
  const same = JSON.parse( JSON.stringify( r0 ) );
  assert.deepEqual( positionChanged( r0, same, rows ), [] );
  assert.deepEqual( positionChanged( r0, { ...same, a: { x: 11.5, y: 11 } }, rows ), [], 'within tol (1.80 px) is no move' );
  assert.deepEqual( positionChanged( r0, { ...same, a: { x: 13, y: 10 } }, rows ), [ 'a' ] );
  assert.deepEqual( positionChanged( r0, { ...same, s: { x: 0, y: 0, points: [ { x: 0, y: 0 }, { x: 5, y: 9 } ] } }, rows ), [ 's' ], 'a point of the set moved' );
  assert.deepEqual( positionChanged( r0, { ...same, s: { x: 0, y: 0, points: [ { x: 5, y: 0 }, { x: 0, y: 0 } ] } }, rows ), [], 'points are a set (order-free)' );
  assert.deepEqual( positionChanged( r0, { ...same, v: { x: 50, y: 0, visible: true } }, rows ), [], 'a visible row is no position row' );
  assert.deepEqual( positionChanged( r0, { ...same, pp: { pool: true, instances: [ { id: 'pp#0', x: 3, y: 1 } ] } }, rows ), [ 'p' ] );
  assert.deepEqual( positionChanged( null, same, rows ), [] );
} );

const ID = 'wave-on-a-string';
test( `V13M2 ${ID} oscillating (the string never settles): every row holds because the moving read is taken again with the sim clock stopped, and the retake is reported`,
  { skip: skipFor( ID ), timeout: 15 * 60 * 1000 }, async () => {
    // the real scene, its truth with one more state: the oscillator drives the string the whole time (on any GL)
    const dir = path.join( WORK, 'v13-moving', 'scenes' );
    rmSync( path.join( WORK, 'v13-moving' ), { recursive: true, force: true } );
    mkdirSync( dir, { recursive: true } );
    cpSync( path.join( ROOT, 'scenes', ID ), path.join( dir, ID ), { recursive: true } );
    const f = path.join( dir, ID, 'truth.json' );
    const t = JSON.parse( readFileSync( f, 'utf8' ) );
    // (the states run one after another without a reset: the earlier 'freeze' state stopped the clock, so play again)
    t.states.push( { name: 'oscillate', set: { isPlayingProperty: true, waveModeProperty: { $enum: 'OSCILLATE' } } } );
    writeFileSync( f, JSON.stringify( t, null, 2 ) );
    const file = await scenePage( 'v13-moving', ID, dir );
    const r = await checkSceneTruth( { target: file, id: ID, quiet: true } );
    const s = r.rows.find( x => x.id === 'string' );
    assert.equal( r.ok, true, JSON.stringify( { rows: r.rows.filter( x => !x.ok ), problems: r.problems, settleRetries: r.settleRetries } ) );
    assert.ok( s && s.ok, JSON.stringify( s ) );
    assert.ok( r.settleRetries.some( x => /^screen 0 state oscillate: .*moved .*string.*\(sim clock stopped for the retake\)$/.test( x ) ), JSON.stringify( r.settleRetries ) );
  } );
