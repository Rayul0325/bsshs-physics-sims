# 3D 장면 하나 만드는 순서 (작업자용)

시뮬레이션 하나를 실시간 3D로 바꾼다. 규칙은 `AGENTS.md`, 검사는 `docs/verify.md` V13~V16. PhET 모델과 어댑터의 물리 값은 고치지 않는다. 모든 단계의 명령은 이 저장소 루트에서 실행한다.

## 순서

1. **2D 빌드를 연다.** `build/bsshs-theme/<id>/<id>_ko.html`(없으면 `node tools/build-sim.mjs <id> --brand bsshs --theme`). 회전을 허용할지(`orbit`)는 분류표와 멈춤 0 결과(`~/.claude/plans/2026-11-05-sim-3d-realistic.md`)에서 정한 값을 따른다.
2. **노드와 모델 경로를 찾는다.** `node tools/discover-nodes.mjs <html> --screen 0 --list --set "magnet.positionProperty=x:300,y:200"`. 모델 속성 하나를 바꿔 보고 반응한 노드의 자식 번호 경로(`path`)를 출력한다. 이 도구만 모델에 쓴다(개발용 임시 페이지). 숨길 것(그림 노드, 입력이 없는 자체 캔버스), 그대로 둘 것(조작 부품, 글자), `orbitHide`로 숨길 측정 도구를 가른다.
3. **`scenes/<id>/truth.json`을 쓴다.** 형식은 `AGENTS.md`의 「truth.json」. `readPaths`는 모델 안 경로(`magnet.positionProperty.value`), `nodes`는 2단계에서 찾은 경로와 `sig`, `hide`, `objects`(장면 물체마다 한 행), `controls`(모두 초기화 `resetAll`, 확대 `zoomIn` 등), `states`(모델을 움직여 볼 상태 둘 이상), `operations`(13가지 모두, 해당 없으면 `na: "이유"`).
4. **`scenes/<id>/derive.mjs`를 쓴다.** 화면에 뜻이 있는 값을 계산하는 순수 함수만 내보낸다(계산이 없으면 아무것도 내보내지 않는다). 내보낸 함수마다 독립 시험 파일(`tests/scenes/<id>/<이름>.test.mjs`: 수치 적분이나 표 값과 비교, `derive.mjs`를 가져와 함수 이름을 부른다)과 `trend`를 `truth.json`의 `derived`에 적거나, 맞출 수 없으면 `concept`(화면에 「개념도 · …」가 뜬다)로 선언한다.
5. **`scenes/<id>/scene.mjs`를 쓴다.** `export default { create( kit ) {…} }`. 색은 `kit.materials`(토큰)만 쓴다. 움직이는 물체는 `kit.follow`로 2D 노드에 붙이거나 모델 값(`kit.read`)으로 옮기고 `kit.register`로 이름을 붙인다. 이름 붙은 물체마다 `truth.json` `objects` 행이 있어야 한다.
6. **목록에 올리지 않고 먼저 본다.** `node tools/inject-scene.mjs <html> <id> --out build/<id>-3d.html`로 장면을 넣고 브라우저로 연다. 콘솔에 `[bsshs-kit] … 2D fallback` 경고가 있으면 경로를 다시 찾는다.
7. **검사를 하나씩 돌린다** (값이 비어 있는 `data/scene-done.json`에 아직 올리지 않았으니 파일을 직접 지정한다).
   - `node tools/check-scene-truth.mjs build/<id>-3d.html` (V13)
   - `node tools/check-scene-derive.mjs build/<id>-3d.html` (V14)
   - `node tools/check-scene-ops.mjs build/<id>-3d.html --plain build/bsshs-theme/<id>/<id>_ko.html` (V15)
   - `node tools/check-scene-perf.mjs build/<id>-3d.html` (V16)
   - `node tools/check-sim.mjs build/<id>-3d.html` (WebGL이 실제로 도는지 포함)
8. **목록에 올린다.** `data/scene-done.json`에 id를 더하면(손으로, 한 줄) 다음 빌드부터 새 모습(평면 레이어, 시뮬레이션별 색·그림, About의 three.js 줄)과 장면이 함께 들어가고, 물리 내용 해시가 바뀐다(확인 상태는 「확인 중」으로 돌아간다). 되돌리려면 그 한 줄을 뺀다.
9. **`npm run build-everything && npm run verify`**가 종료 코드 0이어야 끝이다.

## 막히는 곳

- 「2D fallback」 경고: `nodes`의 경로나 `sig`가 맞지 않거나 `readPaths`가 풀리지 않는다. 시뮬레이션을 다시 빌드하면 경로가 바뀔 수 있으니 2단계를 다시 한다.
- V13이 「not registered」: 움직이는 물체를 `kit.register`하지 않았다. 「no truth row」: 등록은 했는데 `objects` 행이 없다.
- 배경이 검게 보임: 이 화면에 `screens` 항목이 없거나 장면이 던졌다. 3D가 화면 색으로 직접 칠하므로 장면이 돌고 있어야 한다.
- 조작 부품이 안 눌림: 부품을 숨김 목록(`hide`)에 올리지 않았는지 본다. 숨김은 투명도 0이라 눌리지만, 모드가 `children`이면 입력 리스너가 있는 부분은 남는다.

## 라이선스

three.js는 MIT 라이선스(© 2010-2026 three.js authors)이고 장면이 있는 시뮬레이션 파일에 묶여 들어간다. 라이선스 전문은 묶음 맨 앞 주석(`bundle.mjs`가 설치된 three의 `LICENSE`를 읽어 넣음)과 저장소 `THIRD_PARTY_NOTICES.md`에 있고, About 창에는 한 줄 고지(`brand/bsshs/attribution.mjs`의 `THREE_NOTICE`)가 있다.

## 기준 시범(`scenes/faradays-law/`)에서 배운 것 (다음 장면을 만들 때)

- **틀 만들기:** 따라가는 노드마다 `frame(노드)`를 만든다. `kit.follow`가 주는 좌표는 y가 아래(노드 지역 좌표)라서, 자식 그룹에 `y 뒤집기`를 하고 그 안에서 y 위쪽 · 레이아웃 픽셀 단위로 그리면 편하다. 정렬이 필요 없는 깊이 표현(비스듬히 보이는 「고정」)은 이 자식 그룹의 행렬에 기울임을 넣고 `kit.mode`가 `fixed`가 아닐 때 0으로 풀어 준다. z = 0 평면의 물체는 2D 노드와 한 픽셀도 어긋나지 않는다.
- **등록할 물체:** 노드를 따라 움직이는 쪽(`kit.follow`의 뿌리)을 등록해야 움직이는 물체가 미등록으로 걸리지 않는다. 뿌리는 가만히 있고 안쪽만 도는 물체(바늘)는 도는 안쪽 그룹을 등록한다.
- **모델이 시간으로 변하는 값(전압 같은 것)의 V13 행:** 시험 상태는 앞의 `case`(드로어 사례, 시뮬레이션 시계를 멈추고 모델을 직접 한 걸음씩 돌림)로 시계를 멈춘 뒤에 `set`을 쓴다. 시계가 살아 있으면 값이 검사 도중 줄어들어 행이 흔들린다. `proportional`은 기울기를 묻지 않아서 상수를 잘못 넣어도 통과한다. 크기가 같아야 하면 `equal`을 쓴다(원본 2D 노드가 숨은 동안 크기를 유지하는 것까지 맞춰야 함).
- **측정 위치:** 노드의 지역 경계가 아니라 부모 좌표의 `node.bounds`가 필요할 때가 있다(예: 노드 자신이 `center`로 놓인 도형).
- **조명과 재질:** 키트의 기본 조명은 단색용이라 금속·유리·도장에는 과하다. 장면이 `window.__bsshsKit.world`로 렌더러·씬·조명을 잡아 환경맵(`RoomEnvironment` → PMREM), 조명 세기, 그림자 종류를 정하고 `dispose()`에서 되돌린다. 키트가 `kit.renderer`·`kit.scene`·`kit.lights.{ambient,key,fill}`를 직접 준다(`window.__bsshsKit.world`를 잡을 필요 없음). 조명과 환경맵을 바꿨다면 `dispose()`에서 되돌린다.
- **보기 토글 자리:** 휴대폰에서는 수업 서랍 단추가 오른쪽 위에 온다. 토글은 아래 왼쪽(`bottom-left`, `dy`로 탐색 막대 위)에 둔다. 토글은 창이 아니라 **PhET 디스플레이 사각형**의 모서리에 붙는다(서랍 옆 패널·폰 시트가 디스플레이를 줄이면 토글도 같이 들어온다). 화면마다 자리가 달라야 하면 화면 항목에 `toggle: { corner, dx, dy }`를 적는다.
- **돌려 보기가 화면마다 다르면:** 화면 항목에 `orbit: "none" | "observe" | "interactive"`를 적는다(최상위 `orbit`을 그 화면에서만 덮는다). V15의 보기 전환·핀치·가림 없음·눌림 상자가 화면 값을 따른다. 「개념도」도 `derived[].screen`이 있으면 그 화면에서만 뜬다.
- **처음에 없을 수 있는 값(프리즘 목록이 비어 시작하는 경우):** 번호가 목록 끝을 넘거나 길목 값이 `null`이면 보류(pending)라서 화면이 2D로 떨어지지 않는다(`kit.read`는 그동안 `null`). 속성 이름 자체가 없을 수 있는 경로는 화면 항목에 `optional: [이름]`으로 적는다. 목록 값(`lattice` 같은 typed array, `particles`, 물방울 목록)은 `kit.read`가 떨어진 복사본을 주므로 `window.phet.joist.sim`을 잡지 않아도 된다(메서드 호출이 필요한 값은 아직 못 읽는다).
- **하나의 물체를 PhET 노드 여럿으로 그린 경우(코일의 뒤·앞):** 루트 그룹 하나를 `kit.register(id, group, { draggable: true, node: [ 뒤, 앞 ] })`로 등록하고 `truth.json` 행도 `node: [ 뒤, 앞 ]`로 적는다. V13은 합집합 상자와 비교하고 V15 눌림 상자는 두 노드의 눌림 영역 합집합과 3D 윤곽을 비교한다. 같은 물체를 값 행용으로 다시 등록해도 끌 수 있는 쪽이 눌림·윤곽의 주인이다(`AGENTS.md` 14번).
- **숨긴 PhET 노드는 가리지 않는다:** 끌 수 있는 물체 아래에 있는 숨긴(opacity 0, 눌릴 수는 있는) 노드는 V15 눌림 상자에서 「조작 부품이 덮은 칸」으로 세지 않는다. 숨김 방식을 눌림 상자에 맞추려고 바꿀 필요가 없다.
- **폰 세로 화면:** PhET 배치는 고정이라 가운데 띠만 쓰인다. 위아래는 스튜디오 배경(그라데이션 구와 바닥 그림자)으로 채우고, 조작 부품 아래에는 물체를 두지 않는다.
- **끌 수 있는 물체는 자기 깊이 칸(lane)을 갖는다:** PhET 모델은 물체를 평면 어디든 놓게 하므로(자석이 전구·전압계·코일 위로 지나간다) 3D에서 다른 물체와 겹쳐 뚫고 지나가 보인다. 끌 수 있는 물체가 `|z| < 자기 반두께`를 쓰고, 나머지(전구, 전압계, 받침대, 전선의 탁자 구간)는 그 뒤로 물린다. 코일만 칸 안으로 들어오고, 물체가 코일 축을 지나가게 한다. 코일 감김은 모델의 접근 금지 띠(`restrictedBounds`) 안에 위·아래 지나는 곳과 양 끝이 들어오게 촘촘히 감는다(띠 밖은 모델이 자석을 허락하기 때문).
- **눌림 상자는 「고정」에서 PhET 숨은 노드의 모양이다:** 3D 윤곽(silhouette)을 숨은 2D 노드의 모양에 맞춘다(끌 물체의 비스듬한 보기를 PhET 자체의 모서리 어긋남만큼으로 줄이고, 앞면은 2D 위치에 그대로 둔다). 조작 부품은 캔버스 위에 그려지므로 `pickYield`로 눌림을 부품에 양보한다. V15 `hitbox`가 이 둘을 격자로 잰다(`tools/lib/scene-hitbox.mjs`).
- **처음에 없고 사용자가 만들어 내는 물체(전하·센서, 회로 부품, 바구니의 입자, 공):** 노드 경로를 박지 말고 화면 항목에 `pools`를 적고 장면에서 `kit.pool(…)`을 부른다(`AGENTS.md` 15번과 「풀 예」). 짝은 자식 번호가 아니라 노드가 들고 있는 모델 원소로 짓는다(PhET는 끌 때 `moveToFront`로 순서를 바꾸고 한 층에 여러 종류를 섞는다). V13·V14의 상태와 V15 눌림 상자 자세는 `add`로 원소를 만든다(그 상태는 모두 초기화부터 시작한다). 끌기 층은 `hide`의 `art`(값 글자는 남김)와 `pickYield`의 `perChild: true`(조작 부품과 겹친 물체에만 구멍)로 둔다. 실제로 도는 모양은 `tests/kit3d/fixtures/scenes/charges-and-fields/`.
- **2016년 계열 scenery(charges-and-fields 등)에는 `Node.hitTest`가 없다:** 눌림 판정은 `rootNode._picker.hitTest(점, 마우스, 터치)`다. 키트와 검사기(V15 눌림 상자·가림 없음)는 둘 다 처리한다. 개발용 탐색 코드도 같은 식으로 쓴다.
- **배경 풀(pool)·바닥 그림자 같은 장식은 `userData.noPick = true`:** 그래야 「돌려 보기」 광선과 id 버퍼가 단단한 물체로 세지 않는다. 투명(불투명도 0.9 미만)한 것과 글자 데칼은 저절로 빠진다. 반대로 반투명이지만 물체 자체인 것(편광 필름, 물통)은 `userData.solidPick = true`로 단단하게 센다.
- **사람·스케이터·책처럼 PhET 그림 사각형 전체가 잡히는 물체(4회 보강):** 끌 수 있게 등록하면서 `pickArea: true`를 적는다(`kit.register(…, { draggable: true, node, pickArea: true })`, 풀이면 `kit.pool(…, { draggable, pickArea: true })`). 「고정」에서 숨은 2D 노드가 3D 윤곽에서만 잡히고(조작 부품 구멍은 그 노드의 `pickYield` 행), 「돌려 보기」·2D에서는 PhET 영역이 돌아온다. 장면에서 영역을 손으로 바꾸고 감시하던 코드(john-travoltage·energy-skate-park-basics·balancing-act의 PICK 블록)는 이것이나 `kit.pickArea(노드, 윤곽 함수)`로 옮길 수 있다(`AGENTS.md` 16번). 장면이 「고정」용으로 쓴 보기 상태는 `deactivate()` 훅에서 되돌린다(17번).
- **캔버스에 칠하는 입자 목록(rutherford-scattering, states-of-matter):** 2D 노드가 없으니 V13 `objects`에 목록 행(`list`, `at`, `transform` 또는 `mvtNode`, `prop: "points"`)을 쓰고 장면은 그 id로 `points`를 알린다. 검사기가 같은 순간의 모델 목록을 자기 변환으로 화면에 옮겨 순서 없이 비교한다.
