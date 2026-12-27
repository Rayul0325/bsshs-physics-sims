// data/unpublished.json: sims that stay in the repository but never reach the site (no card, no file, no thumbnail).
// Read by site/build-site.mjs (leaves them out) and tools/verify.mjs (does not expect them, and fails when one is published).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './paths.mjs';

export const UNPUBLISHED_FILE = path.join( REPO_ROOT, 'data', 'unpublished.json' );

/**
 * @param {string[]} knownIds - every sim id of the repository
 * @param {string} [file]
 * @returns {string[]} ids; throws on an unknown id, a repeated id or a row without a reason
 */
export function unpublishedIds( knownIds, file = UNPUBLISHED_FILE ) {
  const rows = JSON.parse( readFileSync( file, 'utf8' ) ).sims;
  if ( !Array.isArray( rows ) ) { throw new Error( `${file}: needs a "sims" array` ); }
  const ids = rows.map( r => r.id );
  const bad = rows.filter( ( r, i ) => !knownIds.includes( r.id ) || !String( r.reason || '' ).trim() || ids.indexOf( r.id ) !== i );
  if ( bad.length ) { throw new Error( `${file}: unknown or repeated id, or no reason: ${bad.map( r => r.id ).join( ', ' )}` ); }
  return ids;
}
