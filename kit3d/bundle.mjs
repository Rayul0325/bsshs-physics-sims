// Builds the browser bundle of one scene: kit runtime + three.js (tree-shaken by named imports) + scenes/<id>/scene.mjs
// into ONE minified script text. Deterministic (same sources, same text). Math.random inside three.js is replaced
// by a private seeded generator (`__bsshsKitRandom`), so three.js (UUIDs of objects and materials) never consumes
// the page's random stream that V9 freezes and compares.
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KIT_DIR = path.dirname( fileURLToPath( import.meta.url ) );
const cache = new Map();

/** MIT asks for the whole notice in every copy, so the installed three's LICENSE goes in front of the bundle. */
const THREE_LICENSE = readFileSync( path.resolve( path.dirname( createRequire( import.meta.url ).resolve( 'three' ) ), '..', 'LICENSE' ), 'utf8' ).trim();
export const THREE_LICENSE_COMMENT = `/* three.js (https://github.com/mrdoob/three.js) is bundled below.\n\n${THREE_LICENSE.replace( /\*\//g, '* /' )}\n*/`;

/**
 * @param {string} sceneFile - absolute path of scene.mjs
 * @returns {string} script text (no </script> inside)
 */
export function bundleScene( sceneFile ) {
  const key = path.resolve( sceneFile );
  if ( cache.has( key ) ) { return cache.get( key ); }
  const entry = `import scene from ${JSON.stringify( key )}; import { start } from ${JSON.stringify( path.join( KIT_DIR, 'runtime', 'boot.mjs' ) )}; start( scene );`;
  const r = buildSync( {
    stdin: { contents: entry, resolveDir: KIT_DIR, sourcefile: 'bsshs-kit-entry.mjs' },
    bundle: true, minify: true, write: false, format: 'iife', target: 'chrome110', legalComments: 'none', charset: 'ascii',
    define: { 'Math.random': '__bsshsKitRandom' },
    banner: { js: THREE_LICENSE_COMMENT + '\nvar __bsshsKitRandom=(function(){var a=0x9e3779b9|0;return function(){a=(a+0x6d2b79f5)|0;var t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}})();' },
    logLevel: 'silent'
  } );
  const text = r.outputFiles[ 0 ].text.replace( /<\/(script)/gi, '<\\/$1' ).replace( /<!--/g, '<\\!--' );
  cache.set( key, text );
  return text;
}
