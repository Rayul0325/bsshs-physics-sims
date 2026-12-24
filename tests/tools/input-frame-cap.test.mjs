// V15 input ops run in a browser with the frame limit on (tools/check-scene-ops.mjs inputGlArgs; why: docs/engineering-notes.md
// 「V15 입력 조작은 프레임 제한을 켠 크롬으로」): without it headless Chrome pairs frames ~1 ms apart and PhET's dt limiter
// (wave-on-a-string) drops drag input on the 2D page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inputGlArgs, UNCAPPED_FRAME_ARGS } from '../../tools/check-scene-ops.mjs';
import { SOFTWARE_GL_ARGS, GPU_GL_ARGS } from '../../tools/lib/scene-page.mjs';

test( 'UNCAPPED_FRAME_ARGS names the two flags that lift the frame limit', () => {
  assert.deepEqual( [ ...UNCAPPED_FRAME_ARGS ].sort(), [ '--disable-frame-rate-limit', '--disable-gpu-vsync' ] );
} );

test( 'inputGlArgs drops the frame-limit flags and keeps the GL choice (software and GPU)', () => {
  for ( const args of [ SOFTWARE_GL_ARGS, GPU_GL_ARGS ] ) {
    const got = inputGlArgs( args );
    for ( const a of UNCAPPED_FRAME_ARGS ) { assert.ok( !got.includes( a ), `${a} still in ${got}` ); }
    assert.deepEqual( got, args.filter( a => !UNCAPPED_FRAME_ARGS.includes( a ) ) );
    assert.ok( got.some( a => a.startsWith( '--use-angle=' ) ), `GL choice lost: ${got}` );
  }
} );

test( 'drag, keyboard and touch open both pages through inputPages, whose browser launches with inputGlArgs', () => {
  const src = readFileSync( new URL( '../../tools/check-scene-ops.mjs', import.meta.url ), 'utf8' );
  const body = name => {
    const start = src.indexOf( `    async ${name}( op ) {` );
    assert.ok( start >= 0, `handler ${name} not found` );
    return src.slice( start, src.indexOf( '\n    },', start ) );
  };
  for ( const name of [ 'drag', 'keyboard', 'touch' ] ) {
    const b = body( name );
    assert.match( b, /await inputPages\(/, `${name} does not use inputPages` );
    assert.doesNotMatch( b, /open[23]\(/, `${name} still opens a page in the uncapped browser` );
  }
  assert.match( src, /async click\( op \) \{ return handlers\.drag\(/, 'click no longer goes through drag' );
  const launches = src.match( /inputBrowser = inputBrowser \|\| await chromium\.launch\(\s*\{[^}]*\}\s*\)/g ) || [];
  assert.equal( launches.length, 1, 'the input browser launch' );
  assert.match( launches[ 0 ], /args:\s*\[\s*\.\.\.inputGlArgs\(\)\s*\]/ );
} );
