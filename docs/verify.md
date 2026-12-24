# 전체 빌드와 검증 (사양 5)

배포하기 전에 두 명령만 차례로 실행합니다. **`npm run verify`가 끝 코드 0으로 끝나야 「완료」입니다.**

```sh
npm run build-everything     # 시뮬레이션 68개 빌드 + 빌드 기록 정리 + 목록 사이트(dist/, 썸네일 포함)
npm run verify               # V1~V12 전부, 보고서 build/verify/report.json
npm run verify -- --only V2,V9   # 일부만 다시
```

## `npm run build-everything` (`tools/build-everything.mjs`)

1. `build-all --brand bsshs --theme --jobs 10 --include-new`: PhET 63개 학교판과 직접 만든 시뮬레이션 5개를 `build/bsshs-theme/<id>/<id>_ko.html`로 빌드합니다. 이미 같은 조건으로 빌드된 것은 건너뜁니다(`--force`로 전부 다시).
2. 빌드 기록 `data/build-matrix*.json`을 커밋하기 좋은 모양으로 정리합니다: 오류 문구 안의 이 컴퓨터 경로(캐시 폴더 → `$BSSHS_CACHE`, 저장소 폴더 → `.`)를 바꾸고, 줄 순서를 `data/sims.json` 순서(새 시뮬레이션은 id 순서)로 고정합니다. SHA·해시·빌드 시각 같은 값은 그대로 둡니다. 다시 실행해도 바뀌지 않은 시뮬레이션의 줄은 그대로입니다.
3. `site/build-site.mjs --thumbs`로 `dist/`(git에 넣지 않음)에 목록 사이트를 만듭니다. 시험 범위 14개에는 이때 수업 서랍이 들어갑니다.

끝 코드: 빌드나 사이트 중 하나라도 실패하면 1.

**배포 규칙: `build-everything`이 만든 `dist/`는 아직 V3(물리 검사)를 거치지 않았습니다.** 물리 검사에 실패한 기능을 빼는 일(아래 「제외 규칙」)은 `npm run verify` 안에서만 일어납니다. 그래서 **끝 코드 0으로 끝난 `npm run verify`가 만들거나 확인한 `dist/`만 배포합니다.** `build-everything`을 마친 직후 바로 배포하면 불변 규칙 6(자동 물리 검사에 실패한 기능은 공개 빌드에 들어가지 않는다)을 건너뜁니다. 이 안내는 `build-everything`의 마지막 줄에도 출력됩니다. (사이트 빌드가 `exclusions.json`을 직접 읽게 하지 않은 이유: 오래된 `exclusions.json`이 고친 뒤에도 시뮬레이션을 계속 빼는 것을 막기 위해서입니다.)

## `npm run verify` (`tools/verify.mjs`)

```
node tools/verify.mjs [--only V2,V9] [--jobs N] [--sims-dir build/bsshs-theme] [--site-dir dist]
                      [--report build/verify/report.json] [--names-file <파일>] [--cases <id>=<cases.json>]
                      [--style-done data/style-done.json] [--scene-done data/scene-done.json] [--baseline-dir <고정본 폴더>]
```

- `--only`: `V1,V2,V3,V4,V5,V6,V9,V10a,V10b,V10c,V11,V12,V13,V14,V15,V16,TEST` 중에서 고릅니다. `V10`은 a·b·c 셋, `TEST`는 `npm test` 전체입니다.
- `--jobs`: 동시에 여는 브라우저(Chrome) 작업 수. 기본은 `CPU 수 − 4`와 12 중 작은 값.
- `--names-file`: 실명 목록(기본 `~/.config/bsshs-physics-sims/private-names.txt`, 환경변수 `BSSHS_PRIVATE_NAMES`). 이 파일은 저장소에 넣지 않습니다.
- `--cases <id>=<파일>`: 그 시뮬레이션의 V3 사례 파일을 바꿔 씁니다(새 사례를 미리 돌려 보거나, 제외 규칙을 시험할 때). 쓰면 보고서의 V3 메모에 남습니다.
- `--scene-done`: V13~V16이 읽고 V1·V2·V3·V9·V11·V12가 「이 시뮬레이션은 장면 파일로 본다」를 정하는 완료 목록(기본 `data/scene-done.json`, 한 줄 한 줄이 시뮬레이션 하나). `--style-done`: V11이 읽는 완료 목록(기본 `data/style-done.json`). `--baseline-dir`: V12의 고정본 폴더(기본 `$BSSHS_CACHE/layout-baseline`).

### 각 항목

| 항목 | 무엇을 확인하나 | 어떻게 |
|---|---|---|
| **V1 빌드** | 68개(PhET 63 + 새 5)가 모두 한국어 단일 파일 HTML로 빌드되고 사이트에 올라갔는지. 개수가 68이 아니면 실패 | 빌드 기록이 성공이고, **지금의** 디자인 토큰·패치 규칙·용어 교정·그 시뮬레이션의 색 파일과 그림으로 만든 것(시뮬레이션마다 계산한 `themeHash` 일치, 새 시뮬레이션은 `sims/` 소스 해시도 일치), 파일 크기가 기록과 같음(빌드 뒤 손대지 않음), 첫 `<html lang="ko">`, 다른 파일을 부르는 `<script src>`/`<link href>` 없음, 서랍이 들어 있지 않음(V9 비교 기준이므로), `dist/sims/<id>.html` 있음, **빌드 파일과 사이트 파일이 각각 25MB 이하**(3D 장면은 파일을 1MB쯤 키운다). 빌드가 만든 `themeHash`는 그 시뮬레이션이 `data/scene-done.json`에 있는지(새 모습)까지 포함해 계산한 값과 같아야 한다 |
| **V2 check-sim** | 68개 × (데스크톱 1280, 휴대폰 390) = 136번 | `tools/check-sim.mjs`를 **사이트 파일**(`dist/sims/<id>.html`, 시험 범위는 서랍 포함)에 실행: 잡히지 않은 오류 없음, 「부산과학고」 워드마크, PhET 로고 없음, About 출처 6개, 다른 곳 요청 0건, 출처 밖 "PhET" 없음, 글꼴. 사이트 파일을 열기 때문에 V6의 「링크가 열린다」도 여기서 확인됩니다 |
| **V3 물리 검사** | 시험 범위 14개의 자동 물리 사례, 그리고 **근사 차이를 정한 항목에 「참고」 note가 있는지** | (1) 빌드에 서랍을 새로 넣은 사본(`build/verify/injected/<id>.html`, 사이트와 같은 도구·같은 데이터)에 `tools/run-cases.mjs`. 허용 오차는 사례에 적힌 값, 없으면 **상대 1%**(기본값 그대로). (2) 정적 검사 `toleranceNoteProblems`: 사례 파일에서 `relTol`이 기본값(0.01)보다 큰 측정 항목마다, 그 키를 `variables`에 가진 `data/lessons/<id>.json`의 공식에 「참고」로 시작하는 `note`가 있어야 합니다(연결 규칙은 drawer.md). 없으면 그 시뮬레이션의 V3 실패 |
| **V4 서랍 기록** | 기록이 새로 고침 뒤에도 남는지, 「모두 초기화」가 기록을 안 지우는지, 「새 실험 시작」, 화면 바꿈, CSV BOM, 그래프, 정의 버전 올림 | `npm test` 중 이름이 `V4`로 시작하는 테스트, `real build:` 테스트, `tests/drawer/core.test.mjs` |
| **V5 확인 상태·해시** | 세 상태 표시, 해시가 다르면 「확인 중」, 해시 범위 | `npm test` 중 `V5…` 테스트, `tests/drawer/hash·status.test.mjs`, `tests/status/` |
| **V6 목록 사이트** | 68개 링크, 시험 범위 14개 강조·배지, 바닥글 출처와 「학생 제작·공식 아님」, 실명 0건, 390px 가로 넘침 없음 등 | `tests/site/*.test.mjs`를 `BSSHS_SITE_DIR=dist`로 실행 + `index.html`에 카드 68개·시험 칸 14개인지 직접 셈(+1) |
| **V9 닫힌 서랍** | 14개 × (1280, 390): 서랍을 닫아 둔 화면이 서랍 없는 빌드와 픽셀까지 같은지(열기 버튼만 제외) | `tools/compare-layout.mjs <서랍 사본> <빌드> --all-screens --pause-clock --seed-random --exclude-button` |
| **V10a 디자인 값** | 색·글꼴 이름이 `theme/tokens.json` 밖에 없음 | `tests/theme/no-literals.test.mjs`, `tests/drawer/literals.test.mjs`, `tests/theme/tokens.test.mjs` |
| **V10b 패치 허용 목록** | 패치가 허용된 파일만 건드림(invariant 9: 비시험 54개는 테마·브랜드·한국어 문자열·외부 통신 끄기만) | 아래 「V10b」 |
| **V10c 실명 검색** | 실명 목록의 한 줄 한 줄이 빌드 68개, 사이트 전체, 저장소 추적 파일 어디에도 없음 | 아래 「V10c」 |
| **V11 화면 팔레트** | `data/style-done.json`에 든 시뮬레이션의 안쪽이 토큰 팔레트만 쓰는지: 장면 그래프의 칠·선 색, 그라데이션, 원본 그림, 화면 픽셀 비율, 글자 대비 4.5:1 | 목록의 시뮬레이션마다 `tools/check-style.mjs`(아래 「V11」). 목록이 **잘 만든 빈 배열**이면 0/0으로 통과, 파일이 없거나 형식이 틀리면 실패 |
| **V12 배치 불변** | 68개 모두 모든 화면에서 요소의 위치·크기가 디자인을 바꾸기 전의 고정본과 같은지(0.5px 안) | 시뮬레이션마다 `tools/compare-bounds.mjs`(아래 「V12」). 고정본이 없으면 실패 |
| **V13 3D 물리 일치** | 목록의 시뮬레이션마다(행의 `node`가 목록이면 노드들의 합집합 상자·가장 큰 투명도·하나라도 보임과 비교): 모델을 `truth.json`의 상태로 바꿔 가며 장면이 보고하는 물체(화면 좌표, 보임, 값)가 대신하는 PhET 2D 노드 자신의 전역 경계·투명도·크기와 같은지. 등록 없이 모델과 함께 움직이는 물체, 행 없는 등록, 행을 고장 낸 경우는 실패. **실행 중에 생기는 물체(풀, `pool` 행)**는 풀의 물체 하나하나를 그 물체가 대신하는 모델 원소의 2D 노드와 비교하고(수가 다르거나 짝이 없으면 실패, 어느 상태에서도 물체가 없었으면 실패), **`prop: "points"`** 행은 위치의 집합을 순서 없이(수 + 양쪽 가장 가까운 거리) 비교한다. 상태의 `add`는 원소를 만들고, 그런 상태는 화면 모델의 `reset()`부터 시작한다 | `tools/check-scene-truth.mjs <사이트 파일>`: 장면 값은 `kit.report()`, 2D 값은 키트를 2D로 돌려 놓고 이 도구가 따로 자식 번호로 찾은 노드에서 읽는다(장면 대응식으로 기대값을 만들지 않는다). 풀 원소의 2D 노드도 이 도구가 따로 찾는다(모델 목록의 원소를 들고 있는 `parent`의 자식, 키트의 짝짓기를 쓰지 않는다). 빈 목록이면 0/0 통과 |
| **V14 이론 식** | `derive.mjs`가 내보내는 값마다 독립 시험 + 모델과의 경향, 또는 화면에 보이는 「개념도」 표시 | `tools/check-scene-derive.mjs <사이트 파일>`: 시험 파일(`derived[].test`)을 실제로 돌리고, `trend`는 모델 값과 장면 값의 순위 상관으로(장면 값은 등록 id의 값 또는 `<pool>[<목록 번호>]` 풀 물체의 값), `concept`은 화면의 「개념도 · …」 글자로 본다(`derived[].screen`이 있으면 그 화면에서만 뜨고 그 화면에서 검사) |
| **V15 조작** | `truth.json`의 조작 13가지(드래그, 터치, 핀치, Tab 순서, 포커스 표시, 시작 화면 오가기, 모든 화면, 모두 초기화, 멈춤, 확대, 창 크기, 보기 전환, 가림 없음)가 2D 페이지와 같은지(보기 전환·핀치·가림 없음·눌림 상자의 보기는 화면별 `orbit` 값을 따른다: 돌려 보기를 허용하지 않는 화면에는 버튼이 보이지 않아야 하고 키트도 거절해야 한다). **끌 수 있는 장면 물체가 있으면 「눌림 상자(hitbox)」도 본다**: 물체가 눈에 보이는 자리와 눌러서 잡히는 자리가 같은지 | `tools/check-scene-ops.mjs <사이트 파일> --plain <2D 빌드>` (`--only hitbox,drag`로 일부만). 해당 없는 조작은 `na: "이유"`로 적어야 한다. 눌림 상자는 캔버스 위 격자(`step` px)의 칸마다 「보이는 물체」(키트의 id 버퍼: 칸마다 가장 앞에 보이는 단단한 메시의 주인)와 「눌렀을 때 잡히는 물체」(「고정」은 PhET의 숨은 2D 노드 `hitTest`, 「돌려 보기」는 키트의 광선 `decide`)를 비교하고, 조작 부품 그림 밑에 가린 칸은 제외하되(키트가 숨긴 PhET 노드는 그리지 않은 것이라 가리지 않는다. 그 위치 아래에 그려진 부품은 계속 찾는다), 한 물체가 노드 여럿이면(`node` 목록) 잡히는 칸은 노드들의 합집합이며, 반대편 모양에서 `tolPx` 안쪽의 칸은 오차로 보지 않는다. 틀린 칸 수 / (보이는 칸 + 잡히는 칸) 이 `maxShare` 이하여야 하고, 터치는 보이는 모양을 모두 덮어야 한다(터치 여유는 허용). 값은 `truth.json`의 `{ op: "hitbox", tolPx, maxShare, step, views, poses }`(기본 4 px, 4%, 8 px). 자세의 `add`로 만든 풀 물체도 하나하나 잰다(잡히는 곳은 이 도구가 원소로 찾은 2D 노드). 2016년 계열 scenery는 `Node.hitTest`가 없어 노드의 picker로 판정한다 |
| **V16 성능·대체** | 소프트웨어 GL 프레임 시간, 느릴 때 품질 하락(키트 품질 수준을 시작 수준으로 되돌린 뒤 일부러 느리게 한다: 앞 측정 중 부하로 이미 내려갔어도 실패하지 않는다), WebGL을 끈 페이지, 컨텍스트 손실 | `tools/check-scene-perf.mjs <사이트 파일>` (`--use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-vsync --disable-frame-rate-limit`, V13~V15와 달리 늘 소프트웨어 GL) |
| **TEST** | `npm test` 전체 | 위 V4·V5·V6·V10a와 같은 한 번의 실행(사이트 폴더 지정) |

#### V10b 패치 허용 목록

`tools/lib/verify-core.mjs`의 `PATCH_ALLOWLIST`가 종류마다 건드려도 되는 「저장소 + 파일 모양」을 적은 목록입니다. 패치 규칙 목록과 **따로** 적었기 때문에, 규칙이 시뮬레이션 저장소·모델 코드·다른 부품 파일로 벗어나면 걸립니다.

- `telemetry`: `phetcommon` 통계 스크립트, `joist` 업데이트 확인, `chipper` `initialize-globals`
- `brand`: `brand/adapted-from-phet/`의 `Brand`와 그림 파일, `joist`의 메뉴 버튼 이름 문자열(`joist-strings_en.json`, `JoistA11yStrings.js`, `PhetButton.js`), babel의 `joist/joist-strings_ko.json`
- `theme`: `scenery-phet` `PhetFont`, `joist` `LookAndFeel`·`HomeScreen`, `sun`의 `ColorConstants`·`Panel`·`Checkbox`·슬라이더 손잡이
- `terms`: babel의 `<저장소>/<저장소>-strings_ko.json`만
- `sim-color`: `babel`·`chipper`·`perennial-alias`·`brand`가 아닌 저장소의 `js/` 아래 `.js`·`.ts`
- `art`: 같은 저장소 조건에서 `images/`·`mipmaps/` 아래 `*.png`, `*_png.js`, `*_png.ts`, `license.json`
- 모든 종류에 공통: 경로에 `model/`이 든 파일은 거절(`PATCH_DENY`)

검사하는 것은 세 가지입니다. (1) `ALL_RULES`의 모든 규칙과 시뮬레이션 68개 각각의 용어 교정 규칙(`termFixRules`, 고정된 번역 원본에서 계산)·색 규칙·그림 규칙(`simRulesFor`)이 **적어 둔 후보 파일 전부**, (2) 빌드 기록(`patches`)에 적힌 **실제로 고친 파일**(시뮬레이션마다), (3) 빌드 설정 덧대기(`overlays`)가 문서에 적힌 두 가지(`supportedBrands` 한 줄, `chipper-skip-tsc`)뿐인지와, 빌드 뒤 체크아웃이 깨끗한지(`trackedChangesAfterBuild` 빈 배열). 시험 범위 시뮬레이션의 서랍은 빌드 뒤 HTML에 넣으므로 패치가 아니며, 여기서는 다른 시뮬레이션과 같은 규칙으로 검사됩니다.

#### V10c 실명 검색

- 목록 파일의 줄마다 앞뒤 공백을 빼고, 2글자 미만과 `#`으로 시작하는 줄은 뺍니다(`tests/site`의 검사와 같은 규칙).
- 한 이름을 여러 모양으로 찾습니다: UTF-8(NFC, NFD), 자바스크립트 `\uXXXX`(대·소문자), HTML 숫자 문자 참조(`&#…;`, `&#x…;`). 빌드된 HTML은 한글을 이 모양들로 담기 때문입니다.
- 대상: 빌드 68개, `dist/` 아래 모든 파일(썸네일 포함), `git ls-files`의 모든 파일. 내용이 같은 파일(예: 사이트에 그대로 복사된 빌드)은 한 번만 읽고, 걸리면 먼저 읽은 파일 이름으로 보고합니다.
- 보고서와 화면에는 **파일 이름과 건수만** 나옵니다. 이름도, 몇 번째 줄인지도 쓰지 않습니다. `목록 지문`(이름 목록의 해시 앞 12자리)으로 같은 목록으로 돌렸는지만 비교할 수 있습니다.

#### V11 화면 팔레트

- 대상: `data/style-done.json`(시뮬레이션 id 배열). 처음엔 `[]`이고, 안쪽 디자인을 끝낸 시뮬레이션을 하나씩 더합니다. 마지막 단계에서는 68개 전부여야 합니다.
- **빈 목록을 어떻게 세나**: `npm run verify`가 「확인한 것이 0개면 실패」인 규칙(위 「보고서 읽기」)을 그대로 두면서, 목록 파일이 **잘 만든 빈 배열**일 때만 `0/0 통과`로 셉니다(확인할 시뮬레이션이 아직 없다는 뜻). 파일이 없거나, 읽을 수 없거나, 배열이 아니거나, 같은 id가 두 번이거나 68개에 없는 id가 있으면 실패입니다.
- 시뮬레이션마다 `tools/check-style.mjs <빌드> --id <id> --quiet`를 돌립니다(동시에 최대 8개). 끝 코드 0 = 열린 지적 0건 + 문제 0건. 기준값은 모두 토큰입니다: `sim.check.outsideShareMax`(팔레트 밖 픽셀 비율), `sim.check.minContrast`(4.5), `sim.check.paletteTolerance`, `sim.check.maxExceptions`(20).
- 예외(`theme/sim-styles/<id>.json`의 `exceptions`)는 이유와 `approvedBy`가 있는 것만 지적을 면제합니다. 승인자가 없으면 면제되지 않고 문제로도 셉니다. 21건째부터는 실패입니다.
- 보고서의 V11 `details`에 시뮬레이션마다 보기 수, 열린 지적 수, 예외로 넘긴 수가 들어갑니다.

#### V12 배치 불변

- 디자인을 바꾸기 전에 `node tools/compare-bounds.mjs --freeze`로 68개를 고정본으로 떠 둡니다(한 번만, 덮어쓰려면 `--force`). 위치는 `$BSSHS_CACHE/layout-baseline/`이고 저장소에는 넣지 않습니다.
- 시뮬레이션마다 `tools/compare-bounds.mjs <id> --sims-dir <빌드 폴더> --baseline-dir <고정본 폴더>`를 돌립니다(동시에 최대 8개). 두 파일을 같은 반복 가능한 시간 흐름으로 열어 모든 화면의 노드 상자를 비교합니다. 하나라도 다르거나, 화면 수가 다르거나, 비교한 노드가 0개면 그 시뮬레이션이 실패입니다.
- 새 시뮬레이션 5개도 같은 방식으로 고정본과 비교합니다.

### 검사가 보는 파일 표 (3D 장면이 있는 시뮬레이션)

시뮬레이션이 `data/scene-done.json`에 있을 때 항목마다 어느 파일을 여는지 고정한다. 「사이트 파일」 = `dist/sims/<id>.html`(장면 + 서랍), 「장면만」 = 같은 빌드에 장면만 넣고 서랍은 넣지 않은 파일(`build/verify/scene-only/<id>.html`), 「2D 빌드」 = `build/bsshs-theme/<id>/<id>_ko.html`(장면 없음). 목록에 없는 시뮬레이션은 지금과 같다.

| 항목 | 여는 파일 | 비교 대상 / 비고 |
|---|---|---|
| V1 | 빌드 파일과 사이트 파일의 크기, 사이트 파일 목록 | 각각 25MB 이하 |
| V2 (check-sim) | **사이트 파일** | WebGL이 실제로 도는지 + About의 three.js 줄 |
| V3 | 장면 + 서랍(`build/verify/injected/<id>.html`) | 서랍 사례 |
| V9 | 장면 + 서랍 ↔ **장면만** | 시계·난수 고정, 열기 버튼만 제외 |
| V11 | **사이트 파일** | 버튼과 패널만 |
| V12 | **사이트 파일** ↔ 고정본(옛 학교판) | 투명도 0과 키트가 숨긴 노드도 그대로 비교 |
| V13 | **사이트 파일** | 장면 ↔ 같은 파일의 2D 노드 |
| V14 | **사이트 파일** + `scenes/<id>/derive.mjs`와 시험 파일 | |
| V15 | **사이트 파일** ↔ **2D 빌드** | 같은 입력 |
| V16 | **사이트 파일** | |

### 제외 규칙 (사양 3.5·3.6, 불변 규칙 6)

V3에 실패한 기능은 공개 빌드에서 빠집니다. 종류가 둘입니다(`exclusions.json`의 `kind`):

- `sim`: **새 시뮬레이션**(`sims/<id>`)이 실패하면 그 시뮬레이션을 통째로 뺍니다. verify가 `site/build-site.mjs --exclude <id> --thumbs`로 `dist/`를 다시 만들고, 그러면 V1의 개수가 68보다 작아져 **V1도 실패**합니다(조용히 통과하지 않음).
- `drawer`: **시험 범위 PhET 시뮬레이션**이 실패하면 수업 서랍만 뺍니다. verify가 `site/build-site.mjs --no-drawer <id> --thumbs`로 `dist/`를 다시 만들어, 그 시뮬레이션은 서랍 없는 일반 학교판(테마 빌드 그대로, 장면 완료 목록에 있으면 테마 빌드 + 3D 장면 = 「장면만」 파일)으로 공개됩니다. 시뮬레이션은 계속 공개되므로 V1 개수는 줄지 않지만, **V3는 그대로 실패로 보고**됩니다.

두 경우 모두 `build/verify/exclusions.json`에 이유를 적습니다. 이미 서랍이 빠진 사이트는 다시 만들지 않습니다.
`--only`에 V3가 없으면 마지막 V3 실행의 `exclusions.json`을 V1이 그대로 씁니다. 고친 뒤에는 `npm run build-everything`으로 사이트를 다시 만들고 V3를 포함해 다시 검증하세요.

### 실행 순서와 시간

1. 서랍 사본 만들기 → V3·V9 브라우저 작업(같은 작업 풀, V3 먼저)과 V10b(정적)를 함께
2. 제외 규칙 적용(필요할 때만 사이트 다시 만듦)
3. V1, V10c, V2(136번, 같은 풀)
3b. V11(완료 목록), V12(68개), 각각 최대 8개씩 동시에
3c. V13·V14·V15·V16(완료 목록의 장면), 각각 최대 3개씩 동시에, 모두 소프트웨어 GL(`BSSHS_GL=software`). V13·V14·V16은 장면마다 한 번(한도 15분). **V15는 장면마다 여러 부분으로 나눠 돌린다**: `ops`(no-cover·hitbox를 뺀 모든 조작, `--only`), `hitbox`(`--only hitbox`), `no-cover`(`--only no-cover`, 재는 화면이 둘 이상이면 화면마다 `--screen n`). 세 `--only` 목록을 합치면 `REQUIRED_OPS`+`OTHER_OPS`와 정확히 같다(빠지는 조작 없음, 시험 VP1·VP2). 부분마다 크롬을 따로 띄우고, 시간 한도는 그 장면의 표에서 계산한다: 4 × (120초 + 단위 수 × 단위 시간). 단위는 `ops` 행 40초(화면마다 도는 reset-all·pause·zoom·resize는 화면 수만큼), `hitbox` 자세 × 보기 30초, `no-cover` (시작 + poses + states + 시작의 역순 재확인) × 크기 13개(서랍 포함, 행이 `phones`·`landscape`를 정하면 그 수) × 보기 10초. 한도는 멈춤을 끊는 것이지 통과 기준이 아니다. 장면은 모든 부분이 통과해야 통과이고, 실패 이유에 부분 이름이 붙는다(`no-cover screen 1: …`). 모든 장면의 부분이 한 풀을 쓰고 한도가 큰 것부터 돈다. 보고서 `details`는 장면마다 그대로 `id`·`ok`·`exitCode`·`ms`(부분 합)·`error`이고 V15만 `parts`(부분마다 `part`·`ok`·`exitCode`·`ms`·`budgetMs`·`error`)가 더 붙는다
4. `npm test` 한 번(V4·V5·V6·V10a·TEST). 테스트가 브라우저를 많이 쓰므로 V2가 끝난 뒤에 돌립니다.

### 보고서 읽기

화면에는 항목마다 한 줄이 나옵니다: `통과  V2   check-sim 136/136`. 실패면 `— 실패 N건: <id> <폭> <이유>`가 붙고, 그 아래에 메모가 들여 쓰여 나옵니다. 끝 줄은 `모두 통과` 또는 `실패: V1, V3` · 걸린 시간 · 보고서 위치입니다.

`build/verify/report.json`(schemaVersion 1):

```json
{ "tool": "verify", "schemaVersion": 1, "startedAt": "…", "ms": 0, "selected": ["V1", "…"], "ok": true, "failed": [],
  "exclusions": [ { "id": "bsshs-…", "kind": "sim", "reason": "…" }, { "id": "generator", "kind": "drawer", "reason": "…" } ],
  "checks": [ { "id": "V2", "name": "check-sim", "ok": true, "exitCode": 0, "passed": 136, "total": 136,
                "failures": [ { "id": "<sim>", "width": 390, "error": "…" } ], "notes": [], "ms": 0, "details": [ … ] } ] }
```

- 항목은 끝 코드 0, 실패 0건, 그리고 **센 것이 1개 이상**이고 모두 통과일 때만 통과입니다. 아무것도 확인하지 못한 항목(파일 없음, 테스트 건너뜀)은 실패입니다. V4·V5·V6·V10a에 속한 테스트가 건너뛰어지면 그 항목은 실패입니다.
- `details`: V2는 실행마다 `exitCode`·`ms`·`error`, V3는 시뮬레이션마다 사례 수와 허용 오차, V9는 화면 수와 서로 다른 화면 그림 수(`distinctShots`).
- 각 도구의 원래 출력이 필요하면 같은 명령을 직접 실행하세요(예: `node tools/check-sim.mjs dist/sims/<id>.html --width 390`).

## 알려진 한계

- V2는 시작 화면·메뉴·About 창만 훑습니다. 설정 창·키보드 도움말 창의 색은 V11이 열어서 봅니다.
- V11은 「팔레트 안에 있다」까지만 압니다. 보기 좋은지는 `tools/style-review.mjs`의 대조표를 사람이 봐야 합니다. 상호작용 뒤에만 나타나는 색(전구가 켜질 때 등)과 이름공간에 등록되지 않은 클래스의 이름은 못 봅니다.
- V12는 선 두께를 뺀 도형 상자를 비교하므로 선 두께만 바뀐 것은 못 잡습니다(두께가 이웃의 배치를 밀면 이웃의 위치 변화로 잡힙니다). 기준점(코일 도선 끝점 같은 것)이 같은 크기 안에서 어긋나는 것도 못 봅니다.
- V3는 사례 파일에 적힌 상태만 확인합니다. 사례가 덮지 않는 화면·값은 확인하지 않습니다.
- V9의 `--pause-clock`은 처음 화면 다음부터 시계를 멈추고 찍습니다. 시간이 흐르며 생기는 차이는 비교하지 않습니다. `--seed-random`은 두 파일의 난수를 같게 맞춥니다.
- V10b의 허용 목록은 「어느 파일을 건드리나」를 봅니다. 허용된 파일 **안에서** 무엇을 바꾸는지는 패치 규칙 단위 테스트(`tests/theme/patches.test.mjs`)와 `theme/patches/dry-run.mjs`가 봅니다.
- V10c는 목록에 적힌 글자 그대로만 찾습니다(띄어쓰기를 바꾼 모양, 이미지 속 글자는 찾지 못함).
- 헤드리스 Chrome은 창 폭 500px 아래로 배치하지 않아서, 390px은 CDP 기기 화면 흉내로 엽니다(check-sim과 같은 방법).

## 허용 오차·플래그

이 작업에서 바꾼 허용 오차나 검사 플래그는 없습니다. V3는 `run-cases`의 기본값(상대 1%, 0 기대값은 절대 1e-9)과 사례 파일에 적힌 값을 그대로 쓰고, V9는 `--max-diff-pixels 0`, `--tolerance 0`(기본값)입니다. 앞으로 바꾸면 이유를 이 절에 적습니다.

## 실제로 돌려 본 결과 (2026-11-04, 32코어 맥)

- `npm run build-everything`: 처음(63 + 5 다시 빌드) 약 6분 30초, 바뀐 것이 없을 때 약 1분 50초(대부분 썸네일). 두 번째 실행 뒤 빌드 기록 세 파일은 바이트까지 같았습니다.
- `npm run verify`(전체): 약 7분. V2 136번 약 3분, V3·V9 함께 약 1분 30초, `npm test` 약 1분 50초.
- 검사가 진짜로 잡는지 일부러 고장 내 확인했습니다(확인 뒤 원래대로 돌림):
  - V10b: 빌드 기록 한 줄에 「`theme-panel`이 `sun/js/model/…`을 고쳤다」고 바꾸면 V10b만 실패(67/68).
  - V10c: `dist/`에 실명 하나가 든 파일을 두면 V10c만 실패(파일 이름과 1건만 보고, 이름은 출력에 없음).
  - 제외 규칙: `--cases bsshs-laser=<값 하나를 5% 바꾼 사례 파일>`이면 V3 실패 → 사이트에서 레이저를 빼고 다시 만듦 → V1 67/68 실패. V10b·V10c는 통과.

## 안쪽 디자인 검사(V11·V12)를 돌려 본 결과 (2026-11-05, 32코어 맥)

- `node tools/compare-bounds.mjs --freeze`로 68개를 고정본으로 떴습니다. 같은 날 빌드 폴더와 비교한 `verify --only V12`는 68/68(화면 200개, 노드 29,393개, 다른 노드 0개)이었고 두 번 연속 같은 개수가 나왔습니다. 동시 8개로 약 3분(174초, 181초). 시뮬레이션 하나는 보통 10~25초이고 wave-interference·buoyancy·waves-intro 같은 무거운 것도 30초 안쪽입니다.
- 첫 시도에서 장면 그래프를 `getSelfShape()`로 훑었더니 wave-interference 한 화면에 24초, buoyancy에서는 탭이 죽었습니다. `getShape()`로 바꾸자 같은 값(118개 노드 모두 같은 상자)에 거의 시간이 들지 않았습니다.
- 반복 가능한 시간 흐름 확인: wave-on-a-string을 같은 파일로 두 번 비교해 두 번 다 통과, 노드 161개로 같았습니다.
- 서로 다른 시뮬레이션을 비교하면(faradays-law 고정본과 generator 빌드) 다른 노드 227개로 실패합니다.
- V11: `data/style-done.json`이 `[]`이면 0/0 통과, `["faradays-law"]`이면 열린 지적 33건으로 실패, 파일이 없거나 배열이 아니면 실패합니다. faradays-law의 실제 지적(`check-style`, 화면 1개 + 키보드 도움말 창): 칠·선 색 212건(그룹 33건 안), 그라데이션 5건, 원본 그림 10건, 팔레트 밖 픽셀 86.0%(기준 3%).
- 안쪽 디자인 규칙을 하나 만들어 끝까지 시험했습니다(시험 뒤 되돌림): faradays-law에 색 규칙 4개와 코일 그림 2장(`mipmaps/two-loop-*.png`, 318×468)을 임시로 연결하자 규칙 29개 중 25개가 적용된 빌드가 됐고, 코일 그림 2장이 「원본 그림」 지적에서 빠졌으며, V12는 같은 크기라 통과했습니다. 같은 시험에서 바꾸지 않은 새 시뮬레이션은 「이미 빌드됨」으로 건너뛰었고, 색 규칙이 모델 파일이 아닌 곳에서 못 찾는 글자를 가리키면 빌드가 멈추고 `dry-run`이 같은 문제를 미리 보여 줬습니다.
- 해시 정의가 바뀌었으므로 기존 빌드 기록의 `themeHash`는 모두 낡았습니다. `npm run build-everything`을 한 번 돌리기 전에는 V1이 시뮬레이션마다 「themeHash 다름」으로 실패합니다(2026-11-05에는 시험으로 다시 빌드한 faradays-law와 bsshs-photoelectric 2개만 통과).

## 3D 키트 1단계를 돌려 본 결과 (2026-11-06, 완료 목록 `[]`)

`npm run build-everything`(68개 모두 다시 빌드, 완료 목록이 비어 있어 옛 모습) 다음 `npm run verify`: 종료 코드 0, 모두 통과(1059초). V1 68/68, V2 136/136, V3 14/14(148 사례), V4 18/18, V5 19/19, V6 10/10, V9 28/28, V10a 13/13, V10b 68/68, V10c 635/635, V11 0/0, V12 68/68, V13 0/0, V14 0/0, V15 0/0, V16 0/0, TEST 417/417.

- 옛 모습이 새지 않는지: 공개 사이트(2026-11-06 받음)와 `dist/sims`를 `compare-layout`(모든 화면, 시계·난수 고정)으로 비교해 faradays-law, bsshs-photoelectric, build-an-atom(4화면), circuit-construction-kit-dc(3화면), gravity-force-lab, friction 모두 다른 픽셀 0. 대조로 평면 시범 빌드는 공개 사이트와 faradays-law 935,930픽셀, bsshs-photoelectric 485,114픽셀이 달랐다. 바이트 비교(build-an-atom)는 테마 해시 메타, 빌드 시각, 문자열 표 순서만 달랐다.
- 장면 도구 시험: `tests/kit3d/`의 가짜 장면(faradays-law, 구형 joist wave-interference, 새 joist circuit-construction-kit-dc)으로 V13~V16과 주입, 대체, 화면 전환과 시작 화면의 투명 유지를 확인했다. 이 시험은 `npm test`에 들어 있다.
- 돌연변이 검사(가드를 일부러 고장 내 그 시험만 실패하는지): 대응 줄 고침, 대응 물체 없음과 등록 안 된 움직임, 모델 쓰기, WebGL 끔, 2D 대체 화면이 3D인 척, 완료 목록 새는 것, 해시 범위, 키트 색 리터럴, 장면 파일 없음 모두 정확히 그 시험 하나만 실패했다.


## 기준 시범 faradays-law(2단계)를 돌려 본 결과 (2026-11-06, 완료 목록 `["faradays-law"]`)

`npm run build-everything`(107초, 바뀐 것만 다시 빌드) 다음 `npm run verify`: V1 68/68, V2 136/136, V3 14/14(148 사례), V9 28/28, V12 68/68(노드 29,593개), V13 1/1, V14 1/1, V15 1/1, V16 1/1, TEST 424개. 한 번에 약 24분(1423초). 시뮬레이션이 완료 목록에 올라 있어 V13~V16은 faradays-law 하나만 센다.

- **V13**(사이트 파일): 행 8개, 상태 10개(드로어 사례 4개로 시뮬레이션 시계를 멈춘 뒤 `set`으로 선속·전압·보임 상태). 자석 위치 0.00 px(허용 2), 바늘 위치 0.00 px(허용 4), 전구 불빛 지름은 원본 2D 불빛 노드의 너비와 같음(허용 4 px, `equal`), 보임 행 4개는 2D 노드의 `visible`과 같음.
- **돌연변이(가드를 고장 내 그 행만 실패하는지)**: 바늘 방향 뒤집기 → `needle` 행만(77.45 px), 불빛 지름 1.5배 → `bulbGlow` 행만(21.92 vs 14.61), 자석 기준점 30 px 이동 → `magnet` 행만(43.84 px), 힘의 선 보임 뒤집기 → `fieldLines` 행만(10/10 상태). 불빛 행을 `proportional`로 두면 1.5배 고장이 통과한다(기울기를 묻지 않으므로). 그래서 `equal`을 쓴다.
- **V14**: 막대자석 자기장을 자극 그림(끝면의 자극 밀도)으로 계산하고, 독립 시험(`tests/scenes/faradays-law/derive.test.mjs`)은 같은 자석을 전류 그림(옆면을 도는 면전류, 비오-사바르 수치 적분)으로 계산해 비교한다(오차 0.2% 안). 힘의 선은 비오-사바르 방향과 일치(cos > 0.995), 코일 한 바퀴를 지나는 선속은 격자 적분과 4% 안에서 같고 부호가 PhET `Coil.js`와 같다. 모델 선속과의 경향은 사이트 파일에서 순위 상관 1(상태 10개), 배치 전체 무작위 60곳에서는 약 0.90~0.99(가까운 곳에서 모델이 ±2로 포화하기 때문). 크기는 다르다: 모델은 거리의 제곱에 반비례하게 줄이고(`Coil.js`의 「modified dipole」), 실제 막대자석은 멀리서 세제곱에 반비례한다.
- **V15**: 13개 조작 중 11개 실행(고정 끌기가 2D와 끝 좌표 같음, 터치, 두 손가락 확대, Tab 순서 9곳, 포커스 표시, 화면, 모두 초기화, 멈춤, 창 크기, 보기 전환, 가림 없음), 2개는 해당 없음(시작 화면 없음, 확대 없음). 첫 실행에서 두 곳이 실패해 고쳤다: 두 번째 손가락이 조작 부품 위에 떨어지면 확대가 안 되던 키트 결함, 코일 단추 묶음의 가운데가 단추 사이 틈이라 「가림 없음」이 잡히지 않던 `controls` 지정.
- **V16**(소프트웨어 GL, 프레임 제한 해제): 평균 52.6 ms(한도 250), 품질 자동 하락 동작, WebGL 끔·컨텍스트 손실에서 2D로 돌아가고 오류 없음. 이 맥의 GPU(Apple M3 Ultra, ANGLE Metal)에서 4초간 평균 2.05 ms(최대 3.2 ms), 휴대폰 폭 390도 2.06 ms. 소프트웨어 GL은 첫 장면 컴파일에 최대 11초가 걸려(4초 구간의 최대값) 진짜 약한 PC에서는 첫 화면이 늦을 수 있다.

## 3D 키트 보강 1회(2026-11-07, 1차 장면 여덟 개 요청 반영)

키트와 장면 검사기만 고쳤고 장면 파일(`scenes/<id>/**`)은 손대지 않았다. 고친 것: ① `parseCssColor`가 scenery `Color`(`toCSS()`)와 숫자 r/g/b 객체를 읽음(매 프레임 경고 없음) ② 장면에 넘기는 토큰이 `sim` 그룹의 모든 색(`canvasDark`, `textOnDark`, `control` 포함) ③ 화면별 `orbit` ④ 「개념도」 화면별 표시 ⑤ 진실 행 `node` 목록과 눌림·윤곽 주인 규칙(끌 수 있는 등록이 이긴다) ⑥ 눌림 상자에서 키트가 숨긴 노드는 가리지 않음 ⑦ V16 품질 하락을 시작 수준에서 잼 ⑧ 읽기 경로의 보류(pending)와 `optional`, 목록 값의 떨어진 복사본 ⑨ 보기 토글이 PhET 디스플레이 사각형 기준(화면별 `toggle`) ⑩ 직교 카메라에서도 그림자 범위 설정. 덤으로 `kit.renderer`·`kit.scene`·`kit.lights`, `kit.place(…, { z })`, `orbitView.targetY`, 장면 직후 셰이더 미리 컴파일.

- 시험: `node --test "tests/kit3d/*.test.mjs" "tests/scenes/**/*.test.mjs" tests/theme/no-literals.test.mjs` 126개 모두 통과(보강 전 113개 + `tests/kit3d/kitfix.test.mjs`의 13개). 시험 하나가 고침 하나를 맡는다(이름이 `FIX n`).
- 돌연변이 검사(고침을 일부러 되돌리면 그 시험 하나만 실패): FIX 1·2·3(두 곳)·4·5a·5b·5c·6·7·8(두 곳)·9·10 열네 번 모두 정확히 해당 시험 하나만 실패하고 나머지 열두 개는 통과했다.
- 기존 장면 아홉 개를 새 키트로 다시 넣어 V13·V14·V15: faradays-law, generator, bending-light, geometric-optics, wave-interference, models-of-the-hydrogen-atom, quantum-measurement, bsshs-photoelectric는 세 검사 모두 종료 코드 0. faradays-electromagnetic-lab은 V13·V14 0, V15는 눌림 상자만 1(보강 전과 같은 숫자: 가장 나쁜 칸 48.49%). 이유는 장면이 코일의 뒤·앞을 물체 둘로 따로 등록하기 때문이다. 같은 장면을 임시 복사본에서 코일 한 물체(`node: [앞, 뒤]`)로 등록하면 눌림 상자가 통과한다(가장 나쁜 칸 3.62%, 한도 4%).
- V16(faradays-law, wave-interference): 종료 코드 0. 보기 토글 자리는 1280×800에서 faradays-law·bending-light 모두 보강 전과 같은 좌표다.

## 3D 키트 보강 2회(2026-11-07, 실행 중에 생기는 물체)

charges-and-fields 장면 작업자의 요청(R1~R4)을 반영했다. 키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다. 고친 것: ① 풀(`screens[].pools`, `kit.pool`): 모델 목록 원소 하나에 장면 물체 하나, 원소를 들고 있는 자식 노드와 짝(자식 번호 아님), 노드가 없으면 숨김, 원소가 사라지면 지움, 빈 목록·보류는 3D 그대로, 목록 경로 없음은 2D(선택 `optional`) ② 상태·눌림 상자 자세의 `add`(점 이름만, 검사기가 그 화면 모델의 `reset()`부터 해서 상태끼리 독립) ③ V13 풀 행(물체마다 그 원소의 2D 노드, 검사기가 원소로 직접 찾음)과 `prop: "points"`(순서 없는 점 집합), `ref: "origin"` ④ V14 `trend.scene`의 `<pool>[<번호>]` ⑤ V15 눌림 상자가 풀 물체 하나하나를 잼 ⑥ 숨김 `art`(글자만 남김, 리스너 노드 안까지) ⑦ `pickYield.perChild`(겹친 자식마다 자기 영역에 구멍) ⑧ 2016년 계열 scenery에 `Node.hitTest`가 없어 키트의 「돌려 보기」 눌림, V15 눌림 상자·가림 없음이 노드 picker를 씀.

- 시범 장면 `tests/kit3d/fixtures/scenes/charges-and-fields/`(실제 charges-and-fields 빌드, 전하·센서 풀): V13 종료 코드 0(행 3개, 상태 6개: 시작 + `add` 상태 다섯, 전하 위치 0.00 px, 점 집합 0.00 px, 센서 0.00 px), V14 종료 코드 0(독립 시험 + 전하를 더한 상태들에서 순위 상관 1), V15 눌림 상자 종료 코드 0(전하 물체 둘, 칸 69/69·71/72, 틀린 칸 0). 짝을 자식 번호로 짓는 장면(`variants/pool-by-index.scene.mjs`)은 V13 종료 코드 1(전하 행 가장 나쁜 244.07 px, 점 집합 행도 실패).
- 시험: `node --test --test-concurrency=1 "tests/kit3d/*.test.mjs" "tests/scenes/**/*.test.mjs" tests/theme/no-literals.test.mjs` 종료 코드 0, 137개 모두 통과(보강 1회 126개 + `tests/kit3d/dynamic.test.mjs`의 DYN 1~10 + 시범 derive 독립 시험 `tests/kit3d/dynamic-derive.test.mjs`). 동시 실행 1은 공유 기계에서 브라우저 수를 줄이려는 것이다.
- 돌연변이 검사(HEAD 복사본에서 고침 하나만 되돌림): 12번(DYN 8·10은 두 곳씩) 모두 정확히 해당 시험 하나만 실패했다. 첫 판에서는 넷이 둘 이상을 실패시켜(시험이 다른 고침에 기대고 있었음) 시험을 나눈 뒤 다시 돌렸다.
- 기존 장면 아홉 개를 새 키트로 다시 넣어(수업 서랍이 있는 시뮬레이션은 사이트처럼 서랍도) V13·V14·V15: 보강 1회와 같다. 여덟 개는 셋 다 종료 코드 0, faradays-electromagnetic-lab은 V13·V14 0, V15는 눌림 상자만 1(가장 나쁜 칸 48.5%, 보강 전 48.49%). 기계 부하(load 33~55)로 `page.goto` 90초 초과가 난 실행은 다시 돌렸다.

## 3D 키트 보강 3회(2026-11-08, 2차 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다. 고친 것(시험 이름 `KIT3 n`):

- **1 눌림 양보(`pickYield`)**: 구멍을 노드 상자가 아니라 **PhET 자체 마우스·터치 영역**에서 뺀다(풍선 타원, 렌치 사각형). 자체 영역이 없으면 상자, 자체 터치 영역이 없으면 자체 마우스 영역. 노드 아래에 Shape가 없으면 kite의 Shape로 만든다(그림·글자·늦게 그리는 사각형에서 조용히 건너뛰던 문제). 구멍은 자신과 모든 부모가 보이는 조작 부품만 낸다. `perChild`의 자식은 리스너 아래의 보이고 눌리는 그림 조각(센서의 고리)이 기준이다. 같은 구멍이면 새 Shape를 만들지 않는다.
- **2 V15 눌림 상자**: 「고정」에서 다른 끌 수 있는 물체의 숨은 2D 노드가 PhET 순서로 위에 있는 칸은 그 물체의 칸이다(2D에서도 그쪽이 눌린다). 나머지는 예전처럼 엄격하다.
- **3 보기 토글과 PhET 팝업**: PhET 메뉴·대화 상자가 열려 있는 동안 토글을 숨긴다(`__bsshsKit.popup`). V15 `no-cover`가 PhET 메뉴를 열어 토글이 메뉴와 겹치면 실패시키고, 닫은 뒤 토글이 돌아오는지 본다. 안내 글·「고정 시점으로」·「개념도」는 토글에서 디스플레이 안쪽으로 쌓이고 남은 폭만큼만 넓어지며 내비게이션 막대에 올라앉지 않는다(`no-cover`가 1280·390에서 잰다).
- **4** `kit.camera`. **5** 상태 `set` 값의 `{ "$enum" }`, `{ "$ref" }`, Vector3·Bounds3, `{ "$vector" }`. **6** 숨김 `children`이 같은 수의 다른 자식에도 다시 돌고, `self`(자기 그림만), `enforce`(시뮬레이션이 다시 쓰는 즉시 다시 숨김). **7** `toggle.portrait`, `orbitView.portrait`, 장면이 정한 도는 중심(`kit.setOrbitTarget`, `kit.view.targetX/Y` 직접 쓰기)을 키트가 덮어쓰지 않음. **8** V16은 첫 프레임들이 가라앉은 뒤(연속 10프레임이 한도 안) 재고, 그 전의 멈춤은 `firstStallMs`·`settleMs`로 따로 적는다. **9** V15 `drag`·`click`·`touch` 행의 `set`(두 페이지에 같은 상태)과 `stepMs`(움직임 사이 쉼, 기본 30 ms). **10** 숨김 `visible`은 숨긴 동안 시뮬레이션이 쓴 값을 2D에 돌려준다(체크 상자를 따르는 전기장 캔버스). **11** 풀 `update`의 `info.node`·`info.order`. **12** V15 두 페이지 작업은 2D 페이지를 먼저 연다(무거운 2D 페이지가 도는 키트 옆에서 준비되지 않던 문제). 덤: `kit.read`가 깊이 제한 아래의 `{x, y}`도 복사한다.

- 시험: `tests/kit3d/kit3.test.mjs`(KIT3 1a~1e, 2, 3a, 3b, 4, 5, 6a~6c, 7a, 7b, 8, 9, 10, 11, 12, NICE: 21개)와 시범 장면 변형 셋(`two-draggables`, `camera-target`, `pool-info`). 기존 `hitbox.test.mjs`의 가짜 Shape에 scenery 피커가 묻는 `containsPoint`를 더했다(단언은 그대로).
- 돌연변이 검사(HEAD 복사본에서 고침 하나만 되돌리고 `kit3.test.mjs`+`hitbox.test.mjs` 31개를 돌림): 26번(1a, 1b, 1c, 1d, 1e, 2, 3a, 3b 쌓기, 3b 폭, 3b 들임, 4, 5, 6a, 6b, 6c, 7a 시점, 7a 토글, 7b, 8, 9 set, 9 쉼, 10, 11, 12, NICE) 모두 정확히 해당 시험 하나만 실패(30/31 통과)했다. 첫 판에서 「3b 폭」이 살아남아(왼쪽 고정 토글은 창 오른쪽 끝에서 저절로 줄바꿈) 서랍이 디스플레이를 줄인 경우를 3b에 더했고, 그 시험이 실제 결함(안내 글의 최대 폭이 안쪽 여백을 빼지 않아 디스플레이 밖으로 20 px)을 잡아 `box-sizing:border-box`로 고쳤다.
- 실제 재현(장면은 이 저장소 HEAD 그대로, 키트만 바꿔 주입): balloons-and-static-electricity V15 눌림 상자 **21.2%(yellowBalloon @over-controls) → 통과, 가장 나쁜 칸 0.30%**. magnets-and-electromagnets **18.0%(compass @compass-on-coil) → 통과, 0.72%**, 그 뒤 V15 전체도 종료 코드 0(조작 16개). capacitor-lab-basics(토글을 아래 오른쪽 dx 92로 옮긴 임시 복사본): 새 V15 `no-cover`가 옛 키트에서는 「토글이 열린 PhET 메뉴와 겹침」과 안내 글의 내비게이션 막대 겹침으로 실패, 새 키트에서는 통과(메뉴가 열리면 토글 숨김). check-sim 1280·390은 두 키트 모두 about에서 목록에 아직 없는 장면의 three.js 줄만 빠진다(이 기계에서는 「개요」를 빼앗는 장면이 재현되지 않았다).
- 회귀(이 저장소 HEAD의 장면 23개 모두, 새 키트로 다시 넣어 V13·V14·V15, 수업 서랍이 있는 시뮬레이션은 서랍도, 동시 브라우저 3개 이하, 기계 부하 60~145): V13 23/23, V14 23/23 종료 코드 0. V15는 19개가 첫 실행에서 종료 코드 0이고 넷은 다음과 같다. ① models-of-the-hydrogen-atom `pinch`: 이번 판의 중간 수정(안내 글을 `border-box`로 230 px에 묶음)이 「개념도」를 두 줄로 만들어 두 손가락 자리를 덮었다 → 내용 폭 230 px를 되살리고(여백은 좁을 때만 뺌) 다시 돌려 통과. ② waves-intro `no-cover`: 토글을 왼쪽 밖으로 16 px 내민 장면(dx -16)에서 「개념도」·「고정 시점으로」가 디스플레이 밖으로 4 px 나감(새 검사가 잡음) → 내민 만큼 안쪽으로 들이도록 키트를 고쳐 통과. ③ balloons-and-static-electricity·waves-intro `view-switch`와 ④ wave-on-a-string 전체(페이지 열기 시간 초과의 연쇄): 부하로 인한 시간 문제라 따로 다시 돌려 통과(wave-on-a-string 12개 조작 모두 통과, 3D 페이지에도 2D와 같은 240초 열기 한도를 주도록 고침). 장면 작업자 커밋 기록과 비교해 나빠진 것은 없고, 좋아진 것: magnets-and-electromagnets 눌림 상자(18.0% 실패 → 통과), john-travoltage drag·touch·tab-order(시간 초과 → 통과), balloons 눌림 상자, rutherford-scattering·magnet-and-compass V15(측정 못 함 → 통과).
- 키트 UI가 닿는 조작(`no-cover`, `pinch`, `view-switch`, `focus-highlight`)은 마지막 키트로 장면 23개를 다시 돌렸다: 23개 모두 `no-cover`(1280·390 안내 글 맞춤, PhET 메뉴를 열면 토글 숨김)를 통과했고, `view-switch` 넷의 클릭 시간 초과(부하 135~145, 「돌려 보기」 첫 프레임의 긴 멈춤)는 따로 돌려 모두 통과했다.

## 3D 키트 보강 4회(2026-11-08, 3차 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다. 고친 것(시험 이름 `KIT4 n`, API는 `kit3d/AGENTS.md` 4·7·15·16·17번과 「truth.json」):

- **1 눌림 윤곽 `pickArea`**: `kit.register(…, { draggable, node, pickArea: true })`, `kit.pool(…, { draggable, pickArea: true })`, `kit.pickArea(노드, 윤곽 함수)`. 「고정」에서 숨은 2D 노드가 「고정」 카메라에 보이는 3D 윤곽(id 버퍼 실루엣, 3 px 칸, 자세가 바뀐 뒤 첫 눌림 검사 때만 다시 그림)에서만 잡히고, 그 노드의 `pickYield` 행이 구멍을 내며, 「돌려 보기」·2D·화면 떠남에서 PhET 영역이 돌아온다. 터치 윤곽은 PhET가 터치 영역을 따로 둔 만큼 넓힌다. 하나의 눌림 영역 기록기(`makePickYield`)가 구멍과 윤곽을 함께 맡아 두 곳이 영역을 쓰지 않는다(눌림 영역은 이제 프레임을 그린 뒤에 적용).
- **2 V13 목록 행**: `{ id, list, at?, transform | mvtNode, frame?, within?, prop: "points", tol }`. 캔버스에 칠하는 입자의 장면 점 ↔ 모델 목록을 행 자신의 변환으로 화면에 옮긴 점, 순서 없이. 검사기는 `__bsshsKit.frameNow()`로 키트가 한 프레임을 바로 그리게 한 뒤 같은 순간에 보고와 모델을 읽는다.
- **3 풀**: `parent` 목록과 `depth`(2·3), `matchMap`(뷰의 Map), `matchField`(같은 값), `matchNear`(가장 가까운 원점), 원소마다의 `draggable(rec, info)`, `update` info의 `opacity`·`visible`(시뮬레이션이 정한 값). 검사기(`probePools`, V15 눌림 상자의 풀 노드 경로)도 같은 규칙을 자기 코드로 다시 구현했다.
- **4 상태**: `call`(목록 원소의 메서드, `pullers.0`처럼 번호는 `.0`), add 줄의 `new`(window.phet 아래 생성자)와 함수인 `into`, `viewSet`(화면 뷰 Property), 화면 항목의 `viewPaths`(읽기 전용 뷰 값). 쓰는 순서는 reset → add → call → set → viewSet.
- **5 숨김**: `each`(자식마다 그 경로의 자손, TrajectoryNode), `orbitHide`의 `{ node, fromChild }`(실행 중에 덧붙는 자식). `self`로 숨긴 동안 시뮬레이션이 쓴 칠·선은 바로 다시 비우고 2D로 돌아갈 때 그 값을 준다(15). visibleProperty가 조작 부품의 Property로 이어진 노드는 `visible`로 쓰지 않고 투명도 0으로 숨긴다(16).
- **6 V15 터치**: 다른 노드의 자체 터치 영역이 손가락을 가져가는 칸(`coveredTouch`)은 터치 비교에서 뺀다.
- **7 훅**: 장면의 `deactivate(kit)`(「고정」을 떠날 때 한 번), `userData.solidPick`(반투명이지만 물체 자체인 메시).
- **8 V16**: 측정한 프레임마다 키트 컨텍스트에서 1픽셀 `readPixels`로 GL 일을 기다리고, 측정 창에서 키트가 그린 프레임(`api.frames`)이 90% 미만이면 실패로 적는다(그동안 0.2~0.3 ms가 나온 것은 소프트웨어 GL이 그리기 명령을 쌓아 두고 바로 돌아왔기 때문).
- **9~18(작업 중에 더 온 요청)**: 돌아간 노드(진자 추)의 `pickYield` 구멍은 조작 부품 상자의 네 꼭짓점을 노드 좌표로 옮긴 사각형(9). V15 눌림 상자는 보이는 불투명 칠의 2D 그림(눌림을 받지 않는 패널 배경)이 덮은 칸을 비교에서 뺀다(10). `orbitView.zoomMin/zoomMax`(11). `kit.read(이름, { fields })`(입자 목록의 필요한 칸만 복사, 12). id 버퍼가 메시 재질의 자르는 면을 그대로 쓴다(13). 덮음 판정에서 그리는 것도 입력도 없는 대상(joist의 뿌리 사각형, scenery.Plane)은 덮지 않는다(14). `self` 숨김 중 시뮬레이션이 쓴 칠·선(15), 조작 부품과 공유한 visibleProperty(16). V15 `objects[].grabMargin`(px 또는 `"phet-dilation"`: PhET가 일부러 그림보다 넓게 잡는 여유, 그만큼 떨어진 잡히는 칸만 extra에서 빼고 출력의 칸 이름에 「PhET grab margin N px」로 보임, 17). 옛 scenery 글자(`_text`·`_font`)를 `children` 숨김과 sig 종류에서 글자로 셈(예전에 "node"로 적은 sig도 맞음, 18).

- 시험: `tests/kit3d/kit4.test.mjs`(KIT4 1a~1d, 2a, 2b, 3a~3e, 4a~4c, 5a, 5b, 6, 7a, 7b, 8a, 8b, 9~18: 31개)와 시범 장면 변형 다섯(`pick-area`, `pick-shape`, `pool-pick`, `deactivate`, `clipped`). `node --test --test-concurrency=1 "tests/kit3d/*.test.mjs" "tests/scenes/**/*.test.mjs" tests/theme/no-literals.test.mjs`(HEAD 46497fe 사본): 373개 중 372개 통과, KIT3 7a 하나 실패(`orbitViewFor`가 zoomMin/zoomMax 칸을 늘 더해 모양이 바뀜) → 0e3cb15에서 고치고 `kit3.test.mjs`+`kit4.test.mjs`를 다시 돌림(52개 모두 통과, 종료 코드 0).
- 돌연변이 검사(커밋한 HEAD에서 고침 하나만 되돌리고 `kit4.test.mjs` 전체를 돌림, 파일을 백업했다가 되돌린 뒤 `git diff`로 HEAD와 같음을 확인): 33번(1a, 1b, 1c, 1d, 2a, 2b, 3a 키트·검사기, 3b, 3c, 3d, 3e, 4a, 4b, 4c 키트·검사기, 5a, 5b, 6, 7a, 7b, 8a, 8b, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18) 모두 정확히 해당 시험 하나만 실패했고 매번 파일이 HEAD와 같게 돌아왔다. 첫 판에서 9·10이 KIT4 6까지 실패시켰는데, 그 사이에 들어간 14(그리는 것도 입력도 없는 대상은 덮지 않음) 때문에 KIT4 6의 가짜 손잡이(리스너 없음)가 덮지 않게 된 시험 쪽 문제라 손잡이에 PhET처럼 리스너를 달고 9·10을 다시 돌렸다.
- 실제 재현(장면 파일은 임시 복사본, 키트만 이번 것): ① forces-and-motion-basics 사람(풀 `pullersL`/`pullersR`)을 끌 수 있게 등록한 임시 복사본: `pickArea` 없이 V15 눌림 상자 **35.6% 실패** → `pickArea: true`로 **통과, 가장 나쁜 칸 0.00%**(물체·자세 8개). ② rutherford-scattering 임시 복사본에 목록 행(`list: "particles"`, `at: "positionProperty"`, `mvtNode: "atomSpace"`, `within: "spaceGroup"`)과 장면 `points`: V13 통과, 가장 나쁜 0.00 px(상태 8개, 원자핵 크기·양성자 수가 바뀌어도). `frame`을 틀리게(`gunBody`) 주면 실패(「scene shows 2 places, the 2D node has 0」). 처음에 `mvtNode: "view"`로 적었더니 「no usable model-to-view mapping」으로 실패해 변환을 가진 노드(`atomSpace`)를 찾았다. ③ pendulum-lab(1f1dec7의 장면 파일) V15 눌림 상자: 3회 키트 **10.7% 실패(bob1 @over-right-panel)** → 이번 키트 **통과, 0.00%**(물체·자세 36개).
- 회귀: 이 저장소 HEAD(02bd54f)의 장면 41개 모두, 새 키트로 다시 넣어(수업 서랍 사례가 있으면 서랍도) V13·V14 41/41 종료 코드 0. V15는 기계 부하(load 100~300, 한 장면 V15 전체가 70~140분)로 범위를 나눴다: 처음 6개(atomic-interactions, balancing-act, balloons-and-static-electricity, bending-light, bsshs-laser, waves-intro)는 V15 전체, 다음 4개는 `hitbox,drag,touch,click`, 나머지 31개는 이번 판이 바꾼 `hitbox`만(토글·안내 글·보기 전환 코드 `ui.mjs`는 바꾸지 않았다). 앞의 10개는 마지막 키트(3174beb 이후)로 `hitbox`를 다시 돌려 10/10 통과. `hide` self/visible을 쓰는 장면 16개는 마지막 키트(9f8d272)로 V13을 다시 돌려 16/16 통과. `hitbox`는 끌 수 있는 물체가 있는 장면 모두 통과(가장 나쁜 칸 under-pressure 2.56%, energy-skate-park-basics 2.38%, capacitor-lab-basics 1.39%, 나머지 1.25% 이하), faradays-electromagnetic-lab도 통과(0.00%, 1~3회의 48.5%는 그 사이 장면 쪽 변화). 0이 아닌 것은 모두 시간 초과였다: bsshs-laser V15 전체(`page.goto` 240초가 연달아 → `hitbox` 다시 돌려 통과, drag/click/touch는 다시 돌려도 `page.goto` 초과), wave-on-a-string `touch`·`hitbox`(`hitbox`는 다시 돌려 통과), balloons-and-static-electricity `view-switch`(아래 열린 문제). 3회 표(장면 23개)와 비교해 나빠진 것은 없다.
- 열린 문제: wave-on-a-string `touch`(두 번 모두 `page.goto` 240초 초과), balloons-and-static-electricity `view-switch`(두 번 실패, **3회 키트로도 같은 `locator.click` 시간 초과** → 키트 변화 아님). gas-properties 에너지 화면 토글 자리(최소 폭)와 hookes-law 상태 `click`, energy-skate-park-basics 손자 리스너 `pickYield`, projectile-motion 겹친 목록 짝짓기는 하지 않았다. V16을 새 측정(프레임마다 GL 동기)으로 재면 이 부하(load 210~255)에서 기준 장면 faradays-law도 평균 1409.6 ms, rutherford-scattering 653 ms로 한도 250 ms를 넘는다(그린 프레임은 둘 다 90/90). 예전의 0.2~0.3 ms는 측정이 아니었고, 성능 판정은 조용한 기계에서 다시 해야 한다.

## 3D 키트 보강 5회(2026-11-08, QA 통과 뒤 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다. 고친 것(시험 이름 `KIT5 n`, API는 `kit3d/AGENTS.md` 9·17번과 「truth.json」):

- **1 V15 눌림 상자, 한 칸보다 작은 물체**(`tools/lib/scene-hitbox.mjs`): ① `objects[].grabMargin`의 여유를 **덮이기 전의 실루엣**(`seenRaw`)에서 잰다(속도 고리·글자가 몸체를 덮어도 PhET의 여유는 몸체 둘레에 있다. 여유가 없는 물체는 예전처럼 덮인 뒤의 칸으로 판정). ② 6 px 칸에 한 칸도 안 찍히는 물체(실척 행성)는 키트가 보인다고 보고하는 동안 기준점 칸을 보이는 칸으로 심는다(출력 칸 이름에 「sub-cell body: anchor cell seeded」). ③ `"phet-dilation"`은 노드의 localBounds가 아니라 **그리는 부분**(칠·선·그림·글자, 키트가 숨겨 3D로 그리는 부분)의 상자에서 잰다(GAO BodyNode의 투명한 글자 밑판이 상자를 넓혀 0 px로 재던 것).
- **2 「개념도」**: 2D에서는 뜨지 않는다. `derived[].when: { read | viewPath, equals }`로 한 화면 안의 보기마다 다른 개념도(V14가 시작·모든 상태·2D에서 「같으면 보이고 다르면 안 보임」을 잰다).
- **3 화면별 자리**: 화면별 토글 자리(`screens[].toggle`, `.portrait`)는 이미 있었다(3회). 더한 것: `screens[].orbitView`(칸마다 최상위를 덮음, portrait 블록도), `toggle.fraction { x, y }`(디스플레이 비율 자리), `screens[].toggle.anchor { node, place, gap }`(노드 상자 옆에 매 프레임 따라 붙음), `toggle.extras: "beside"`(안내 글·단추·개념도를 토글 옆 한 줄로, 내비게이션 막대에 걸리면 올림: collision-lab), `toggle.anchor { nav: screens|brand|phet|home, place: left|right, gap }`(가로만 내비게이션 막대 부분 옆에서, 세로는 corner·dy).
- **4 보기 상태**: `screens[].flatWhen { read | viewPath, equals }`와 `kit.requestFlat( on )`(그 화면을 사용자 선택과 관계없이 2D로: 캔버스 숨김·2D 복원·토글 숨김, `state().flatWhen`), `kit.mode`(적용되는 보기)와 `kit.onMode( fn )`(구독), `deactivate`는 「돌려 보기」에서 2D로 갈 때도(KIT4 7a를 새 약속으로 고침).
- **5 숨김**: `children` 행의 입구 노드가 저장 목록에 없어도(글자·리스너를 품은 노드) restore가 `__bsshsChildrenKids`를 지워 2D→3D 뒤 다시 숨는다. hide 행 `fromChild`(boot가 넘김)·`match: "CoinNode"`(window.phet 아래 클래스인 자식, 매 프레임). `kit.isHidden( 노드 )`.
- **6 검사·화면**: V13 목록 행의 `list`가 viewPaths 이름이면 화면 뷰의 목록을 읽는다. `kit.image( viewPaths 이름 )`(Sprite 그림을 텍스처 원본으로). 품질 단계가 내려갈 때 렌더러에는 **다음 프레임을 그리기 직전**에 적용한다(그린 뒤 픽셀 비율을 바꾸면 버퍼가 비워져 검은 프레임이 한 번 보였다: QA의 「품질 변경 때 검은 화면」).
- **7 상태 `click`**: 노드 가운데를 누르는 검사용 상태(뷰 Property뿐인 라디오 선택).

- 시험: `tests/kit3d/kit5.test.mjs`(KIT5 1a~1c, 2a, 2b, 3a~3c, 4a, 4b, 5a, 5b, 6b, 7a~7c: 16개)와 시범 장면 변형 `mode-hooks`. KIT4 7a는 새 약속(「돌려 보기」→2D에서도 deactivate)으로 고쳤다. 전체 `npm test`(작업 트리, 부하 70~235): 902개 중 894개 통과, 실패 4개는 모두 `tests/drawer/layout-shrink.test.mjs`(서랍을 닫은 뒤 디스플레이 복원의 시간 문제)로 혼자 다시 돌려 14/14 통과, 건너뜀 4개는 사이트 테스트(작업 트리에 `dist/`가 없음). `tests/kit3d/` 전부와 다섯 시뮬레이션의 `tests/scenes/*/derive.test.mjs`(23개) 통과.
- 돌연변이 검사(`build/mutations.mjs`: 고침 하나만 되돌리고 그 시험만 돌린 뒤 파일을 되돌리고 shasum으로 확인, 21번): 1a 실루엣 여유 · 1b 기준점 심기 · 1c 그리는 상자 · 2a when · 2b 2D 개념도(키트; 같은 돌연변이에서 V14도 `false`로 잡음) · 3a 화면별 orbitView · 3b anchor · 3b fraction · 3c extras beside · 3c nav anchor · 4a flatWhen 검사 · 4b flatWhen 적용 · 4b 돌려 보기→2D deactivate(KIT4 7a도 함께 실패) · 4b onMode · 5a children 복원 · 5a match · 5b fromChild · 6b 품질 적용 시점 · 7a viewPaths 목록 · 7b kit.image · 7c click — 모두 정확히 해당 시험(들)만 실패했고 파일은 모두 원래대로 돌아왔다.
- 실제 재현(장면 파일은 이 저장소 HEAD 그대로, 키트만 이번 것, 부하 120~235): my-solar-system V15 눌림 상자 **통과**(물체·자세 16개, 가장 나쁜 칸 0.00%; `"phet-dilation"`이 0 px → 11.9 px로 재짐, `s0-tiny` body1은 기준점 칸을 심음, `s0-overlap` body0은 덮인 실루엣 0칸·잡히는 칸 19에 extra 0). gravity-and-orbits V15 눌림 상자 **통과**(물체·자세 108개, 12 probes, 가장 나쁜 칸 0.00%; 실척 행의 9개 물체가 기준점 칸을 심었고 여유 15 px 행의 extra는 모두 0). energy-forms-and-changes(QA fx-2: 「돌려 보기」 중 화면 1에 들어가면 visible 숨김 그림이 보임): `build/efac-probe.mjs`로 화면 0→1, 1→0→1, 홈→1 세 경로를 돌려 보기 상태로 들어가 25초 동안 hide 행 전부를 재봤으나 키트의 첫 프레임부터 보이는 2D 그림 0개로 **재현되지 않았다**(그 사이 한 프레임이 40초 걸리는 부하는 있었다). QA의 「품질 변경 때 검은 프레임」은 6번으로 고쳤고(KIT5 6b가 돌연변이에서 `badEnds 1`로 잡음), ≥8초 검은 캔버스도 같은 원인(부하에서 단계가 연달아 내려가며 프레임마다 비워진 버퍼가 보임)으로 본다.
- 하지 않은 것: energy-skate-park-basics의 손자 리스너 pickYield(풀 자식의 리스너가 손자에 있을 때 윤곽 양보), projectile-motion의 겹친 목록 짝짓기(`trajectories[i].projectileObjects[j]`) — 둘 다 풀 짝짓기 규칙을 바꾸는 일이라 이번 회차 범위에서 뺐다. gas-properties 토글은 `screens[].toggle.anchor`로, hookes-law 선택은 상태 `click`으로, states-of-matter touchAlso는 4회의 coveredTouch로 풀린다.

## 3D 키트 보강 6회(2026-11-08, 5회를 받은 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(시험 장면 변형 KIT3 3a의 폰 자리만 고침). 고친 것(시험 이름 `KIT6 n`, API는 `kit3d/AGENTS.md` 13·17번과 「truth.json」):

- **1 「돌려 보기」 자리**: `toggle.orbit { corner, dx, dy, fraction?, extras?, anchor? }`(최상위·화면 `toggle`·`portrait` 안). 「돌려 보기」가 켜진 동안 그 자리 블록의 `orbit`이 통째 자리다(칸마다 섞지 않음, 없으면 두 보기 같은 자리). 토글 블록은 모르는 키와 겹친 `orbit`/`portrait`를 거절한다. 보기가 「돌려 보기」를 넘나들 때 UI가 자리를 다시 고른다.
- **2 V15 `no-cover`가 키트 상자를 PhET 조작 부품·글자와 대 본다**(`uiCovers`): 토글·「고정 시점으로」·안내 글·「개념도」 상자 하나하나를 보이고 눌리는 리스너 노드(디스플레이의 25% 미만)와 보이는 글자에 대 보고, 가로·세로 모두 2 px 이상 겹치면 실패. 1280×800, 390×844, 390×740(폰 페이지 하나를 크기만 바꿈), 「고정」·「돌려 보기」, 처음 상태와 행의 `poses`(set·add·call·viewSet·click·reset, 같은 페이지에 차례로)마다. 키트가 숨긴 노드와 그 아래, 불투명도 0, 키트가 숨긴 노드를 품은 리스너 노드(끌 수 있는 장면 물체와 그 글자)는 뺀다. 행 옵션 `poses`, `phones`, `minPx`를 truth가 검사한다.
- **3 누름 통과**: 키트 상자·안내 글·「개념도」는 `pointer-events: none`, 토글 단추와 「고정 시점으로」만 누름을 받는다(라벨이 PhET 조작 부품 위에 있어도 막지 않음). V15 `popupState`는 토글 단추 쪽 값을 읽는다.
- **4 숨김**: `kit.isHidden( n, { inherited: true } )`(조상이 숨겨진 자손도, `hiddenIn`), `kit.hiddenOpacity( n )`(시뮬레이션이 준 불투명도), `match` 행이 숨긴 노드는 시뮬레이션이 다른 부모로 옮겨도 숨은 채로 남는다는 고정 시험(quantum CoinNode).
- **5 자기 2D 그림**: `kit.reveal( n, on )`(그 노드와 아래를 hide 행에서 풀어 바로 시뮬레이션 값으로 되돌림, isHidden false, off면 다음 apply에서 다시 숨김. orbitHide는 그대로). V15 눌림 상자는 「고정」에서 물체 자신의 노드가 **키트가 맡은 그림**(숨겼는데 장면이 되살린 것 또는 reveal)을 불투명도 1로 위에 그리고 그 칸을 누르면 잡히면 보이는 칸으로 센다(출력에 「own 2D art on top: N cells seen」). 그림이 아닌 등록 노드(FIX 5c의 뒤집기 단추)는 예전대로 판정.
- **6 상태 `call`의 `times: n`**: 같은 호출을 n번 잇달아(1~10000).
- **7 `kit.pictureColour( 노드 | 그림, 옵션 )`**(`kit3d/runtime/picture.mjs`, 순수 계산 `pixelColour`): 알파 200 이상, 휘도 40 이상, 선택 `whiteCut`, `stat` median(기본)·mean·darkHalf, `minCount`, 64 px로 그려 셈. 장면은 옮기지 않았다.

- 시험: `tests/kit3d/kit6.test.mjs`(KIT6 1a, 1b, 2a~2c, 3, 4a~4c, 5a, 5b, 6, 7a, 7b: 14개). `tests/kit3d/` 전부와 `tests/tools/`, `tests/theme/no-literals.test.mjs`, 다섯 시뮬레이션(bsshs-photoelectric, collision-lab, under-pressure, quantum-measurement, states-of-matter-basics)의 `tests/scenes/*/derive.test.mjs`를 두 묶음으로 돌려 74/74, 174/174 통과(작업 트리, 부하 17~30).
- 돌연변이 검사(`build/mutations-r6.mjs`: 고침 하나만 되돌리고 그 회차의 KIT6 시험을 돌린 뒤 파일을 되돌리고 sha256으로 확인, 31번, 모두 원래대로 돌아옴):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 `screenToggle`이 orbit 무시 | 1a, 1b(같은 읽기 함수) |
| 1 orbit 안 orbit 거절 없앰 / UI가 보기 전환 때 자리 안 고름 | 1a / 1b |
| 2 폰 상자 검사 없앰 / 1280 상자 검사 없앰 / poses 무시 | 2b / 2b / 2b |
| 2 숨긴 노드를 품은 리스너 제외 없앰 / minPx 0 / 글자 대상 없앰 | 2a / 2a / 2a |
| 2 pose click 검사 없앰 | 2c |
| 3 상자 `pointer-events:none` 없앰 / 단추 `auto` 없앰 | 3 / 3 |
| 3 popupState가 상자 값을 읽음 | KIT3 3a |
| 4 inherited 무시 | 4a, 4b(같은 함수) |
| 4 boot가 옵션을 넘기지 않음 / hiddenOpacity가 지금 값 | 4b / 4b |
| 4 match가 옮겨 간 노드를 놓아줌(가상 회귀) | 4c |
| 5 zero가 reveal 무시 / reveal이 바로 되돌리지 않음 | 5a, 5b / 5a, 5b |
| 5 reveal이 자식 목록 기억을 안 지움 / visible 행이 reveal 무시 | 5a / 5a |
| 5 자기 그림 칸 셈 없앰 / `__bsshsKit.revealed` 항상 false | 5b / 5b |
| 5 「키트가 맡은 그림」 범위 없앰 | FIX 5c |
| 6 times 무시 / times 검사 없앰 | 6 / 6 |
| 7 알파 기준 / darkHalf 반 자르기 | 7a / 7a |
| 7 휘도 기준 / 흰색 자르기 | 7a, 7b / 7a, 7b |
| 7 sRGB 변환 없앰 | 7b |

- 실제 재현(장면은 이 저장소 HEAD b76b61b 그대로, 키트만 이번 것, `build/`의 임시 truth로 시연, 부하 17~90):
  - bsshs-photoelectric V15 `no-cover`: HEAD truth는 **실패**(19건: 390×844 「돌려 보기」에서 「고정 시점으로」가 전압 화살표 단추, 안내 글이 「3.00 V」와 전압 슬라이더를 덮음; 390×740 「고정」에서 토글이 「최대 운동 에너지·정지 전압 보기」 체크 상자를, 「개념도」가 전압 슬라이더를 덮음 등). 장면 작업자 측정(`scene-work/bsshs-photoelectric/r5/measure-*.txt`)과 같은 상자다. 임시 truth(화면 0 `toggle.portrait`를 그래프 노드 `[3]` 위 `anchor { node: graph, place: above }`, dx 6, dy -112, 그 안 `orbit { corner: top-right }`)는 **통과**(수업 서랍 포함).
  - collision-lab V15 `no-cover`(임시 truth: 화면마다 「추가 데이터」 노드 `moreData`와 pose `{ name: more-data, click: moreData }`, 폰 높이 844만): HEAD 토글은 **실패**(화면 2·3 「돌려 보기」 1280에서 안내 글이 p_y 머리글과 0.15를 덮음), 화면 2·3에 `toggle.orbit { corner: top-left }`를 더하면 **통과**(32번 잼).
  - under-pressure V15 `hitbox`: 새 규칙을 끈 돌연변이에서 **gauge0 @gauges-over-panels 58.0%로 실패**(작업자 보고와 같음), 이번 키트로 **통과**(가장 나쁜 칸 2.70%, gauge0 0%, 자기 그림 269칸을 보이는 칸으로 셈).
- **8 (추가 요청) 픽셀 비율 바닥과 PhET 잡는 상자**: truth `quality: { minPixelRatio }`(0.5~3): 부하에서 품질 단계가 내려가도 픽셀 비율은 이 값(시작 비율이 상한) 아래로 내리지 않는다(그림자·세부는 그대로 내려감). V15 눌림 상자 `objects[].grabArea: { kind: "phet-bounds", node }`: 그 자식이 시뮬레이션 기준으로 보이는 동안 그 상자 안의 잡히는 칸을 보이는 칸으로 센다. 시험 KIT6 8a, 8b(시험 장면 변형 `grab-box`: 자석 노드의 마우스 영역을 그림보다 40 px 넓힘). 돌연변이 7번: 바닥 계산·boot 전달·quality 검사(8a), 상자 칸 셈·검사기 연결·grabArea 검사·「시뮬레이션 기준으로 보임」(8b) 모두 해당 시험만 실패. 재현: keplers-laws 시작 자세 hitbox(임시 truth로 자세 s0-start만) 54.3% 실패 → planet 행에 `grabArea { kind: "phet-bounds", node: "cue" }`면 통과(131칸), 일곱 자세 전체도 통과(가장 나쁜 칸 0.00%). 가벼운 묶음 시험(keplers-laws derive 포함) 181/181 통과.
- 하지 않은 것: energy-skate-park-basics의 손자 리스너 pickYield, projectile-motion의 겹친 목록 짝짓기(5회와 같은 이유). 390 선명도: 3D 캔버스의 픽셀 비율 상한은 토큰 `sim.scene.quality.maxPixelRatio` = 2이고 폰은 기기 픽셀 비율 3이라, 3D 층이 PhET 캔버스의 2/3 해상도로 그려진다(느릴 때 품질 단계가 더 낮춘다). 올리는 일은 `theme/tokens.json` 결정이라 이번 범위 밖이다.
- 주의: 새 `no-cover`는 예전보다 엄격하다. 장면 63개 전체는 이번 키트로 돌려 보지 않았으므로, 합친 뒤 V15 `no-cover`에서 새 실패(키트 상자가 PhET 글자·부품을 덮음)가 나올 수 있다.

## 3D 키트 보강 7회(2026-11-09, 6회를 받은 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(시연은 `build/`의 임시 truth). 고친 것(시험 이름 `KIT7 n`, API는 `kit3d/AGENTS.md` 13·16번과 「truth.json」):

- **1 「개념도」 자리**: 자리 블록(최상위·화면 `toggle`·`portrait`·`orbit`)의 `concepts { corner, dx, dy, fraction | anchor, maxWidth }`. 그 자리가 쓰이는 동안 표시는 토글 더미를 떠나 따로 놓이고(디스플레이 안, 내비게이션 막대 위로 올림, `maxWidth` 40~600은 표시 하나의 전체 폭), `concepts`가 없는 자리에서는 더미로 돌아간다(통째 자리 규칙). `extras: "beside"` 줄은 남은 폭 안에서 줄을 바꾼다: 토글 옆 한 줄에 들어가지 않는 상자는 두 줄로 접히지 않고 토글 위(위 모서리면 아래)의 자기 줄로 간다(디스플레이가 창보다 좁아도 디스플레이 안에서).
- **2 접는 세로 자리**: 세로 자리(`toggle.portrait`·그 안 `orbit`)의 `compact: true`. 안내 글과 더미 속 「개념도」가 「설명」 단추(`aria-label` 「안내 글과 개념도 표시 보기」, `aria-expanded`) 뒤로 접히고, 누름·Enter·Space로 펴고 접는다. 「돌려 보기」를 떠나면 다시 접힌다. 「고정 시점으로」와 「설명」은 한 줄. 넓은 자리에는 둘 수 없다(V14·view-switch가 1280에서 읽음).
- **3 V15 `no-cover`**: (a) 조상의 `clipArea` 밖으로 잘린 부분은 덮을 대상이 아니다(CCK 부품 상자에서 밀려 나간 부품). (b) 수업 서랍 열기 단추도 대상이다(「covers the drawer's open button」). (c) `--objects` 또는 행의 `objects: true`면 키트 상자를 장면이 등록한 3D 물체(키트 id 지도, 4 px 칸 4개 이상)와도 대 본다. 「설명」 단추도 잰다.
- **4 (남은 시간)** (a) `pickArea` 윤곽을 1 px로 그려 3 px 칸마다 OR로 모은다(칸 안에서 가장 많은 비어 있지 않은 id). (b) 상태·자세 `add`·`call`의 인자 `{ "$phet": "window.phet 아래 점 경로" }`(정적 enum 값, 예 `circuitConstructionKitCommon.ResistorType.DOLLAR_BILL`; DC는 `householdObjectGroup`, AC는 `circuitConstructionKitCommon.Resistor.ResistorType.DOLLAR_BILL`). 없는 경로는 오류.

- **5 (추가 요청) V16 자동 품질과 픽셀 비율 바닥**: `autoQuality`는 품질 단계가 오르고 픽셀 비율이 내려가야 통과였다. 그래서 truth `quality.minPixelRatio`가 시작 비율 이상인 장면(keplers-laws, 바닥 1, DSF 1)은 비율이 바닥에 머물러 늘 실패했다. 이제 바닥이 있으면 비율이 `min(시작 비율, 바닥)`에 머물러도 통과이고, 그 값 아래로 내려가면 실패다(`autoQualityCheck`, 보고에 `floor`·`heldAt`). 바닥이 없는 장면은 예전대로 비율이 내려가야 한다.
- 시험: `tests/kit3d/kit7.test.mjs`(KIT7 1a~1c, 2a~2c, 3a~3d, 4a, 4b, 5: 14개). `tests/kit3d/` 전부, `tests/tools/`, `tests/theme/no-literals.test.mjs`, 다섯 시뮬레이션(bsshs-photoelectric, bsshs-polarization, collision-lab, circuit-construction-kit-dc, quantum-measurement)의 `tests/scenes/*`를 세 묶음으로 돌려 129/129, 46/46, 95/95 통과(작업 트리 kit-r7, 마지막 키트).
- 돌연변이 검사(`build/mutations-r7.mjs`·`.json`, 작업 트리 안: 고침 하나만 되돌리고 KIT7 해당 회차 시험을 돌린 뒤 되돌리고 sha256으로 확인, 47번, 모두 원래대로 돌아옴):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 `concepts` 키 거절(모르는 키) | 1a, 1b(주입이 truth를 검사) |
| 1 maxWidth 범위 검사 없앰 / concepts 안 모르는 키 검사 없앰 / `screenConcepts` null | 1a / 1a / 1a |
| 1 UI가 concepts 무시 / 자기 자리 표시(data-own) 안 함 / maxWidth 무시 / 막대 위로 올림 없앰 / 더미 폭이 자기 자리 표시를 덮어씀 | 1b / 1b / 1b / 1b / 1b |
| 1 beside 줄바꿈 없앰 / 줄 최대 폭(디스플레이 안) 없앰 / 상자 폭을 토글 옆 폭으로 되돌림 | 1c / 1c / 1c |
| 2 compact 참거짓 검사 / 세로 자리 검사 없앰 | 2a / 2a |
| 2 접기 없앰 / 「설명」 누름 무시 / 안내 글 접기 없앰 / 「개념도」 접기 없앰 / aria-expanded 없앰 / 「돌려 보기」 떠날 때 다시 접기 없앰 / 빈 단추 줄 숨김 없앰 | 2b ×7 |
| 2 uiCovers·uiExtrasFit가 「설명」 단추를 안 봄 | 2c / 2c |
| 3 clipArea 자르기 없앰 / clipArea 모으기 없앰 | 3a / 3a |
| 3 서랍 단추 대상 없앰 | 3b |
| 3 물체 칸 셈 없앰 | 3c, 3d(같은 함수) |
| 3 등록 안 된 물체(id 0)도 셈 / 2D에서도 셈 / `--objects` 읽기 없앰 / 행 `objects` 검사 없앰 | 3c / 3c / 3c / 3c |
| 3 coverPass 연결 없앰 / 행 `objects` 무시 | 3d / 3d |
| 4 add·call `$phet` 검사 없앰 / 점 경로 검사 없앰 / add·call 실행이 `$phet` 무시 / 없는 경로 오류 없앰 | 4a ×6 |
| 4 윤곽을 칸마다 한 표본 / idMapFor가 fine 안 넘김 / OR 대신 칸 첫 표본 | 4b / 4b / 4b |
| 5 예전 식으로 되돌림 / truth 바닥을 넘기지 않음 / 바닥에 머묾 허용 없앰 / 바닥 아래 검사 없앰 / 단계 오름 검사 없앰 | 5 ×5(바닥 없는 대조 시험 `V16 on the fixture`는 다섯 번 모두 통과) |

(처음 넣은 「잘린 상자가 minPx보다 작으면 뺌」 줄은 어떤 시험도 실패시키지 못해 지웠다: 잘려 나간 상자는 뒤집힌 상자라 겹침 계산에서 이미 0이다.)

- 실제 재현(장면은 이 저장소 HEAD ab8f759 그대로, 키트만 이번 것, 임시 truth는 `build/kit-r7-edit-*.mjs`, 수업 서랍 포함, 390은 deviceScaleFactor 1 사진):
  - bsshs-photoelectric 390 「고정」: HEAD truth의 「개념도 · 수와 속도는 줄인 그림」은 토글 옆 119 px에서 두 줄로 접혀 그래프 아래 테두리에 걸렸다. 새 키트에서는 한 줄로 토글 위에 올라가 그래프 눈금 숫자를 덮어 V15 `no-cover`가 **실패**(844·740 모두, 「covers PhET text "-2"」 등). 임시 truth `portrait.concepts { corner: bottom-right, dx: 6, anchor: { node: graph, place: above, gap: -31 } }`(그래프 제목 줄 오른쪽 빈칸)는 **통과**.
  - bsshs-photoelectric 390 「돌려 보기」: HEAD 블록(토글 + 「고정 시점으로」 + 안내 글 + 「개념도」) 216×172 px → `portrait.orbit.compact: true`면 176×102 px(토글 + 「고정 시점으로」·「설명」 한 줄). `no-cover`(`--objects` 포함)·`view-switch` **통과**. 시험 삼아 `orbitView.portrait { zoom: 1.35, targetX: -150, targetY: -40 }`이면 장치가 약 180×200 px로 커진다(장면 작업자 몫).
  - bsshs-polarization 390 「고정」: HEAD truth는 `--objects`로 **실패**(「개념도」가 편광판 1·2의 3D를 덮음, 844·740). 임시 truth(화면 0 `portrait.concepts { corner: bottom-left, dx: -20, anchor: { node: measurementPanel, place: below, gap: 6 } }`)는 `no-cover`·`--objects` 모두 **통과**. 광원은 등록 물체가 아니라 `--objects`가 보지 않는다.
  - circuit-construction-kit-dc: HEAD 빌드는 예전·새 `no-cover` 모두 통과(장면 작업자가 이미 토글을 옮겼다). 잘린 부품 오탐은 시험 KIT7 3a가 실제 CCK 빌드에서 재현한다(토글을 잘린 부품 위에 두면 예전 검사는 그 부품을 보고, 새 검사는 안 봄).
  - keplers-laws V16(새 검사, DSF 1): `autoQuality` 단계 0 → 2, 비율 1 → 1(바닥 1)로 **통과**(V16 전체 통과). 같은 값을 예전 식으로 보면 실패다.
  - energy-skate-park-basics V15 `hitbox`: 새 키트로 통과, 가장 나쁜 칸 0.78%(빌드 폴더의 HEAD 키트 빌드는 1.54%, 그 빌드는 마지막 장면 커밋보다 한 시간 앞섬).
- 주의(합칠 때): (1) bsshs-photoelectric의 지금 truth는 새 키트에서 V15 `no-cover`가 실패한다(줄바꿈 고침의 결과, 예전에는 검사가 못 보던 결함). `portrait.concepts`를 넣어야 한다. (2) 수업 서랍 단추가 대상이 되어 서랍이 있는 14개 시뮬레이션에서 새 `no-cover` 실패가 나올 수 있다(photoelectric·polarization 시연 페이지는 통과). (3) `--objects`는 기본이 아니다. 4 px 칸 4개 기준이라 물체 가장자리에서 실행마다 결과가 갈릴 수 있다(polarization 화면 1 740 토글과 광원이 4칸으로 한 번 보고, 한 번 통과).

## 3D 키트 보강 8회(2026-11-09, 7회를 받은 장면 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`·`tests/tools/`만 고쳤고 장면 파일은 손대지 않았다(시연은 `build/`의 `kit-r8-` 임시 파일). 고친 것(시험 이름 `KIT8 n`, API는 `kit3d/AGENTS.md` 17번·「장면 모듈」·「truth.json」):

- **1 `tools/inject-scene.mjs`는 입력을 다시 쓰지 않는다**: `--out <파일>`이 없거나 입력과 같은 파일(같은 경로, 다른 철자, 심볼릭 링크, 대소문자만 다른 경로 = 같은 inode)이면 종료 코드 2로 거절한다. 이미 장면이 든 입력(`id="bsshs-scene-kit"` 또는 장면 블록 표시)도 종료 코드 2로 거절한다(장면 위에 장면이 쌓이던 fx-r11 사고). 저장소 안 호출(`site/build-site.mjs`, `tools/verify.mjs`, `tests/drawer/layout-shrink.test.mjs`)은 이미 `--out`을 쓴다. 시험 `tests/tools/inject-scene.test.mjs`(4개).
- **2 장면 훅 `afterCamera( kit, dt )`**: 매 프레임 `update` 다음, 그 프레임의 카메라를 놓고 따라가기를 마친 뒤, 그리기 바로 앞(`dt` 초). 카메라 행렬(`matrixWorld`·역행렬)도 그때 이미 그 프레임 값이다(`placeCamera`가 갱신). 던지면 그 화면만 2D와 경고 한 줄. 시험 KIT8 2a, 2b.
- **3 `kit.idRender( { step, fine, region, only, classOf } )`·`kit.idAt( x, y )`**: 키트 id 버퍼(V15 `pickMap`과 같은 칸·이름·주인 규칙)를 지금 카메라로 그린 읽기 전용 지도와 한 점의 id. `region`은 카메라 view offset으로 그 창만 그리고(전체를 그린 것과 같은 칸, 격자 비율이 화면 비율과 달라도 카메라 비율 유지), `classOf`는 장면 자기 분류. id 그림 안에서 그림자를 그리지 않는다(`shadowMap.needsUpdate`·`autoUpdate` 그대로). 시험 KIT8 3a, 3b.
- **4 V15 `no-cover` 물체 검사(`--objects`, 행 `objects: true`)**: (a) 「설명」 단추가 보이면 펼친 상자(안내 글·「개념도」)도 3D 물체와 대 보고 다시 접는다(출력 「@start (설명 open): caption … covers 3D object …」). (b) 판정을 칸 수에서 **면적**으로: 상자 창마다 1 px id 지도(`pickMap( 1, undefined, region )`)에서 물체 면적을 세고 상자 가장자리에 걸친 픽셀은 걸친 만큼만 센다. 64 px²(= 4 px 칸 4개) 이상이면 실패. (c) 재기 전에 「돌려 보기」 카메라가 멈출 때까지(최대 240 프레임) 키트 프레임을 그린다. 시험 KIT8 4a~4c.
- **5 truth `orbitView.pitchMin`·`pitchMax`**(최상위·화면·portrait 블록): 「돌려 보기」 끌기의 위아래 각도 범위(키트 범위 -0.25~1.3 안, 그 화면에서 쓰이는 범위의 pitchMin < pitchMax). 처음 pitch도 그 안으로 맞춘다. 시험 KIT8 5a, 5b.

- 시험: `tests/kit3d/kit8.test.mjs`(KIT8 2a, 2b, 3a, 3b, 4a~4c, 5a, 5b: 9개)와 `tests/tools/inject-scene.test.mjs`(4개). 작업 트리 kit-r8에서 `tests/kit3d/` 전부(묶음 여럿으로, 부하 8~14), `tests/tools/` 전부, `tests/theme/no-literals.test.mjs`, `tests/drawer/layout-shrink.test.mjs`(14/14), 네 시뮬레이션(bsshs-photoelectric, bsshs-polarization, bsshs-compton, quantum-measurement)의 `tests/scenes/*` 통과. 장면 truth 61개는 새 검사로도 모두 유효.
- 돌연변이 검사(`build/kit-r8-mutate.mjs`와 `build/kit-r8-m{1..5}.json`·`.results.txt`, 작업 트리 안: 고침 하나만 바꾸고 해당 시험 파일을 돌린 뒤 되돌리고 sha256으로 확인. 바깥 시간 제한으로 끊긴 실행이 파일을 바꾼 채 남긴 일이 한 번 있어(되돌림 확인 후) 실행기가 원본을 따로 두고 다음 실행 때 되돌리게 했다. 모두 원래대로 돌아옴):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 `--out` 필수 검사 없앰 | inject-scene「without --out」 |
| 1 입력=출력 검사 없앰 / inode 비교 없앰 | inject-scene「--out naming the input itself」 / 같음 |
| 1 장면 든 입력 거절 없앰 / `#bsshs-scene-kit` 확인 없앰(표시만) | inject-scene「already carries a scene」 / 같음 |
| 2 afterCamera 안 부름 | 2a, 2b(같은 호출) |
| 2 afterCamera를 카메라 놓기 앞으로 / dt를 ms로 | 2a / 2a |
| 2 화면별 catch 없앰(키트 전체가 떨어짐) | 2b |
| 2 `placeCamera`가 카메라 행렬을 갱신하지 않음 | 2a, 3a(afterCamera의 idAt) |
| 3 region 안 넘김 / view offset 없음 / view offset 비율을 격자 비율로 둠 / view offset 안 지움 / 창 원점 없앰 | 3a ×5(view offset 안 지움은 3b도) |
| 3 `at()` 범위 검사 없앰 / classOf 무시 / 분류 값 검사·step·fine·region·classOf 형·only 검사 없앰 / 떠난 화면 kit 검사 없앰 | 3a ×9 |
| 3 id 그림 안 그림자 멈춤 없앰 / 그림자 상태 되돌림 없앰 | 3b / 3b |
| 4 「설명」 펼친 검사 없앰 / 「설명」 누르지 않음 | 4a / 4a |
| 4 걸친 만큼 대신 픽셀 통째 / 4 px 칸으로 되돌림 / 기준을 px²가 아닌 px로 / `pickMap` region 무시 | 4b ×4 |
| 4 카메라 멈추기 없앰 | 4c |
| 5 끌기가 키트 범위로 자름 / boot가 범위를 안 넘김 / 처음 pitch 안 맞춤 | 5b ×3 |
| 5 orbitViewFor가 portrait 값 무시 / portrait 키 거절 | 5a, 5b(같은 함수·주입 검사) |
| 5 범위 검사·순서 검사·쓰이는 범위 검사·최상위 수 검사 없앰 | 5a ×4 |

(4a의 돌연변이 두 개는 4a만, 4b·4c의 다섯 개는 4b·4c만 돌렸다(4a 한 번에 약 3분). 처음 짠 3b는 그림자 상태 되돌림이 이미 needsUpdate를 지켜 「멈춤 없앰」을 못 잡아서, 그림 호출 수(id 메시 하나 = 1)로 바꿨다. 「aspect를 격자 비율로」는 step 2(1280 = 640칸, 비율 같음)에서 못 잡아 step 3과 투영 일치(1e-3 px)로 바꿨다.)

- 실제 재현(장면은 이 저장소 HEAD 386c3bf 그대로, 키트만 이번 것):
  - bsshs-photoelectric(수업 서랍 포함, `build/kit-r8-pe-3d.html`) `--only no-cover --objects`: 7회 검사는 **통과**(접힌 상자만 봄). 8회 검사는 **실패** 「screen 0 orbit 390x844 @start (설명 open): caption [26,163,242,194] covers 3D object "cathode" (4 cells of 4 px); screen 0 orbit 390x740 @start (설명 open): caption [47,157,263,188] covers 3D object "supply" (5 cells of 4 px)」. 장면 작업자 몫(펼친 안내 글 자리).
  - bsshs-polarization(수업 서랍 포함) `--objects` 두 번: 두 번 모두 **통과**, 화면 1 390×740 고정·돌려 보기 상자 안 물체 면적 0 px²(두 번 같음, 카메라 멈춤 확인). HEAD truth는 7회 메모의 토글 자리에서 이미 옮겨져 있어 실행마다 갈리던 경우가 지금은 재현되지 않는다. 가장자리 안정성은 KIT8 4b가 직접 잰다.
  - bsshs-compton 390×844 「돌려 보기」 위로 300 px 끌기: HEAD truth는 pitch -0.25에서 보이는 등록 물체가 detector 2칸·arm 1칸(4 px 칸)뿐이다. 임시 truth `orbitView.portrait.pitchMin: 0.05`면 pitch가 0.05에서 멈추고 detector 30·recoilArrowOn 2·electron 2·arm 1칸이 보인다(tube는 여전히 0, 값은 장면 작업자가 고른다). 덧붙여: compton의 portrait `yaw` 1.7은 키트 끌기 한계 ±1.35 밖이라 첫 끌기에서 yaw가 1.35로 뛴다.
- 주의(합칠 때): (1) 새 `no-cover --objects`는 펼친 「설명」 상자도 보므로 compact 자리를 쓰는 장면(bsshs-photoelectric 등)에서 새 실패가 나온다. (2) 저장소 밖 안내문(오케스트레이션 브리프의 「Re-inject (inject-scene …)」)에 `--out` 없는 호출이 있으면 이제 종료 코드 2로 멈춘다. (3) 키트 API는 더하기만 했다(`pickMap`의 세 번째 인자 region, `kit.idRender`·`kit.idAt`, 장면 `afterCamera`, truth `pitchMin`·`pitchMax`).

## 3D 키트 보강 9회(2026-11-09, 옆으로 눕힌 폰)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다. 고친 것(시험 이름 `KIT9 n`, API는 `kit3d/AGENTS.md` 「truth.json」의 no-cover 행):

- **1 V15 `no-cover`가 옆으로 눕힌 폰을 잰다**: 세워 든 390×844·390×740 다음에 844×390·740×360(`LANDSCAPE_PHONES`)을 같은 폰 페이지(터치, DPR 3: `viewportFor`·`openSim`·`openScenePage`의 `mobile`, 600 px 규칙만으로는 844 폭이 DPR 1 데스크톱 창이 된다)에서 크기만 바꿔 같은 검사(디스플레이 안·내비게이션 막대 밖, 조작 부품·글자, 수업 서랍 단추, `--objects`면 3D 물체와 펼친 「설명」)를 한다. 그 크기에서는 디스플레이가 세로로 길지 않아 넓은 자리(`toggle`)가 쓰이고, 서랍 단추는 창 오른쪽 가운데에 있다. 행 옵션 `landscape: [ [ 너비, 높이 ], … ]`(옆으로 눕힌 크기: 높이 300 이상, 너비 > 1.15 × 높이, 너비 1024 미만, 빈 목록 불가)가 기본 목록을 바꾸고, `phones`는 예전처럼 세운 390 폭의 높이다. `check-scene-ops --phones portrait|landscape`는 한쪽만 돈다(기본 `all`). 결과의 no-cover 행에 `phone: { sizes, dpr, touch }`. 시험 KIT9 1a~1c.
- **2 (3순위) `toggle.landscape`: 옆으로 눕힌 폰의 토글 자리**: 세로로 길지 않고 디스플레이 높이 500 px 이하(`LANDSCAPE_MAX_HEIGHT`, `isLandscapePhone`, `displayForm`)이면 최상위·화면 `toggle`의 `landscape` 블록(`portrait`와 같은 모양: corner·dx·dy·fraction·anchor·extras·concepts·compact·그 안 `orbit`, 중첩 불가)이 자리다. 없으면 넓은 자리 그대로(지금 장면 61개 모두 그대로). `compact`는 portrait·landscape 자리와 그 `orbit`에 둘 수 있다. 창 크기가 바뀌어 형태가 바뀌면(눕힘 ↔ 세움 ↔ 데스크톱) 자리를 다시 고른다. 시험 KIT9 2a~2c.
- 시험: `tests/kit3d/kit9.test.mjs`(KIT9 1a~1c, 2a~2c). 1순위 커밋 때 작업 트리 kit-r9에서 `tests/tools/` 전부와 가벼운 `tests/kit3d/`·`tests/theme/no-literals.test.mjs` 95/95, kit6 16/16(KIT6 2b의 통과 수 12 → 20: 크기 다섯 개), kit7 13/13, kit8 10/10, kit9 3/3, kit3 21/21, kit4 31/31, kit5 16/16, kitfix·hitbox 23/23, dynamic 10/10, browser 12/12(V15 on the fixture 포함), 네 시뮬레이션의 `tests/scenes/*` 84/84 통과(파일 하나씩). 3순위(`toggle.landscape`) 커밋 때 다시: 가벼운 묶음 95/95, kit9·kit5 22/22, kit6·kit3 37/37, kit7·kit4 44/44, kit8·kitfix 23/23, hitbox·dynamic 20/20, browser 12/12, 네 시뮬레이션 84/84(두 파일씩), 장면 truth 61개 모두 유효.
- 돌연변이 검사(`build/kit-r9-mutate.mjs`와 `build/kit-r9-m1.json`·`.results.txt`, 작업 트리 안: 고침 하나만 바꾸고 kit9 시험 파일 전체를 돌린 뒤 되돌리고 sha256으로 확인, 원본은 실행 전에 따로 두어 끊긴 실행도 다음 실행이 되돌림. 12번 모두 원래대로 돌아옴):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 기본 목록에서 옆으로 눕힌 크기 뺌(`phoneSizes` all = 세운 것만) | 1a, 1c |
| 1 `landscape` 고르기 무시 / 행 `landscape` 무시 / `--phones` 값 검사 없앰 | 1a, 1b / 1a / 1a |
| 1 검사가 `--phones`를 무시(늘 all) / 기본을 portrait로 | 1b / 1c |
| 1 폰 페이지 `mobile: false` / `page-control`이 mobile 안 넘김 / `scene-page`가 mobile 안 넘김 | 1b / 1b / 1b |
| 1 `viewportFor`가 mobile 무시 | 1a, 1b |
| 1 truth `landscape` 검사 없앰 / 옆으로 눕힘(너비 > 1.15 × 높이) 검사 없앰 | 1a / 1a |
| 2 `displayForm`이 landscape를 안 줌 / 높이 한도를 10000으로 / `screenToggle`이 landscape 키 무시 | 2a, 2b, 2c / 2a, 2b / 2a, 2b, 2c |
| 2 UI가 형태 대신 세로 여부만 넘김 / UI가 세로 여부가 바뀔 때만 자리를 다시 고름 | 2b, 2c / 2b, 2c |
| 2 `landscape` 블록 검사 없앰 / 아는 키에서 뺌 / 중첩 검사 없앰 / landscape 자리의 compact 거절 | 2a / 2a, 2b, 2c(주입이 truth를 거절) / 2a / 2a, 2b |

(2의 돌연변이 9개는 `--test-name-pattern "KIT9 2"`로 돌렸다(`build/kit-r9-m2.json`·`.results.txt`). 1의 시험은 landscape 키를 쓰지 않는다. 「높이 한도 10000」에서 2c는 통과: 2c는 폰 크기만 잰다.)

- 실제 재현(장면은 이 저장소 HEAD 835a48e 그대로, 키트만 이번 것, `build/bsshs-compton-3d.html`, 수업 서랍 포함): `--only no-cover --phones portrait`(예전 검사와 같은 크기)는 **통과**, `--phones landscape`는 **실패** 「screen 0 fixed 844x390 @start: seg [650,174,826,226] covers PhET control "slider" [502,153,660,176]; … seg [650,174,826,226] covers the drawer's open button "수업 서랍" [800,144,844,246]; screen 0 orbit 844x390 @start: … caption [610,87,826,118] covers PhET control "slider" [502,103,660,126]; …」(740×360도 같은 꼴). QA 사진의 두 결함(안내 글이 입사 에너지 슬라이더 위, 「2D」가 수업 서랍 단추 밑)이 이름으로 나온다.
- 가로 폰 일괄 검사(2순위, 장면은 고치지 않음): 장면 61개 모두 `--only no-cover --phones landscape --objects`(두 개씩, 메인 build/의 HEAD 빌드). `--objects` 없이(같은 실행에서 물체 줄을 뺀 것; `--objects`는 줄을 더하기만 한다) **35 통과, 26 실패**, `--objects`로 24 통과, 37 실패. 전체 표와 한 줄 원인은 저장소 밖 오케스트레이션 폴더의 `landscape-sweep.md`. 흔한 원인은 하나다: 가로 폰 자리가 없어 1280×800에 맞춘 넓은 자리의 px 오프셋이 높이 360~390의 디스플레이에서 조작 부품·글자·수업 서랍 단추(bending-light, bsshs-compton, models-of-the-hydrogen-atom)·3D 물체 위에 놓인다 → 3순위 `toggle.landscape`. 키트만 바꾼 bsshs-compton(HEAD truth, `build/kit-r9-compton-head-3d.html`)은 메인 빌드와 같은 22줄, 임시 truth `screens[0].toggle.landscape { corner: top-left, dy: 44, orbit { …, compact: true } }`(`build/kit-r9-compton-A-3d.html`)는 조작 부품·글자·서랍 줄이 없고 `--objects` 줄 3개(펼친 안내 글과 740×360 토글이 X선 관 위)만 남는다(장면 작업자 몫). collision-lab·wave-interference·waves-intro는 한 번에 12~16분 걸려(부하 20~37) 10분 제한 밖에서 따로 돌렸다.
- 주의(합칠 때): (1) V15 `no-cover`가 기본으로 가로 폰 두 크기를 더 재므로 `npm run verify`의 V15가 위 26개 장면에서 실패한다(장면에 `toggle.landscape`를 넣을 때까지). (2) no-cover 한 번이 크기 다섯 개가 되어 길어진다(KIT6 2b 통과 수 12 → 20; collision-lab 등은 10분 넘음). (3) 키트 API는 더하기만 했다: truth `toggle.landscape`, no-cover 행 `landscape`, CLI `--phones`, `viewportFor`·`openSim`·`openScenePage`의 `mobile`, no-cover 결과의 `phone`.

## 3D 키트 보강 10회(2026-11-10, 9회 가로 폰 작업자 요청 반영)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(시연은 메인 `build/`의 `kit-r10-` 임시 파일과 작업 트리 `build/r10-scenes/`의 임시 truth). 고친 것(시험 이름 `KIT10 n`, API는 `kit3d/AGENTS.md` 「truth.json」의 toggle·orbitView·no-cover 행):

- **1a V15 `no-cover`가 펼친 「설명」 상자도 조작 부품·글자와 잰다**: compact 자리에서 「설명」을 펼친 뒤 접힌 상자와 같은 검사(폰 크기에서는 디스플레이 안·내비게이션 막대 밖, 조작 부품·글자·수업 서랍 단추, `--objects`면 3D 물체)를 하고, 펼쳐서 새로 생긴 줄만 「(설명 open)」으로 적는다. 예전에는 `--objects`일 때 물체만 쟀다. 성공 문구는 늘 「(N with 「설명」 open)」. 시험 KIT10 1a.
- **1b 토글 자신을 내비게이션 막대와 잰다**(`uiExtrasFit`): 막대 위에 있으면서 0.5 px 넘게 막대로 내려온 토글은 「seg [..] dips N px into the navigation bar [..] (sit clear of it or on it)」. 아랫변이 막대 가운데를 넘은 토글(일부러 막대 위에 놓은 collision-lab·projectile-motion, 390 폭에서 막대보다 큰 bsshs-laser 자리)은 세지 않는다(처음에 「토글 가운데가 막대 안」으로 했더니 막대가 20 px인 390 폭에서 KIT3 3b의 laser 자리가 걸려 바꿨다). 1280에서도 잰다. 시험 KIT10 1b.
- **1c 아래 모서리 `concepts`가 막대 위로 들어 올려질 때 1 px(`NAV_GAP`) 띄운다**: 딱 붙이면 DPR 3 폰 페이지의 장치 픽셀 맞춤으로 막대에 걸쳐 「overlaps the navigation bar」가 났다. 시험 KIT10 1c(dy 0·3, 390×844·390×740·844×390·740×360·1280×800).
- **1d `check-scene-ops --screen <n>`**: 모든 화면을 도는 조작(no-cover, hitbox, reset-all, pause, zoom, resize)을 장면 화면 n에서만, 다른 화면에 묶인 행(`screen`)은 건너뜀. 없는 화면 번호는 오류(종료 코드 2). 보고서에 `screen`, no-cover 결과에 잰 화면 `screens`. 장면 고칠 때 시간 줄이기용이고 검증 실행이 아니다. 시험 KIT10 1d.
- **2 자리 블록 `maxWidth`(40~600 px)**: 그 자리가 쓰이는 동안 토글 옆에 쌓이는 안내 글과 「개념도」 표시(자기 자리 `concepts`가 없을 때)의 최대 폭(상자 전체). 넘치면 줄을 바꾼다. compact의 펼친 상자도 같다. 단추 폭은 그대로. 시험 KIT10 2a, 2b.
- **3 자리 블록 `size: "small"`**: 토글 단추 세 개가 각각 44 px 정사각형(「돌려 보기」 두 줄), 토글 약 138×50(보통 176×52). 터치 크기 44 px 이상 유지. 시험 KIT10 3a, 3b.
- **4 truth `orbitView.zoomPivot { x, y }`**(최상위·화면·portrait 블록): 처음 zoom z0보다 확대하면 바라보는 점이 도는 중심에서 이 점으로 1 - zoom/z0만큼 옮겨 가 그 점이 화면에서 제자리(1 px 안)에 있다. 멀어지면 도는 중심 그대로, 돌기와 함께 서서히 들어오고 나간다. 시험 KIT10 4a, 4b.

- 시험: `tests/kit3d/kit10.test.mjs`(KIT10 1a~1d, 2a, 2b, 3a, 3b, 4a, 4b: 10개). 작업 트리 kit-r10에서 `tests/kit3d/` 파일 하나씩(`--test-concurrency=1`, 부하 9~16): browser 12, core 9, dynamic-derive 1, dynamic 10, gating 7, hitbox 10, kit10 10, kit3 21(아래 1b 규칙 고친 뒤 다시), kit4 31, kit5 16, kit6 16, kit7 13, kit8 10, kit9 6, kitfix 13, phase2 3, sim 5 모두 통과, `tests/tools/` 전부와 `tests/theme/no-literals.test.mjs` 70/70, 네 시뮬레이션(bsshs-photoelectric, bsshs-polarization, bsshs-compton, quantum-measurement)의 `tests/scenes/*` 84/84, 장면 truth 61개 모두 유효.
- 돌연변이 검사(`build/kit-r10-mutate.mjs`와 `build/kit-r10-m1.json`·`kit-r10-m1b.json`·`kit-r10-m4.json`·`.results.txt`, 작업 트리 안: 고침 하나만 바꾸고 해당 KIT10 시험을 돌린 뒤 되돌리고 sha256 확인. 33번 모두 원래대로 돌아옴. 1b는 규칙을 고친 뒤 m1b로 다시 돌렸다. 첫 m4 실행은 앞 실행이 남긴 백업으로 truth.mjs를 되돌려 버려 무효로 하고, 백업을 매번 지우게 고친 뒤 다시 돌렸다):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1a 펼친 검사에서 uiCovers 뺌 / 펼친 검사를 objects일 때만 | 1a / 1a |
| 1b 토글-막대 검사 없앰 / 「막대 가운데를 넘음」 예외 없앰 / 예외를 옛 규칙(토글 가운데)으로 / 닿음 허용 0.5 → 0 | 1b ×4 |
| 1c placeConcepts의 NAV_GAP 없앰 | 1c |
| 1d `--screen` 값 검사 없앰 / 없는 화면 거절 없앰 / no-cover 폰 고리·1280 고리를 모든 화면으로 / entriesFor가 무시 / 다른 화면 행 건너뛰기 없앰 | 1d ×6 |
| 2 maxWidth 검사 없앰 / 아는 키에서 뺌 / UI가 maxWidth 무시 / 단추까지 좁힘 | 2a / 2a, 2b(주입이 truth 거절) / 2b / 2b |
| 3 size 검사 없앰 / data-size 늘 normal / small 단추 정사각형 없앰 / small 단추 36 px | 3a / 3b / 3b / 3b |
| 4 boot가 zoomPivot 무시 / 당김을 z0에서 자르지 않음 / 당김을 서서히 하지 않음 | 4b / 4b / 4b |
| 4 orbitViewFor가 zoomPivot 뺌 / portrait 값 무시 / 검사 없앰(최상위·portrait) / portrait에서 거절 / 아는 키에서 뺌 | 4a, 4b / 4a / 4a ×2 / 4a / 4a, 4b |

- 실제 재현(장면은 HEAD 9c7d167 그대로, 키트만 이번 것, `build/kit-r10-<id>-3d.html`, 시험 범위 id는 수업 서랍 포함). 「전」은 9회 검사가 보던 줄(접힌 상자 줄 = 이번 출력에서 「(설명 open)」·「dips」 줄을 뺀 것), 「후」는 이번 검사:
  - `--only no-cover --phones landscape`: bsshs-compton 전 0 → 후 7줄(740×360·844×390 「돌려 보기」 펼친 안내 글이 입사 에너지 슬라이더 위), under-pressure 0 → 4, gravity-and-orbits 0 → 7, bsshs-laser 0 → 7, collision-lab(`--screen 0`) 0 → 12, geometric-optics(`--screen 0`) 0 → 1. 모두 「(설명 open)」 조작 부품·글자 줄.
  - molecules-and-light 0 → 2 「screen 0 fixed 844x390 @start: seg [422,312,598,364] dips 5 px into the navigation bar」(740×360은 4.6 px).
  - diffusion 임시 truth(`toggle.landscape.concepts.dy` 20 → 0): 9회 키트·검사 2줄 「overlaps the navigation bar」 → 이번 키트·검사 통과.
  - faradays-electromagnetic-lab(`--objects`): HEAD truth 화면 3 6줄·화면 4 10줄(펼친 「개념도」가 eCoil·wheel·magnet 위) → 임시 `toggle.landscape(.orbit).maxWidth: 120`이면 물체 줄 0, 대신 좁고 길어진 상자가 왼쪽 위 「DC 전원」 패널 위(화면 3 4줄, 화면 4 7줄). 자리는 장면 작업자 몫.
  - energy-skate-park 화면 2(`--objects`): HEAD 「caption … covers 3D object "supports" (19 cells)」 → 임시 `maxWidth: 120`이면 supports 줄 0, 대신 두 줄이 된 안내 글이 「그리드」 체크 상자 위(2줄). 자리는 장면 작업자 몫.
  - bsshs-semiconductor 화면 1(`--objects`): HEAD도 임시 `size: "small"`도 740×360 줄 0(남은 1줄은 예전부터 있던 1280 「caption covers scope」). 9회 메모의 브리지 정류 모드는 no-cover 자세가 아니라 재지 못했다. small 토글 크기(138×50 이하, 버튼 44×44 이상)는 KIT10 3b가 잰다.
  - bsshs-compton 390×844 「돌려 보기」 확대(`build/probe-compton.mjs`, 임시 truth `orbitView.portrait.zoomMin: 1.2`): pivot 없이 zoom 2.4 → 1.8·1.4면 등록 물체 10개 중 화면 안 0개(도는 중심 y -600을 향해 다가감), `zoomPivot: { x: 16, y: 251 }`(「고정」에서 잰 물체들 가운데)을 더하면 1.8·1.4 모두 10개(바라보는 점 y -387·-245). 값은 장면 작업자가 고른다.
- 주의(합칠 때): (1) 펼친 「설명」 검사와 토글-막대 검사 때문에 compact 자리를 쓰는 장면과 molecules-and-light의 V15가 새로 실패한다. (2) 키트 API는 더하기만 했다: 자리 블록 `maxWidth`·`size`, `orbitView.zoomPivot`, CLI `--screen`, no-cover 결과 `screens`, 보고서 `screen`, `NAV_GAP`.

## 3D 키트 보강 11회(2026-11-10, 10회 적용 일괄 검사와 QA 14회)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(재현은 작업 트리 `build/`의 임시 페이지와 임시 truth). 고친 것(시험 이름 `KIT11 n`, `tests/kit3d/kit11.test.mjs`):

- **1 V15 `no-cover` 거짓 통과**: `uiCovers`가 키트가 숨긴 노드를 품은 리스너 노드에서 크기를 보지 않고 멈췄다. molecules-and-light는 트리의 두 번째 노드가 디스플레이 전체를 덮는 놀이 영역 끌기 층(숨긴 광자 발사기를 품음)이라 451개 노드 중 2개만 걷고 PhET 조작 부품·글자를 0개 쟀다. 이제 그런 노드의 디스플레이 위 부분이 디스플레이의 25%(`COVER_MAX_CONTROL_SHARE`) 이하일 때만(장면 물체: 상자가 화면 밖으로 길게 뻗은 generator의 물레방아 묶음 포함) 멈추고, 더 크면 조작 부품으로 세지 않고 그 안으로 내려간다. 시험 KIT11 1a(molecules-and-light 모양의 가짜 트리: 층 아래 「자외선」 글자·단추는 잡히고, 층 자신과 작은 물체(「N」 글자 포함)는 빠짐).
- **1 (이어서) 경로를 따라 잰 상자**: 큰 층 안으로 내려가자 부모가 둘인 노드(masses-and-springs 콤보 상자의 「지구」 항목: 버튼과 숨은 목록에 같이 든 노드)가 `globalBounds`(첫 부모, 숨은 목록 쪽)로 재져 화면 왼쪽 위 토글 밑에 있는 것처럼 나왔다. 이제 걸어 내려온 경로의 행렬로 상자(와 clipArea)를 잰다. 시험 KIT11 1b(가짜 트리).
- **1c·1d (조정자 추가) 더 작은 폰**: no-cover 폰 크기에 세운 375×667(`PORTRAIT_PHONES`, 키트의 세로 규칙 높이 > 1.15 × 폭에 드는 390보다 좁은 폰)과 눕힌 667×375·568×320(`LANDSCAPE_PHONES`, 키트의 `isLandscapePhone`이 이미 눕힌 폰으로 보던 크기)을 더했다. 기본 순서 390×844·390×740·375×667·844×390·740×360·667×375·568×320. 행의 `phones`(390 폭 높이)는 예전처럼 세운 쪽 전체를 바꾼다(장면 61개 중 `phones`·`landscape`를 쓰는 행은 없다). QA 15회가 그 크기에서만 가린 것을 찾았다(energy-forms-and-changes, molecules-and-light). 시험 KIT11 1c(목록과 키트 `displayForm`이 맞는지), 1d(폰 자리를 재설정 단추 위에 둔 토글이 375×667·667×375·568×320에서 이름으로 실패, 보고서의 크기 일곱 개). 예전 시험 KIT9 1a·1b·1c·2c, KIT6 2b(통과 수 20 → 32)의 기대값을 새 기본에 맞췄다.
- **1e·1f (조정자 추가) 넓은 화면**: 1280×800 다음에 1024×768·1366×768·1280×720·1440×900(`WIDE_SIZES`)과, 수업 서랍이 있는 페이지는 서랍을 연 1280×800(「1280x800+drawer」, `window.bsshsDrawer.open()`)을 같은 1280 페이지에서 크기만 바꿔 잰다. 이 크기들은 폰 크기처럼 디스플레이 안·내비게이션 막대 밖 검사도 받는다. `check-scene-ops --wide all|1280`(기본 all), no-cover 결과에 `wide`. 기본으로 둔 이유: QA 15회의 실제 결함 셋(bsshs-semiconductor 돌려 보기 줄이 Reset All 위, wave-interference 안내 글이 「느림」 위, 1440에서 토글이 막대로 5 px)이 모두 이 크기에서만 나오고, 늘어나는 시간은 no-cover 한 번에 약 40%다(부하 40~60에서 gravity-force-lab 61 → 88초, wave-interference 553 → 775초, `--only no-cover`). wave-interference 재현: `--wide all`에서 「screen 1·2 orbit 1024x768: caption covers PhET text "느림"」, 「1366x768·1280x720: seg covers PhET control」, 「fixed·orbit 1440x900: seg dips 5.4 px into the navigation bar」(1280만으로는 넓은 크기 줄 0). 시험 KIT11 1e(목록·`--wide` 검사·키트 displayForm이 wide), 1f(1280에서는 막대 밖이고 1440에서 5 px 들어가는 「고정」 토글이 1440x900에서만 「dips」, Reset All 위의 「돌려 보기」 토글이 모든 넓은 크기와 서랍 연 크기에서 보고되고 서랍 연 크기의 단추 상자가 다름). KIT6 2b 통과 수 32 → 48.
- **1g (장면 작업자 요청 c) 크기 순서**: no-cover가 처음 상태에서 크기들을 거꾸로 다시 돌며 키트 상자(토글·「고정 시점으로」·「설명」·안내 글·「개념도」)가 처음 잰 자리와 1 px(`ORDER_TOL_PX`) 안에 오는지 본다(`uiBoxes`, `boxesDiff`). 다르면 「screen 0 fixed 844x390 @start: the kit's boxes depend on the size visited before (after 390x844 vs after 740x360): seg [..] vs [..]」. 페이지를 크기마다 다시 여는 대신 고른 이유: 다시 열기는 무거운 장면에서 시간을 두 배로 늘렸다(9회 메모). bsshs-semiconductor HEAD truth에서는 재현되지 않았다(740×360 「고정」·「돌려 보기」의 토글 자리와 PhET 노드 자리가 390×844·390×740·844×390을 거친 뒤에도 같음: `build/order-probe.mjs`); 작업자의 작업 중 truth에서 본 것으로 보인다. 시험 KIT11 1g(앞 크기가 세운 폰일 때만 12 px 옮겨지는 시험 장면 `tests/kit3d/fixtures/variants/order-shift.scene.mjs`는 844x390 줄로 실패, 보통 장면은 그 줄 없음). KIT6 2b 문구에 「24 order re-checks」.
- **2 한국어 낱말 중간 줄바꿈**: `.caption`·`.concept`에 `word-break: keep-all; overflow-wrap: anywhere`(anywhere는 상자보다 긴 낱말 하나만을 위한 대비). 디자인 값이 아니라 줄바꿈 규칙이다. 시험 KIT11 2a(faradays-law 고정본, 1280 「돌려 보기」, 자리 maxWidth 155와 100~230 px 5 px 간격: 모든 줄이 빈칸 뒤에서 시작, 상자 넘침 없음; 60 px에 긴 낱말 하나는 상자 안에서 끊김).
- **3 no-cover 행 `states`**: truth `states` 이름 목록. 처음 상태와 poses 다음에 그 화면에 해당하는 상태를 V13과 같은 `applyState`로 걸고(수업 서랍 `case`는 `adapters/<id>/cases.json`) 모든 크기·두 보기에서 다시 잰다. 출력 「@state <이름>」. 없으면 예전 그대로. truth 검사: 빈 목록·글자 아닌 값·겹친 이름·없는 이름 거절. 시험 KIT11 3a(검사), 3b(자석을 토글 밑으로 옮기는 상태: 그 상태에서만 1280 「고정」·「돌려 보기」와 폰 크기에서 「covers 3D object "magnet"」, 키가 없으면 「@state」 줄 없음).
- **4 `extras: "beside"`와 자기 `concepts`**: 이번 키트(10회 그대로)에서 재현되지 않았다. 자리 블록에 자기 `concepts`가 있으면 「개념도」는 그 자리에 고정되고 줄에 끼지 않는다(1280, 740×360 compact 접힘·펼침, 「고정」·「돌려 보기」). 자리 블록은 통째라서 landscape·orbit 블록에 `concepts`가 없으면 넓은 자리의 것을 물려받지 않고 토글 줄로 돌아간다. faradays-electromagnetic-lab 화면 3·4의 커밋된 truth에는 `beside`가 쓰인 적이 없어(7c7fc54 앞에는 화면 자리 없이 최상위 landscape 자리, 뒤에는 자기 `concepts`만) 요청의 경우는 커밋되지 않은 시험 truth로 보이며, 이 경우(블록에 `concepts` 없음)일 가능성이 크다(확인 못 함). 코드는 바꾸지 않고 시험 KIT11 4a로 고정하고 `kit3d/AGENTS.md`에 적었다.
- **4b (장면 작업자 요청 a) `beside` 줄을 막대 위로 올리기**: 아래 모서리 토글의 `beside` 줄이 `flex-wrap: wrap-reverse` + `align-items: flex-end`라서 줄의 **위쪽**에 맞춰졌고(wrap-reverse는 교차축 시작을 아래로 바꾼다), 막대에 걸친 안내 글에 준 아래 여백이 줄 높이를 키워 토글까지 밀어 올렸다(작업자 측정: bsshs-semiconductor 1280×720에서 토글 +34 px, 안내 글 그대로). 이제 `align-items: flex-start`(= 아랫변)이고, 올림은 줄의 항목(「고정 시점으로」·「설명」 줄 전체, 쌓인 「개념도」 상자)에 준다. 시험 KIT11 4b(faradays-law, 막대 위에 앉은 bottom-left `beside` 토글: 「돌려 보기」에서 토글은 1280×800·1024×768 모두 제자리, 안내 글·「고정 시점으로」는 막대 윗변 3 px 안쪽 위). 영향: `beside`를 아래 모서리에 쓰는 장면 다섯(bsshs-laser landscape.orbit, bsshs-photoelectric 화면 0 portrait, faradays-electromagnetic-lab 화면 1 landscape.orbit, molecules-and-light orbit, wave-interference 화면 1·2 orbit)은 줄 안 항목의 높이가 바뀐다(안내 글이 토글 윗변에서 아랫변 쪽으로 내려오고 막대에 걸치면 올라감). 합친 뒤 그 장면들의 no-cover를 다시 돌린다.
- **(장면 작업자 요청 b) 넓은 자리의 `compact` 또는 안내 글만의 자리**: 하지 않았다. 넓은 자리에서 접으면 view-switch(1280에서 안내 글이 보이는지)와 KIT7·KIT9의 거절 시험을 함께 바꿔야 해서 이번 회차 시간 밖이다.

- 시험: `tests/kit3d/kit11.test.mjs`(KIT11 1a~1g, 2a, 3a, 3b, 4a, 4b: 15개). 작업 트리 kit-r11에서 kit11 전체 통과(1d·1e·1f·1g·4b는 추가 뒤 따로), 브라우저 없는 `tests/kit3d/`·`tests/tools/` 묶음과 `tests/theme/no-literals.test.mjs` 105/105, 네 시뮬레이션(bsshs-photoelectric, bsshs-polarization, bsshs-compton, quantum-measurement)의 `tests/scenes/*` 84/84, 장면 truth 61개 모두 유효. 전체 `tests/kit3d/*`·`tests/tools/*`(`--test-concurrency=1`)는 가지 끝 67013c5에서 시험 작업 트리 kit-r11-t로 돌려 274개 중 271 통과, 3 실패였다: KIT11 4a(안내 글 조건이 예전 정렬을 전제 → 「토글 오른쪽, 아랫변이 토글 아랫변 위」로 고침), KIT3 3a(메뉴 시험의 자리가 1024×768에서 자석 글자 위: `wide: '1280'`), KIT9 2c(가로 폰 시험의 넓은 자리가 1280×720에서 서랍 단추 위: `wide: '1280'`). 넓은 크기는 KIT11 1e·1f가 맡는다. 고친 뒤 세 시험만 다시 돌려 통과.
- 돌연변이 검사(`build/kit-r11-mutate.mjs`, `build/kit-r11-m1.json`·`m1c`·`m2`·`m2b`·`m3g`·`m4`·`m4b` 와 `.results.txt`, 작업 트리 안: 고침 하나만 바꾸고 해당 KIT11 시험을 돌린 뒤 백업으로 되돌리고 sha256 확인. 다시 돌린 것까지 43번 모두 원래대로 돌아옴):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 예전처럼 크기와 상관없이 멈춤 / 늘 안으로 내려감 / 상자 전체 넓이로 판단(디스플레이 위 부분이 아니라) | 1a, 1b / 1a / 1a |
| 1 상자를 globalBounds(첫 부모)로 / 경로 행렬을 자식에 안 넘김 | 1b / 1b |
| 1c 568×320 뺌 / 667×375 뺌 / 세운 기본에서 375×667 뺌 / 375×667을 390 폭으로 | 1c, 1d ×3 / 1c |
| 1e 1440×900 뺌 / 넓은 크기의 fit 검사 끔 / coverPass가 크기별 fit 무시 / 서랍을 안 엶 / 서랍 크기 없음 | 1e, 1f / 1e, 1f / 1f / 1f / 1e, 1f |
| 1e 검사 기본 1280 / CLI 기본 1280 / `--wide` 값 검사 없앰 | 1f / 1e / 1e |
| 1g 거꾸로 다시 돌기 없음 / 같은 순서로 다시 돎 / 허용 100배 / 한쪽에만 있는 상자 무시 | 1g(실제) / 1g(실제) / 1g 둘 / 1g(boxesDiff) |
| 2 caption·concept의 keep-all 뺌 / concept·caption의 overflow-wrap 뺌 | 2a ×2 / 2a ×2 (caption은 긴 낱말 사례를 더한 뒤 m2b로 다시) |
| 3 행의 states 무시 / 상태를 걸지 않음 / truth 모양·겹침·없는 이름 검사 없앰 | 3b / 3b / 3a ×3 (이 세 번은 3b가 통과로 세지지 않고 종료 코드 7) |
| 4 beside가 자기 concepts를 이김 / 자기 상자 position:fixed 없앰 | 4a / 4a |
| 4b 줄을 flex-end로 / 올림 없음 / 항목 여백을 지우지 않음 | 4b / 4b / 4b |

(살아남은 돌연변이: 1의 「큰 층을 조작 부품으로도 더함」은 `add()`가 디스플레이의 25%보다 큰 조작 부품을 어차피 빼서 같은 동작이라 지침이 아니다. 4b의 「올림을 항목 대신 요소에」는 정렬을 고친 뒤에는 `.bar` 안 단추의 여백도 `.bar`를 키워 같은 결과가 되어 살아남는다: 정렬이 실제 고침이고 항목 올림은 방어용이다. 처음 m4b 실행은 4a의 안내 글 조건이 예전 정렬을 전제해 고친 뒤 4a가 늘 실패하던 상태였으므로 무효로 하고, 4a를 고친 뒤 m4·m4b를 다시 돌렸다.)

- 실제 재현(장면은 HEAD 5e37bb3 그대로):
  - 1순위 거짓 통과: 61개 장면 페이지(메인 `build/<id>-3d.html`)에서 예전 규칙으로 걷기가 디스플레이보다 큰 리스너 노드에서 멈춘 장면은 넷(`build/kit-r11-probe.mjs`, `build/probe.jsonl`): molecules-and-light(2 → 390 노드, 글자 0 → 49, 조작 부품 0 → 23), masses-and-springs(화면 네 개 모두 42 → 265~421 노드), friction(새로 잰 대상 0), generator(디스플레이 위 부분은 6%라 장면 물체로 남음). 메인 빌드 kit + HEAD truth 페이지에서 예전 검사와 새 검사(`--only no-cover --objects`): molecules-and-light HEAD truth는 둘 다 통과(rq14 5e37bb3가 이미 옮김), 그 앞 truth(5e37bb3^)는 예전 검사 **통과**, 새 검사 **실패** 28줄(「screen 0 fixed 740x360 @start: seg [370,278,546,330] covers PhET text "자외선"」 등, QA 14회가 사진으로 찾은 것), masses-and-springs 예전 통과 → 새 검사 실패 60줄(화면 2·3의 844×390·740×360에서 토글이 오른쪽 도구 상자 아래 조작 부품 위, 화면 3 1280 「돌려 보기」 안내 글·「고정 시점으로」가 조작 부품 위; 사진으로 확인). 새로 실패하는 장면: masses-and-springs(그리고 HEAD 이전 truth의 molecules-and-light).
  - 더한 폰 크기(375×667·667×375·568×320, 처음 상태, 「고정」·「돌려 보기」, 펼친 「설명」 포함, `--objects` 없음, 이번 키트 + HEAD truth, `build/kit-r11-sizes.mjs`): 61개 중 **31개**에 줄이 생김(375×667 6, 667×375 22, 568×320 29). 장면별 전체 줄은 오케스트레이션 폴더 `kit-r11-sizes-sweep.txt`. QA 15회의 두 결함(energy-forms-and-changes 화면 1 667×375 토글이 선풍기 단추 위, molecules-and-light 667×375 「개념도」가 분자 고르기 위)이 이름으로 나온다.
  - 넓은 크기(1024×768·1366×768·1280×720·1440×900·서랍 연 1280×800, 같은 조건, `build/kit-r11-wide.mjs`): 61개 중 **34개**에 줄(1024×768 20, 1366×768 10, 1280×720 11, 1440×900 18, 서랍 연 1280×800 6). 전체 줄은 `kit-r11-wide-sweep.txt`.
- 장면이 쓸 `states`(장면 작업자 몫, 이름은 지금 truth에 있는 것): energy-forms-and-changes `"states": [ "sys-symbols" ]`(화면 1 「에너지 기호」 범례), bsshs-semiconductor `[ "half-c470", "bridge-c1000" ]`(화면 1 축전기 연결: 출력 표가 한 줄 늚). gravity-and-orbits는 궤도를 반쯤 돈 행성을 나타내는 상태가 truth에 없다: `paths-on`에 더해 행성 `positionProperty`를 궤도의 그 자리(QA 14회: 170~215일 무렵)로 두는 상태를 새로 만들어 넣는다(`set`으로 충분, V13 행에도 쓰인다).
- 주의(합칠 때): (1) no-cover가 기본으로 폰 일곱 크기와 넓은 다섯 크기(서랍 페이지는 여섯)를 재고 처음 상태를 거꾸로 한 번 더 돌므로 V15가 길어진다(넓은 크기만으로 약 40%; 순서 검사는 처음 상태 한 번 더). `--wide 1280`은 장면 고칠 때만. (2) 위 쓸기대로 V15가 새로 실패하는 장면이 많다(더한 폰 크기 31개, 넓은 크기 34개, 1순위 masses-and-springs). (3) `beside`를 아래 모서리에 쓰는 장면 다섯은 줄 안 높이가 바뀌므로 다시 잰다. (4) 안내 글·「개념도」의 줄바꿈이 바뀌어 좁은 상자의 높이가 달라질 수 있다. (5) 키트 API는 더하기만 했다: no-cover 행 `states`, CLI `--wide`, 결과 `wide`, `PORTRAIT_PHONES`·`WIDE_SIZES`·`wideSizes`·`uiBoxes`·`boxesDiff`·`ORDER_TOL_PX`.

## 3D 키트 보강 12회(2026-11-11, 11회 적용 뒤 낮은 가로 폰)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(재현은 작업 트리 `build/`의 임시 페이지와 임시 truth). 11회 적용 뒤 남은 줄(bsshs-semiconductor 21, bsshs-laser 5, bsshs-compton 6, quantum-measurement 4, projectile-data-lab 9, faradays-electromagnetic-lab 24)은 모두 667×375·568×320에서 토글은 들어가도 「고정 시점으로」·「설명」 줄과 「개념도」가 들어갈 자리가 없던 것이다. 고친 것(시험 이름 `KIT12 n`, `tests/kit3d/kit12.test.mjs`, API는 `kit3d/AGENTS.md` 「truth.json」의 toggle·no-cover 행):

- **1 뒤집힌 더미에서 토글이 밀려남(버그)**: 쌓인 상자가 디스플레이를 벗어나면 토글 반대쪽으로 쌓는데(flex 방향 뒤집기), 상자 묶음은 자리의 변(아래 모서리면 아랫변)에 붙은 채라서 아래 모서리 토글이 쌓인 높이만큼 위로 밀려 화면 밖으로 나갔다(위 모서리 토글은 아래로). 이제 뒤집을 때 묶음을 토글 줄의 변에 붙인다. 재현: quantum-measurement(HEAD truth) 화면 1 568×320 「돌려 보기」 토글 [418,-34,556,16] → [418,22,556,72](「고정」과 같은 자리). 시험 KIT12 1(아래·위 모서리, 「고정」·「돌려 보기」, 568×320). 이 고침으로 예전 시험 둘을 고쳤다: KIT5 3b는 토글 대신 키트 상자 전체의 윗변을 재고 있었다(뒤집힌 더미 위쪽 끝, 토글은 그 아래에 밀려 있었음) → 토글(`.seg`)을 잰다. KIT3 3a의 아래-오른쪽 자리(dy 150)는 568×320에서 더미가 위로 들어가지 않아 아래로 뒤집히며 코일 단추 위에 놓인다(예전에는 토글이 위로 밀려 화면 밖으로 나간 덕에 통과) → 그 시험(PhET 메뉴 시험)에 `landscape: { corner: 'top-left' }`을 더했다.
- **2 `toggle.landscape.small`**: 디스플레이 높이 375 px 이하(`SMALL_LANDSCAPE_MAX_HEIGHT`)인 눕힌 폰(667×375·740×360·568×320, 844×390은 아님)은 그 landscape 자리 안의 `small` 블록(통째 자리, 그 안 orbit·concepts·back·compact 가능)을 쓴다. 없으면 landscape 자리 그대로. 키트는 `placeForm`(`displayForm`에 `'landscape-small'`을 더한 것)으로 고른다. 740×360도 높이 360이라 이 자리다(PhET는 이 크기들에서 높이로 배율을 정해 위아래 여유가 가장 적다). truth: landscape 자리 안에서만, 그 안에 portrait·landscape·small 불가. 시험 KIT12 2a(placeForm·screenToggle·검사), 2b(같은 페이지에서 크기만 바꿔 844×390 → 740×360 → 667×375 → 568×320 → 844×390).
- **3 `back` 자리와 `info: "toggle"`**: 자리 블록의 `back { corner, dx?, dy?, fraction? | anchor? }`이 있으면 「고정 시점으로」·「설명」 줄이 토글 더미를 떠나 따로 그 자리에 놓인다(`concepts`처럼 디스플레이 안, 내비게이션 막대 윗변에서 `NAV_GAP` 위; 더미의 들여쓰기·폭 제한은 받지 않음). compact 자리의 `info: "toggle"`이면 「설명」이 토글과 같은 줄(새 `.head` 줄, 토글 옆 디스플레이 안쪽)에 놓여 펼친 상자가 토글 바로 밑에서 시작한다. 1의 뒤집기는 `.head` 줄 전체를 제자리에 둔다. 시험 KIT12 3a(검사), 3b(1280 「돌려 보기」: 줄이 아래-오른쪽 제자리, 안내 글은 토글 바로 밑, 디스플레이 밖으로 60 px 내민 토글의 들여쓰기가 줄에 붙지 않음; 740×360 compact: 「설명」이 줄과 함께), 3c(740×360 위-왼쪽·위-오른쪽: 「설명」이 토글 줄, 「고정」에서 아래 줄 없음, 「돌려 보기」에서 「고정 시점으로」가 토글 바로 밑, 펼친 상자가 토글 바로 밑).
- **4 `concepts.fold: true`**: compact 자리에서 자기 자리 `concepts`의 「개념도」 표시도 「설명」 뒤로 접는다(펼치면 그 자리에 나타남, 표시가 있으면 「고정」에서도 「설명」이 보임). V15 no-cover는 펼친 표시를 그 자리에서 「(설명 open)」으로 잰다. 시험 KIT12 4a(검사: 참거짓, compact 자리에서만), 4b(568×320: 접힘·펼침이 제자리, fold 없으면 예전대로), 4c(Reset All 위에 둔 접힌 표시가 「(설명 open): concept … covers PhET control」로만 보고됨).
- **5a no-cover `objects[].coverOk: true`**: 그 등록 물체(풀 행이면 모든 인스턴스)는 키트 상자가 덮어도 되는 배경으로 보고 `--objects` 겹침에서 뺀다. 통과 문구에 「(may cover: screen N id)」로 적어 조용히 느슨해지지 않게 했다. 재현: projectile-data-lab(HEAD truth, `--objects --wide 1280`) 8줄 중 「screen 3 fixed 568x320 @start: seg [4,122,98,172] covers 3D object "field" (44 cells of 4 px)」 → 임시 truth로 field 행에 `coverOk: true`이면 그 줄만 빠져 7줄(남은 7줄은 화면 2 오른쪽 위 토글이 PhET 체크 상자 글자 위). 시험 KIT12 5a(검사), 5b(가짜 id 지도: 등록 id·풀 id, 풀 이름의 앞부분은 풀이 아님), 5c(fixture: 토글 밑으로 옮긴 자석이 coverOk면 줄 없음, 통과 문구에 이름).
- **5b 화면 밖으로 뻗은 조작 부품**: 상자가 디스플레이 밖으로 나간 조작 부품은 입력 리스너를 가진 자손이 있으면 그 자손들로만 잰다(그 자손들은 원래도 걷기에서 따로 잰다). 없으면 디스플레이 안 부분으로 잰다. 상자가 디스플레이 안인 조작 부품은 예전대로. 재현(faradays-electromagnetic-lab 화면 4, 740×360, `build/probe-p5b2.mjs`, 키트 토글을 손으로 옮겨 예전·새 `uiCovers` 비교): waterFaucetNode 상자 [-484,27,216,118](키보드 리스너가 노드 전체에, 끌기 리스너는 손잡이 [151,27,216,54]에): 파이프 위 토글 [6,29,144,79] 예전 「covers PhET control "waterFaucetNode"」 → 새 검사 없음; 손잡이 위 토글은 예전 두 줄(노드 전체 + 손잡이) → 새 검사 손잡이 한 줄. 시험 KIT12 5d(가짜 트리).
- **6 `anchor { nav }`가 없는 부분**: 화면이 둘 이상인데 그 joist 내비게이션 막대에 그 부분이 아예 없으면(조사: circuit-construction-kit-dc는 homeButton만, charges-and-fields·wave-interference·pendulum-lab에는 titleText 없음, `build/probe-nav.mjs`) 예전처럼 corner 자리로 가면서 키트가 한 번 알린다(콘솔 경고 「[bsshs-kit] <id>: toggle anchor nav "phet": this joist's navigation bar has no phetButton (the corner place is used)」, `__bsshsKit.notes`), V15 no-cover가 「kit: …」 줄로 실패. 화면 하나인 시뮬레이션의 screens·home은 원래 없으므로 알리지 않는다. truth 검사로는 joist 세대를 알 수 없어 런타임에서 한다. HEAD 장면 중 nav anchor는 geometric-optics-basics의 home 하나(있음)라 새로 실패하는 장면은 없다. 시험 KIT12 6a(cck-dc phet·brand 알림 한 번씩·corner 자리, faradays-law screens·home·brand 알림 없음), 6b(V15 줄).
- **7 geometric-optics V13이 GPU와 SwiftShader에서 다름(원인)**: 키트·GL 문제가 아니라 V13의 시간 경합이었다. PhET가 액자 물체의 상(fImg)을 빛줄기가 도착한 뒤 보여 주며(GPU에서 화면을 연 뒤 약 0.9초, `build/probe-go.mjs`: +745 ms 숨김 → +955 ms 보임), V13은 처음 상태에서 장면 보고를 먼저 읽고 2D로 바꿔 수백 ms 뒤 노드를 읽는다. GPU에서는 보고가 그 순간 앞이라 「scene 0 vs node 1」, SwiftShader에서는 첫 보고에 약 10초가 걸려 이미 지난 뒤였다. 고침(검사기 `tools/check-scene-truth.mjs`): 2D를 읽은 뒤 장면 보고를 한 번 더 읽어 등록 물체(풀 인스턴스 포함)의 보임이 바뀌었으면 그 상태를 다시 읽는다(최대 `VISIBILITY_SETTLE_TRIES` 4번, 결과의 `settleRetries`에 「screen 0 state start: imagePointer, framedImg, framedImgOn」처럼 적음). 위치만 바뀌는 움직이는 장면은 다시 읽지 않는다. 이번 부하에서는 예전 검사로도 geometric-optics가 통과해(5번 중 5번) 실패를 다시 보지는 못했지만, 새 검사는 매번 처음 상태를 한 번 다시 읽었다(읽는 동안 보임이 바뀌었다는 증거). 시험 KIT12 7a(visibilityChanged), 7b(2D로 바꾸는 순간 나타나는 표시를 가진 시험 장면 `tests/kit3d/fixtures/variants/late-visible.scene.mjs`: 예전 검사 「2/3 states differ, first magnet-left: scene 0 vs node 1」 실패, 새 검사 통과와 다시 읽은 목록).
- **(하지 않음) 넓은 자리의 `compact`**: 시간 밖. 1280에서 안내 글을 읽는 V14·V15 view-switch와 KIT7·KIT9 거절 시험을 함께 바꿔야 한다.

- 시험: `tests/kit3d/kit12.test.mjs`(KIT12 1, 2a, 2b, 3a~3c, 4a~4c, 5a~5d, 6a, 6b, 7a, 7b: 20개). 고친 예전 시험 둘: KIT5 3b(토글을 잼), KIT3 3a(landscape 자리). 작업 트리 kit-r12에서 우선순위마다 커밋 전에 `node --test --test-concurrency=2 tests/kit3d/*.test.mjs tests/tools/*.test.mjs` 전체(GPU, 한 번 약 27분): 1순위 278/280(위 두 시험 → 고친 뒤 두 시험만 다시 통과), 2순위 282/282, 3순위 285/285, 4순위 334/334(bsshs-semiconductor·bsshs-laser·quantum-measurement·projectile-data-lab의 `tests/scenes/*` 포함), 5순위 292/292, 6순위 294/294, 7순위와 문서 344/344(네 장면 시험과 `tests/theme/no-literals.test.mjs` 포함). 장면 truth 61개(HEAD와 메인 작업 트리의 작업 중인 것 모두) 새 검사로 유효.
- 돌연변이 검사(`build/kit-r12-mutate.mjs`와 `build/kit-r12-m1.json`~`m7.json`·`m3b`·`m5b`, `.results.txt`, 작업 트리 안: 고침 하나만 바꾸고 해당 KIT12 시험을 돌린 뒤 백업으로 되돌리고 sha256 확인. 54번 모두 원래대로):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 뒤집을 때 다시 붙이지 않음 / 아래 모서리만 / 위 모서리만 | 1 / 1 / 1 |
| 2 placeForm이 small을 안 줌 / 기준 360 / screenToggle이 small 무시 / small 폼을 landscape 키로 안 바꿈 / UI가 displayForm으로 / 어디서나 small 허용 / small 안 검사 안 함 / 아는 키에서 뺌 | 2a, 2b / 2a / 2a, 2b / 2a, 2b / 2b / 2a / 2a / 2a, 2b |
| 3 back이 더미에 남음 / 자리를 안 놓음 / position:fixed 없음 / 막대 위로 안 올림 / 더미 폭·들여쓰기를 줄에도 적용(처음 살아남음 → 3b에 60 px 내민 토글을 더해 m3b로 잡음) | 3b ×4 / 3b |
| 3 info를 토글 줄에 안 옮김 / 줄 숨김 조건 옛것 / .head가 세로 / 오른쪽에서 안 뒤집음 | 3c ×4 |
| 3 info 값 검사·compact 조건·back 모서리·자리 검사·모르는 키 검사 없앰 / 아는 키에서 뺌 | 3a ×5 / 3a, 3b, 3c |
| 4 fold 무시 / 자기 자리 표시를 늘 접음 / 접어도 안 숨김 / 참거짓 검사·compact 조건 없앰 / 아는 키에서 뺌 | 4b, 4c / 4b / 4b, 4c / 4a ×2 / 4a, 4b, 4c |
| 5 coverOk 검사 없앰 / uiOverObjects가 무시 / 풀 id로 인스턴스 안 맞춤 / 앞부분이 같으면 맞춤 / 실행기가 안 넘김 / 통과 문구에 안 적음 | 5a / 5b, 5c / 5b / 5b / 5c / 5c |
| 5 화면 밖 규칙 없앰 / 모든 조작 부품에 적용 / 디스플레이로 안 자름 / 바로 아래 자식만 봄(처음 살아남음 → 5d 손잡이를 한 단 아래로, m5b로 잡음) | 5d ×4 |
| 6 알리지 않음 / 화면 하나 예외 없앰 / 매번 알림 / notes에 안 넣음 / no-cover가 무시 | 6a, 6b / 6a / 6a / 6a, 6b / 6b |
| 7 한 번만 읽음 / 다시 읽기 안 함 / 풀 인스턴스 무시 / 한쪽에만 있는 id 무시 / 다시 읽은 목록 안 적음 | 7a, 7b / 7b / 7a / 7a / 7b |

- 주의(합칠 때): (1) 1순위 고침은 뒤집히는 더미가 있는 모든 장면의 토글 자리를 바꾼다(예전에는 토글이 밀려 있었음). 예전 시험 KIT3 3a처럼 토글이 밀려난 덕에 통과하던 자리는 이제 더미가 토글 반대쪽에 놓여 조작 부품 위에 올 수 있다: 합친 뒤 장면 no-cover를 다시 돈다(quantum-measurement 화면 1 568×320 「돌려 보기」가 확실한 예). (2) 3순위로 토글이 `.head` 줄 안에 들어갔다(`#bsshs-kit-ui > .head > .seg`). 선택자 `#bsshs-kit-ui .seg`는 그대로이고 `info`·`back`을 쓰지 않으면 상자 자리는 같다(시험 전체 통과). (3) 740×360도 `landscape.small` 자리다. (4) V15 no-cover에 「kit: toggle anchor nav …」 줄이 새로 날 수 있다(HEAD 장면은 없음). (5) V13 결과에 `settleRetries`가 생겼다. (6) 키트 API는 더하기만 했다: 자리 블록 `landscape.small`·`back`·`info`, `concepts.fold`, 화면 `objects[].coverOk`, `placeForm`·`SMALL_LANDSCAPE_MAX_HEIGHT`, `__bsshsKit.notes`, `visibilityChanged`·`VISIBILITY_SETTLE_TRIES`.

## 3D 키트 보강 13회(2026-11-11, 12회 적용 뒤 키트 상자끼리 겹침)

키트·검사기·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(재현은 작업 트리 kit-r13의 `build/r13/` 임시 페이지와 임시 truth, 장면 작업자 truth 사본). 고친 것(시험 이름 `KIT13 n`, `tests/kit3d/kit13.test.mjs`, API는 `kit3d/AGENTS.md` 「truth.json」의 toggle 행):

- **1 펼친 안내 글이 「고정 시점으로」 줄 밑에 가려짐(버그)**: 토글 더미에 쌓인 상자(안내 글, 더미 속 「개념도」, 자리 없는 back 줄)가 자기 자리를 가진 상자(`back`·`concepts`·`caption`)와 겹치면, 토글에서 먼 쪽으로 그 상자를 `STACK_GAP`(6 px) 넘어가게 옮기고 뒤 상자도 함께 간다. 새 자리 블록 키 `caption { corner, dx?, dy?, fraction? | anchor?, maxWidth? }`: 안내 글이 더미를 떠나 따로 그 자리에 놓인다(back처럼 디스플레이 안·막대 위, compact면 「설명」 뒤로 접혔다가 그 자리에서 펼쳐짐). 자기 자리 상자는 `position: fixed`라 `offsetParent`가 없으므로 V15의 상자 고르기(uiExtrasFit·uiCovers·uiOverObjects·uiInfoOpen)를 `getClientRects()`로 바꿨다(예전 시험 KIT11 1a·1b, KIT12 5b·5d의 가짜 상자에 `getClientRects`를 더함). 재현: bsshs-laser(장면 작업자 r12 truth) 화면 0 「돌려 보기」 「설명」 펼침, 568×320 안내 글 [288,·,·,·]이 back [404,161,518,205] 밑 → 안내 글 [288,124,504,155](back 위로 비킴, 키트 상자 겹침 0, 667×375·740×360도 같음). 대신 안내 글이 「측정」 패널 글자 위에 올라가므로 장면 작업자는 `caption` 자리를 줄 일이다. 시험 KIT13 1a(검사), 1b(아래·위 모서리: 겹침 없음, 더미 안에 남음, 다시 접힘), 1c(자기 자리·폭·접힘, uiCovers가 그 자리를 잼).
- **2 V15가 키트 상자끼리 겹침·디스플레이 밖 토글을 통과시킴(검사 빈틈)과 토글 자리 가두기**: `uiExtrasFit`이 (a) 키트 상자(토글·「고정 시점으로」·「설명」·안내 글·「개념도」) 둘이 2 px 넘게 겹치면 「A […] overlaps kit box B […]」, (b) 토글(`.seg`)이 디스플레이를 벗어나면 「seg […] leaves the display」로 실패한다(예전에는 안내 글·back·「설명」·「개념도」만 봤다). 자리 엔진은 corner·fraction 자리(anchor 없음)가 토글 줄을 디스플레이 변 밖으로 내보내면 그 변 안으로 들이고 한 번 알린다(「toggle place of screen 2 (landscape-small, 돌려 보기) puts the toggle 6 px past the display's left edge at 568x320: kept inside (fix the place)」, `__bsshsKit.notes`, V15 「kit: …」 줄로 실패). 토글 줄은 제 폭으로 잰다: 고정 상자는 화면 오른쪽 끝까지 남은 폭으로 줄어들어(energy-skate-park 375×667 dx 200: 163 px, 앞 크기에 따라 176 px) 자리가 앞 크기에 따라 달라졌다. 예전 시험 KIT10 1b의 「막대 40 px 안으로 내린 토글」은 디스플레이 아래로 나가므로 그 줄(leaves the display)만 빼고 본다. 재현: energy-skate-park(HEAD) 화면 2 568×320 「돌려 보기」 토글 왼쪽 -6 px → 0 px와 kit 줄. 시험 KIT13 2a(겹침·닿기만·디스플레이 밖 토글), 2b(왼쪽·아래 변 가두기와 알림 한 번씩), 2c(V15 「kit: toggle place …」·「overlaps kit box」 줄), 2d(제 폭으로 재기, 크기 순서와 무관).
- **3 낮은 눕힌 폰에서 「설명」을 펼친 「개념도」가 3D 물체를 덮음(energy-forms-and-changes 화면 1)**: 세 방법을 쟀다(`build/r13/free.mjs`: 2 px 칸마다 등록 3D 물체·PhET 조작 부품과 글자·내비게이션 막대·토글을 빼고 남은 칸, 키트 CSS로 잰 표시 크기). 568×320 「고정」에서 표시 둘(12.5 px, 폭 200: 200×128)이 들어갈 빈칸은 0, 표시 하나(폭 120: 120×129)는 오른쪽 위 138 px 폭 기둥([418,20]부터)에 들어가고 667×375·740×360·「돌려 보기」에서도 같은 곳에 들어간다. (b) 작은 글자는 사이트 최소 글자 12 px(`font.sizes.xs`) 아래로 못 가는데 12.5→12 px로는 빈칸이 생기지 않고(11·10 px에서도 568 「고정」 표시 둘은 0), (c) 「설명」 상자 안 목록(안내 글 + 표시 둘)은 가장 커서 들어갈 곳이 없다. 그래서 (a) **한 번에 하나**: `concepts.page: true`(fold: true와 함께). 「다음」 단추를 따로 두면 표시 옆(170 px 폭)·아래(179 px 높이) 어디도 568 「고정」 기둥에 들어가지 않아, 표시 자체를 단추로 하고 마지막 줄을 「다음 › k/n」으로 했다(터치 크기는 표시 상자, 44 px 이상; 글자 크기·색은 기존 토큰). V15는 펼친 뒤 표시를 눌러 넘기며 하나씩 잰다. 재현(임시 truth: small 자리 두 곳의 concepts를 `{ corner: "top-right", dx: 0, dy: 10, maxWidth: 136, fold: true, page: true }`로): V15 no-cover `--objects --screen 1 --phones landscape` 58줄(모두 개념도가 biker·generator·belt 위) → 2줄(740×360 「돌려 보기」 2/2쪽에서 토글 위에 쌓인 안내 글이 긴 둘째 표시를 비켜 디스플레이 위로 나감: 장면 작업자가 `caption` 자리를 줄 일). 사진 `build/r13/shots/efc-s1-*-568x320-info-p1/p2.png`. 시험 KIT13 3a(검사), 3b(하나씩·aria·손가락·Enter·초점·다시 열면 처음, page 없으면 둘 다), 3c(V15 「(설명 open, 개념도 2/2)」 줄).
- **3b 138×50 토글 자리가 없는 곳(bsshs-semiconductor 화면 1 667×375·568×320 「고정」: 작은 토글이 「반파 정류」·「브리지(전파) 정류」 라디오를 덮음)**: 자리 블록 키 `collapse: true | { corner, dx?, dy?, fraction? | anchor? }`(폰 자리만). 토글이 「보기」 단추 하나(44 px)로 접히고 누르면 세 보기가 열린다. 잰 것(`free.mjs --nokit`, 처음 상태): 568×320에서 세로 토글 50×150이 들어갈 칸 0, 138×50은 회로판 가운데([86,26] 둘레)만, 44 px 단추는 오른쪽 위 띠 등 3354곳. 그래서 세로 토글이 아니라 접힌 단추를 골랐다. 재현(임시 truth: landscape.small `{ corner: "top-right", dx: -10, dy: -8, size: "small", collapse: { corner: "top-left", fraction: { x: 0.155, y: 0.09 } } }`, 수업 서랍 포함): V15 no-cover `--screen 1 --phones landscape` 닫힌 「보기」 단추 [522,4,566,48]은 세 크기·세 상태 모두 줄 없음(라디오를 덮던 줄이 사라짐). 열린 세 보기는 「(보기 open)」 21줄(half-c470·bridge-c1000 상태에서 회로판 가운데의 「C = 1000 μF」·「+」·「−」 글자와 bridge·source 3D 물체): 열린 동안도 「설명」처럼 재므로 장면 작업자가 열림 자리를 고를 일이다(568 bridge 상태에는 글자·물체가 모두 없는 138×50 칸이 없을 수 있다). 사진 `build/r13/shots/semi-s1-fixed-568x320(-pick).png`. 시험 KIT13 4a(검사), 4b(44 px·aria·손가락 열기·고르면 닫힘·밖을 누르면 닫힘·Enter로 열면 지금 보기에 초점·Escape는 단추로·자리 객체), 4c(V15 단추 줄과 「(보기 open)」 줄).
- **(하지 않음) 넓은 자리의 `compact`**: 시간 밖(12회와 같은 이유: 1280에서 안내 글을 읽는 V14·V15 view-switch와 KIT7·KIT9 거절 시험을 함께 바꿔야 한다).
- 새 V15 규칙으로 새로 실패하는 장면(P2 커밋 32ed6b3을 따로 꺼낸 작업 트리에서 HEAD 장면 10개를 주입해 `--only no-cover --objects`, 수업 서랍 없이, `build/r13/nc-p2/`): waves-intro 96줄(모든 자리 dx -16·dy -13: 왼쪽 4 px·위 1 px, 모든 크기), energy-skate-park 8줄(화면 2 landscape·small 「돌려 보기」 fraction x 0·dx -6: 왼쪽 6 px; 화면 0 portrait dx 200: 375×667에서 오른쪽 13 px), bsshs-photoelectric 8줄(화면 0 landscape dx -18: 왼쪽 6 px). 키트 상자끼리 겹침 줄은 이 열 장면에 없음. 정적 검사로 하나 더: bsshs-polarization 화면 1 toggle·landscape.orbit(fraction y 0, dy -12). 그대로 통과: faradays-electromagnetic-lab, projectile-data-lab, quantum-measurement, under-pressure. bsshs-laser 5·bsshs-semiconductor 21·energy-forms-and-changes 58줄은 예전 규칙 줄(새 줄 0).
- 시험: `tests/kit3d/kit13.test.mjs`(KIT13 1a~1c, 2a~2d, 3a~3c, 4a~4c: 13개). 고친 예전 시험: KIT11 1a·1b, KIT12 5b·5d(가짜 상자에 `getClientRects`), KIT10 1b(디스플레이 아래로 나간 토글 줄만 뺌). 작업 트리 kit-r13에서 커밋 전마다 `node --test tests/kit3d/*.test.mjs tests/tools/*.test.mjs` 전체(GPU): 1순위 295/299(가짜 상자 시험 4개 → 고친 뒤 다시 통과), 2순위 302/303(KIT10 1b → 고친 뒤 통과), 3·3b순위 309/309. 장면 시험 `tests/scenes/{bsshs-laser,energy-forms-and-changes,energy-skate-park}` 20/20.
- 돌연변이 검사(`build/r13/mutate.mjs`와 `build/r13/m1.json`·`m2.json`·`m3.json`, `.results.txt`: 하나만 바꾸고 해당 KIT13 시험을 돌린 뒤 백업으로 되돌리고 sha256 확인. 41번 모두 원래대로):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 caption 아는 키에서 뺌 / maxWidth 검사 없앰 / 모르는 키 검사 없앰 | 1a, 1c / 1a / 1a |
| 1 비키기 안 부름 / 위로만 비킴 | 1b / 1b |
| 1 caption 자리 표시 안 함 / position:fixed 없음 / 자리 안 놓음 / maxWidth 무시 / 더미 선택자에 다시 넣음 / uiCovers가 offsetParent로 고름 | 1c ×6 |
| 2 키트 상자 겹침 줄 없앰 / 디스플레이 밖 토글 줄 없앰 / 닿기만 해도 겹침 | 2a, 2c / 2a / 2a |
| 2 가두기 없앰 / 알림 없앰 / boot가 note 안 넘김 / 제 폭으로 안 잼 / 아래 한계 없앰 / 위 한계 없앰 | 2b, 2c, 2d / 2b, 2c / 2b, 2c / 2d / 2b, 2c / 2d |
| 3 page 참거짓 검사 없앰 / fold 조건 없앰 / 아는 키에서 뺌 | 3a / 3a / 3a, 3b, 3c |
| 3 넘기기 꺼짐 / 누름이 안 넘김 / 초점 안 옮김 / 다시 열 때 처음으로 안 감 / V15가 안 넘김 | 3b, 3c / 3b, 3c / 3b / 3b / 3c |
| 3 만들 때 숨기지 않음 | 살아남음: 「설명」을 열 때 showPage가 다시 숨기므로 그 줄은 지킴이 아니다(열린 채 표시 목록이 바뀔 때만 쓰임, 시험 없음) |
| 3b collapse 폰 자리 검사·모양 검사 없앰 / 아는 키에서 뺌 | 4a / 4a / 4a, 4b, 4c |
| 3b 닫혀도 세 보기 보임 / 고른 뒤 안 닫음 / 밖 누름 무시 / Escape 무시 / 열 때 초점 없음 / 열린 자리 안 놓음 / 자리 객체 무시 | 4b, 4c / 4b ×6 |
| 3b V15가 열지 않음 / uiCovers가 「보기」 단추를 안 잼 | 4c / 4c |

- 주의(합칠 때): (1) 2순위 가두기와 알림으로 위 장면(waves-intro, energy-skate-park, bsshs-photoelectric, bsshs-polarization)이 V15에서 「kit: toggle place …」 줄로 실패한다. 토글은 이미 디스플레이 안으로 들어와 있으므로 장면 작업자는 자리 값만 고친다(예: waves-intro dx -16 → -12). (2) 예전 「밖으로 내민 토글의 더미 들여쓰기」는 이제 쓰이지 않는다. (3) 1순위 비키기로 안내 글이 자기 자리 상자 너머로 옮겨 가 PhET 글자·디스플레이 밖에 놓일 수 있다(V15가 잼): `caption` 자리를 준다. (4) 키트 API는 더하기만 했다: 자리 키 `caption`·`collapse`, `concepts.page`, `__bsshsKit.notes`의 토글 자리 알림, V15 `uiConceptNext`·`uiPickOpen`, 키트 상자 `.pick`. 장면 truth 수정은 없음.

## 3D 키트 보강 14회(2026-11-11, 13회 적용 뒤 낮은 가로 폰의 안내 글)

키트·키트 문서·`tests/kit3d/`만 고쳤고 장면 파일은 손대지 않았다(재현은 작업 트리 kit-r14의 `build/r14/` 임시 페이지와 장면 truth 사본). 고친 것(시험 이름 `KIT14 n`, `tests/kit3d/kit14.test.mjs`, API는 `kit3d/AGENTS.md` 「truth.json」의 toggle 행):

- **1 펼친 「돌려 보기」 안내 글을 놓을 빈칸이 없음(energy-forms-and-changes 화면 1 568×320)**: 자리 블록 키 `caption: { page: true }`(같은 블록에 `concepts.page: true`가 있을 때만, 자리 키와 함께 쓰면 거절). 「돌려 보기」에서 「설명」을 펼치면 안내 글이 자기 상자 없이 넘기는 「개념도」 상자의 첫 쪽(`button.concept.caption-page[data-page]`, 「다음 › 1/n+1」, aria-label 「안내 글 1/n+1: … 누르면 다음 개념도」)이 되고 쪽 수에 들어간다. 「고정」에서는 안내 글이 없으므로 표시만 쪽이다(보기를 바꾸면 처음 쪽부터). V15 no-cover는 바뀌지 않았다: 펼친 첫 측정 「(설명 open)」이 안내 글 쪽이고 13회의 넘기기가 뒤 쪽을 잰다. 재현: HEAD truth로 주입한 임시 페이지 `--only no-cover --objects`(모든 크기) 종료 1, 2줄 「screen 1 orbit 568x320 @start (설명 open): caption [6,6,106,71] covers 3D object "biker" (9 cells of 4 px)」(@state sys-symbols도 같음) → 장면 truth 사본에서 화면 1 `landscape.small`과 그 `orbit`의 `caption`을 `{ "page": true }`로 바꾸면 종료 0(「42 with 「설명」 open」, 72 통과, 48 순서 재검사). 568×320 「돌려 보기」 안내 글 쪽 [438,106,568,185], 표시 쪽 [438,106,568,219](둘 다 오른쪽 기둥, 자전거와 떨어짐). 사진 `build/r14/shots/p1-s1-{fixed,orbit}-568x320-p*of*.png`. 시험 KIT14 1a(검사), 1b(쪽 n+1·aria·손가락·Enter·초점·고정에서는 표시만·보기 바꾸면 다시), 1c(V15가 안내 글 쪽을 잼: 「(설명 open): concept caption-page […] covers PhET control」, 짧은 표시 쪽과 「고정」은 줄 없음).
- 돌연변이 검사(`build/r14/mutate.mjs`와 `build/r14/m1.json`, `.results.txt`: 하나만 바꾸고 KIT14 1 시험을 돌린 뒤 백업으로 되돌리고 sha256 확인. 12번 모두 원래대로, 살아남은 것 없음):

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 page 참거짓 검사 없앰 / concepts.page 조건 없앰 / 자리 키 거절 없앰 | 1a / 1a / 1a |
| 1 쪽 안내 글도 자리처럼 검사(corner 요구) | 1a, 1b, 1c(주입이 truth 오류로 멈춤) |
| 1 안내 글을 쪽에 넣지 않음 / 「고정」에서도 넣음 / 보기를 바꿔도 다시 그리지 않음 / 쪽 안내 글을 자기 자리로 놓음 | 1b, 1c ×4 |
| 1 안내 글 상자를 숨기지 않음 / 넘기기가 표시 수만 셈 / 안내 글 쪽 aria를 표시처럼 | 1b ×3 |
| 1 안내 글 쪽에 `concept` 클래스 없음(V15가 못 봄) | 1c |
- 시험(1순위 커밋 전, 작업 트리 kit-r14, GPU, 브라우저 2개까지 `--test-concurrency=2`): `node --test tests/kit3d/*.test.mjs tests/tools/*.test.mjs` 312/312, 장면 시험 `tests/scenes/{energy-forms-and-changes,bsshs-laser}`·`tests/physics/bsshs-laser.test.mjs` 19/19.
- 장면 작업자에게(energy-forms-and-changes): `scenes/energy-forms-and-changes/truth.json` 화면 1 `toggle.landscape.small.caption`과 `toggle.landscape.small.orbit.caption`을 둘 다 `{ "page": true }`로 바꾼다(예전 `{ "corner": "top-left", "dx": -6, "dy": -6, "maxWidth": 100 }`를 지움; truth라 물리 내용 해시가 바뀐다).
- **2 열린 「보기」 세 보기가 「고정 시점으로」·「설명」 줄을 피해 다른 곳에 열려 글자를 덮음(bsshs-laser 568×320, 선택 항목)**: 세 보기가 열린 동안 키트가 `data-pick-open`을 달고 `.back`·`.info`를 `visibility: hidden`으로 숨긴다(자리는 남아 안내 글·다른 상자가 움직이지 않고, 그 자리를 누르면 세 보기가 눌림). 닫히면(고르기·밖 누름·Escape) 다시 보인다. V15 `uiExtrasFit`은 `visibility: hidden` 상자를 키트 상자로 세지 않는다(열린 세 보기는 그대로 「(보기 open)」로 잰다). 함께 고친 버그: 세 보기를 닫는 Escape가 `input.mjs`의 창 Escape(「돌려 보기」에서 「고정」으로)까지 가서 보기가 바뀌었다 → 키트 상자에서 전파를 멈춘다. 재현(bsshs-laser truth 사본: 화면 0 `landscape.small.orbit.collapse`를 back 줄 자리 `{ corner: "bottom-left", dx: 82, anchor: { node: "timeControl", place: "above", gap: 6 } }`로, 수업 서랍 포함, `--only no-cover --objects --screen 0 --phones landscape`): 1순위 키트 종료 1, 6줄(740×360·667×375·568×320 「(보기 open): seg […] overlaps kit box info/back」) → 이 키트 종료 0. dx 92(back 줄과 같은 값)는 세 보기(138 px)가 수업 서랍 단추에 걸려 1줄이다. 지금 truth(열림 자리가 back 줄 위 gap 50)도 이 키트로 종료 0. 사진 `build/r14/shots/p2-laser-s0-orbit-568x320-{closed,pick-open}.png`(열린 세 보기가 「측정」 패널 아래, 빈 back 줄 자리). 시험 KIT14 2a(숨김·자리 유지·누름이 세 보기로·닫으면 다시·Escape가 「돌려 보기」를 떠나지 않음), 2b(V15: 숨은 단추와 겹침 줄 없음, Reset All 위 세 보기는 「(보기 open): seg … covers PhET control」).

| 돌연변이(`build/r14/m2.json`, 5번 모두 원래대로) | 실패한 시험 |
| --- | --- |
| 2 비켜 주는 CSS 없음 | 2a, 2b |
| 2 `display: none`으로 숨김(다른 상자가 움직임) / 닫아도 숨긴 채 / Escape가 창까지 감 | 2a ×3 |
| 2 V15가 숨은 단추를 키트 상자로 셈 | 2b |
- 시험(2순위 커밋 전): kit3d+tools 314/314, 장면 시험 19/19.
- **3 568×320에서만 3D 배경이 디스플레이를 다 채우지 않음(조정자 요청, 17회 QA: gravity-force-lab-basics 노란 벽과 회색 모서리, gravity-force-lab 흰 모서리, diffusion·gas-properties·gases-intro 검은 모서리; 667×375는 깨끗)**: 원인은 키트다(장면 설정 아님). `world.mjs`의 원근 카메라 먼 평면이 `far = 12 D`(D = H / (2 tan(fov/2)), 「고정」 fov 24°에서 D ≈ 2.35 H)뿐이라, 장면 대부분이 쓰는 스튜디오 하늘 구(원점 둘레 반지름 9000, BackSide)의 뒤쪽까지 거리 D + 9000이 먼 평면을 넘는 디스플레이 높이 약 348 px 아래에서 구가 잘렸다(568×320 디스플레이 높이 약 295~320: D ≈ 753, far 9032 < 9753; 667×375는 D ≈ 882, far 10584 > 9882). 잘린 구의 각진 테두리 밖으로 PhET 바탕(노랑)이나 캔버스 바탕이 보였다. 「돌려 보기」(fov 35°)에서는 더 큰 높이에서도 멀리 당기면 같은 일이 생길 수 있었다. 고침: `persp.far = max(12 D, 카메라와 원점 거리 + BACKDROP_RADIUS × 1.02)`, `BACKDROP_RADIUS = 9000`(장면 하늘 구의 최대 반지름, 장면 폴더 전체 grep으로 확인). 깊이 정밀도: 568×320 near 22.6, far 약 9930(예전 1280×800의 far/near 비 400과 비슷한 440). 사진 `build/r14/shots/p3-gflb-{base,p3}-568x320-fixed.png`(전: 노란 벽·회색 모서리, 뒤: 배경이 디스플레이를 채움), `p3-gflb-base-667x375-*.png`. 시험 KIT14 3(시험 장면 `tests/kit3d/fixtures/variants/backdrop.scene.mjs`: 반지름 9000 단색 구, 568×320 「고정」과 「돌려 보기」 최대로 멀리에서 far ≥ 거리 + 9000, 디스플레이 모서리와 위 가운데 픽셀이 같은 배경색; 1280×800은 12 D 그대로).

| 돌연변이(`build/r14/m3.json`, 2번 모두 원래대로) | 실패한 시험 |
| --- | --- |
| 3 먼 평면 12 D만 / 12 D를 빼고 배경 거리만 | 3 / 3 |
- 시험(3순위 커밋 전): kit3d+tools 315/315, 장면 시험 19/19.
- **4 접힌 「보기」의 세 보기가 단추에서 멀리 열림(조정자 요청, 17회 QA: bsshs-semiconductor 화면 1 568·667·740 「고정」 약 165 px 떨어짐·「돌려 보기」 반대 모서리, bsshs-photoelectric 「고정」 약 150 px 떨어져 그래프 위, bsshs-laser 「고정」 50~70 px 오른쪽 위)**: 장면 작업자가 열린 세 보기가 아무것도 덮지 않는 `collapse` 자리를 골라야 했기 때문이다. 고침: (a) 세 보기는 늘 단추 바로 옆(6 px)에 열리고 자리 모서리 쪽 변을 단추와 맞춘다. `collapse: true`면 키트가 빈 쪽(디스플레이 안쪽 가로 → 반대 가로 → 안쪽 세로 → 반대 세로, 디스플레이 안·막대 위·보이는 안내 글/「개념도」와 안 겹침)을 고르고, `{ side }`는 쪽만 정한다. 13회 자리 키는 truth가 읽히도록 받아 주되 무시한다(지금 장면 8곳이 쓰고 있어 거절하면 합치는 순간 주입이 멈춘다). (b) V15: 열린 세 보기가 덮는 것(PhET 조작 부품·글자·3D 물체)은 보고서 `notes`로 옮겼다(실패 아님). 열린 세 보기의 키트 배치 줄(디스플레이 밖·막대·키트 상자 겹침), 닫힌 단추, 「설명」 펼침은 그대로 실패. 재현(본 작업 트리 b2458c4의 장면 truth 그대로 이 키트로 주입, 수업 서랍 포함, `--only no-cover --objects --phones landscape`): bsshs-semiconductor `--screen 1` 종료 0(노트 66줄: 「반파 정류」·「브리지(전파) 정류」 라디오 등), 568×320 단추 [522,4,566,48] 세 보기 [378,4,516,54] 왼쪽(두 보기 모두); bsshs-photoelectric `--screen 0` 종료 0(노트 4줄: 「−」 글자·cathode), 667×375 단추 [0,44,44,88] 세 보기 [50,44,188,94] 오른쪽; bsshs-laser `--screen 0` 종료 0(노트 0), 568×320 단추 [288,211,332,255] 세 보기 [338,205,476,255] 오른쪽. 사진 `build/r14/shots/p4-*-pickopen.png`. 시험 KIT14 4a(검사: side, 13회 자리 키 받음·검사), 4b(오른쪽 위 → 왼쪽·윗변 맞춤, 양쪽 빈 가운데 → 안쪽 오른쪽, 왼쪽 아래 → 오른쪽·아랫변 맞춤, 「개념도」 상자에 막히면 아래, 13회 먼 자리 무시, side up), 4c(V15 노트와 실패의 구분). 고친 예전 시험: KIT13 4a(자리 객체 → side), 4b(자리 객체 확인 → side down), 4c(열린 세 보기 덮음 줄 → KIT14 4c로), KIT14 2a·2b(2순위 재현의 열림 자리를 `side: "down"`과 back 줄 dy 50으로; 2b는 이제 no-cover 통과까지 확인).

| 돌연변이(`build/r14/m4.json`·`m4b.json`, 모두 원래대로) | 실패한 시험 |
| --- | --- |
| 4 side 무시 / 13회 자리 따름 / 다른 키트 상자 안 피함 / 디스플레이 안 확인 없음 / 바깥쪽 먼저(가운데 경우를 더한 뒤) / 모든 모서리에서 윗변 맞춤 | 4b ×6 |
| 4 side 검사 없음 / 13회 corner 검사 없음 | 4a / 4a |
| 4 V15 덮음 줄을 다시 실패로 / 배치 줄을 노트로 | 4c / 4c |

- 장면 작업자에게(4순위, 키트가 무시하므로 지울 것; 본 작업 트리 b2458c4 기준): bsshs-semiconductor `screens[1].toggle.landscape.small.collapse`·`…small.orbit.collapse` → `true`; bsshs-photoelectric `screens[0].toggle.landscape.small.collapse` → `true`(orbit은 이미 `true`); bsshs-laser `screens[0].toggle.landscape.small.collapse`·`…small.orbit.collapse` → `true`. 같은 13회 자리 키가 남은 장면(이 키트로 no-cover를 다시 돌릴 것): build-an-atom 화면 0 landscape(+orbit)·화면 1 landscape·small(+orbit), capacitor-lab-basics toggle.landscape.small(+orbit), energy-forms-and-changes 화면 1 landscape.small(+orbit), gas-properties 화면 2 landscape.small, models-of-the-hydrogen-atom 화면 0·1 landscape.small(+orbit).
- 2순위 기록 고침: 2순위 재현의 「collapse 자리를 back 줄 자리로」는 4순위부터 할 수 없다(자리 키 무시). 대신 세 보기가 단추 옆에 열리면서 그 자리의 back 줄·「설명」이 비켜 준다.
- 시험(4순위 커밋 전): kit3d+tools 318/318, 장면 시험 19/19.
- 마지막 확인(4순위 커밋 뒤 키트, 본 작업 트리 b2458c4의 energy-forms-and-changes truth에 화면 1 `landscape.small`·그 `orbit`의 `caption: { "page": true }`, `collapse: true`를 넣은 사본): `--only no-cover --objects`(모든 크기) 종료 0, 「설명」 펼침 63번, 열린 「보기」 노트 15줄.

## 3D 키트 보강 15회(2026-11-11, 18회 QA와 17회 메모)

키트·키트 문서·`tests/kit3d/`·`tools/check-scene-ops.mjs`만 고쳤고 장면 파일은 손대지 않았다(재현은 작업 트리 kit-r15의 `build/kit3d-test/r15-*` 임시 페이지). 시험 이름 `KIT15 n`, `tests/kit3d/kit15.test.mjs`. 돌연변이 검사는 하나만 바꾸고 해당 시험을 돌린 뒤 원본으로 되돌리고 sha256을 확인했다(모두 원래대로, 살아남은 것 없음).

- **1 「돌려 보기」에서 키트 밖을 눌러도 열린 「보기」 세 보기가 닫히지 않음(18회 QA: energy-forms-and-changes 화면 2, pendulum-lab 화면 1~3)**: 원인은 `runtime/input.mjs`의 창(window) 캡처 `pointerdown` 리스너가 자기가 가져가는 누름(돌리기·잡기)을 `stopImmediatePropagation`으로 멈춰, `runtime/ui.mjs`가 document에 단 「밖 누름」 리스너까지 가지 않았기 때문이다(Escape·보기 고르기·「보기」 다시 누름, 「고정」의 밖 누름은 원래 됐다). 고침: 회전 입력이 가져갈 누름이면 먼저 `input.closeOutside(e)`(boot가 `ui.closeOutside`에 연결)를 부르고, 세 보기를 닫았으면 누름은 거기서 끝난다(닫는 누름으로 돌거나 3D 물체를 잡지 않는다). PhET 조작 부품 위 누름(interactive)은 예전처럼 멈추지 않으므로 document 리스너가 닫고 시뮬레이션이 누름을 받는다(「고정」과 같음). 재현: 고치기 전 KIT15 1a 「「돌려 보기」: an outside mouse press closes … expanded true」, 1b 「the closing press grabs nothing 764 !== 647」로 실패 → 고친 뒤 통과. 실제 장면(이 작업 트리 HEAD 장면으로 주입, 리뷰어 `pickclose.mjs`와 같은 절차를 마우스와 손가락으로): energy-forms-and-changes 화면 2(index 1) 568×320·667×375, pendulum-lab 화면 1~3 844×390·667×375·568×320 모두 「고정」·「돌려 보기」 두 점에서 마우스·손가락 누름 뒤 닫힘, 보기 그대로, yaw 그대로(18회 QA 기록 `qa/r18/pendulum-lab/log.txt`는 「돌려 보기」에서 `outside-tap -> pickOpen=true`). 시험 KIT15 1a(observe: 「고정」 손가락, 「돌려 보기」 마우스 끌기는 닫기만 하고 돌지 않음, 다음 끌기는 돎, 손가락, 「보기」 다시·Escape), 1b(interactive: 열린 채 자석을 끌면 닫히기만 하고 자석은 그대로, 닫힌 뒤 같은 끌기는 자석을 옮김, Reset All 누름은 닫고 시뮬레이션에 감).

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 1 회전 누름에서 closeOutside를 부르지 않음 / boot가 연결하지 않음 / 닫고도 누름을 이어감(돌기·잡기 시작) | 1a, 1b ×3 |
| 1 조작 부품 확인보다 먼저 닫고 멈춤(조작 부품 누름을 삼킴) | 1b |
- 시험(1순위 커밋 전): kit3d 250/251(실패 1개는 아직 맞추던 3순위 시험 KIT15 3c), tools·energy-forms-and-changes·pendulum-lab 장면 시험 81/81.
- **2 열린 「보기」 세 보기 위에서 「설명」을 누르면 둘 다 열림(17회 메모, gas-properties 화면 3)**: **14회 뒤로는 일어나지 않는다.** 14회부터 세 보기가 열린 동안 「설명」은 `visibility: hidden`이라 그 자리를 눌러도 「설명」에 닿지 않고(키트 안 빈 곳이거나 세 보기), Tab과 `focus()`로도 초점이 가지 않는다. 그래서 「설명을 누르면 세 보기를 먼저 닫기」 코드는 넣지 않았다(닿을 수 없는 길의 지킴은 시험할 수 없다). 시험 KIT15 2(「설명」이 토글 줄 `info: "toggle"`일 때와 back 줄일 때: 열린 동안 가운데 점이 「설명」이 아님, 손가락·마우스 누름으로 안 열림, Tab 8번에 「설명」 없음, `focus()` 안 됨, 닫은 뒤 누르면 열림).

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 2 「설명」을 숨기는 CSS를 뺌(「고정 시점으로」만 숨김) | 2(같은 CSS를 지키는 KIT14 2a도 실패) |
- **3 V15 물체 덮음이 64 px² 밑을 보지 못함(17회 메모: gravity-and-orbits b01, 3~5 px 행성이 펼친 「개념도」 밑에 숨어도 통과)**: 화면 `objects` 행에 `minCover: <css px²>`(0 초과 `MIN_COVER_MAX` = 64 이하; 64는 `OBJECT_COVER` 기본값과 같음을 시험이 확인)를 쓰면 그 등록 물체(풀 행이면 모든 인스턴스 `<pool>#<n>`)는 상자 안 면적이 그 값 이상이면 덮였다고 본다. 줄 「covers 3D object "<id>" (N.N px², minCover M)」, 기본 64 이상이면 예전 줄 「(N cells of 4 px)」 그대로. 통과 문구 「(small objects counted: screen N <id> from M px²)」. 기본보다 느슨하게(64 초과)는 못 하고 `coverOk: true`와 같이 쓰면 거절. 기본값은 바뀌지 않았다. 시험 장면 `tests/kit3d/fixtures/variants/small-object.scene.mjs`(자석을 2.5 단위 상자로 등록). 시험 KIT15 3a(검사), 3b(가짜 id 지도: 등록 id·풀 id, 접두어는 풀이 아님, 기본 밑은 안 셈, 큰 물체는 칸 줄), 3c(실제 실행기: 토글 밑 작은 자석이 기본은 줄 없음, `minCover: 4`면 1280×800에서 「seg [12,12,188,64] covers 3D object "magnet" (19.0 px², minCover 4)」로 실패, 상태 없이 통과 문구에 이름).

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 3 범위 검사 없음 / 상한 128(느슨하게 가능) / coverOk와 같이 받음 | 3a ×3 |
| 3 uiOverObjects가 minCover 무시 | 3b, 3c |
| 3 풀 id가 인스턴스에 안 맞음 / 풀 이름 접두어로 맞춤 / minCover가 기본을 대신함(큰 물체도 px² 줄) | 3b ×3 |
| 3 실행기가 minCover를 안 넘김 / 통과 문구에 안 적음 | 3c ×2 |
- **4 펼친 「설명」 상자가 덮는 3D 물체는 노트(조정자 요청: coulombs-law 화면 1 740/667/568 `@state atomic-strong-close`, 펼친 표시가 arrow2의 대를 가로지름; 작은 폰에 8줄 표시를 놓을 물체 없는 칸이 없음)**: V15 no-cover에서 「설명」을 펼쳐(넘기는 쪽마다) 새로 생긴 줄 가운데 `uiOverObjects` 줄(등록 3D 물체·풀 인스턴스)은 보고서 `notes`(「screen … (설명 open): concept … covers 3D object …」, 통과 문구 「N cover note(s) of the opened 「설명」 block」)로 옮겼다. 14회 열린 「보기」와 같은 처리다. 펼친 상자의 키트 배치(`uiExtrasFit`)와 PhET 조작 부품·글자·수업 서랍 단추(`uiCovers`)는 그대로 실패, 접힌 상자는 물체까지 그대로 실패다. 재현: 본 작업 트리의 장면 작업자 truth(커밋 전, `scenes/coulombs-law/truth.json` 사본) `--only no-cover --objects --screen 1`: 이 키트로 종료 0, 노트 3줄(740×360·667×375·568×320 「@state atomic-strong-close (설명 open): concept [12,12,140,157] covers 3D object "arrow2" (16 cells of 4 px)」, 「9 with 「설명」 open, 3 cover note(s) of the opened 「설명」 block」). 14회 키트의 장면 작업자 기록 `scene-work/coulombs-law/r18/nc-final.log`에서는 같은 줄들이 실패였다. 시험 KIT15 4(자석 위 자기 자리 안내 글: 통과, 568×320·844×390 노트; Reset All 쪽 안내 글: 「(설명 open): caption … covers PhET control」로 실패).

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 4 물체 줄을 다시 실패로 / 노트를 돌려주지 않음 | 4, KIT8 4a ×2 |
| 4 통과 문구에 수를 안 적음 | 4 |
| 4 조작 부품·글자·배치 줄도 노트로(엄격한 쪽 뒤집음) | 4, KIT13 3c, KIT14 1c(이미 펼친 상자의 조작 부품 줄을 지키던 시험) |
- 고친 예전 시험: KIT8 4a(펼친 안내 글이 자석을 덮으면 「(설명 open)」 실패 → 같은 줄이 `notes`에 있고 실패 줄에는 없음, 접힌 상자는 그대로 자석 밖).
- 어느 장면의 「(설명 open)」 줄이 노트로 바뀌나: 잰 것은 coulombs-law 화면 1(위, 3줄)뿐이다. 장면 작업 기록(`scene-work/*/r17`, `r18`)에 「(설명 open) … covers 3D object」 줄이 남은 장면은 gas-properties 화면 2, energy-forms-and-changes 화면 1, circuit-construction-kit-ac·dc·dc-virtual-lab·ac-virtual-lab, build-an-atom, collision-lab이 있으나 이들은 고치는 중간 기록이라 지금 truth에서 남아 있는지는 이 키트로 다시 돌려야 안다(합친 뒤 `--objects` no-cover).
- 시험(4순위 커밋 전, 작업 트리 kit-r15, GPU, `--test-concurrency=2`): `node --test tests/kit3d/*.test.mjs tests/tools/*.test.mjs` + 장면 시험 energy-forms-and-changes·pendulum-lab 332/333(실패 1개는 바뀐 규칙을 지키던 KIT8 4a) → KIT8 4a 고친 뒤 그 시험만 다시 돌려 통과.
- 흐린 물체(조정자 요청, faradays-electromagnetic-lab pickup 전구 유리 `pBulb`, 불투명도가 id 지도 기준 0.9 밑): 새 키 없이 된다. 장면이 그 메시나 조상에 `userData.solidPick = true`를 달면 4회부터 `pickableMeshes`가 단단한 물체로 보아 V15 id 지도(덮음·hitbox)와 「돌려 보기」 누름 모두에 들어간다(KIT4 7b). 누름도 받게 되므로(그 물체의 주인이 끌 수 있는 것이면 유리를 눌러 잡힘) 원하지 않으면 알려 줄 것.

## V15 관문 시간 한도(2026-11-12, 소프트웨어 GL)

- 문제: 2026-11-12 `npm run verify`(21428초)에서 V15 31/61, 실패 30개 중 27개가 `[verify] timeout after 900000 ms`(장면 하나에 15분, 동시 3개, 다른 세션 부하 40~80). 키트 11~15회로 no-cover가 크게 늘었다.
- 혼자 잰 시간(verify와 같은 명령 `BSSHS_GL=software node tools/check-scene-ops.mjs dist/sims/<id>.html --id <id> --plain build/bsshs-theme/<id>/<id>_ko.html --quiet`, 브라우저 하나, 조작별 시간은 표준 오류의 `[V15] <조작>: ok (N ms)`):

| 장면 | 전체 | no-cover | hitbox | 나머지 조작 | 부하(시작 → 끝) |
| --- | --- | --- | --- | --- | --- |
| friction (화면 1, states 3) | 1474초 | 954초(패스 96 + 역순 재확인 24) | 128초 | 381초 | 7 → 26 |
| gravity-and-orbits (화면 2, states 1) | 1584초 | 1189초(패스 96 + 재확인 48, 「설명」 펼침 24) | 222초 | 162초 | 26 → 25 |
| energy-skate-park (화면 4, states 2) | 968초 | 638초(패스 216 + 재확인 96, 「설명」 펼침 68) | 42초 | 277초 | 25 → 20 |

  셋 다 혼자서도 15분을 넘는다. 가장 큰 몫은 no-cover이고, 패스 하나의 비용은 장면마다 다르다(약 2초~8초). 동시 실행 수가 원인이 아니다: 검사 하나의 SwiftShader GPU 프로세스가 코어 약 12개(1190%)를 쓰지만, friction은 혼자서도 한도를 넘었다. 그래서 동시 3개는 그대로 두고 시간 한도를 장면 표에서 계산하게 했다(위 「실행 순서와 시간」 3c).
- 증명(`node tools/verify.mjs --only V15 --jobs 2 --scene-done <세 장면> --site-dir dist --sims-dir build/bsshs-theme`, 부하 16 → 24, 중간 최고 39): **통과 3/3, 종료 코드 0, 2223초**. 부분 13개, 부분별 시간 / 한도: friction no-cover 1039초/95분, ops 411초/37분, hitbox 167초/18분; gravity-and-orbits no-cover 화면 0 521초·화면 1 553초/각 60분, ops 193초/45분, hitbox 264초/32분; energy-skate-park no-cover 화면 0~3 189·191·264·209초/60·60·60·77분, ops 365초/61분, hitbox 59초/16분. 가장 한도에 가까운 부분이 한도의 18%(friction no-cover). 부분으로 나눈 기계 시간 합 4427초는 혼자 잰 합 4026초보다 약 10% 많다(부분마다 크롬과 페이지를 새로 엶).
- 관문 전체에서 V15가 얼마나 걸릴지는 아직 재지 않았다. 61개 장면의 표로 센 단위는 no-cover 8671, ops 849, hitbox 349, 부분 252개다.
- 시험 `tests/verify/scene-parts.test.mjs` VP1~VP7, `tests/tools/gl-args.test.mjs` GL5(장면 검사의 자식 프로세스 호출은 하나이고 `BSSHS_GL: 'software'`). 돌연변이 검사:

| 돌연변이 | 실패한 시험 |
| --- | --- |
| 조작 종류 지킴(no-cover·hitbox 한 번씩) 뺌 | VP2 |
| ops 부분에서 pause를 뺌 | VP1(지킴이 막아 VP3~VP6도 실패) |
| 화면이 하나여도 `--screen`으로 나눔 | VP3(이름이 바뀌어 VP4·VP6도) |
| 부분 하나만 통과해도 장면 통과 / 부분이 0개여도 통과 | VP7 / VP7 |
| state의 `screen`을 무시 | VP4 |
| 여유 배수 4 → 2 | VP6 |
| 화면마다 도는 조작을 한 번으로 셈 | VP5 |
| hitbox가 「돌려 보기」 허용 여부를 무시 | VP5 |
| 장면 검사의 `BSSHS_GL: 'software'`를 뺌 | GL5 |
