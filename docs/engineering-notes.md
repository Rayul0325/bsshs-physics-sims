# 실무 메모


## PhET 빌드

- **`AssertionError: Unsupported brand: adapted-from-phet`로 빌드 실패.** chipper 2는 시뮬레이션 `package.json`의 `phet.supportedBrands`에 없는 브랜드를 거부하는데, 63개 중 상당수가 `phet`/`phet-io`만 적혀 있다. 빌드 도구가 이 오류일 때만 임시 슬롯의 `package.json`에 한 줄을 더해 다시 빌드하고 되돌린다. 빌드 기록의 `overlays`와 `strictError`에 남는다. `--no-brand-overlay`면 실패로 기록된다.
- **CCK AC 두 시뮬레이션이 `error TS5083: Cannot read file '…/phet-io/tsconfig-module.json'`으로 멈추고 `--type-check=false`로도 안 꺼짐.** 그 버전 chipper의 Gruntfile이 매번 `tsc --build`를 부르고, 그 설정이 비공개 PhET-iO 저장소 파일을 읽는다. 그 오류 하나만 났을 때 슬롯의 `chipper/js/grunt/Gruntfile.js`에서 타입 검사 호출 두 줄만 빼고 다시 빌드한 뒤 되돌린다(`chipper-skip-tsc`). 다른 타입 오류가 섞여 있으면 다시 하지 않고 실패로 둔다.
- **빌드 로그의 `WARNING404: Skipping potentially non-public dependency`.** PhET-iO 저장소(`phet-io`, `phet-io-wrappers`, `phet-io-sim-specific`, `studio`)는 비공개라 받을 수 없다. 학교판 빌드에는 쓰이지 않으므로 정상이다. 매니페스트 `unavailable`에 적힌다.
- **같은 소스를 빌드했는데 한국어 문자열이 날마다 다를 수 있음.** 번역 저장소 `babel`은 PhET가 SHA를 고정하지 않는다(PhET 빌드 서버는 빌드 순간의 main을 씀). 그래서 `dependencies.json` 주석의 릴리스 시각 직전 `babel` main 커밋을 골라 매니페스트의 `babelSha`에 고정했다. 바꾸지 않는다.
- **맥에서 패치 후보 파일을 잘못 찾음(`updateCheck.js`와 `UpdateCheck.js`).** 맥 파일 시스템은 대소문자를 구분하지 않아 `existsSync`가 둘 다 있다고 답한다. 후보 파일 존재 여부는 git에 묻는다. 새 규칙을 쓸 때도 파일 시스템 대신 git으로 확인한다.
- **같은 파일을 고치는 규칙 두 개 중 앞 규칙의 결과가 사라짐.** 예전에는 뒤 규칙이 다시 원본에서 시작해 덮어써서 charges-and-fields·under-pressure에 "PhET Menu Button"이 남았다. 지금은 `applyPatchRules` 한 번 안에서 같은 파일의 뒤 규칙이 앞 규칙 출력 위에서 이어진다(`tests/terms/compose.test.mjs`). 규칙을 여러 번의 호출로 나눠 적용하면 이 보장이 없다.
- **메뉴줄 배경을 토큰 색으로 바꾸면 joist 동작이 깨짐.** joist가 메뉴줄 색을 `'white'`/`'black'` 글자와 직접 비교해 글자색·로고를 고른다. 그래서 메뉴줄은 PhET 흰색 그대로 두고 글자색만 토큰으로 바꾼다. 홈 화면 메뉴줄이 비교하는 `HomeScreen.BACKGROUND_COLOR`(검정)도 그대로다.
- **자간이나 글자 크기를 시뮬레이션에 넣으면 실험 화면 배치가 달라짐.** 캔버스 글자의 폭 계산이 바뀌기 때문이다. 시뮬레이션에는 글꼴 종류와 색만 넣는다.
- **중간에 끊긴 빌드.** 같은 명령을 다시 실행하면 성공한 시뮬레이션(같은 의존 묶음 + `themeHash` + 결과 파일)은 건너뛴다. 처음부터는 `--force`. 워드마크 그림 크기 같은 코드 변경은 `themeHash`에 안 잡히므로 `--force`로 다시 빌드한다.
- **`slot … is in use by pid …`.** 다른 빌드가 그 슬롯을 쓰는 중이다. 기다리거나 `--slot N`. 죽은 프로세스의 잠금은 자동으로 회수된다. 새 시뮬레이션 빌드는 9번 슬롯부터 거꾸로 찾아 0번을 63개 빌드용으로 비워 둔다.
- **캐시 크기.** 미러·슬롯을 합쳐 약 15 GB다. 지워도 다시 받으면 같은 결과가 나온다(`rm -rf ~/.cache/bsshs-physics-sims`). 다만 워드마크 PNG도 다시 그려진다(아래).

## 학교 표기와 검사

- **워드마크가 컴퓨터마다 조금 다르게 그려짐.** 메뉴줄 워드마크 PNG는 빌드하는 컴퓨터의 Chrome 캔버스에서 그 컴퓨터의 한글 글꼴로 그려 `$BSSHS_CACHE/bsshs-wordmark/`에 저장하고 다시 쓴다. 다른 컴퓨터에서 빌드하면 PNG 바이트와 `bsshs-wordmark-sha256` 메타가 달라진다(검사는 그 빌드 안의 메타와 비교하므로 통과한다). 시작 화면 SVG와 사이트·서랍의 한글은 보는 기기의 글꼴로 그려진다. 배포 결과를 바이트 단위로 재현하려면 같은 컴퓨터·같은 캐시에서 빌드한다.
- **옛 RequireJS 계열 16개에서 워드마크 지문이 안 맞음.** 그 chipper는 로고를 mipmap으로 다시 인코딩한다. `check-sim`이 그 계열은 바이트 해시 대신 화면에 그려진 그림의 픽셀을 `bsshs-wordmark-png` 메타와 비교한다. 같은 이유로 PhET 로고 지문 검사도 그 계열에서는 못 잡으므로, 로고 PNG 원본 파일 자체를 빌드 때 바꾼다.
- **헤드리스 Chrome에서 390px 폭으로 열었는데 500px로 배치됨.** 헤드리스 Chrome은 창 폭 500px 아래로 내려가지 않는다. `check-sim`·`compare-layout`·`run-cases`는 600px 미만이면 CDP 기기 화면 흉내(DPR 3, 터치)로 연다. 직접 스크린샷을 찍을 때도 같은 방법을 쓴다. 실제 폭은 결과의 `viewport.innerWidth`로 확인한다.
- **메뉴줄 글자를 DOM에서 읽을 수 없음.** 메뉴줄은 캔버스/SVG다. 워드마크 확인은 scenery 장면 그래프에서 보이는 그림 노드를 찾아 한다. DOM에 표시를 넣는 방식은 실제로 그려졌는지 증명하지 못해 쓰지 않는다.
- **설정 창·키보드 도움말 창의 「PhET」 표기.** `check-sim`은 시작 화면·메뉴·About 창만 훑는다. 두 창은 열지 않으므로, 63개 빌드의 문자열 표 전체를 훑어 대신 확인했다(설정 창 `moreAccessibility` 한 문장을 고침). 새 문자열을 넣는 PhET 버전 변경이 있으면 이 점검을 다시 한다.

## 수업 서랍과 어댑터

- **옛 joist에서 `drawer.helpers.screen()`·`model()`이 빈 값.** joist 세대가 셋이다: `selectedScreenProperty`(새 계열), `screenProperty`(2019~2021), `screenIndexProperty` + `showHomeScreenProperty`(옛 계열, 홈 화면이 `sim.screens` 밖에 있음). 지금 도우미는 셋 다 처리한다(`tests/drawer/helpers-joist.test.mjs`). 그래도 wave-interference·faradays-law 어댑터는 화면을 직접 찾는다(화면 이름에 장면까지 붙이기 위해).
- **모델 속성 이름이 문서와 다름.** 같은 시뮬레이션도 버전마다 모델 속성 이름이 다르다. 빌드된 HTML을 브라우저에서 열고 콘솔에서 `phet.joist.sim.screens[i].model`을 직접 살펴 어댑터를 쓴다. PhET 저장소의 main 브랜치 코드를 보고 쓰지 않는다.
- **발전기·패러데이 전자기 실험실의 시간·기전력이 25배 어긋남.** 모델 시계는 1/25 s 단위로 걷고, `clock.elapsedTime`은 다음 단계까지 남은 나머지다. 시간은 단계 수 × 1/25 s로, 기전력은 모델의 단계당 값 × 25로 초 단위로 바꾼다. 그래야 「기전력 ÷ 선속 변화율」이 −N이 된다.
- **발전기 rpm 계기 값과 자석 회전 속력이 다름.** 화면 rpm 계기(`rpmProperty`)에는 코일 끌림(최대 0.2)이 곱해지지만 모델의 자석 회전에는 안 들어간다. 둘을 따로 측정 항목으로 두고 공식에 「참고」를 달았다.
- **기하 광학 거울의 곡률반지름 부호가 수업과 반대.** PhET 내부는 거울도 「볼록 +」다. 서랍에서는 수업 규약(오목 +, R = 2f)으로 바꿔 보여 준다. 물체가 초점에 있으면 PhET는 상 거리를 무한대 대신 10⁷ cm로 둔다.
- **파동 간섭 무늬 간격이 Lλ/d보다 5% 이상 큼.** PhET가 격자 위에서 파동 방정식을 풀고, 화면의 L이 d의 몇 배밖에 안 된다. V3 기대값은 두 슬릿까지의 경로차가 λ인 자리(정확한 기하)로 계산하고 허용 오차 4%를 준다. Lλ/d로 바꾸면 8~20% 어긋나 실패한다. 간섭 화면은 점파원 간격이 2칸 단위로 반올림되어 오차가 조금 더 크다.
- **어댑터에서 `import`를 쓰면 주입이 거부됨.** 어댑터는 HTML 안에 인라인 모듈 스크립트로 들어가 내려받을 곳이 없다. 필요한 것은 전역 `bsshsDrawer`와 `drawer.helpers`로만 얻는다.
- **서랍 안을 눌렀는데 시뮬레이션이 반응함(또는 그 반대가 의심될 때).** scenery는 `window`/`document`에서 입력을 받는다. 서랍 호스트가 포인터·터치·휠·키·포커스 이벤트를 `stopPropagation`으로 막는다. 서랍 안에 새 입력 요소를 넣어도 호스트 안에 두면 같은 보호를 받는다.
- **움직임이 멈추지 않는 양의 V3 결과가 `settled: false`.** 값이 0.1초 간격으로 세 번 같아질 때까지 기다리다 5초 뒤 마지막 값으로 비교한 것이다. 어댑터의 `apply`에서 일시 정지하거나 정상 상태로 보내 고정한다.
- **확인 상태를 바꿨는데 화면 배지가 그대로.** 상태와 해시는 주입할 때 계산해 HTML에 넣는다. `npm run build-site`(또는 `build-everything`)로 사이트를 다시 만들고, 검증·배포까지 다시 한다.
- **측정 키를 바꿨더니 학생의 예전 기록 칸이 비어 보임.** 기록은 키로 저장된다. 배포 뒤 키·단위·뜻을 바꿀 때는 `schemaVersion`을 올려야 예전 기록을 CSV로 건네고 지운다.
- **수소 원자 「에너지 준위」, 기하 광학 빛줄기, 반도체 「PN 접합」 결정 그림 때문에 서랍 없는 빌드끼리도 화면이 다름.** 계속 움직이거나 무작위로 그리는 화면이다. V9는 `--pause-clock`(첫 화면 뒤 joist 시계를 멈추고 시간 간격 0으로 한 번 그림)과 `--seed-random`(두 파일의 `Math.random`을 같은 시드로)을 함께 쓴다. 비교 결과의 `shotSha1`이 화면마다 달라야 화면 전환이 실제로 그려진 것이다.
- **3D 장면이 있는 시험 범위 시뮬레이션에서 V9가 1px(390)·수십 px로 실패하는데 차이가 버튼에서 먼 곳(키트 「보기」 토글 모서리)에 있음.** 닫힌 열기 버튼이 페이지와 같은 합성 층에 그려지면 Chrome이 그 층을 다르게 래스터해 다른 요소의 안티에일리어싱 픽셀이 1/255 바뀐다(버튼 모양·글자·색과 무관, 버튼을 숨기면 같아짐). `.open-btn`에 `will-change: transform`을 두어 버튼을 자기 층에 그린다(`tests/drawer/button-layer.test.mjs`). 버튼 근처가 아닌 곳의 작은 차이는 서랍 DOM이 페이지 층을 건드리는지부터 본다(호스트를 `display:none`으로 바꿔 다시 찍기).

## 새 시뮬레이션

- **타입 검사·빌드는 통과했는데 시작하자마자 멈춤.** 글자를 별명(`const S = …Strings`)이나 구조 분해로 썼다. chipper는 소스 글자를 그대로 훑어 `<Pascal>Strings.…StringProperty`처럼 한 줄로 이어 쓴 참조만 묶는다. 별명으로 쓴 글자는 경고 없이 빠지고, 실행 중 그 값이 없어 멈춘다. 빌드된 HTML에 그 키가 있는지 찾아 확인한다.
- **bamboo(그래프 부품)를 못 찾음.** 두 곳에 적는다: `package.json`의 `phet.phetLibs`에 `"bamboo"`(없으면 chipper가 묶지 않음), `tsconfig.json`의 `references`에 `{ "path": "../bamboo/tsconfig.json" }`(없으면 `tsc -b`가 실패). 예: `sims/bsshs-photoelectric/`.
- **`--locales=ko`로 빌드했는데 영어판이 나오고 `localeToLocalizedName` 오류로 멈춤.** chipper는 `babel/<id>/<id>-strings_ko.json`이 있어야 `ko`를 실제 언어로 인정한다. 빌드 도구가 `<id>-strings_en.json`(내용은 한국어)을 그 자리에 임시로 복사한다. 슬롯에 같은 이름의 babel 폴더가 이미 있으면 거부하므로, PhET 저장소와 겹치지 않는 id를 쓴다.
- **`must be lower-case letters with single dashes`.** chipper는 저장소 이름에 숫자·`_`를 받지 않는다. 틀의 package 이름이 폴더 이름(`_template`)과 다른 `bsshs-template`인 이유다.
- **`TReadOnlyProperty`를 기본 내보내기로 import해 타입 오류.** 고정된 부품 버전의 API를 따른다(`import type { TReadOnlyProperty } from '…/axon/js/TReadOnlyProperty.js'`). 헷갈리면 캐시의 `mirrors/<부품>.git`에서 `newSimBase` SHA로 파일을 읽는다. import는 `.ts` 파일이어도 상대 경로에 `.js` 확장자로 쓴다.
- **부품 쪽 타입 오류 2건이 늘 기록됨.** 공개되지 않은 `phet-io` 모듈을 못 찾는 오류다. 기록만 하고 실패로 보지 않는다. 시뮬레이션 자기 파일의 오류만 실패다.
- **공통 부품의 화면 낭독용 문자열 일부(예: 「Reset All」의 접근성 이름)가 영어.** 고정된 `babel`에 한국어가 없는 문자열이고, `?supportsInteractiveDescription=true`일 때만 노출된다. 68개 빌드 모두 같다. 테스트는 기본 설정에서 노출되는 접근성 이름에 영어가 없는지만 본다. 직접 번역 문자열을 덧대는 것은 용어 교정 범위(기존 번역의 오역 고치기) 밖이다.

## 시험 범위 목록을 바꿀 때

1. 새로 넣는 id에 `adapters/<id>/`의 세 파일과 `data/lessons/<id>.json`을 만든다. 하나라도 빠지면 `npm run build-site`/`build-everything`이 시작하자마자 멈추고 모든 id의 빠진 파일을 한꺼번에 출력한다(`assertExamComplete`). 그 목록을 그대로 할 일 목록으로 쓴다.
2. `tests/data/lessons.test.mjs`는 시험 범위 id를 `data/exam-scope.json`에서 읽지만, 나머지 54개 id(`OTHER_IDS`)와 전체 68개라는 수는 코드에 직접 적혀 있다. 변형 시뮬레이션을 시험 범위로 옮기거나 빼면, 또는 새 시뮬레이션을 더하면 이 목록과 수를 같이 고친다(안 고치면 단원 배정 테스트가 실패).
3. `data/verification-status.json`에 `npm run set-status -- <id> 확인 중`으로 항목을 만든다. 빠진 id는 「확인 중」으로 보이지만 기록을 남겨 둔다.
4. 시험 범위에서 빠지는 시뮬레이션(변형·새 것 모두)은 `data/units.json`의 단원에 남아 있어야 카드가 생긴다. 사이트는 새 시뮬레이션을 `sims/` 폴더에서 찾으므로 시험 범위에서 빠져도 공개는 계속된다.
5. 확인: `npm test` → `npm run build-everything` → `npm run verify`.

## 반복 작업 점검표

### 측정 항목·그래프·사례를 고친 뒤

1. `node tools/inject-drawer.mjs build/bsshs-theme/<id>/<id>_ko.html <id> --out <작업 폴더>/<id>.html` — 형식 오류면 종료 코드 1과 문제 목록.
2. `node tools/run-cases.mjs <작업 폴더>/<id>.html <id>` — 마지막 줄 `{"type":"summary","ok":true,…}`.
3. `node tools/compare-layout.mjs <작업 폴더>/<id>.html build/bsshs-theme/<id>/<id>_ko.html --width 390 --exclude-button --all-screens --pause-clock --seed-random` (1280도) — 종료 코드 0, `diffPixels` 0.
4. 해시가 바뀌었으므로 그 시뮬레이션이 「확인 완료」였다면 「확인 중」으로 보이게 된다. 의도한 변경인지 관리자에게 알린다.
5. 배포 뒤 키·단위·뜻이 바뀌었으면 `schemaVersion`을 올렸는지 본다.

### 용어 교정을 더한 뒤

1. 고칠 문자열이 실제로 빌드에 실리는지(영어 파일에 같은 키) 확인한다. `tests/terms/helpers.mjs`의 `loadPinnedTables()`가 `live` 표시를 준다.
2. `from`이 너무 짧아 다른 문자열까지 바꾸지 않는지 본다. 제목이 바뀌면 `data/titles.json`도 고친다.
3. `node --test tests/terms/*.test.mjs` → `node tools/build-sim.mjs <id> --brand bsshs --theme --force` → 같은 테스트 한 번 더(빌드 결과 검사는 학교판 파일이 있을 때만 돈다).
4. `global` 목록을 고치면 68개 모두의 디자인 지문(themeHash)이 바뀐다. 해당 문자열이 있는 시뮬레이션만 다시 빌드하면 V1이 나머지를 「themeHash 다름」으로 떨어뜨리므로 `npm run build-everything`부터 다시 한다. 한 시뮬레이션에만 필요한 교정은 `perSim`에 둔다.

### 패치 규칙을 더하거나 고친 뒤

1. `node theme/patches/dry-run.mjs` — 체크아웃 없이 63개 고정 버전 파일에서 규칙마다 적용 수와 파일 버전 수를 본다. 필수 규칙이 0인 버전이 없어야 한다.
2. `node --test tests/theme/*.test.mjs`.
3. `npm run build-everything` 뒤 `npm run verify -- --only V1,V2,V10b` — 그다음 전체 `npm run verify`.

## 검증 실행

- **`build-everything` 직후 배포하면 물리 검사에 실패한 기능이 나감.** 물리 검사 실패에 따른 제외(새 시뮬레이션 통째로, 변형 시뮬레이션은 서랍만)는 `npm run verify` 안에서 `dist/`를 다시 만들 때만 적용된다. `build-everything`은 마지막 줄에 이 주의를 출력한다. 종료 코드 0으로 끝난 `npm run verify`가 만들거나 확인한 `dist/`만 배포한다. 사이트 빌드가 `exclusions.json`을 직접 읽지 않는 것은, 오래된 제외 기록이 고친 뒤에도 시뮬레이션을 계속 빼는 일을 막기 위해서다.
- **`--only`에 V3 없이 돌렸더니 V1 결과가 이상함.** V3가 없으면 V1은 마지막 V3 실행이 남긴 `build/verify/exclusions.json`을 그대로 쓴다. 제외 기록에는 `kind`(`sim` = 사이트에서 뺌, `drawer` = 서랍만 뺌)가 있고, V1의 개수는 `sim`만 줄인다. `kind`가 없는 옛 기록은 `sim`으로 읽힌다. 고친 뒤에는 `npm run build-everything` 후 V3를 포함해 다시 검증한다.
- **사례도 다 통과했는데 V3가 실패.** 허용 오차를 1%보다 넓힌 측정 항목에 「참고」 설명이 없다. 그 측정 키를 `variables`에 가진 공식의 `note`를 「참고: …」로 쓴다(보고서에 키, 허용 오차, 첫 사례 이름이 나온다).
- **V6·V4가 「건너뜀」 때문에 실패.** 사이트 브라우저 테스트는 `BSSHS_SITE_DIR`(없으면 `dist/`)에 `index.html`이 있어야 돌고, 실제 빌드 테스트는 `build/bsshs-theme/`에 파일이 있어야 돈다. verify는 건너뛴 테스트가 있는 항목을 실패로 본다. `npm run build-everything`을 먼저 한다.
- **V10c가 「실명 목록 파일 없음」으로 실패.** 새 컴퓨터에는 `~/.config/bsshs-physics-sims/private-names.txt`가 없다. 관리자에게서 받아 두거나 `BSSHS_PRIVATE_NAMES`로 위치를 준다. 목록이 비어 있어도 실패다.
- **브라우저 검사가 동시에 여러 개 돌다 이상하게 실패.** verify는 V2가 끝난 뒤 `npm test`를 돌린다(테스트도 브라우저를 많이 씀). 다른 에이전트·작업이 같은 컴퓨터에서 Chrome을 많이 띄우고 있으면 기다렸다가 혼자 다시 돌린 뒤 판단한다.
- **V15가 `[verify] timeout after 900000 ms`로 무더기 실패(2026-11-12, 31/61, 시간 초과 27개).** 키트 11~15회로 no-cover가 크기 12개(+서랍) × 두 보기 × 「설명」·「보기」 펼침 × 장면의 `states`까지 재게 되면서, 소프트웨어 GL에서 혼자 돌려도 friction 1474초(no-cover 954초), gravity-and-orbits 1584초(no-cover 1189초), energy-skate-park 968초가 걸렸다(부하 20~35). 한 장면 15분 한도는 friction의 no-cover 하나보다 짧았다. 이제 verify는 V15를 부분(`ops`·`hitbox`·화면별 `no-cover`)으로 나눠 부분마다 크롬과 표에서 계산한 시간 한도를 준다(`tools/lib/verify-core.mjs` `v15Parts`, docs/verify.md 3c). 관문을 GPU로 바꾸거나 검사를 줄이지 않는다. 한도를 넘는 부분이 다시 나오면 그 장면을 혼자 `BSSHS_GL=software node tools/check-scene-ops.mjs … --only <조작>`으로 재고(표준 오류의 `[V15] <조작>: ok (N ms)`), 단위 시간이 `V15_BUDGET`보다 큰지부터 본다. 패스 하나의 비용은 장면마다 4배쯤 다르다(energy-skate-park 약 2초, friction·gravity-and-orbits 약 8초).
- 전체 시간(32코어 맥, 2026-11-04): `build-everything` 처음 약 6분 30초, 바뀐 것이 없을 때 약 1분 50초. `verify` 약 7분.

## 안쪽 디자인 검사 (V11·V12)

- **클래스 이름이 `Ta`, `Sh`로 나옴.** 빌드가 이름을 뭉갠다. 노드 이름은 `phet.<이름공간>.<이름>`(`phet.scenery.Path`, `phet.faradaysLaw.MagnetNode`)을 훑어 생성자 → 이름 표를 만들어 찾는다. 이름공간에 등록되지 않은 클래스는 `anonymous`다. `canvasNodes`와 예외의 `node`는 이 이름(`MagnetNode` 또는 `faradaysLaw.MagnetNode`)으로 적는다.
- **`getSelfShape()`가 아주 느림.** wave-interference 한 화면(노드 2,740개)에서 24초, 3D 노드가 든 buoyancy에서는 탭이 죽었다. 같은 도형 상자는 `getShape()`로 얻는다(비용 거의 없음, 비교한 118개 노드에서 상자가 같음).
- **시뮬레이션 시계를 멈추면 키보드 도움말 창이 안 열림.** 조이스트는 `activeProperty`가 꺼지면 `display.interactive`도 끈다. 창을 열기 전에 `display.interactive = true`만 다시 켠다(모델은 계속 멈춤). 창은 Escape로 닫히지 않으므로 `sim.modalNodeStack`의 맨 위 노드를 `hide()`한다.
- **창의 노드는 열려 있을 때만 보임.** 닫힌 창의 노드는 `visible = false`라서 장면 그래프를 보이는 노드만 훑으면 열린 동안에만 잡힌다. 창 보기에는 바탕 화면의 노드도 그대로 있으므로(막 뒤에 가려진 채) 화면 보기에서 이미 본 것을 빼고 새로 생긴 것만 센다.
- **시간 흐름이 매번 다르면 움직이는 시뮬레이션이 흔들림.** 난수를 고정하고, `performance.now`·`Date.now`를 프레임마다 1/60초 가는 가상 시계로 바꾸고, 시뮬레이션이 다 지어진 뒤 30프레임에서 시계를 멈춘다(`tools/lib/page-control.mjs`). `requestAnimationFrame`을 감싸서 실제 시간과 상관없이 프레임 수로 센다. 첫 측정 전에 이미 멈춰 있다.
- **전체 규칙 글만 해시에 넣으면 그림을 고쳐도 건너뜀.** 해시는 시뮬레이션마다 계산하고 색 파일(토큰 값으로 푼 것)과 그 시뮬레이션이 쓰는 그림 SVG 글을 넣는다. 예외·`canvasNodes`는 빌드에 영향이 없어 넣지 않는다. 새 시뮬레이션은 소스가 토큰 모듈을 가져다 쓸 수 있으므로 `sim` 묶음 전체를 넣는다.
- **옛 RequireJS 계열은 모듈이 없다.** charges-and-fields, pendulum-lab, plinko-probability, projectile-motion, under-pressure는 `*_png.js`가 커밋되어 있지 않고 빌드 도구가 PNG를 읽는다. 다섯 시뮬레이션 모두 고정 버전에 PNG는 39~60개, 모듈은 0개임을 확인했다. 그림 규칙은 이 계열에서 PNG와 `license.json`만 바꾼다. 다른 계열은 PNG 옆에 `_png.js`/`_png.ts`가 커밋되어 있으면 PNG와 모듈을 함께 바꾼다(밉맵 모듈은 단계 수를 그대로 두고 데이터만 다시 만든다).
- **흰 글자 위의 물리 색.** 자석 N/S의 「N」「S」 글자는 흰색이다. 처음 고른 자석 색(`#e04a4f`, `#4a7fdc`)은 흰 글자와 대비가 3.9~4.0:1로 V11의 4.5:1에 걸렸다. 흰 글자가 얹히는 토큰은 흰색과 4.5:1 이상으로 고른다(`sim.physics.magnetN`, `magnetS`, `positive`, `negative`는 그렇게 맞춰 두었다).

## 배포 (Cloudflare Pages)

- **`wrangler pages project create`가 `Missing entry-point`로 실패.** wrangler 4.157은 `--force` 없이 Workers 쪽으로 넘기려 한다. 프로젝트는 이미 `--force`로 한 번 만들었다. 다시 만들 일이 없고, 배포 명령에는 `--force`를 붙이지 않는다.
- **`curl https://…/sims/<id>.html`이 308.** Pages가 확장자를 떼는 주소(`/sims/<id>`)로 보낸다. 실제 주소 확인은 `curl -L`로 따라가서 한다. 사이트의 링크는 `.html`을 그대로 쓰며 이동을 거쳐 열린다.
- **없는 주소인데 200이 나옴.** `dist/`에 `404.html`이 없어 Pages가 모르는 주소마다 `index.html`을 200으로 돌려준다(단일 페이지 앱 처리). 시뮬레이션 파일이 빠진 배포도 `/sims/<id>`가 200으로 보인다. 실제 주소 확인은 상태 코드가 아니라 내용(`dist/` 파일과 바이트 비교, 또는 시뮬레이션 `<title>`)으로 한다.
- **배포 뒤 「어느 dist가 올라갔나」.** `dist/`는 `build-everything`이나 `build-site`가 통째로 지우고 다시 만든다. 배포 전 `build/verify/report.json`의 시각이 `dist/` 안 파일들의 수정 시각보다 늦은지 보고, 아니면 다시 검증한다.
- **배포 뒤 루트에 `.wrangler/`가 생김.** wrangler 임시 폴더다. gitignore되어 있으며 커밋하지 않는다.

## 그림 안에 그려진 이름

- **「PhET」 글자가 공개 화면에 나옴.** 스웨터 옷깃(`balloons-and-static-electricity`), 지폐(`circuit-construction-kit-common`), 자리표시 그림(`balancing-act`)에 글자가 그림으로 들어 있었다. check-sim은 시뮬레이션이 직접 쓴 글자만 읽어서 놓친다. 그림을 새로 넣을 때는 `tools/scan-art-text.swift`(맥 전용 Apple Vision 글자 읽기)로 다시 살핀다. 24×12픽셀 미만 그림과 SVG 그림은 읽지 않는다. 글자만 지운 원본은 `theme/art/map.json`의 `png` 항목으로 넣고 원래 라이선스 기록에 수정 사실을 덧붙인다.


## 장면 검사의 GL: GPU(Metal)가 기본 (2026-11-10)

- V13·V14·V15와 키트 브라우저 테스트는 `tools/lib/scene-page.mjs`의 `GL_ARGS`로 크롬을 띄운다. 맥에서는 ANGLE Metal로 GPU를 쓰고, `BSSHS_GL=software`를 주거나 맥이 아니면 SwiftShader(CPU)로 돌아간다. V16 성능 검사는 약한 PC 기준이라 늘 SwiftShader(`SOFTWARE_GL_ARGS`)다.
- 바꾼 이유: SwiftShader가 검사용 크롬마다 CPU로 3D를 그려 그래픽 도우미 프로세스가 코어 약 17개를 쓰고 GPU는 0%였다. 부하 약 220에서 gravity-force-lab V13 86→22초, V14 163→29초, V15 no-cover 591→40초였고 행 결과는 줄 단위로 같았다(`tests/tools/gl-args.test.mjs` GL1~GL4).
- 직접 띄우는 스크린샷 스크립트도 같은 플래그(`GPU_GL_ARGS`)를 쓰면 빠르다. 픽셀 하나까지 같아야 하는 비교라면 두 방식을 섞지 말 것.
- 단, GPU가 모든 장면에서 같지는 않다: geometric-optics V13 시작 상태 2행(`framedImgOn`, `imagePointer`)이 GPU에서만 다르고, hookes-law no-cover 한 줄의 칸 수가 4/5로 달랐다(2026-11-11). 그래서 배포 관문 `npm run verify`는 V13~V16을 `BSSHS_GL=software`로 돌린다(GL5). 장면을 고칠 때는 GPU로 빠르게 돌리고, 마지막 판단은 소프트웨어 GL이다. (12회 원인: geometric-optics의 두 행은 GPU 탓이 아니라 시간 경합이었다. PhET가 액자 물체의 상을 빛줄기가 도착한 뒤(화면을 연 뒤 약 0.9초) 보여 주는데, V13은 처음 상태에서 장면 보고를 먼저 읽고 수백 ms 뒤 2D 노드를 읽는다. GPU에서는 보고가 그 순간 앞이라 「scene 0 vs node 1」, SwiftShader에서는 첫 보고가 약 10초 걸려 이미 지난 뒤였다. 이제 V13은 읽는 동안 등록 물체의 보임이 바뀐 상태를 최대 4번 다시 읽고 결과의 `settleRetries`에 적는다: 「screen 0 state start: imagePointer, framedImg, framedImgOn」. 시험 KIT12 7a·7b) circuit-construction-kit-ac-virtual-lab V14의 `bulbBrightness` 추세와 wave-on-a-string V14의 `beadLayout` 추세(「trend needs at least 3 states where both values vary」)도 GPU에서만 실패한다(ccK 순위 상관 −0.501, 소프트웨어 −1; wave-on-a-string 2026-11-11 GPU 2회 실패·소프트웨어 통과).
- **V13이 소프트웨어 GL에서만 움직이는 물체의 행을 떨어뜨림(2026-11-12, wave-on-a-string `string` 164 px).** 렌치를 옮긴 뒤 줄의 파동이 아직 가는 동안 장면 보고와 2D 노드를 수백 ms 사이로 읽어 두 순간을 비교했다(같은 순간에는 0.34 px). SwiftShader는 프레임이 느려 파동이 몇 초 더 남는다. 이제 V13은 두 장면 보고 사이에 등록 물체가 행의 tol보다 더 움직였으면 시뮬레이션 시계를 멈추고(joist `activeProperty`, V9의 `--pause-clock`과 같음, 키트는 계속 그림) 그 상태를 다시 읽은 뒤 시계를 다시 켠다. `settleRetries`에 「screen 0 state wrench-down: moved string (sim clock stopped for the retake)」처럼 적힌다(시험 `tests/kit3d/v13-moving.test.mjs`).
- **홈 화면에 갔다 돌아오면 3D가 사라짐(2026-11-12, bsshs-polarization·models-of-the-hydrogen-atom·quantum-measurement V15 home-back).** 서랍 버튼 자리 계산이 패널 배경을 찾으며 `k.shape`를 읽었는데, scenery의 Circle·Line은 이 게터에서 모양을 만들어 둔다. 키트는 화면에 들어갈 때 truth 노드를 종류(kind)로 확인하므로, 처음엔 「node」였던 원이 돌아올 때 「shape」가 되어 화면이 2D로 떨어졌다. 서랍은 이제 메서드가 있는지만 보고, 키트는 Circle·Line의 kind를 둘 다 받는다.

## 검사용 크롬 분리 (2026-11-15)
- **헤드리스 검사가 평소 크롬을 막음(2026-11-12).** 검사 도구는 `channel: 'chrome'`으로 `/Applications/Google Chrome.app`을 띄운다. 이 헤드리스 프로세스도 맥에서 같은 앱(`com.google.Chrome`)으로 등록돼, verify가 크롬 수십 개를 띄운 동안에는 사용자가 크롬을 열어도 헤드리스 쪽이 앞으로 와서 창이 0개였다. 그래서 다른 창에서 verify를 멈춰야 했다.
- 대응: 같은 크롬을 APFS 복제(`cp -cR`)하고 `CFBundleIdentifier`만 `com.bsshs.check-chrome`으로 바꾼 뒤 ad-hoc 서명한 사본(`~/.cache/bsshs-physics-sims/check-chrome/BSSHS Check Chrome.app`)을 쓴다. `tools/lib/isolated-chrome.mjs`를 `NODE_OPTIONS=--import`로 미리 불러 `BSSHS_CHROME`이 있으면 `channel: 'chrome'` 실행을 그 사본으로 바꾼다. 실행 파일·버전(157.0.8103.51)·플래그가 같아 판정 기준은 같고, 앱 이름표만 다르다(`lsappinfo`에서 `com.bsshs.check-chrome`으로 따로 보임, 사본 헤드리스로 SwiftShader WebGL2 확인, masses-and-springs V12 0개).
- 크롬이 업데이트되면 사본을 다시 만들어야 버전이 맞는다(프레임워크 폴더 안 버전마다 안쪽부터 서명; `--deep` 한 번은 "embedded framework contains modified or invalid version"으로 실패).

## V9 화면 비교는 CPU 래스터로 (2026-11-18)
- **증상**: verify 6회차 V9에서 wave-interference 1280 「회절」 25px, 따로 다시 돌린 V9에서 bending-light 1280 「프리즘」 576px가 실패했다. 같은 파일로 다시 돌리면 대부분 통과했고, 실패할 때는 늘 같은 자리·같은 픽셀 수였다(프리즘 상자의 놋쇠 회전 손잡이 5개 음영, 눈으로는 구분 안 됨).
- **서랍 탓이 아님**: 1280에서 30번씩 비교했을 때 서랍 있음 vs 없음 실패 2·5번, 서랍 없는 3D 페이지끼리 1·7번, 3D 없는 원본끼리 0·0번이었다.
- **다시 찍기로는 안 됨**: 한 페이지 안에서는 0.3·1·3초 뒤에도 그림이 같고, 페이지를 새로 열 때마다 두 그림 중 하나로 정해진다(48번 중 10번 다른 쪽). 「안내」 화면을 거친 뒤에만 생기고, 키트 화질 단계(늘 0)·화질 고정과는 상관없었다. scenery 쪽 Image 노드 상태(SVG `image`, 크기, 투명도)도 두 그림에서 같았다.
- **원인**: 크롬의 GPU 래스터. `--num-raster-threads=1`(11/48)·`--disable-checker-imaging`(14/48)은 그대로였고, `--disable-gpu-rasterization`에서는 48번 모두 한 그림이었다. 그래서 아래처럼 바꿨다.
- **CPU 래스터만으로는 부족**: GPU 래스터만 끄자 models-of-the-hydrogen-atom 1280 「에너지 준위」에서 y 736 한 줄(256px 타일 경계, 254·508·762px)이 새로 달라졌다(자기 자신과 비교 5/10, 서랍 있음 vs 없음 8/10). 타일의 바뀐 부분만 다시 그리는 부분 래스터 탓이라 `--disable-partial-raster`를 더하니 0/10·0/10이었다.
- **대응**: `tools/compare-layout.mjs`는 두 페이지 모두 `CAPTURE_ARGS`(GPU 래스터 끔 + 부분 래스터 끔)로 띄운다. 비교 대상·허용 픽셀 0은 그대로다(시험 `tests/tools/compare-layout-raster.test.mjs`).

## V15 끌기는 움직임마다 한 프레임 (2026-11-18)
- **증상**: verify 6회차 V15에서 wave-on-a-string 조작 `drag leftY: 3D -104 vs 2D -83.9`. 따로 돌리면 통과(4/4, 화질 고정 전 코드도 2/2)했다.
- **PhET 쪽 경합**: 이 시뮬레이션은 모델을 초당 50번(20ms) 움직이는데 화면은 초당 60번 그린다. 모델 단계가 없는 프레임에서도 `step`이 `nextLeftY = yNow[0]`을 쓰므로, 렌치를 끈 목표값이 그 프레임 직전에 들어오면 버려진다(WOASModel.ts `step`, WrenchNode.ts `drag`). 2D 페이지 30번 중 약 40%에서 입력이 적어도 하나 버려졌다. 3D 페이지는 프레임이 20ms보다 느려 거의 버려지지 않는다.
- **왜 끝값까지 바뀌었나**: 끌기는 10번 움직이고 7번째부터 목표가 -104(최대 진폭 1.3cm × 80)로 같다. 그런데 부하가 크면 크롬이 프레임 사이에 쌓인 움직임을 한 번에 넘겨, 마지막 다섯 번이 한 프레임에 들어가 함께 버려졌다(5번째 목표 -83.9에서 멈춤). 30ms 간격 방식에서 연달아 버려진 입력은 최대 4개였다(부하 200+).
- **대응**: `mouseDrag`·`touchDrag`는 누름·움직임·뗌마다 한 프레임을 기다린다(`inputFrame`, 시험 `tests/tools/drag-frames.test.mjs`). 움직임이 묶이지 않으니 연달아 버려지는 입력은 최대 1개였고(30번, 부하 265), 끝의 같은 목표 4개 가운데 하나는 반드시 들어가 30번 모두 -104였다. 판정(값·허용 오차)과 끄는 경로는 그대로다.
- **남는 한계**: 끝 목표가 하나뿐인 끌기(최대 진폭에 닿지 않는 끌기)는 지금도 PhET 경합으로 마지막 입력이 버려질 수 있다(dy -100으로 30번 중 4번). 지금 wave-on-a-string 줄은 끝이 최대 진폭이라 영향이 없다. 새 끌기 줄을 만들 때 모델이 프레임마다 입력을 덮어쓰는 시뮬레이션이면 끝을 범위 밖까지 끌 것.

## V15 입력 조작은 프레임 제한을 켠 크롬으로 (2026-12-12)
- **증상**: 끌기 수정(위 절) 뒤 wave-on-a-string 조작을 단독으로 돌리자 반대쪽이 틀렸다. `drag leftY: 3D -104 vs 2D 0`. 원본 2D 페이지의 렌치가 움직이지 않았다.
- **측정**: 2D 페이지에서 모델 `step`에 들어가는 dt를 기록했다. 장면 검사용 크롬 플래그(`GL_ARGS`)로 열면 프레임이 초당 약 88번 오고, 두 번에 한 번꼴로 1ms 간격으로 붙어서 왔다(2초에 177번 중 75번이 5ms 미만). 플래그 없이 열면 0/120, 소프트웨어 GL만 두고 `--disable-gpu-vsync`·`--disable-frame-rate-limit` 두 개를 빼도 0/119였다. 3D 페이지를 같이 열었는지와는 관계가 없었다.
- **왜 끌기가 버려지나**: PhET `WOASModel.step`은 한 프레임의 dt가 직전 값에서 30%보다 많이 바뀌지 못하게 막는다. 1ms 프레임이 섞이면 직전 dt가 실제(16.7ms)보다 작은 0.006~0.011초로 내려가고, 50Hz 모델 단계는 더 적은 프레임에서만 돈다. 단계가 없는 프레임마다 `nextLeftY = yNow[0]`이 렌치 목표를 덮어쓰므로, 끌기가 처음 한두 칸에서 멈출 수 있다(-16.8, -50.3, -67.1, 0).
- **대응**: 끌기·클릭·터치·키보드는 프레임 제한 두 플래그를 뺀 크롬에서 2D·3D 두 페이지를 함께 연다(`check-scene-ops.mjs` `inputGlArgs`·`inputPages`, 시험 `tests/tools/input-frame-cap.test.mjs`, 돌연변이 4개 각 1건 실패). 학생 브라우저는 화면 주기에 맞춰 그리므로 이쪽이 실제와 같다. 같은 끌기 8번: 플래그 있음 2/8에서 2D가 -67.1·-50.3, 없음 8/8에서 두 페이지 모두 -104. 판정 값·허용 오차·입력 경로는 그대로다. 다른 부분(no-cover, hitbox, 화면 전환 등)과 V16 성능 검사는 `GL_ARGS` 그대로다.
- **함께 알아 둘 것**: 프레임 제한을 켜면 같은 브라우저의 2D 페이지도 무거운 3D 페이지에 맞춰 약 0.1초 간격으로 그려진다. 간격이 고르면 이 모델은 프레임마다 단계를 돌아 입력을 잃지 않는다(8/8). 120Hz 화면처럼 프레임이 20ms보다 짧고 고르면 원본 PhET도 단계 없는 프레임이 생기므로, 끝 목표가 하나뿐인 끌기는 지금도 위 절의 한계가 남는다.

## verify를 `BSSHS_GL=software`로 통째 띄우지 않는다, 시간 초과는 자식까지 끈다 (2026-12-13)

- **증상**: 7회차(`BSSHS_GL=software npm run verify` 꼴로 띄움)에서 TEST가 20분 한도에 걸려 잘렸고(58/59, button-clear CB5 15분 시간 초과), 같은 출력에서 세는 V10a가 0/0 실패가 됐다. 혼자 다시 돌려도 같았다(1200초, 부하 135).
- **원인**: verify는 V13~V16에만 `BSSHS_GL: 'software'`를 스스로 준다(docs/verify.md 3c, 시험 GL5). 환경 변수로 통째 주면 `npm test`의 키트 브라우저 시험(tests/kit3d, button-clear 등 `GL_ARGS`를 쓰는 파일)까지 SwiftShader로 돌아, 파일 10여 개가 한꺼번에 CPU 렌더링을 한다(kit10 하나만 492초). 변수 없이 다시 돌리면 TEST 1184/1185, 554초(6회차 580초와 비슷), V10a 13/13.
- **대응 1**: 배포 관문은 문서대로 `npm run verify`만 쓴다(격리 크롬 설정은 그대로 둬도 된다). `BSSHS_GL=software`는 장면 검사 도구를 혼자 돌릴 때만 붙인다.
- **대응 2**: verify의 `runNode`가 시간 초과 때 바로 아래 자식만 SIGKILL하던 탓에, `node --test`가 띄운 파일별 시험 프로세스(각자 크롬을 가진)가 launchd 아래로 넘어가 계속 돌았다(7회차 뒤 8개, 재실행 뒤 10개, 부하 120 이상). 이제 `tools/lib/proc-tree.mjs` `killTree`가 프로세스 표에서 그 자식의 자손 PID만 골라 멈춘(SIGSTOP) 뒤 함께 끈다. 이름 패턴으로 죽이지 않으므로 다른 작업은 건드리지 않는다. 시험 `tests/tools/proc-tree.test.mjs` PT1~PT3(돌연변이: 자손 끄기 빼기 → PT2, 직계 자식만 찾기 → PT1, `child.kill` 되돌리기 → PT2·PT3).
- 같은 회차의 V2 models-of-the-hydrogen-atom 390px 180초 시간 초과는 혼자 다시 돌리니 7.7초에 통과했다(136/136). 한 번뿐인 멈춤이라 원인을 따로 잡지 못했다.
