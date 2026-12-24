# 수업 서랍 (시험 범위 14개 시뮬레이션)

빌드된 시뮬레이션 HTML에 **빌드 뒤에** 넣는 공통 서랍입니다. PhET 소스는 고치지 않습니다.
화면 가장자리 버튼을 누르면 옆에서 서랍이 나오고(세로 휴대폰에서는 아래에서 올라오는 시트), 탭은 「측정」「그래프」「공식」 세 개입니다.
**서랍을 열면 실험 화면이 줄어들어 서랍 옆(시트 위) 남은 공간에 다시 배치되므로 아무것도 가리지 않습니다. 닫으면 원래 배치와 같고**, 서랍을 닫아 두면 실험 화면은 원래와 픽셀 단위로 같습니다(열기 버튼 자리만 다름, `tools/compare-layout.mjs`로 확인).

```sh
node tools/build-sim.mjs generator --brand bsshs --theme                 # 학교판 빌드
node tools/inject-drawer.mjs build/bsshs-theme/generator/generator_ko.html generator   # 서랍 넣기 (그 파일을 고쳐 씀)
node tools/compare-layout.mjs <서랍 넣은.html> <원래.html> --width 390 --exclude-button   # V9
node tools/check-sim.mjs <서랍 넣은.html>                                 # 기존 검사도 그대로 통과해야 함
```

## 시뮬레이션마다 만들 파일 (고정된 약속, 바꾸지 말 것)

`adapters/<id>/` 아래에 세 파일을 둡니다. 예시는 `adapters/_example/`(발전기, 연습용)입니다.

### `drawer.json` (해시에 들어감)

```json
{ "simId": "<id>", "schemaVersion": 1,
  "groups": [ { "id": "light", "name": "빛" } ],
  "measurements": [ { "key": "wavelength", "name": "파장", "short": "빛의 파장", "unit": "nm", "classUnit": { "unit": "m", "factor": 1e-9 },
                      "primary": true, "order": 1, "precision": 3, "hint": "짧을수록 광자 한 개의 에너지가 큼", "group": "light" } ],
  "graphs": [ { "id": "energy-vs-frequency", "title": "진동수와 광자 에너지", "x": "frequency", "y": "photonEnergy", "fit": "linear" } ] }
```

- `simId` = 폴더 id. 다른 최상위 키는 받지 않습니다(`groups`는 선택).
- `schemaVersion`: 측정 항목 정의의 버전(1 이상 정수). **배포 뒤에 항목의 뜻·단위·키를 바꾸면 반드시 올립니다.** 올리면 학생 브라우저의 예전 기록은 새 표와 섞이지 않고, 서랍을 열 때 「이전 기록 CSV 내려받기」로 건네준 뒤 지워집니다.
- `measurements[]`: `key`(camelCase, 겹치면 안 됨), `name`(한국어), `unit`(시뮬레이션 화면 단위, 없으면 `""`), `classUnit`(선택: `unit`, `factor`, `offset`; 수업 단위 값 = 값 × factor + offset).
  - `key`는 같은 양이면 `data/lessons/<id>.json`의 변수 키를 그대로 씁니다. 그래야 「공식·용어」 탭이 현재 값을 공식에 대입해 보여 줍니다.
  - 단위가 다르기만 하면(eV↔J, nm↔m) `classUnit`을 적습니다. 표·CSV·현재 값에 두 단위가 함께 나옵니다. 값은 시뮬레이션을 따릅니다.
  - 화면에 숫자가 없는 시뮬레이션은 모델 값을 측정 항목으로 꺼냅니다. 이 값은 **서랍 안에만** 나옵니다(실험 화면에 글자를 더하지 않음). 상대값이면 이름에 「(모델 값)」처럼 밝힙니다.
- **보이는 방식만 정하는 선택 필드**(어긋나면 주입이 멈춥니다). 키·단위·변환의 뜻을 바꾸지 않으므로 `schemaVersion`을 올리지 않습니다(물리 내용 해시는 `drawer.json`이 들어가므로 바뀌고, 모든 확인 상태가 「확인 중」으로 보입니다).
  - `primary: true`: 「지금 측정」 큰 카드로 보일 항목(시뮬레이션마다 3~6개가 알맞습니다). 아무것도 표시하지 않은 `drawer.json`은 앞의 4개를 카드로 씁니다. `order`(1 이상 정수, `primary`와 함께만, 겹치지 않음): 카드 순서. 없으면 적은 순서입니다.
  - `short`(한국어, 16자 이하): 카드의 짧은 이름. 표·CSV·자세히 목록의 이름은 그대로 `name`입니다.
  - `hint`(한국어 한 줄, 60자 이하): 카드 밑 설명. 부호의 뜻(예: 「실상은 +, 허상은 −」)이나 읽는 법을 한 줄로 적습니다.
  - `precision`(1~8): 화면에 보일 유효숫자 자릿수(기본 4). CSV와 그래프 눈금은 바뀌지 않습니다.
  - `group`(`groups[].id`): 「자세히」에서 이 항목이 놓일 묶음. `groups`는 `{ id, name }` 목록이고 적은 순서대로 보입니다.
  - `kind`: `"model"`이면 「모델 값」(시뮬레이션이 안에서 계산한 상대값, 단위 없음), `"screen"`이면 「화면 좌표」(실험 화면 픽셀 기준)라는 이름표가 붙습니다. 이런 값을 카드 밖 「자세히」에 두면 이름이 곧 설명입니다. 이름에 「(모델 값)」을 쓰거나 단위가 `px/s`인 항목에는 꼭 적습니다(`tests/drawer/present.test.mjs`).
  - `displayUnits`(`[ { unit, factor } ]`, 보이는 값 = 값 × factor): 시뮬레이션이 상태에 따라 다른 단위로 보여 주는 양(파동 간섭: 빛 장면은 nm, 물·소리 장면은 cm). 어댑터의 선택 함수 `displayUnits()`가 지금 쓰는 단위를 `{ <key>: '<unit>' }`로 알려 주면 카드와 「자세히」의 숫자만 그 단위로 보입니다. 기록·CSV·그래프·수업 단위 줄은 그대로 `unit`·`classUnit`이라 정의 버전(`schemaVersion`)은 그대로입니다(`tests/drawer/display-units.test.mjs`).
  - 카드는 지금 화면에서 값을 읽을 수 있는(`null`이 아닌) 것만 보이고, 하나도 없으면 흐리게 모두 보입니다. 홈 화면에서는 안내 글만 나옵니다.
- `graphs[]`: **2개 이상**, 물리적으로 의미 있는 그래프. `id`(kebab-case, `free` 금지), `title`(한국어), `x`(키), `y`(키 또는 키 배열), `fit`(`"linear"` = 추세선과 기울기·절편 표시, `null`). 그래프 축은 시뮬레이션 단위입니다. 자유 그래프(학생이 x·y를 고름)는 서랍이 자동으로 더하며 수업 단위 열도 고를 수 있습니다.

### `adapter.mjs` (해시에 들어감, 실행 코드)

```js
const drawer = globalThis.bsshsDrawer;
drawer.register( {
  simId: '<id>',
  screenName: () => drawer.helpers.screenName(),          // 지금 화면의 한국어 이름
  displayUnits: () => ( {} ),                             // 선택: 지금 시뮬레이션이 쓰는 표시 단위 { key: 'cm' } (drawer.json displayUnits 중)
  read: () => ( { wavelength: 500, photonEnergy: null } ),  // drawer.json의 모든 키, 시뮬레이션 단위, 모르면 null
  apply: async params => { /* 자동 검사만 씀: 모델을 정해진 상태로 */ }
} );
```

- HTML 안에 인라인 모듈 스크립트로 들어가므로 **`import`를 쓸 수 없습니다**(주입기가 거부). `register`를 한 번만 부릅니다.
- `read()`는 서랍이 열려 있는 동안 0.5초마다 불리므로 가볍게. 숫자가 아니거나 무한대면 `null`로 기록됩니다. 예외가 나면 그 줄은 모두 `null`.
- `drawer.helpers`: `sim()`(`phet.joist.sim`), `screen()`, `model()`(선택된 화면의 모델), `isHomeScreen()`, `screenName()`(방향 표시 문자 제거, 홈 화면이면 「홈 화면」, 이름 없는 단일 화면이면 시뮬레이션 이름), `cleanName(s)`.
  68개 빌드의 joist 세 세대(`selectedScreenProperty` / `screenProperty` / `screenIndexProperty` + `showHomeScreenProperty`, 마지막 세대는 홈 화면이 `sim.screens` 밖에 있음)를 모두 처리합니다(`tests/drawer/helpers-joist.test.mjs`). 어댑터가 화면을 직접 찾을 필요가 없습니다.
- 모델 속성 이름은 시뮬레이션 버전마다 다릅니다. 빌드된 HTML을 브라우저에서 열고 `phet.joist.sim.screens[i].model`을 직접 살펴서 정합니다.

### `cases.json` (해시에 들어감, V3 물리 검사)

```json
[ { "name": "500 nm", "params": { "wavelength": 500 }, "expect": { "photonEnergy": { "value": 2.4797, "relTol": 0.001 } } } ]
```

`params`는 `apply()`에 그대로 넘어가고, `expect`의 키는 측정 항목 키입니다. 비교 규칙(`drawer/core.js`의 `checkExpect`, 실행기와 같은 코드):

- `value`가 0이 아니면 상대 오차: `|실제 − value| ≤ relTol × |value|`. `relTol`을 안 적으면 **1%(0.01)**, 실행기의 `--rel-tol`로 바꿀 수 있습니다.
- `value`가 0이면 상대 오차가 뜻이 없으므로 절대 오차: `|실제| ≤ absTol`, 기본 1e-9(`--abs-tol`로 바꿈). 0이 아닌 작은 값을 기대하면 0 대신 그 값을 적으세요.
- 값이 `null`(읽지 못함)이면 실패입니다.
- **허용 오차를 기본(1%)보다 느슨하게 정한 항목은 「참고」로 설명해야 합니다(사양 V3).** 사례는 허용 오차를 `relTol`로만 적으므로, `relTol > 0.01`인 측정 항목 키마다 `data/lessons/<id>.json`의 **공식 하나 이상**이 (1) `variables`에 그 키를 가지고 (2) `note`가 「참고」로 시작해야 합니다. 예: 반도체 `rippleVoltage`(6%)는 `ripple_voltage` 공식, 파동 간섭 `fringeSpacing`(4%)는 `fringe_spacing` 공식의 「참고: …」 줄. `tools/verify.mjs`의 V3가 검사하고(`toleranceNoteProblems`), 없으면 그 시뮬레이션의 V3가 실패합니다.

## 서랍이 하는 일

- **측정**(기본 탭, 코드의 탭 id는 `log`): 맨 위 「새 실험 시작」과 지금 화면 이름, 「지금 측정」 카드(큰 숫자 + 단위, 수업 단위 환산 한 줄, `hint`), 접힌 「자세히」(나머지 값을 묶음별로, 모델 값·화면 좌표는 이름표와 설명), 큰 「기록」 버튼(표가 길어져도 아래에 붙어 있음), 「기록 N줄」 + 「CSV 내려받기」 + 표(가로로 밀어도 `#`·시각 열이 붙어 있음). 「기록」 = 지금 값 한 줄(시각, 화면, 측정 항목). 시뮬레이션마다 기록은 하나이고 화면을 바꿔도 같은 표에 「화면」 열로 구분됩니다. 시뮬레이션의 「모두 초기화」는 기록을 지우지 않습니다. 브라우저 `localStorage`의 `bsshs:log:<id>:v<schemaVersion>`에 저장되어 새로 고쳐도 남습니다(사이트 주소가 하나라 id로 구분). 맨 위 「새 실험 시작」(강조색)은 확인을 받은 뒤 그 시뮬레이션의 기록만 지웁니다. 저장소를 못 쓰는 브라우저에서는 안내를 띄우고 메모리에만 둡니다.
- **그래프**: 미리 정한 그래프 + 자유 그래프, 화면별로 거르기, `fit: "linear"`이면 최소제곱 직선과 기울기·절편·R². 축 이름은 가로로 쓰고(세로축 이름은 그래프 왼쪽 위), 기록이 없어도 빈 그래프와 안내가 보입니다. PNG로 내려받기.
- **공식**(탭 id `lessons`): 수업 공식(공식 카드마다 분수·아래첨자·위첨자를 제대로 조판한 식 — `data/lessons`의 `tex`를 `core.js`의 `typeset`이 읽어 만들고, 모르는 식이면 `expr` 글자로 보임. 읽어 주는 프로그램과 검색용으로 `expr`도 숨겨서 남김), 변수 뜻, 「수업 강조」「참고 · 시험 범위 아님」 표시, 공식의 「참고」 한 줄, 용어. 공식의 모든 변수가 상수이거나 측정 항목이면 식 밑에 「지금 값 대입」 한 줄(`E = 3.1 eV  f = 7.495×10¹⁴ Hz …`)을 보여 줍니다(수업 단위로 바꿔서). 레슨 파일의 `sources`는 주입 단계에서 빼므로 HTML에 들어가지도 않습니다(공개 필드만: `id, title, unit, formulas, terms, classUnits`).
- **내보내기**: CSV는 UTF-8 BOM으로 시작해 엑셀에서 한글이 깨지지 않습니다. 서버·로그인·제출은 없습니다.
- **확인 상태**: 머리에 「선생님 확인 중 / 선생님 확인 완료 / 수정 중」. 선생님 이름과 `memo`는 표시하지 않습니다. 수정 중이어도 기능은 그대로입니다.

## 확인 상태와 물리 내용 해시 (`drawer/hash.mjs`, `drawer/status.mjs`)

- `physicsHash(id, { repoRoot })` = sha256(hex). 들어가는 것: `data/lessons/<id>.json`, `adapters/<id>/drawer.json`, `adapters/<id>/cases.json`, `adapters/<id>/adapter.mjs`, 새 시뮬레이션이면 `sims/<id>/js/model/**`, 3D 장면이 있으면 `scenes/<id>/derive.mjs`와 `scenes/<id>/truth.json`(범위 버전 3부터. 없으면 목록에 나타나지 않는다). 빠지는 것: 디자인 토큰·테마·브랜드·용어 고치기·서랍 코드(배치·모양). JSON은 키 정렬·공백 제거한 형태로 해시하므로 줄 바꿈만 바꾸면 해시가 그대로입니다. 없는 파일도 「없음」으로 들어갑니다.
- `physicsHashInputs(id)`로 어떤 파일이 들어갔는지 볼 수 있습니다. 범위를 바꾸면 `HASH_SCOPE_VERSION`을 올립니다(모든 확인이 다시 「확인 중」이 됨).
- `data/verification-status.json`: `{ "<id>": { "status": "확인 중|확인 완료|수정 중", "date": "YYYY-MM-DD", "memo": "", "approvedHash": "<확인 완료일 때만>" } }`. `validateStatusFile()`로 검사합니다.
- `resolveStatus(entry, hash)`: 확인 완료인데 해시가 다르면 「선생님 확인 중」으로 보입니다. 항목이 없으면 확인 중.
- `tools/approve`, `tools/set-status`(T12)는 **`physicsHash()`를 불러 씁니다.** 다시 구현하지 마세요.
- 상태는 주입할 때 계산해 HTML에 넣으므로, 상태 파일을 바꾸면 다시 주입해야 화면에 반영됩니다.

## 브라우저 API: `window.bsshsDrawer`

`register(adapter)`, `read()`(지금 값, 기록하지 않음), `screenName()`, `open(tab?)`(`'log'|'graphs'|'lessons'`), `close()`, `isOpen()`, `record()`, `rows()`, `clear()`(확인 없이), `exportCsv(): string`, `exportPng(graphId|'free'): Promise<Blob>`, `fits(graphId)`, `status()`, `hash()`, `legacy()`, `layout()`(`{ mode: 'side'|'sheet', open, snap: 'half'|'full'|null }`), `buttonRect()`, `placeButton()`(닫힌 열기 버튼 자리를 지금 다시 정하고 그 자리를 돌려줌, null = CSS 자리), `apply(params)`(어댑터의 `apply`), `helpers`, `mounted`, `adapterRegistered`.
서랍은 시뮬레이션이 다 만들어지고 시작 화면이 사라진 뒤에 붙습니다(`mounted`).

## 구조와 디자인 값

- `drawer/core.js`(순수 계산: CSV·단위·직선 맞춤·대입), `drawer/runtime.js`(화면), `drawer/drawer.css`, `drawer/config.mjs`, `drawer/inject.mjs`, `drawer/hash.mjs`, `drawer/status.mjs`.
- 주입 묶음은 `</body>` 바로 앞 `<!-- bsshs-drawer:begin … -->` ~ `<!-- bsshs-drawer:end -->`: 토큰 CSS 변수(`toCssVariables()`), 데이터 JSON, core, runtime, 어댑터. 외부 주소는 하나도 없습니다(`check-sim`의 `network` 검사 통과). 다시 넣으면 앞 묶음을 바꿔 끼웁니다.
- 화면은 shadow DOM 안에 있어 시뮬레이션 CSS와 서로 섞이지 않습니다. 서랍 안에서 시작한 포인터·터치·휠·키·포커스 이벤트는 시뮬레이션(scenery는 window/document에서 받음)으로 가지 않습니다.
- 색·글꼴·글자 크기(큰 숫자 `font.sizes.display`/`displayLarge` 포함)·모서리·간격·그림자는 모두 `--bsshs-*` 변수(`theme/tokens.json`)이고, 그래프 캔버스 색도 그 변수에서 읽습니다. 터치 영역(`size.touchTarget`, 44px), 기준 폭(`breakpoint.sheet` 600px, `breakpoint.large` 1600px), 서랍 폭·시트 높이·움직임 시간·층 순서·새로 읽는 간격(`drawer.*`), 큰 화면 본문 글자(`font.sizes.largeScreenBody`, 18px)도 `theme/tokens.json`에 있습니다([theme.md의 「서랍 키」](theme.md#서랍-키-drawer-keys)). `drawer/config.mjs`는 그 값을 읽어 CSS 자리표시자에 넣을 뿐 숫자를 갖지 않습니다(`tests/drawer/literals.test.mjs`, `tests/theme/no-literals.test.mjs`가 `drawer/`도 검사).
- 화면의 숫자(표, 현재 값, 그래프 축)는 유효숫자 4자리이고, 아주 크거나 작으면 `6.667×10⁻⁴`처럼 위첨자 지수로 씁니다. CSV는 기계가 읽을 수 있게 `0.0006667`, `6.667e-7` 같은 보통 숫자 표기 그대로입니다(위첨자 없음).
- 시트 모드(폭 `breakpoint.sheet` 이하의 세로 화면)에서 열기 버튼은 오른쪽 위 모서리(세로 화면에서 시뮬레이션 위아래가 비는 자리), 그 밖에는 오른쪽 가장자리 가운데에 있습니다. 서랍이 열려 있는 동안 열기 버튼은 숨습니다(서랍에 닫기 버튼이 있음). 버튼에는 그림자를 두지 않습니다(비교 도구가 버튼 상자만 빼기 때문).
- **닫힌 열기 버튼은 시뮬레이션의 조작 부품과 글자를 가리지 않습니다**(QA 17·18회: 가로로 든 작은 휴대폰과 1024x768에서 탭이 빛의 굴절 굴절률 슬라이더, 발전기 표시 장치 선택·고리 면적 슬라이더, 패러데이 전자석 실험의 패널, 수소 원자 「정규 속도」 단추를 덮음). 위 자리(CSS 자리)가 비어 있으면 그대로 두고, 아니면 `drawer/core.js`의 `placeButton`이 창 가장자리를 정해진 순서로 1px씩 훑어 처음 빈 자리에 둡니다: 옆 서랍 모드는 오른쪽 가장자리(원래 높이에서 위·아래로 번갈아) → 위 가장자리(오른쪽에서 왼쪽) → 왼쪽 가장자리 → 아래 가장자리, 시트 모드는 원래 줄(오른쪽에서 왼쪽) → 오른쪽 → 왼쪽 → 아래. 피할 것(`drawer/runtime.js`의 `buttonObstacles`)은 보이는 조작 부품(입력 리스너가 있고 화면의 25% 이하), 보이는 글자, 3D 키트의 상자이고, 자리가 남으면 이것들을 담은 패널(채운 배경이 상자의 대부분인 노드)도 피합니다. 빈 자리가 없으면 CSS 자리에 둡니다. 결과는 입력(창 크기·화면·내용)만으로 정해지고, 서랍이 닫혀 있는 동안 `drawer.liveRefresh`마다·창 크기를 바꾼 뒤·닫은 뒤, 그리고 3D 키트의 상자가 바뀔 때(「설명」을 펴고 접을 때, 「보기」 선택지가 열릴 때, 「개념도」 쪽을 넘길 때: 키트 상자 묶음을 `MutationObserver`로 지켜보다 두 프레임 뒤) 다시 정하며, 손가락이 눌려 있는 동안은 움직이지 않습니다(그동안 바뀐 것은 손을 뗄 때 반영). 3D 키트 상자는 묶음의 바로 아래 칸과 `.seg .pick .back .info .caption .concept` 상자 하나하나를 모두 피합니다(라운드 18b: 펼친 「개념도」가 faradays-electromagnetic-lab 화면 4에서 버튼을 덮음). 버튼이 닿은 가장자리 쪽 모서리는 각지고(`data-edge`) 나머지는 둥급니다. 시뮬레이션은 읽기만 하고 아무것도 바꾸지 않습니다.
- **한 화면·한 창 크기에서는 한 자리에 머뭅니다**(라운드 19 QA: 슬라이더를 놓을 때마다, 「2D」로 바꿀 때, 「설명」·「보기」를 열 때 버튼이 48~381 px 뛰었음). 화면과 창 크기마다 자리를 한 번 고르고(`placeMemory`) 그 자리가 계속 비어 있는 동안 그대로 둡니다. 고를 때 절대 덮지 않는 것: 조작 부품·글자(3D 키트가 3D로 그리느라 숨긴 2D 노드도 늘 보이는 것으로 셈: 보기를 바꿔도 같은 장애물), **끌어 움직이는 조작 부품이 다니는 길 전체**(드래그 리스너가 있는 노드의 부모 상자: 슬라이더 트랙, 흑체 온도계), 지금 보이는 키트 상자. 자리가 남으면 더 피하는 것: 키트 상자가 **모든 상태에서** 차지하는 곳(`__bsshsKit.boxesEveryState()`: 「고정」「돌려 보기」「2D」 × 「설명」 접힘·펼침(쪽마다) × 「보기」 닫힘·열림을 한 호출 안에서 배치해 재고 되돌림, 그리지 않음), 그 API가 없는 키트에서는 그 자리에서 본 적 있는 키트 상자, 그리고 패널. 키트 상자 배치를 알게 되면 한 번 다시 고릅니다(처음 몇 프레임, 학생이 만지기 전). 손가락이 눌린 동안은 움직이지 않습니다.
- 확인: `check-drawer-button`이 화면·크기마다 버튼 위치를 모든 상태(보기 셋, 「설명」·「보기」 열림)와 버튼에 가장 가까운 끌기 조작 부품을 양쪽으로 끌어 놓은 뒤까지 모아, `HOP_PX`(8 px)보다 움직였는데 모든 상태에서 비는 자리가 있었으면 「hop」으로 실패시킵니다(그런 자리가 없으면 note). 2026-11-11 장면 + 서랍 14개, 여섯 크기: 바꾸기 전(main의 r18b) blackbody-spectrum 1024x768(온도 손잡이를 놓을 때 63 px), bsshs-photoelectric 390x844(「보기」), faradays-electromagnetic-lab(화면 4 「설명」·「2D」, 4건)이 hop, 바꾼 뒤 14/14 종료 코드 0(덮음 0, hop 0). 테스트: `tests/drawer/button-clear.test.mjs` CB5(모든 상태 상자 사용, 끄면 화면 4 hop), CB7(hop 판정), CB8(흑체 온도계 길, 빼면 hop·덮음), CB9(머무르기, 끄면 되돌아감), CB10(키트 상자 지켜보기, 끄면 펼친 상자 밑), CB11(`boxesEveryState`가 펼친 상자를 담고 키트를 그대로 둠. 묶음이 축소되어 있어 돌연변이는 원본에서: `finally`의 되돌리기를 빼면 실패).
- 가로로 든 짧은 화면(높이 `breakpoint.sheet` 이하의 가로 화면)에서 열기 버튼은 터치 영역 한 칸(`size.touchTarget` 정사각형, 「수업/서랍」 두 줄)입니다. 그 화면에서는 시뮬레이션 패널이 오른쪽 가장자리를 거의 다 채워 세로 탭이 들어갈 틈이 없었습니다.
- 확인: `node tools/check-drawer-button.mjs <서랍 넣은.html>... [--sizes 568x320,667x375,740x360,844x390,390x844,1024x768] [--dump 파일.json]`. 휴대폰 크기(폭이나 높이가 600 미만)는 휴대폰처럼(터치, DPR 3), 나머지는 데스크톱 창으로 열고, 크기마다 모든 화면(홈 포함)과 3D 키트가 있으면 보기(「고정」「돌려 보기」「2D」)마다, 그리고 그 보기에서 「설명」을 편 뒤(「개념도」 쪽마다)와 「보기」 선택지를 연 뒤 V15처럼 150ms 뒤에 닫힌 버튼 상자를 V15 no-cover와 같은 대상(조작 부품·글자, 키트가 숨긴 노드 제외)과 키트 상자에 대어 봅니다(2px 이상 겹치면 덮음). 끝 코드 0 = 덮은 곳 없음, 1 = 덮음·페이지 오류, 2 = 사용법. 시뮬레이션 창이 창 크기를 따라가지 않으면(멈춘 시계) 다른 배치를 잰 것이므로 오류입니다. 2026-11-11 결과: 바꾸기 전 서랍만 넣은 페이지 14개 중 bending-light·faradays-electromagnetic-lab·generator가 가로 네 크기 모두, 1024x768에서는 blackbody-spectrum·faradays-electromagnetic-lab·generator·models-of-the-hydrogen-atom·wave-interference가 덮음(3D 장면 + 서랍 페이지도 같은 시뮬레이션). 바꾼 뒤 28개 페이지(서랍만 14, 장면 + 서랍 14) 여섯 크기 모두 종료 코드 0. 테스트: `tests/drawer/button-place.test.mjs`(자리 고르기), `tests/drawer/button-clear.test.mjs`(실제 빌드 세 개 + 자리 고르기를 끈 돌연변이, 패널 피하기와 그 돌연변이, CB5 키트 상자 지켜보기와 그 돌연변이). 라운드 18b(2026-11-11, 장면 + 서랍 14개, 여섯 크기, 「설명」·「보기」 연 상태 포함): 바꾸기 전 faradays-electromagnetic-lab 화면 4(「설명」을 편 568x320·667x375·740x360에서 「개념도」가 버튼 위)와 bsshs-photoelectric(390x844 「보기」 선택지가 버튼 위)이 걸림, 바꾼 뒤 14개 모두 종료 코드 0.

## `tools/compare-layout.mjs` (V9)

```
node tools/compare-layout.mjs <a.html> <b.html> [--width 1280] [--height N] [--exclude-button]
     [--all-screens | --first-screen] [--pause-clock] [--seed-random]
     [--settle 1500] [--timeout 30000] [--max-diff-pixels 0] [--tolerance 0] [--diff out.png]
```

두 파일을 `check-sim`과 같은 방법(600px 미만은 CDP 기기 화면 흉내, DPR 3, 터치)으로 열고, 시뮬레이션 준비(+ 서랍이 있으면 `mounted`)를 기다린 뒤 화면을 찍어 픽셀을 비교합니다. `--exclude-button`은 `a`의 `buttonRect()`를 장치 픽셀로 바깥쪽 반올림한 상자와 그 둘레 장치 픽셀 1줄(글자·모서리 안티앨리어싱 번짐)만 뺍니다. JSON 한 개를 출력하고 끝 코드 0 = 같음, 1 = 다름, 2 = 사용법·브라우저 오류.
발전기 학교판 빌드에서 1280·390 모두 다른 픽셀 0개였고, 닫힌 서랍이 24px 띠를 덮게 일부러 고치면 실패합니다(`tests/drawer/browser-real.test.mjs`).

### 모든 화면 비교 (V9, 기본)

- `--all-screens`(기본): 첫 화면만이 아니라 **홈 화면(있으면) + 시뮬레이션 화면 하나하나**를 두 파일에서 같은 순서·같은 방법(joist 자신의 화면 속성: `selectedScreenProperty`, `screenProperty`, 옛 joist는 `showHomeScreenProperty` + `screenIndexProperty`)으로 골라 찍고 화면마다 비교합니다. 화면마다 `--settle` ms를 기다립니다. `--first-screen`을 주면 예전처럼 처음 보이는 화면 하나만 찍습니다.
- 출력: 예전 필드(`diffPixels`·`totalPixels`는 모든 화면의 합, `excluded`·`diffBox`는 첫 화면)에 더해 `screens[]`(`index`(-1 = 홈), `name`, `diffPixels`, `diffBox`, `excluded`, `ok`, `shotSha1`, `diffImage`). `shotSha1`이 화면마다 달라야 화면 전환이 실제로 그려진 것입니다. 끝 코드: 모든 화면이 `--max-diff-pixels` 이하일 때만 0. `--diff x.png`이면 화면마다 `x.screenN.png`.
- `--pause-clock`: 첫 화면을 찍은 뒤 두 파일 모두 joist 시계(`sim.activeProperty`)를 멈추고, 다음 화면부터는 시간 간격 0으로 한 번 그려서 찍습니다. joist는 선택된 화면의 모델만 움직이므로, 처음 고른 화면은 만들어진 그대로의 상태가 되어 두 파일이 같아집니다. 계속 움직이는 화면(수소 원자 「에너지 준위」의 전자, 기하 광학의 빛줄기)은 **서랍 없는 빌드끼리 비교해도** 매번 픽셀이 달라서 이것이 필요합니다.
- `--seed-random`: 페이지 스크립트보다 먼저 두 파일의 `Math.random`을 같은 시드 생성기로 바꿉니다. 화면을 만들 때 무작위로 장식을 그리는 시뮬레이션(`bsshs-semiconductor`의 「PN 접합」 결정 그림)은 이것 없이는 서랍 없는 빌드끼리도 다릅니다. 서랍 코드는 `Math.random`을 쓰지 않습니다.
- 시험 범위 14개 확인 명령: `node tools/compare-layout.mjs build/…/<id>_ko.html(서랍) build/bsshs-theme/<id>/<id>_ko.html --width 1280|390 --exclude-button --all-screens --pause-clock --seed-random`.

### 서랍을 열면 실험 화면이 줄어드는 방법

- 열린 동안 서랍은 시뮬레이션 인스턴스에 `resizeToWindow` 하나를 얹습니다(`drawer/runtime.js`의 `applyLayout`). 이것은 시뮬레이션 자신의 `sim.resize(폭, 높이)`를 서랍 옆(옆 서랍: 창 폭 − 서랍 폭) 또는 시트 위(시트: 창 높이 − 절반 높이 시트)의 남은 크기로 부릅니다. joist는 창 크기가 바뀔 때마다 `this.resizeToWindow()`를 부르므로(오래된 JS joist 두 세대와 새 TS joist 모두 확인: `tests/drawer/layout-shrink.test.mjs`가 blackbody-spectrum·wave-interference(옛 joist), bending-light·faradays-law·수소 원자·광전효과(새 joist)에서 확인) 서랍이 열린 채 창 크기를 바꿔도 남은 공간을 따라갑니다. 물리·모델·ScreenView 코드는 건드리지 않고, 3D 키트(faradays-law)는 화면 사각형을 매 프레임 읽으므로 따라옵니다. 열 때는 서랍이 다 나온 뒤(`drawer.motion`)에 줄이고, 닫을 때는 곧바로 되돌려 서랍이 나가며 드러나는 자리에 이미 실험 화면이 있게 합니다. 닫으면 얹은 함수를 지우고 원래 `resizeToWindow()`를 불러 처음 크기로 돌아가며, 한 번도 열지 않았으면 아무것도 얹지 않습니다. `sim.resize`가 없는 가짜 페이지(테스트용)에서는 아무 일도 하지 않습니다.
- 시트는 `drawer.sheetHeight`(50vh)로 열리고, 머리(손잡이 줄)를 끌면 손가락을 따라가다 놓으면 절반·`drawer.sheetFullHeight`(90vh) 중 가까운 쪽으로 붙으며, `drawer.sheetMinHeight`(30vh) 아래로 끌어내리면 닫힙니다. 머리의 크기 버튼(▲/▼)이 키보드·화면 읽기 프로그램용 같은 동작입니다. 시트가 높아져도 실험 화면은 절반 시트 기준 배치를 유지하고 시트가 그 위를 덮습니다(사용자가 일부러 높인 것). 절반일 때는 좁은 자리에 맞춰 카드의 설명(`hint`)과 「지금 측정」 제목을 감춥니다. 시트 모드는 폭이 `breakpoint.sheet` 이하이면서 세로일 때만이고, 가로 휴대폰은 옆 서랍(폭은 창 폭의 `drawer.widthShare`까지)입니다(`tests/drawer/sheet-visible.test.mjs`).

### 그래프 글자

- 그래프 캔버스의 모든 글자는 그리기 전에 잽니다. 두 축 이름은 모두 가로로 쓰고(세로축 이름은 그래프 왼쪽 위, 가로축 이름은 눈금 밑) 제목·축 이름·추세선 글은 캔버스 폭에 맞춰 줄을 바꾸며, 축 이름은 `drawer.graph.labelMaxLines`(3)줄까지 바꾼 뒤 넘치면 「…」로 줄입니다. 화면에서는 제목을 캔버스에 그리지 않고(위의 그래프 고르기가 제목), PNG에는 그립니다. 여백은 글자에 맞춰 늘고, 서로 겹치거나 캔버스를 벗어날 눈금 숫자는 건너뜁니다. 화면의 캔버스는 그래프가 원래 높이의 절반보다 작아지면 그만큼 키가 커집니다(`tests/drawer/graph-text.test.mjs`가 14개 서랍의 모든 그래프를 390·1280·1600에서 글자 상자로 검사).

## 시험 범위 id의 필수 파일 (사양 2.3)

`data/exam-scope.json`의 모든 id에는 `adapters/<id>/adapter.mjs`, `adapters/<id>/drawer.json`, `adapters/<id>/cases.json`, `data/lessons/<id>.json`이 모두 있어야 합니다. 하나라도 없으면 `npm run build-site`/`build-everything`(그리고 `tools/inject-drawer.mjs`)이 실패하고 **빠진 파일을 한꺼번에 전부** 출력합니다. 수업 내용이 없는 서랍은 더 이상 만들어지지 않습니다.

## `tools/run-cases.mjs` (V3 물리 검사 실행기)

```
node tools/run-cases.mjs <서랍 넣은.html> <id> [--width W] [--height H] [--cases 파일 | --adapter-dir 폴더]
     [--rel-tol 0.01] [--abs-tol 1e-9] [--settle 300] [--settle-timeout 5000] [--timeout 30000]
```

`adapters/<id>/cases.json`(기본)의 경우마다 페이지를 새로 열고(경우끼리 영향 없음, `check-sim`과 같은 화면 설정), `bsshsDrawer.apply(params)` → 어댑터의 `apply`로 모델을 맞춥니다. `--settle` ms를 기다린 뒤 `expect`의 양이 0.1초 간격으로 세 번 연속 같을 때까지(최대 `--settle-timeout`) `bsshsDrawer.read()`를 읽고 위 규칙으로 비교합니다.
출력은 경우마다 JSON 한 줄(`{"type":"case","name","ok","settled","params","screen","results":[{"key","expected","actual","mode":"relative|absolute","tol","error","ok"}],"error","ms"}`)과 마지막 `{"type":"summary","ok","passed","failed",…}` 한 줄입니다. 끝 코드 0 = 모두 통과, 1 = 하나라도 실패(또는 실행 못 함, 페이지 오류), 2 = 사용법·파일·브라우저 오류(다른 시뮬레이션의 서랍이 든 파일 포함).
움직임이 멈추지 않는 양이면 `settled: false`로 남고 마지막 값으로 비교합니다. 그런 양은 `apply`에서 일시 정지 등으로 상태를 고정하세요.

## 테스트

`npm test`에 들어 있습니다. `tests/drawer/*.test.mjs`: 순수 계산, 보이는 방식 필드와 공식 조판(`present.test.mjs`), 서랍을 열면 실험 화면이 줄었다가 닫으면 정확히 돌아오는지(`layout-shrink.test.mjs`, 옛·새 joist와 3D, 닫힘 복원 돌연변이 포함), 해시 범위, 상태, 주입, 디자인 값 금지 검사, 가짜 시뮬레이션 페이지(`tests/fixtures/drawer/`)의 브라우저 검사, 실제 학교판 빌드(발전기, 패러데이 전자기 실험실)의 브라우저 검사.
실제 빌드 검사는 `$BSSHS_BUILD_DIR` 또는 `build/bsshs-theme/<id>/<id>_ko.html`이 있어야 하고, 없으면 이유를 적고 건너뜁니다. 결과 파일은 `build/test-drawer/`에 씁니다.
