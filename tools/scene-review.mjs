#!/usr/bin/env node
// Review page of one 3D scene: build/scene-review/index.html (Korean, local, opens from file://) with the old look
// ("before": the frozen layout baseline) next to the new 3D look in every view (「고정」, 「돌려 보기」, voltmeter, field lines,
// a hard-lit bulb, two coils, the 2D fallback) at 1280 and 390 px, plus the numbers of the last `npm run verify`.
// Screenshots are separate PNG files beside the page (relative paths).
//
// Usage: node tools/scene-review.mjs [--id faradays-law] [--site-dir build/dev-site] [--out build/scene-review] [--baseline-dir <dir>] [--qa <qa.json>]
// --qa: a QA before/after block (겹침·끊김·눌림 상자 수정) put on top of the page. qa.json: { title, intro, counts: [ { label, before, after } ],
//       cases: [ { title, note, before: 'img/qa/x-before.png', after: 'img/qa/x-after.png' } ] }; image paths are relative to --out.
// The scene shots are taken from <site-dir>/sims/<id>.html (the published file: scene + drawer), the "before" from the baseline.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from './lib/cli.mjs';
import { REPO_ROOT, buildDir } from './lib/paths.mjs';
import { baselineDir, baselineFile } from './compare-bounds.mjs';
import { viewportFor } from './lib/page-control.mjs';
import { esc } from '../site/build-site.mjs';
import { loadTokens, toCssVariables } from '../theme/index.mjs';

/** Model setups of the views: they stop the sim clock first so the values stay (a test-page write, never shipped). */
const FREEZE = 'sim.activeProperty.value=false;';
export const VIEWS = Object.freeze( [
  { key: 'fixed', label: '고정 (처음 화면)', mode: 'fixed', setup: '' },
  { key: 'orbit', label: '돌려 보기 (자기력선과 전압계를 켠 채)', mode: 'orbit', wait: 1800, setup: `${FREEZE} m.magnet.fieldLinesVisibleProperty.value=true; m.voltmeterVisibleProperty.value=true; m.voltageProperty.value=0.5; mag(520,200)` },
  { key: 'voltmeter', label: '전압계 켬 (바늘이 모델 값을 따라감)', mode: 'fixed', setup: `${FREEZE} m.voltmeterVisibleProperty.value=true; m.voltageProperty.value=0.7; mag(560,250)` },
  { key: 'fieldlines', label: '힘의 선 켬 (이론식으로 계산한 막대자석 자기장)', mode: 'fixed', setup: `${FREEZE} m.magnet.fieldLinesVisibleProperty.value=true; mag(560,300)` },
  { key: 'bulbhard', label: '전구를 세게 켬 (불빛 반지름이 원본처럼 |전압|에 비례)', mode: 'fixed', setup: `${FREEZE} m.voltageProperty.value=2.2; mag(448,310)` },
  { key: 'twocoils', label: '코일 2개', mode: 'fixed', setup: `${FREEZE} m.topCoilVisibleProperty.value=true; m.voltageProperty.value=0.3; mag(650,210)` },
  { key: 'flat', label: '2D (WebGL이 없을 때 자동으로 오는 화면)', mode: 'flat', wait: 800, setup: '' }
] );

/** @param {string[]} argv */
export function parseArgs( argv ) {
  const o = { id: 'faradays-law', siteDir: path.join( buildDir(), 'dev-site' ), out: path.join( buildDir(), 'scene-review' ), baselineDir: baselineDir(), qa: null };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--id' ) ) { o.id = val(); }
    else if ( a.startsWith( '--site-dir' ) ) { o.siteDir = path.resolve( val() ); }
    else if ( a.startsWith( '--out' ) ) { o.out = path.resolve( val() ); }
    else if ( a.startsWith( '--baseline-dir' ) ) { o.baselineDir = path.resolve( val() ); }
    else if ( a.startsWith( '--qa' ) ) { o.qa = path.resolve( val() ); }
    else { throw new Error( `unknown option ${a}` ); }
  }
  return o;
}

async function shoot( browser, file, width, view ) {
  const context = await browser.newContext( { ...viewportFor( width, null ), deviceScaleFactor: width < 600 ? 2 : 1 } );
  const page = await context.newPage();
  try {
    await page.goto( pathToFileURL( file ).href );
    await page.waitForFunction( () => window.phet && window.phet.joist && window.phet.joist.sim && window.phet.joist.sim.display && !document.querySelector( '[id*="splash"]' ) && ( !window.__bsshsKit || window.__bsshsKit.ready ), null, { timeout: 90000 } );
    await page.waitForTimeout( 2000 ); // the scene hides the 2D art in its first frames: let them draw before the clock stops
    if ( view && view.mode !== 'fixed' ) { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), view.mode ); await page.waitForTimeout( 900 ); } // let the sim repaint with the new hide list before its clock stops
    if ( view && view.setup ) {
      await page.evaluate( `(()=>{ const sim=window.phet.joist.sim; const list=sim.simScreens||sim.screens.filter(s=>s!==sim.homeScreen); const m=list[0].model||list[0]._model; const V2=m.magnet.positionProperty.value.constructor; const mag=(x,y)=>{m.magnet.positionProperty.value=new V2(x,y)}; ${view.setup} })()` );
    }
    await page.waitForTimeout( ( view && view.wait ) || 700 );
    return await page.screenshot();
  }
  finally { await context.close(); }
}

/** The QA before/after block. @param {any} qa */
export function qaHtml( qa ) {
  if ( !qa ) { return ''; }
  const counts = ( qa.counts || [] ).map( c => `<tr><td>${esc( c.label )}</td><td class="bad">${esc( String( c.before ) )}</td><td class="ok">${esc( String( c.after ) )}</td></tr>` ).join( '' );
  const cases = ( qa.cases || [] ).map( c => `<section><h2>${esc( c.title )}</h2><p class="muted">${esc( c.note || '' )}</p><div class="w1280"><figure><figcaption>수정 전</figcaption><img src="${esc( c.before )}" alt="수정 전"></figure><figure><figcaption>수정 후</figcaption><img src="${esc( c.after )}" alt="수정 후"></figure></div></section>` ).join( '' );
  return `<section><h2>${esc( qa.title || 'QA 수정 전후' )}</h2><p>${esc( qa.intro || '' )}</p>${counts ? `<table><tr><td></td><td><b>수정 전</b></td><td><b>수정 후</b></td></tr>${counts}</table>` : ''}</section>${cases}`;
}

/** @param {{ rows: { view: any, files: Record<string, { before: string, after: string }> }[], id: string, verify: any, tokens: any, generatedAt: string, qa?: any }} d */
export function reviewHtml( d ) {
  const row = r => `<section><h2>${esc( r.view.label )}</h2><div class="pair">${[ 1280, 390 ].map( w => `<div class="w${w}"><figure><figcaption>이전 (옛 모습) · ${w}px</figcaption><img src="${r.files[ w ].before}" alt="이전 ${w}px"></figure><figure><figcaption>지금 (3D) · ${w}px</figcaption><img src="${r.files[ w ].after}" alt="지금 ${w}px"></figure></div>` ).join( '' )}</div></section>`;
  const v = d.verify;
  const checks = v && v.checks ? v.checks.filter( c => [ 'V3', 'V9', 'V12', 'V13', 'V14', 'V15', 'V16' ].includes( c.id ) ).map( c => `<tr><td>${esc( c.id )}</td><td>${esc( c.name )}</td><td class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '통과' : '실패'} ${c.passed}/${c.total}</td></tr>` ).join( '' ) : '';
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc( d.id )} 3D 시범 대조표</title>
<style>${toCssVariables( d.tokens )}
body{font:var(--bsshs-font-size-base)/1.6 var(--bsshs-font-sans);margin:0;background:var(--bsshs-color-bg);color:var(--bsshs-color-text)}header,section,.note{max-width:1480px;margin:0 auto;padding:var(--bsshs-space-4) var(--bsshs-space-6)}h1{font-size:var(--bsshs-font-size-2xl);margin:var(--bsshs-space-2) 0}h2{font-size:var(--bsshs-font-size-lg);margin:var(--bsshs-space-6) 0 var(--bsshs-space-2)}
.pair{display:flex;flex-direction:column;gap:var(--bsshs-space-4)}.w1280,.w390{display:grid;gap:var(--bsshs-space-3)}.w1280{grid-template-columns:1fr 1fr}.w390{grid-template-columns:1fr 1fr;max-width:900px}
figure{margin:0;background:var(--bsshs-color-surface);border:1px solid var(--bsshs-color-border);border-radius:var(--bsshs-radius-lg);overflow:hidden}figcaption{padding:var(--bsshs-space-2) var(--bsshs-space-3);font-weight:600;font-size:var(--bsshs-font-size-xs);color:var(--bsshs-color-text-muted);border-bottom:1px solid var(--bsshs-color-border)}img{display:block;width:100%;height:auto}
table{border-collapse:collapse;background:var(--bsshs-color-surface);border:1px solid var(--bsshs-color-border)}td{padding:var(--bsshs-space-2) var(--bsshs-space-4);border-bottom:1px solid var(--bsshs-color-border)}.ok{color:var(--bsshs-color-success);font-weight:700}.bad{color:var(--bsshs-color-danger);font-weight:700}.muted{color:var(--bsshs-color-text-muted);margin:0 0 var(--bsshs-space-2)}.note{color:var(--bsshs-color-text-muted)}.note dt{font-weight:700;margin-top:var(--bsshs-space-3)}.note dd{margin:2px 0 0 0}</style></head>
<body><header><h1>패러데이 법칙 · 실시간 3D 기준 시범</h1><p>만든 때 ${esc( d.generatedAt )}. 왼쪽은 지금 공개 중인 옛 모습, 오른쪽은 새 3D 장면입니다. 화면 가장자리의 「수업 서랍」 단추는 수업용 기능이라 두 쪽 다 있습니다.</p></header>
<section><h2>검사 결과 (마지막 <code>npm run verify</code>)</h2>${checks ? `<table>${checks}</table>` : '<p>보고서가 아직 없습니다.</p>'}</section>
${qaHtml( d.qa )}
${d.rows.map( row ).join( '' )}
<section class="note"><h2>읽는 법 (용어)</h2><dl>
<dt>고정 / 돌려 보기 / 2D</dt><dd>「고정」은 원래 화면과 같은 위치에서 조작하는 3D, 「돌려 보기」는 끌어서 시점을 돌려 보는 화면(자석은 그대로 끌 수 있음), 「2D」는 3D를 끄고 원래 그림으로 돌아가는 화면입니다.</dd>
<dt>모델 / 노드</dt><dd>모델은 시뮬레이션이 계산하는 값(자석 위치, 전압 등), 노드는 원래 2D 화면의 그림 부품입니다. 3D 장면은 모델 값을 읽기만 하고 바꾸지 않습니다.</dd>
<dt>선속(Φ)</dt><dd>코일 한 바퀴를 지나가는 자기력선의 양입니다. 힘의 선은 막대자석 이론식으로 따로 계산했고, 코일을 지나는 선속의 부호와 순서가 모델과 같은지 검사했습니다.</dd></dl></section>
</body></html>`;
}

/** @param {string[]} argv */
export async function main( argv ) {
  const o = parseArgs( argv );
  const after = path.join( o.siteDir, 'sims', `${o.id}.html` ), before = baselineFile( o.baselineDir, o.id );
  for ( const f of [ after, before ] ) { if ( !existsSync( f ) ) { console.error( `없는 파일: ${f}` ); return 2; } }
  await mkdir( path.join( o.out, 'img' ), { recursive: true } );
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true } );
  const rows = [];
  try {
    const beforeShots = {};
    for ( const w of [ 1280, 390 ] ) { beforeShots[ w ] = await shoot( browser, before, w, null ); await writeFile( path.join( o.out, 'img', `before-${w}.png` ), beforeShots[ w ] ); }
    for ( const view of VIEWS ) {
      const files = {};
      for ( const w of [ 1280, 390 ] ) {
        const png = await shoot( browser, after, w, view );
        await writeFile( path.join( o.out, 'img', `${view.key}-${w}.png` ), png );
        files[ w ] = { before: `img/before-${w}.png`, after: `img/${view.key}-${w}.png` };
      }
      rows.push( { view, files } );
      console.log( `${view.key}: 1280, 390` );
    }
  }
  finally { await browser.close(); }
  const reportFile = path.join( buildDir(), 'verify', 'report.json' );
  const verify = existsSync( reportFile ) ? JSON.parse( readFileSync( reportFile, 'utf8' ) ) : null;
  const file = path.join( o.out, 'index.html' );
  const qa = o.qa && existsSync( o.qa ) ? JSON.parse( readFileSync( o.qa, 'utf8' ) ) : null;
  await writeFile( file, reviewHtml( { rows, id: o.id, verify, tokens: loadTokens(), generatedAt: new Date().toLocaleString( 'ko-KR' ), qa } ) );
  console.log( JSON.stringify( { tool: 'scene-review', file, views: rows.length } ) );
  return 0;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
