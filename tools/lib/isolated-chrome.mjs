// Optional preload: every `chromium.launch( { channel: 'chrome' } )` in this process runs the Chrome executable named by
// BSSHS_CHROME instead of /Applications/Google Chrome.app. Point it at a copy of the same Chrome build whose bundle id was
// changed (docs/engineering-notes.md, "검사용 크롬 분리"): on macOS headless checks of the user's own Chrome app register
// under its bundle id, and while dozens of them run, opening the user's Chrome activates a headless instance (no window).
// Same binary and flags, so the checks judge the same way; only the app identity differs.
//
// Usage (env is inherited by every child, including node --test workers and verify's per-scene checks):
//   BSSHS_CHROME="<copy>.app/Contents/MacOS/Google Chrome" NODE_OPTIONS="--import file:///…/tools/lib/isolated-chrome.mjs" npm run verify
// Without BSSHS_CHROME this file changes nothing.
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const exe = process.env.BSSHS_CHROME;
if ( exe ) {
  if ( !existsSync( exe ) ) { throw new Error( `BSSHS_CHROME does not exist: ${exe}` ); }
  const proto = Object.getPrototypeOf( chromium );
  const launch = proto.launch;
  proto.launch = function( options = {} ) {
    if ( options.channel !== 'chrome' ) { return launch.call( this, options ); }
    const { channel, ...rest } = options;
    return launch.call( this, { ...rest, executablePath: exe } );
  };
}
