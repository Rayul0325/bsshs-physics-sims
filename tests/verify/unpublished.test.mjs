// data/unpublished.json keeps a sim off the site while its source stays in the repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { REPO_ROOT } from '../../tools/lib/paths.mjs';
import { listNewSimIds } from '../../tools/lib/new-sims.mjs';
import { unpublishedIds } from '../../tools/lib/unpublished.mjs';
import { buildCount } from '../../tools/lib/verify-core.mjs';

const known = [ ...JSON.parse( readFileSync( path.join( REPO_ROOT, 'data', 'sims.json' ), 'utf8' ) ).map( s => s.id ), ...listNewSimIds() ];

test( 'john-travoltage is held back (three pictures without permission) and no exam sim is', () => {
  const ids = unpublishedIds( known );
  assert.ok( ids.includes( 'john-travoltage' ) );
  const exam = JSON.parse( readFileSync( path.join( REPO_ROOT, 'data', 'exam-scope.json' ), 'utf8' ) ).ids;
  assert.deepEqual( ids.filter( id => exam.includes( id ) ), [] );
} );

test( 'a bad list is refused, and a held sim found on the site fails the count', () => {
  const f = path.join( mkdtempSync( path.join( tmpdir(), 'unpublished-' ) ), 'u.json' );
  for ( const sims of [ [ { id: 'nope', reason: 'x' } ], [ { id: known[ 0 ], reason: ' ' } ], [ { id: known[ 0 ], reason: 'x' }, { id: known[ 0 ], reason: 'x' } ] ] ) {
    writeFileSync( f, JSON.stringify( { sims } ) );
    assert.throws( () => unpublishedIds( known, f ), /unknown or repeated id, or no reason/ );
  }
  const r = buildCount( { expected: [ 'a' ], built: [ 'a' ], published: [ 'a', 'john-travoltage' ], excluded: [] } );
  assert.deepEqual( r.failures.map( x => x.id ), [ 'john-travoltage' ] );
} );
