// A timed-out verify step must not leave its grandchildren running (2026-12-13: `node --test`
// cut at 20 minutes left 8-10 per-file test processes with Chrome at load 120+).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { descendants } from '../../tools/lib/proc-tree.mjs';
import { runNode } from '../../tools/verify.mjs';

const alive = pid => { try { process.kill( pid, 0 ); return true; } catch { return false; } };
const waitFor = async ( ok, ms ) => { const end = Date.now() + ms; while ( Date.now() < end ) { if ( ok() ) { return true; } await new Promise( r => setTimeout( r, 50 ) ); } return ok(); };

test( 'PT1 descendants lists children and grandchildren deepest first, and nothing outside the tree', () => {
  const ps = () => ' 10 1\n 11 10\n 12 11\n 13 10\n 20 1\n 21 20\n';
  assert.deepEqual( descendants( 10, ps ), [ 12, 11, 13 ] );
  assert.deepEqual( descendants( 99, ps ), [] );
} );

test( 'PT2 runNode on timeout kills the grandchild too, not just the direct child', async () => {
  // The child starts a grandchild that would live for a minute, prints its pid, then waits.
  const script = `const { spawn } = require('node:child_process');
    const g = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    console.log('GRANDCHILD ' + g.pid); setTimeout(() => {}, 60000);`;
  const r = await runNode( [ '-e', script ], { timeoutMs: 1500 } );
  const m = /GRANDCHILD (\d+)/.exec( r.stdout );
  assert.ok( m, `child printed its grandchild: ${r.stdout} ${r.stderr}` );
  assert.match( r.stderr, /\[verify\] timeout after 1500 ms/ );
  const pid = Number( m[ 1 ] );
  const gone = await waitFor( () => !alive( pid ), 3000 );
  if ( !gone ) { try { process.kill( pid, 'SIGKILL' ); } catch { /* cleanup */ } }
  assert.ok( gone, `grandchild ${pid} was left running after the timeout` );
} );

test( 'PT3 runNode timeouts go through killTree (one call site, no bare child.kill)', () => {
  const src = readFileSync( new URL( '../../tools/verify.mjs', import.meta.url ), 'utf8' );
  const body = src.slice( src.indexOf( 'export function runNode' ), src.indexOf( '/** Last JSON object' ) );
  assert.match( body, /killTree\( child \)/ );
  assert.doesNotMatch( body, /child\.kill\(/ );
} );
