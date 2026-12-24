// V9 capture determinism: compare-layout launches Chrome with GPU rasterization off for both pages (tools/compare-layout.mjs
// CAPTURE_ARGS; why: docs/engineering-notes.md 「V9 화면 비교는 CPU 래스터로」).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAPTURE_ARGS } from '../../tools/compare-layout.mjs';

test( 'CAPTURE_ARGS turns GPU rasterization off', () => {
  assert.ok( CAPTURE_ARGS.includes( '--disable-gpu-rasterization' ) );
} );

test( 'CAPTURE_ARGS turns partial raster off (CPU raster leaves 1 px rows at tile seams otherwise)', () => {
  assert.ok( CAPTURE_ARGS.includes( '--disable-partial-raster' ) );
} );

test( 'compareLayout launches its browser with CAPTURE_ARGS (the one launch in the file)', () => {
  const src = readFileSync( new URL( '../../tools/compare-layout.mjs', import.meta.url ), 'utf8' );
  const launches = src.match( /chromium\.launch\(\s*\{[^}]*\}\s*\)/g ) || [];
  assert.equal( launches.length, 1, launches.join( '\n' ) );
  assert.match( launches[ 0 ], /args:\s*CAPTURE_ARGS/ );
} );
