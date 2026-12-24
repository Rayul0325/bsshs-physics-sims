// Kill a child process together with everything it started. A plain child.kill() on a timeout
// left the grandchildren running: when verify cut `node --test` at its 20-minute limit, the
// per-file test processes (each with its own Chrome) were reparented to launchd and kept the
// machine at load 120+ for the rest of the run (2026-12-13, 8 and 10 orphans). Exact PIDs from
// the process table only: no pattern matching, so nothing outside this child's tree is touched.
import { execFileSync } from 'node:child_process';

/**
 * PIDs of every live descendant of `pid`, deepest first (children before their parents).
 * @param {number} pid
 * @param {() => string} [psOutput] - `ps -Ao pid=,ppid=` text (injectable for tests)
 * @returns {number[]}
 */
export function descendants( pid, psOutput = () => execFileSync( 'ps', [ '-Ao', 'pid=,ppid=' ], { encoding: 'utf8' } ) ) {
  const kids = new Map();
  for ( const line of psOutput().split( '\n' ) ) {
    const [ p, pp ] = line.trim().split( /\s+/ ).map( Number );
    if ( !Number.isInteger( p ) || !Number.isInteger( pp ) ) { continue; }
    if ( !kids.has( pp ) ) { kids.set( pp, [] ); }
    kids.get( pp ).push( p );
  }
  const out = [];
  const walk = p => { for ( const c of kids.get( p ) || [] ) { walk( c ); out.push( c ); } };
  walk( pid );
  return out;
}

/**
 * SIGKILL a spawned child and all its descendants. The tree is frozen first (SIGSTOP, two passes
 * so a process started during the first pass is caught), then killed; a frozen process cannot
 * start new ones, and none is reparented out of reach before it is listed. Processes that
 * already exited are ignored.
 * @param {import('node:child_process').ChildProcess} child
 * @param {( pid: number ) => number[]} [list] - descendant lister (injectable for tests)
 */
export function killTree( child, list = descendants ) {
  const send = ( p, sig ) => { try { process.kill( p, sig ); } catch { /* already gone */ } };
  const all = new Set();
  send( child.pid, 'SIGSTOP' );
  for ( let pass = 0; pass < 2; pass++ ) {
    let found = [];
    try { found = list( child.pid ); } catch { /* ps unavailable: still kill the child */ }
    for ( const p of found ) { if ( !all.has( p ) ) { all.add( p ); send( p, 'SIGSTOP' ); } }
  }
  for ( const p of all ) { send( p, 'SIGKILL' ); }
  send( child.pid, 'SIGKILL' );
}
