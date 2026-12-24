#!/usr/bin/env node
// DEV-TIME helper for writing scenes/<id>/truth.json: which 2D nodes react when one model Property changes?
// It opens a built sim, writes ONE model Property (in this throwaway page only, never in the shipped bundle),
// diffs the scenery graph and prints the nodes that changed with their child-index path below the screen view.
//
// Usage: node tools/discover-nodes.mjs <built.html> --screen 0 --set "magnet.positionProperty=x:-60,y:40"
//          [--set "other.property=3" ...] [--list "<path prefix>"]
// A value is a number, true/false, or x:..,y:.. for a vector (built with the existing value's constructor).
// Output: JSON { screen, tree (top level, with --list), changes: [{ set, nodes: [{ path, kind, children, opacity, visible, translation }] }] }.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { isMain } from './lib/cli.mjs';
import { openSim } from './lib/page-control.mjs';

/** @param {string[]} argv */
export function parseDiscoverArgs( argv ) {
  const o = { html: null, screen: 0, sets: [], list: false };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    if ( a === '--screen' ) { o.screen = Number( argv[ ++i ] ); }
    else if ( a === '--set' ) { o.sets.push( argv[ ++i ] ); }
    else if ( a === '--list' ) { o.list = true; }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.html ) { o.html = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.html ) { throw new Error( 'usage: discover-nodes.mjs <built.html> [--screen N] [--set "path=value" ...] [--list]' ); }
  return o;
}

/** Runs inside the page. @param {{ screen: number, sets: string[], list: boolean }} arg */
function discoverInPage( arg ) {
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const screen = list[ arg.screen ];
  const model = screen.model || screen._model;
  const view = screen.view || screen._view;
  const kind = n => ( n._image ? 'image' : n._shape || n._rectWidth !== undefined ? 'shape' : 'stringProperty' in n || '_string' in n ? 'text' : 'node' );
  const walk = ( n, p, fn ) => { fn( n, p ); n.children.forEach( ( c, i ) => walk( c, [ ...p, i ], fn ) ); };
  const sig = n => { const b = n.localBounds; return [ n.visible ? 1 : 0, n.opacity, n.translation.x.toFixed(2), n.translation.y.toFixed(2), n.getLocalToGlobalMatrix().m00().toFixed(3), b.isFinite() ? [ b.minX, b.minY, b.maxX, b.maxY ].map( v => v.toFixed( 1 ) ).join( ',' ) : 'inf' ].join( '|' ); };
  const snap = () => { const m = new Map(); walk( view, [], ( n, p ) => m.set( p.join( '/' ), { n, sig: sig( n ) } ) ); return m; };
  const getProp = path => { let v = model; for ( const s of path.split( '.' ) ) { v = v[ s ]; } return v; };
  const parse = ( text, old ) => {
    if ( /^x:/.test( text ) ) { const m = /x:([-\d.]+),y:([-\d.]+)/.exec( text ); return new old.constructor( Number( m[ 1 ] ), Number( m[ 2 ] ) ); }
    if ( text === 'true' || text === 'false' ) { return text === 'true'; }
    return Number( text );
  };
  const out = { screen: arg.screen, changes: [] };
  if ( arg.list ) { out.tree = view.children.map( ( c, i ) => ( { path: [ i ], kind: kind( c ), children: c.children.length, opacity: c.opacity, visible: c.visible } ) ); }
  for ( const s of arg.sets ) {
    const [ propPath, valueText ] = s.split( /=(.*)/s );
    const prop = getProp( propPath );
    const old = prop.value;
    const before = snap();
    prop.value = parse( valueText, old );
    const after = snap();
    prop.value = old;
    const nodes = [];
    after.forEach( ( a, key ) => {
      const b = before.get( key );
      if ( !b || b.sig !== a.sig ) {
        const n = a.n;
        nodes.push( { path: key === '' ? [] : key.split( '/' ).map( Number ), kind: kind( n ), children: n.children.length, opacity: n.opacity, visible: n.visible, translation: [ n.translation.x, n.translation.y ], before: b ? b.sig : null, after: a.sig } );
      }
    } );
    out.changes.push( { set: s, nodes } );
  }
  return out;
}

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parseDiscoverArgs( argv ); } catch ( e ) { console.error( e.message ); return 2; }
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true } );
  try {
    const { page } = await openSim( browser, path.resolve( o.html ), { deterministic: false } );
    const r = await page.evaluate( discoverInPage, { screen: o.screen, sets: o.sets, list: o.list } );
    console.log( JSON.stringify( r, null, 1 ) );
    return 0;
  }
  catch ( e ) { console.error( e.message ); return 1; }
  finally { await browser.close(); }
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
