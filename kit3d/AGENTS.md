# kit3d/ — 3D 키트

시뮬레이션 하나를 실시간 3D로 바꾸는 공통 부품과, 장면 폴더(`scenes/<id>/`)의 형식을 정한다. 장면을 만드는 순서는 `README.md`, 검사 항목은 `docs/verify.md`의 V13~V16이다.

## 맡는 것

- `scene-list.mjs`: `data/scene-done.json`(끝난 시뮬레이션 id 배열) 읽기와 장면 폴더에 꼭 있어야 하는 파일(`scene.mjs`, `derive.mjs`, `truth.json`) 목록. 다른 모듈을 가져오지 않는 잎 모듈이라 테마·브랜드·해시·도구가 모두 쓴다.
- `truth.mjs`: `truth.json` 형식 검사(`validateTruth`). 형식은 아래 「truth.json」.
- `bundle.mjs`: 장면 하나의 브라우저 묶음(키트 + three.js + `scene.mjs`)을 esbuild로 만든다. 같은 소스는 같은 글이 나온다. three.js 안의 `Math.random`은 키트 전용 시드 난수(`__bsshsKitRandom`)로 바꿔 끼운다.
- `inject.mjs`: 빌드된 HTML 하나에 장면을 넣는다(`injectScene`). 장면 파일이 하나라도 없거나 `truth.json`이 틀리면 **모든 문제를 적고 멈춘다**.
- `runtime/`: 브라우저에서 도는 키트. `sim.mjs`(읽기 전용 접근, 숨김 목록, 화면 판별), `world.mjs`(three.js 렌더러·카메라·조명·재질·따라가기·인스턴싱·품질), `input.mjs`(돌려 보기 입력), `ui.mjs`(보기 토글, 안내 글, 개념도 표시), `boot.mjs`(시작·화면 전환·대체·검사용 훅).

## 맡지 않는 것

- 장면 그리기는 `scenes/<id>/scene.mjs`, 장면의 계산은 `derive.mjs`, PhET 노드·모델 경로는 `truth.json`이다. 키트에 특정 시뮬레이션의 분기를 넣지 않는다.
- 색·조명·재질 값은 `theme/tokens.json`의 `sim.scene.*`와 `sim.physics.*`다. 이 폴더와 `scenes/`에 색 리터럴(`#rrggbb`, `rgb(`, `0x` 6자리)을 쓰지 않는다(`tests/theme/no-literals.test.mjs`가 읽는다).
- 새 모습(평면 레이어, 시뮬레이션별 색·그림) 적용 여부는 `theme/patches/index.mjs`가 `data/scene-done.json`으로 정한다.
- 주입 순서와 사이트 조립은 `site/build-site.mjs`, 검사는 `tools/check-scene-*.mjs`와 `tools/verify.mjs`다.

## 지켜야 할 것

1. **실행 중에 모델에 쓰지 않는다.** 모델 값은 `kit.read(이름)`으로만 읽고(숫자·참거짓·글자·`{x,y}` 복사, 그리고 목록(배열·typed array: 숫자, 벡터, 입자 같은 객체의 자료 칸)의 **떨어진 복사본**만 나온다. 복사본에 써도 모델에 닿지 않는다. 메서드 호출은 못 한다) 살아 있는 모델 객체를 장면에 넘기지 않는다. `window.phet.joist.sim`을 직접 잡지 않는다. 노드를 찾으려고 값을 바꿔 보는 일은 개발 때만(`tools/discover-nodes.mjs`) 한다. 쓰는 것은 보기 상태(노드 `opacity`/`visible`, 디스플레이의 `data-bsshs3d` 속성)뿐이고 `restore()`가 되돌린다.
2. **노드와 모델 경로는 `truth.json`에 박아 둔다.** 시작할 때 읽기만 해서 확인하고, 하나라도 맞지 않으면 그 화면은 2D로 돌아가고 콘솔 경고 한 줄(`[bsshs-kit] <id>: 2D fallback: …`)만 남긴다. WebGL이 없거나 컨텍스트를 잃어도 같다(경고 한 줄, 오류 없음). 읽기 경로가 안 풀리는 이유는 둘로 나눈다: **없음(lost)**은 속성 이름이 없는 것(빌드가 바뀜)이라 그 화면이 2D로 간다. **보류(pending)**는 길목의 값이 `null`이거나 목록이 비었거나 짧아 번호 칸이 아직 없는 것(`prisms[0]`, 사용자가 프리즘을 놓기 전)이라 화면은 그대로 3D이고 `kit.read`는 `null`을 준다. 값이 없어도 되는 경로는 화면 항목의 `optional: [이름…]`에 적으면 없음이어도 화면을 떨어뜨리지 않는다.
3. **배경은 투명으로 둔다.** 디스플레이 요소에 `data-bsshs3d` 속성을 붙이면 주입된 스타일 `[data-bsshs3d]{background-color:transparent !important}`가 joist가 화면 전환·시작 화면·모두 초기화·프로젝터 전환 때마다 다시 쓰는 인라인 배경색을 이긴다(joist 세 세대 공통, 코드로 색을 다시 쓰지 않는다). 속성은 장면이 도는 시뮬레이션 화면에서만 붙이고 시작 화면에서는 뗀다. 3D 장면이 화면 색(`screen.backgroundColorProperty`)으로 직접 칠한다. 근거: 회로 키트(`feasibility/circuit-construction-kit-dc/result.json` 항목 1), 파동 간섭(구형 joist, 항목 1).
4. **숨김은 네 가지 + `visible=false`.** `opacity` / `layer`(투명도 0, 투명해도 잡힌다. `layer`는 새 자식이 계속 들어오는 컨테이너), `children`(입력 리스너와 글자는 두고 나머지만 숨김. 옛 scenery의 글자(`_text`·`_font`)도 글자다), `art`(`children`과 같되 입력 리스너가 있는 노드 **안으로도** 들어가 글자만 남기고 모든 그림을 투명도 0으로. 끌어 놓은 센서의 값 글자는 보이고 센서 그림은 3D가 그린다. 노드의 자식 목록이 바뀔 때마다 다시 한다. 글자를 품은 노드가 자기 자신도 그리는 경우(글자 자식이 있는 사각형)는 그 노드의 그림이 남는다), `self`(노드 **자기 그림만**: 경로·사각형의 칠과 선, 그림 노드의 그림(`imageOpacity` 0). 선은 null이 아니라 칠 `transparent`로 비운다(scenery는 선이 있을 때만 선 굵기 절반을 노드 경계에 넣어서, null로 비우면 노드가 줄고 둘러싼 PhET 배치 상자가 노드를 다시 옮긴다: masses-and-springs 걸이가 HBox 안에서 0.6 px 움직여 V12가 실패했다, `tests/kit3d/self-stroke.test.mjs`). 자식은 글자까지 그대로 둔다. 관측 창, 손전등 그림처럼 글자 자식을 품은 그림), `visible`(입력이 없는 자체 캔버스. 그리기 비용이 사라진다. 숨긴 동안 시뮬레이션이 그 보임을 스스로 바꾸면(체크 상자를 따르는 전기장 캔버스) 2D로 돌아갈 때 **시뮬레이션이 마지막에 쓴 값**을 돌려준다. 노드의 visibleProperty가 조작 부품의 Property로 이어진 경우(my-solar-system 경로 캔버스가 「경로」 체크 상자를 따름)에는 visible에 쓰면 체크 상자가 풀리고 모델이 바뀌므로 키트가 쓰지 않고 투명도 0으로 숨기며 경고 한 줄을 남긴다). `self`로 숨긴 동안 시뮬레이션이 칠·선을 다시 쓰면(반지름이 바뀔 때마다 그라데이션을 새로 쓰는 ShadedSphereNode) 그 자리에서 다시 비우고, 2D로 돌아갈 때 **시뮬레이션이 마지막에 쓴 칠·선**을 돌려준다. `children`도 자식이 바뀌면(수만이 아니라 **같은 수의 다른 자식**으로 바뀌어도: 파장에 따라 바뀌는 방출기 그림) 다시 한다. 투명도 0은 모두 잡힌다. 스스로 투명도를 다시 쓰는 노드(예 `BicyclePumpNode`)는 부모를 숨기거나, `opacity`/`layer`/`visible` 행에 `enforce: true`를 적는다(노드 자기 opacity·visible Property에 리스너를 걸어 시뮬레이션이 쓰는 그 순간 다시 숨긴다. 매 걸음 모양을 다시 쓰는 움직이는 전자가 한 프레임 깜박이지 않는다). `opacity`/`visible`/`self` 행에 `each: [[0],[1],[2]]`를 적으면 노드 자신이 아니라 **노드의 자식마다** 그 자식 번호 경로의 자손을 숨긴다(투사체마다 하나씩 생기는 TrajectoryNode의 그림·경로·점 층은 숨기고 화살표 층은 둔다). 매 프레임 다시 하므로 나중에 생긴 자식도 그 프레임에 숨고, 2D로 가면 각자 원래 값으로 돌아간다.
5. **좌표.** 월드 단위는 디스플레이의 CSS 픽셀, 원점은 디스플레이 중심, x 오른쪽, y 위, z 보는 쪽. `kit.follow(object3D, 노드이름)`은 2D 노드의 전역 행렬을 3D 물체에 그대로 입혀서(노드 지역 좌표 x 오른쪽·y 아래·z 보는 쪽, 확대율만큼 z도 키움) 창 크기, 확대, 회전이 바뀌어도 따라간다. 「고정」 카메라는 z=0 평면이 CSS 픽셀과 정확히 맞는 원근(`sim.scene.view.fov`) 또는 `projection: "ortho"`다. 각도가 중요한 시뮬레이션(굴절 등)은 비스듬한 보기를 쓰지 않는다.
6. **고정에서는 키트가 입력을 가로채지 않는다.** 캔버스는 투명한 디스플레이 뒤에 깔려 있으니 포인터는 2D 때와 똑같이 시뮬레이션으로 간다. 「돌려 보기」에서만 `window` 캡처 리스너가 입력을 받는다(`orbit: "observe"`는 시뮬레이션을 끌 수 없음, `orbit: "interactive"`는 시뮬레이션 조작 부품은 통과시키고 등록된 끌 수 있는 장면 물체는 z=0 평면 교점으로 합성 포인터 이벤트를 보낸다). 조이스트가 pointerdown 뒤 포인터를 body로 돌리므로 키트 버튼은 `click`이 아니라 `pointerdown`으로 동작한다.
7. **돌려 보기에서 2D 자·각도기·눈금 글자는 돌지 않아 어긋나므로** `orbitHide`에 적은 노드를 숨기고, 안내 「이 시뮬레이션의 계산은 평면 기준입니다」를 보인다(`genuine3d: true`면 보이지 않는다). `orbitHide` 행은 노드 이름이거나 `{ node, fromChild }`(그 노드에 시뮬레이션이 **실행 중에** 덧붙이는 자식, 그 번호부터 끝까지: 시소의 힘 화살표)다. 회전이 물리를 오해하게 만드는 시뮬레이션은 `orbit: "none"`으로 회전 버튼을 없앤다. `orbit`은 **화면마다** 정할 수 있다: 화면 항목의 `orbit`(`none`/`observe`/`interactive`)이 있으면 그 화면에서는 최상위 `orbit`을 덮는다. 「돌려 보기」 버튼은 그 값이 `none`이 아닌 화면에서만 보이고, 켜 둔 채 `none`인 화면으로 가면 「고정」으로 돌아갔다가(기억한 선택은 그대로) 허용하는 화면으로 오면 다시 돌려 본다. 끌기 합성(`interactive`)도 화면별이다.
8. **움직이는 장면 물체는 모두 `kit.register`로 이름을 붙이고 `truth.json`의 `objects` 행이 있어야 한다.** 행 없이 모델과 함께 움직이는 물체는 V13이 잡는다.
9. **`derive.mjs`는 순수 함수만 내보낸다.** 내보낸 함수마다 `truth.json`의 `derived` 행이 있어야 한다: 독립 시험(`test`)과 경향(`trend`), 또는 화면에 보이는 「개념도」 표시(`concept`). 키트가 개념도 표시를 자동으로 띄운다. 행에 `screen`이 있으면 그 화면에서만 뜨고(V14도 그 화면에서 검사), 없으면 모든 화면에 뜬다. 개념도 표시는 3D가 그리는 것을 이름 붙이는 것이라 **2D에서는 뜨지 않는다**(V14가 2D로 바꿔 보고 하나도 없어야 통과). 행에 `when: { read | viewPath: 이름, equals: 값 }`이 있으면 그 readPaths·viewPaths 값(`kit.read`, 매 프레임)이 `equals`와 같을 때만 뜬다(한 화면 안의 보기마다 다른 개념도: 러더퍼드의 두 모형). V14는 시작과 모든 상태 뒤에 「값이 같으면 보이고 다르면 안 보임」을 잰다.
10. **키트는 모델 값을 바꾸지 않는 모양만 바꾼다.** `follow`는 `compare-bounds`(V12)가 같은 좌표라고 확인할 수 있는 노드 행렬을 쓴다. PhET 노드의 배치와 글자를 옮기지 않는다.
11. **three.js는 파일 안에 묶는다.** 다른 주소 요청이 없어야 한다(check-sim). 이름 붙은 import(`import { Mesh } from 'three'`)만 쓰면 쓰지 않는 부분이 빠진다. `Math.random`은 three.js의 UUID 생성에 쓰이는데(`three.core.js` 21곳, 실제로 도는 곳은 `generateUUID` 뿐) 묶을 때 키트 전용 시드 난수로 바꿔 끼워, 페이지의 난수 흐름(V9가 고정해서 비교한다)을 쓰지 않는다. 키트와 장면 코드도 `Math.random`을 쓰지 않는다.
12. 보기 선택은 `localStorage`의 `bsshs:3d-view:<simId>`(`fixed`/`orbit`/`flat`)에 기억한다.
13. **보기 토글은 PhET 디스플레이 사각형의 모서리에 붙는다**(창이 아니라). 수업 서랍 옆 패널이나 폰 시트가 창 일부를 차지하면 디스플레이가 줄어들고 토글도 그 모서리를 따라가서 서랍 위에 얹히지 않는다. 자리는 `toggle.corner/dx/dy`(안쪽으로 여백 + 오프셋)이고 화면 항목의 `toggle`이 있으면 그 화면에서는 그것이 이긴다. 세로로 긴 디스플레이(휴대폰, 높이 > 폭 × 1.15)에서는 `toggle.portrait: { corner, dx, dy }`(화면 항목의 toggle이나 최상위 toggle 안)가 이긴다. 9회부터 **옆으로 눕힌 폰**(세로로 길지 않고 디스플레이 높이 500 px 이하: 844×390, 740×360, 568×320, `isLandscapePhone`)에서는 `toggle.landscape`(같은 모양, 그 안 `orbit`·`concepts`·`compact` 가능)가 이긴다. 없으면 넓은 자리 그대로라, 1280×800에 맞춘 px 오프셋(dy 128~158 등)이 높이 360~390의 디스플레이에서 조작 부품·수업 서랍 단추 위에 놓인다(V15 `no-cover` 가로 폰 검사가 잡는다). 서랍이 없으면 디스플레이가 창 전체라서 예전 자리와 같다(faradays-law 1280×800에서 같음을 쟀다). **PhET 팝업(PhET 메뉴, About 같은 대화 상자)이 열려 있는 동안 토글은 숨는다**(메뉴 항목 위에 앉아 눌림을 빼앗지 않게, `__bsshsKit.popup`). 「돌려 보기」가 켜진 동안은 그 자리 블록의 `orbit`(있으면)이 자리다. 안내 글과 「개념도」, 키트 상자의 빈틈은 누름을 받지 않고 아래 PhET 조작 부품으로 보낸다(`pointer-events: none`, 단추만 받음). 「돌려 보기」 안내 글·「고정 시점으로」 단추·「개념도」 표시는 토글에서 디스플레이 안쪽으로 쌓이고(아래 모서리면 토글 위로. 그쪽으로 쌓으면 디스플레이를 벗어날 때는 토글의 반대쪽으로 쌓이고 **토글은 자리 그대로**다: 12회 고침, 예전에는 아래 모서리 토글이 그만큼 위로 밀려 화면 밖으로 나갔다. quantum-measurement 화면 1 568×320 「돌려 보기」 토글 윗변 -34 px. 위 모서리 토글은 아래로 밀렸다), 토글 옆에 남은 폭만큼만 넓어지며(13회부터 토글 줄 자체가 디스플레이 밖으로 나가는 자리는 키트가 디스플레이 안으로 들이고 알린다: 아래 「fraction」 다음 행), 내비게이션 막대에 올라앉지 않는다(V15 `no-cover`가 1280·390에서 재고, 6회부터는 이 상자들이 조작 부품·글자를 덮는지도 잰다). 7회부터: 자리 블록(최상위·화면 toggle·portrait·orbit)에 `concepts { corner, dx, dy, fraction | anchor, maxWidth }`가 있으면 그 자리가 쓰이는 동안 「개념도」 표시는 토글 더미를 떠나 **따로 그 자리**에 놓인다(디스플레이 안, 내비게이션 막대 위로 들어 올림, `maxWidth`는 표시 하나의 전체 폭 40~600 px, 기본은 더미 폭). 자리 블록이 통째 자리이므로 `orbit` 자리에 `concepts`가 없으면 「돌려 보기」에서는 다시 더미에 들어간다. `extras: "beside"` 줄은 남은 폭 안에서 줄을 바꾼다: 토글 옆에 한 줄로 들어가지 않는 상자는 두 줄로 접히지 않고 토글 위(위 모서리면 아래) 자기 줄로 간다. 세로 자리(`toggle.portrait`나 그 안의 `orbit`)에 `compact: true`를 두면 안내 글과 더미 속 「개념도」 표시가 작은 「설명」 단추(`aria-label` 「안내 글과 개념도 표시 보기」, `aria-expanded`) 뒤로 접힌다. 누르거나 키보드(Enter·Space)로 펼치고 다시 누르면 접히며, 「돌려 보기」를 떠나면 다시 접힌다. 「고정 시점으로」와 「설명」은 한 줄에 놓인다(12회: 그 줄은 `back`으로 따로 자리를 가질 수 있고, `info: "toggle"`이면 「설명」은 토글 줄로 간다). 넓은 화면 자리에는 둘 수 없다(V14·V15 view-switch가 1280에서 안내 글과 표시를 읽으므로). V15 `no-cover`는 「설명」 단추도 잰다. 19회(서랍): `__bsshsKit.boxesEveryState()`는 지금 화면·크기에서 키트 상자들이 모든 상태(보기 셋 × 「설명」 접힘·펼침·쪽 × 「보기」 닫힘·열림)에 차지하는 client 상자 목록이다. `ui.everyState()`가 한 호출 안에서 상태마다 배치해 재고 원래 상태로 되돌린다(그리지 않음, 속성은 바뀌었다 돌아오므로 MutationObserver에는 기록이 남는다). 수업 서랍 열기 버튼이 이 상자들을 피해 한 자리에 머문다.
14. **끌 수 있는 물체의 눌림·윤곽 주인 규칙(`pickOwners`, `pickMap`):** 끌 수 있는(`draggable`) 등록이 그 물체 전체의 주인이다. 같은 물체를 `kit.register`로 한 번 더 등록하거나(값 행용), 그 아래 메시를 따로 등록해도 끌 수 있는 쪽의 눌림·윤곽을 빼앗지 않는다. 끌 수 있는 쪽끼리는 가까운 조상, 끌 수 없는 등록끼리는 가까운 쪽(같은 물체는 나중 등록)이 주인이다. 보임·값 행(V13)은 `kit.report()`에서 자기 id로 읽는다. 풀의 물체 하나하나도 이 규칙의 등록이다(15번).
15. **실행 중에 생기는 물체는 풀(pool)로 그린다.** 전하·센서(바구니에서 끌어냄), 회로 부품·전선, 입자, 공처럼 모델이 목록에 **실행 중에** 넣는 것은 노드 경로를 미리 박을 수 없다(화면을 열 때 없고, PhET가 끌 때 `moveToFront`로 자식 순서를 바꾼다). 화면 항목의 `pools: [ { id, list, parent, match?, optional? } ]`가 「모델 목록 `list`의 원소 하나 = 장면 물체 하나」를 정하고, 원소의 2D 노드는 `parent` 노드의 자식 가운데 **그 원소 자체를** 필드 `match`(예 `modelElement`, 없으면 자식의 자기 자료 칸 아무 데나)에 든 것이다. 자식 번호로 짝짓지 않는다. 장면은 `kit.pool( id, { create, update?, dispose?, draggable?, anchor?, value?, follow? } )`만 부르고, 키트가 매 프레임 목록을 읽어 새 원소에 `create( rec, info, kit )`(rec는 원소의 떨어진 복사본, info는 `{ id: "<pool>#<번호>", key, index }`)로 물체를 만들고, 그 원소의 2D 노드를 따라가게 하며(`follow: false`면 장면이 직접 놓는다), 노드가 아직 없으면 숨기고, 원소가 사라지면(모두 초기화 포함) `dispose`를 부르고 물체를 지운다. 목록이 비었거나 길목이 `null`이어도 화면은 3D로 연다. 목록 경로가 **없음**이면(속성 이름이 사라짐, 목록이 아님) 2D로 떨어지고 `optional: true`면 떨어지지 않는다. 풀의 물체는 `report()`에서 `out[풀 id] = { pool: true, instances: [ { id, index, x, y, visible, value } ], points }`, `pickMap`·`draggables()`·「돌려 보기」 끌기에서는 물체 하나하나(`<pool>#<번호>`)다. 목록 경로는 `readPaths`처럼 이름과 번호만(옛 `ObservableArray`·`PhetioGroup`은 그 목록 자체나 `._array`, 둘 다 된다).
    짝짓는 후보와 규칙(4회 보강): `parent`는 노드 이름 하나 또는 **목록**(원소 노드가 여러 층에 흩어진 경우: 원자의 22개 층), `depth: 2`(또는 3)면 자식의 자식까지 후보다. 규칙은 하나만 고른다: `match`(기본, 위와 같음), `matchMap: "화면 뷰 아래 Map 경로"`(뷰가 원소→노드 Map을 갖는 경우, 예 balancing-act `massesToNodesMap`. 이때 `parent`는 없어도 된다), `matchField: { node, el }`(노드 필드 `node`와 원소 필드 `el`의 값이 같은 것, Property는 값으로), `matchNear: { at, transform | mvtNode, frame?, maxPx? }`(원소 위치 `at`을 화면으로 옮겨 원점이 가장 가까운 노드, 노드 하나는 한 번만, 가까운 쌍부터; 옮기는 법은 아래 V13 목록 행과 같다). 검사기(V13·V15)도 같은 truth 값으로 **자기 코드로** 다시 찾는다.
    `kit.pool`의 `draggable`은 참거짓 또는 **원소마다의 함수** `( rec, info ) => boolean`(집에 있는 사람만 잡힘 같은 경우)이고, `update`의 `info`에는 `node`·`order`와 함께 그 2D 노드의 `opacity`·`visible`(**시뮬레이션이** 정한 값: 키트가 숨기느라 0으로 둔 동안은 원래 값, PhET가 그 뒤에 쓰면 그 값. 핵자를 흐리게 하는 build-a-nucleus)이 있다.
16. **눌림 윤곽(`pickArea`).** PhET 그림 노드는 그림 사각형 전체에서 잡히지만 3D로는 사람·스케이터·추처럼 모양만 있다. 끌 수 있는 등록에 `kit.register( id, obj, { draggable: true, node, pickArea: true } )`(또는 `{ touch: px }`), 풀에 `kit.pool( id, { draggable, pickArea: true, … } )`을 적으면 「고정」에서 숨은 2D 노드(등록의 `node` 목록 모두, 풀은 원소마다의 노드)의 마우스·터치 영역이 **「고정」 카메라에 보이는 그 3D 물체의 윤곽**(id 버퍼 실루엣, 3 px 칸. 7회부터 1 px로 그려 칸마다 OR로 모으므로 1~2 px 전선도 칸에 남는다)이 된다. 윤곽은 자세가 바뀐 뒤 첫 눌림 검사 때 다시 그린다(물체의 행렬·보임·카메라·캔버스 크기가 같으면 다시 그리지 않음). 터치 영역은 PhET가 터치 영역을 따로 두었을 때만 그만큼(마우스 영역 또는 상자 밖으로 나간 평균 폭) 윤곽을 넓힌다. 그 노드의 `pickYield` 행(풀은 풀 `parent`의 행)에 적힌 조작 부품은 윤곽에서 구멍으로 빠지고, 같은 노드의 일반 `pickYield` 행은 윤곽에 양보한다(두 곳이 영역을 쓰지 않는다). 「돌려 보기」·2D·화면 떠남에서는 PhET 영역과 자식의 pickable이 돌아온다. 장면이 윤곽을 직접 갖고 있으면 `kit.pickArea( 노드이름, node => kite Shape | [[x, y]…] 다각형 목록 | { mouse, touch } )`(노드 지역 좌표, 매 프레임 불림, 같은 Shape·목록을 돌려주면 새 영역을 만들지 않음)로 넘긴다. 끌기 리스너는 그 노드 자신이나 조상에 있어야 한다(자식은 윤곽이 있는 동안 pickable false). V15 눌림 상자는 이런 물체도 그대로 잰다(forces-and-motion-basics 사람: 35.6% → 0.00%).
17. **장면의 훅과 정한 것.** 장면 `create`가 돌려주는 객체의 `afterCamera( kit, dt )`(선택, 8회)는 매 프레임 `update`와 **그 프레임의 카메라 놓기**(돌려 보기 감속, 도는 중심)·따라가기가 끝난 뒤, 그리기 바로 앞에 불린다(`dt`는 앞 프레임부터의 초). `update`는 카메라를 놓기 전에 불리므로 거기서 읽은 `kit.camera`는 앞 프레임의 것이다. 화면 좌표로 놓는 일(설명 상자, 화면 안에 붙잡아 두는 글자, `kit.idRender`)은 여기서 한다(bsshs-compton이 `kit.scene.onBeforeRender`를 감싸 하던 일). 던지면 `update`처럼 그 화면만 2D로 가고 경고 한 줄(`scene.afterCamera failed: …`)을 남긴다. `deactivate( kit )`는 그 화면이 「고정」을 떠날 때(「돌려 보기」·2D로) 한 번, 그리고 「돌려 보기」를 떠나 2D로 갈 때 한 번 더 불린다(키트는 2D에서 `update`를 부르지 않으므로, 장면이 살아 있는 보기용으로 쓴 보기 상태를 되돌리는 곳. 2D→「돌려 보기」→「고정」에서는 불리지 않는다. 화면을 떠나면 `dispose`). **지금 적용되는 보기**는 `kit.mode`(`fixed`·`orbit`·`flat`. 사용자가 고른 2D든, 화면의 `flatWhen`이든, `kit.requestFlat`이든 2D면 `flat`)이고, 바뀔 때마다 `kit.onMode( ( mode, previous ) => … )`가 알린다(돌려주는 함수로 구독 해제, 화면을 떠나면 모두 끝. `__bsshsKit.mode`를 매 프레임 읽지 않는다). 화면 항목의 `flatWhen: { read | viewPath: 이름, equals: 값 }`은 그 값이 같은 동안 그 화면을 **사용자 선택과 관계없이 2D**로 둔다(회로 키트의 회로도 보기: 캔버스 숨김, 2D 그림 복원, 토글 숨김, `__bsshsKit.state().flatWhen === true`). 값이 달라지면 사용자의 보기로 돌아온다. 장면 코드에서는 `kit.requestFlat( true | false )`가 같은 일을 한다(`setMode( 'flat' )`을 부르던 임시 방법을 대신한다: 사용자 선택을 지우지 않는다). `kit.isHidden( 노드 )`는 키트가 그 2D 노드를 숨기고 있는지(hide·orbitHide 행)를 준다. `kit.image( viewPaths 이름 )`은 뷰가 가진 그림 자산(scenery Sprite의 `imageProperty.value`, SpriteImage, 또는 그림·캔버스 요소. 목록이면 첫 것)을 `{ image, width, height, offset: { x, y } }`로 준다(텍스처 원본으로 읽기만. 아직 없으면 null, viewPaths 이름이 아니면 던짐). id 버퍼(V15 `pickMap`, `pickArea` 윤곽)는 메시 재질의 자르는 면(`material.clippingPlanes`, `clipIntersection`)을 그대로 써서, 잘라 그린 메시(투사체까지만 그린 궤적)는 그린 만큼만 잡힌다(장면이 면을 손으로 바꿔 끼울 필요 없음, 렌더러의 `localClippingEnabled`는 장면이 켠다). 반투명 메시는 보통 눌림·윤곽에서 빠지지만(불투명도 0.9 미만), 그것이 물체 자체인 경우(편광 필름, 물통 유리) 메시나 조상에 `userData.solidPick = true`를 적으면 단단한 것으로 센다. **id 그림(8회)**: `kit.idRender( { step?, fine?, region?, only?, classOf? } )`는 키트의 id 버퍼(V15 `pickMap`과 같은 그림, 같은 주인 규칙·같은 「단단함」)를 **지금 카메라로** 한 번 그려 읽기 전용 지도 `{ cols, rows, cw, ch, left, top, names, ids, at( x, y ) }`(left·top·x·y는 client px)를 준다. 기본은 등록 물체·풀 물체: `names[ ids[ k ] ]`, 0은 `'other'`(등록 안 된 단단한 것), -1은 빈 곳. `step`은 칸의 css px(0.25~64, 기본 1), `fine`은 칸 한 변의 표본 수(1~8, 가장 많은 id), `region { left, top, right, bottom }`은 그 창의 칸만 그리고 읽는다(전체를 그린 것과 같은 칸, 카메라 view offset), `only`는 등록 id 목록, `classOf( mesh ) → 0~255`는 장면 자기 분류(보이는 모든 메시, 0은 뺌; 이때 `ids`는 분류 번호이고 `names`는 null). `kit.idAt( x, y )`는 그 점에 보이는 등록 id(풀은 `<pool>#<번호>`), 등록 안 된 단단한 것이면 `'other'`, 없으면 null(1칸 그림 한 번). 둘 다 부를 때마다 그림 한 번이므로 여러 점은 `idRender` 한 번으로 읽는다. 그 프레임의 카메라는 `afterCamera`에서만 맞다(`update`에서는 앞 프레임 카메라). 그림자 지도는 건드리지 않는다(그림자 그리기 없음, `shadowMap.needsUpdate` 그대로). 화면을 떠난 kit이나 `create` 중에는 null. 장면이 자기 id 그림(렌더 타깃·재질 바꿔 끼우기)을 따로 들고 다니지 않게 한 것이다. 화면 뷰의 값(어느 전자 모형을 그리나 같은 뷰 Property)은 화면 항목의 `viewPaths: { 이름: "뷰 아래 경로" }`로 읽기 전용으로 받고(`kit.read( 이름 )`, readPaths와 같은 규칙, 이름이 겹치면 안 됨) 검사용 상태에서는 `viewSet`으로 쓴다.
## truth.json

`scenes/<id>/truth.json`(스키마 버전 1). 개발 때 `tools/discover-nodes.mjs`로 찾은 값을 적는다.

```
schemaVersion: 1, simId
orbit: "none" | "observe" | "interactive"     // 돌려 보기 허용 정도(화면 항목의 orbit이 이 값을 덮는다)
genuine3d: boolean                            // true면 평면 기준 안내를 보이지 않는다
projection: "perspective" | "ortho"           // 선택, 기본 원근
orbitView: { yaw, pitch, zoom, portraitZoom, targetX, targetY, zoomMin?, zoomMax?, portrait? }   // 선택, 「돌려 보기」 처음 시점(기본 -0.5, 0.32, 1). portraitZoom은 세로로 긴 화면(휴대폰)에서만, targetX/targetY는 도는 중심의 가로·세로 위치(월드 px, 돌 때만 서서히 적용)
                                              // pitchMin/pitchMax(8회): 이 장면의 「돌려 보기」 위아래 각도 범위(rad, 키트 범위 -0.25~1.3 안, pitchMin < pitchMax). 끌기가 이 범위에서 멈추고 처음 pitch도 그 안으로 맞춘다.
                                              //   portrait 블록에도 둘 수 있다(휴대폰에서만: 낮은 각도에서 카메라가 받침 아래로 들어가 물체가 다 가려지는 세로 보기)
                                              // zoomPivot: { x, y }(10회, 월드 px, portrait 블록·화면 orbitView에도) — 처음 zoom(z0)보다 당겨 확대하면 바라보는 점이 도는 중심에서 이 점으로 1 - zoom/z0만큼 옮겨 가
                                              //   이 점이 화면에서 제자리에 있다(그 점을 향해 다가감). 처음 zoom보다 멀어지면 도는 중심 그대로. 도는 중심처럼 돌기와 함께 서서히 들어오고 나간다(「고정」은 2D와 그대로).
                                              //   휴대폰 보기를 장치에 꼭 맞게 잡아 zoomMin을 올려 둔 장면(bsshs-compton 2.38~2.4)이 장치를 향해 확대할 수 있게 한다
                                              // zoomMin/zoomMax: 이 장면의 확대 범위(기본 0.45~2.6). 큰 장면(진자, 줄 파동)은 zoomMin을 올려 카메라가 장면 안으로 들어가지 않게 한다
                                              // portrait: { yaw, pitch, zoom, targetX, targetY, pitchMin, pitchMax, zoomMin, zoomMax } 세로로 긴 화면에서 위 값을 덮는다(zoomMin/zoomMax는 8회 보강: 휴대폰 보기를 장치에 꼭 맞게 잡은 장면이 두 손가락 확대로 장치를 화면 밖으로 밀지 않게, bsshs-compton). 장면이 kit.setOrbitTarget을 부르거나 kit.view.targetX/targetY를 직접 쓰면 키트는 그 화면에서 도는 중심을 덮어쓰지 않는다
quality?: { minPixelRatio }                   // 선택, 0.5~3. 부하에서 자동 품질이 그림자·세부는 낮춰도 픽셀 비율은 이 값 아래로 내리지 않는다(시작 비율이 상한). PhET의 가는 선 그림을 옮겨 그리는 가벼운 장면용(keplers-laws 축선이 흐려짐)
toggle: { corner: top-left|top-right|bottom-left|bottom-right, dx, dy, portrait?: { corner, dx, dy, …, orbit? }, landscape?: { corner, dx, dy, …, orbit? }, orbit?: { corner, dx, dy, fraction?, extras?, anchor? }, fraction?: { x, y }, extras?: "stacked"|"beside", anchor?: { nav: screens|brand|phet|home, place: left|right, gap? } }   // 보기 토글 자리(조작 부품을 가리지 않게). PhET 디스플레이 사각형의 모서리 기준, portrait는 세로로 긴 화면의 자리
                                              // landscape: 옆으로 눕힌 폰(세로로 길지 않고 디스플레이 높이 ≤ 500 px)의 자리(9회). portrait와 같은 모양·규칙(그 안에 portrait·landscape는 못 씀)
                                              // landscape.small(12회): 그 landscape 자리 안에만 두는 **낮은** 눕힌 폰(디스플레이 높이 ≤ 375 px, `SMALL_LANDSCAPE_MAX_HEIGHT`:
                                              //   667×375·740×360·568×320. 844×390은 아님)의 자리. 같은 모양의 통째 자리(그 안 orbit·concepts·back·compact·info·size·maxWidth 가능,
                                              //   portrait·landscape·small은 못 씀). 없으면 그 landscape 자리 그대로. 화면 toggle에 landscape가 있으면 그 블록의 small만 본다
                                              //   (최상위 landscape.small은 화면 toggle에 landscape가 없을 때만). 740×360도 높이 360이라 이 자리다(PhET는 이 크기들에서 높이로 배율을 정한다)
                                              // compact: true — 폰 자리(portrait·landscape·그 안 orbit)만: 안내 글·더미 속 「개념도」를 「설명」 단추 뒤로 접는다(13번)
                                              // concepts: { corner, dx?, dy?, fraction? | anchor?, maxWidth? } — 그 자리가 쓰이는 동안 「개념도」 표시만의 자리(13번). 모든 자리 블록 안에 둘 수 있고, anchor { node }는 화면 toggle 안에서만
                                              // back: { corner, dx?, dy?, fraction? | anchor? }(12회) — 그 자리가 쓰이는 동안 「고정 시점으로」·「설명」 줄만의 자리. 줄이 토글 더미를 떠나
                                              //   따로 그 자리에 놓인다(디스플레이 안, 아래 모서리면 내비게이션 막대 윗변에서 NAV_GAP 위로). 모든 자리 블록에 둘 수 있고 anchor { node }는
                                              //   화면 toggle 안에서만. 자리 블록은 통째라 orbit·small 블록에 없으면 줄은 토글 더미로 돌아온다. 토글 더미에는 안내 글·「개념도」만 남는다
                                              // caption: { corner, dx?, dy?, fraction? | anchor?, maxWidth? }(13회) — 그 자리가 쓰이는 동안 「돌려 보기」 안내 글만의 자리. 안내 글이 토글 더미를 떠나
                                              //   따로 그 자리에 놓인다(back처럼 디스플레이 안·내비게이션 막대 위, maxWidth 40~600은 상자 전체 폭, 기본 더미 폭 230, 넘치면 줄을 바꿈).
                                              //   compact 자리에서는 예전처럼 「설명」 뒤로 접히고 펼치면 그 자리에 나타난다. 모든 자리 블록에 둘 수 있고 anchor { node }는 화면 toggle 안에서만
                                              //   (13회) 더미에 쌓인 상자(안내 글·더미 속 「개념도」·자리 없는 back 줄)는 자기 자리를 가진 상자(back·concepts·caption) 밑으로 들어가지 않는다:
                                              //   겹치면 토글에서 먼 쪽으로 그 상자를 6 px(`STACK_GAP`) 넘어가도록 옮기고 뒤의 상자도 함께 간다(bsshs-laser 568×320 「설명」을 펼친 안내 글이
                                              //   옆에 둔 「고정 시점으로」 줄 밑에 반쯤 가려졌다). 그래서 PhET 조작 부품·글자 위로 올라갈 수 있다(V15가 잰다): 그때는 caption 자리를 준다.
                                              //   토글과 자기 자리 상자, 자기 자리 상자끼리 겹치는 것은 키트가 옮기지 않는다(자리를 고칠 일, V15 no-cover 실패)
                                              // caption: { page: true }(14회, 같은 자리 블록에 concepts.page: true가 있을 때만) — 「돌려 보기」에서 「설명」이 펼친 안내 글이 자기 상자 없이
                                              //   **넘기는 「개념도」 상자의 첫 쪽**이 된다(`button.concept.caption-page[data-page]`, 마지막 줄 「다음 › 1/n+1」, aria-label 「안내 글 1/n+1:
                                              //   <안내 글>. 누르면 다음 개념도」). 쪽 수 k/n에 안내 글이 들어가고, 표시가 하나뿐이어도 안내 글과 함께 두 쪽이면 넘긴다. 「고정」(안내 글 없음)에서는
                                              //   표시만 쪽이 된다(보기를 바꾸면 처음 쪽부터). 자기 자리가 없으므로 corner·dx·dy·fraction·anchor·maxWidth를 함께 쓰면 거절한다(폭은 concepts의 maxWidth).
                                              //   page: false는 위 자리 규칙 그대로. V15 no-cover는 펼친 첫 측정(「(설명 open)」)이 안내 글 쪽이고 뒤 쪽은 「(설명 open, 개념도 k/n)」로 잰다
                                              //   (출력의 상자 이름 「concept caption-page」). 낮은 눕힌 폰에 안내 글 상자를 놓을 빈칸이 없을 때(energy-forms-and-changes 화면 1 568×320:
                                              //   왼쪽 위 안내 글이 3D 자전거를 덮었고, 3줄 안내 글이 들어갈 100 px 넘는 빈칸은 「개념도」 기둥뿐)
                                              // concepts.fold: true(12회, compact 자리에서만) — 자기 자리 `concepts`의 「개념도」 표시도 「설명」 뒤로 접는다(펼치면 그 자리에 나타난다).
                                              //   표시가 있으면 「고정」에서도 「설명」 단추가 보인다(쌓인 표시와 같다). 낮은 눕힌 폰에 접힌 상자 하나만 놓을 자리가 있을 때
                                              // concepts.page: true(13회, fold: true와 함께) — 「설명」이 펼친 「개념도」 표시를 **하나씩** 보인다. 표시마다 단추(`button.concept[data-page]`)이고
                                              //   마지막 줄이 「다음 › k/n」, 누르면(손가락·Enter·Space) 다음 표시로 넘어가며 끝에서 처음으로 돈다(키보드 초점은 보이는 표시로 옮겨 간다).
                                              //   aria-label 「개념도 k/n: <글>. 누르면 다음 개념도」. 「설명」을 다시 열면 첫 표시부터. 표시가 하나면 예전처럼 글 상자.
                                              //   V15 no-cover는 펼친 뒤 표시를 하나씩 눌러 넘기며 각 자리를 잰다(「(설명 open, 개념도 2/2): …」). 낮은 눕힌 폰에 표시 둘을 함께 놓을
                                              //   빈자리가 없을 때(energy-forms-and-changes 화면 1: 568×320에서 3D 물체·조작 부품이 없는 칸은 오른쪽 위 138 px 폭 기둥뿐)
                                              // collapse: true | { side? }(13회, 14회부터 자리 키 무시, 폰 자리만: portrait·landscape·small과 그 orbit) — 토글을 「보기」 단추
                                              //   하나(toggleSize 44 px 정사각형, `.pick`, aria-haspopup·aria-expanded, aria-label 「보기 방식 고르기: 지금 <보기>」)로 접는다. 누르면 세 보기
                                              //   (`.seg`)가 열리고(true: 단추 옆 디스플레이 안쪽, 단추와 같은 윗변/아랫변. 자리 객체: 그 자리), 보기를 고르거나 키트 밖을 누르거나 Escape면
                                              //   닫힌다(키보드로 열면 지금 보기에 초점, Escape는 단추로 초점). 안내 글·「고정 시점으로」·「설명」·「개념도」는 단추를 토글처럼 따른다.
                                              //   V15 no-cover는 단추를 재고, 열린 세 보기를 「설명」 펼침처럼 「(보기 open): …」로 잰다(실패). 138×50 토글 자리가 없을 때(bsshs-semiconductor
                                              //   화면 1 568×320: 세로 토글 50×150은 들어갈 칸이 0, 44 px 단추는 오른쪽 위 띠에 들어감)
                                              //   (14회, 4순위) 세 보기는 **늘 단추 바로 옆**에 열린다(6 px `STACK_GAP` 떨어져, 자리 모서리 쪽 변을 단추와 맞추고 디스플레이 안으로 밀어 넣음).
                                              //   `true`면 키트가 빈 쪽을 고른다: 디스플레이 안쪽 가로 → 반대 가로 → 안쪽 세로 → 반대 세로 순서로, 디스플레이 안·막대 위이고 보이는 다른 키트 상자
                                              //   (안내 글·「개념도」)와 겹치지 않는 첫 쪽(없으면 첫 쪽을 디스플레이 안으로). `{ side: left|right|up|down }`은 쪽만 고른다(`.seg[data-side]`).
                                              //   13회 자리 키(corner·dx·dy·fraction·anchor)는 truth가 그대로 읽히도록 받아 주지만(예전처럼 검사) **무시한다**: 지울 것.
                                              //   V15: 열린 세 보기가 덮는 PhET 조작 부품·글자·3D 물체는 실패가 아니라 보고서 `notes`(「screen … (보기 open): seg … covers …」, 성공 문구에
                                              //   「N cover note(s) of the open 「보기」 choices」)다(고르기·밖 누름·Escape로 닫히는 펼침 메뉴). 열린 세 보기의 키트 배치(디스플레이 밖, 막대,
                                              //   다른 키트 상자와 겹침)와 닫힌 「보기」 단추, 「설명」 펼침은 그대로 실패다
                                              //   (14회) 세 보기가 열린 동안 「고정 시점으로」·「설명」 단추는 비켜 준다(`visibility: hidden`, 자리는 그대로라 다른 키트 상자가 움직이지 않고
                                              //   그 자리를 누르면 세 보기가 눌린다). 그래서 세 보기가 단추 옆 back 줄 자리에 열릴 수 있다. V15는 숨은 단추를 키트 상자로 세지 않는다
                                              //   (uiExtrasFit). 세 보기를 닫는 Escape는 키트 밖으로 가지 않는다(예전에는 「돌려 보기」의 Escape까지 받아 「고정」으로 돌아갔다)
                                              //   (15회) 키트 밖 누름은 「돌려 보기」에서도 세 보기를 닫는다(마우스·손가락). 예전에는 `runtime/input.mjs`의 창 캡처 리스너가 누름을 멈춰
                                              //   (`stopImmediatePropagation`) `ui.mjs`의 document 리스너까지 가지 않았다. 이제 회전 입력이 가져갈 누름(돌리기·3D 물체 잡기)이면 먼저
                                              //   `input.closeOutside(e)`(boot가 `ui.closeOutside`에 연결)로 닫고 그 누름은 거기서 끝난다: 닫는 누름으로는 돌지도 잡지도 않는다. PhET 조작
                                              //   부품 위 누름(interactive)은 「고정」처럼 세 보기를 닫고 시뮬레이션에 그대로 간다. 세 보기가 열린 동안 「설명」은 숨어 있어 누를 수도
                                              //   초점을 줄 수도 없다(17회 메모 「보기가 열린 채 설명을 누르면 둘 다 열림」은 14회 뒤로는 일어나지 않는다, KIT15 2)
                                              // info: "toggle" | "back"(12회, 기본 "back") — compact 자리(같은 블록에 compact: true)에서 「설명」 단추의 자리. "toggle"이면 토글과 같은 줄
                                              //   (토글 옆 디스플레이 안쪽, `.head`)에 놓여 펼친 상자가 토글 바로 밑에서 시작한다(예전에는 「설명」 줄 하나만큼 약 50 px 아래). 「고정 시점으로」는
                                              //   토글 아래 줄(또는 back 자리)에 그대로. 토글 줄 폭이 늘어나므로 그 폭이 들어갈 곳에 둔다(no-cover가 잰다)
                                              //   아래 모서리 자리가 내비게이션 막대 위로 들어 올려질 때 막대 윗변에서 1 px(`NAV_GAP`) 띄운다(10회: 딱 붙이면 폰 페이지의 장치 픽셀 맞춤으로 막대에 걸쳐 V15가 겹침으로 셌다)
                                              // maxWidth: 40~600(10회) — 그 자리가 쓰이는 동안 토글 옆에 쌓이는 안내 글과 「개념도」 표시(자기 자리 `concepts`가 없을 때)의 최대 폭(상자 전체, css px). 넘치면 줄을 바꾼다.
                                              //   compact 자리의 「설명」을 펼친 상자에도 같다. 「고정 시점으로」·「설명」 단추 폭은 그대로. 모든 자리 블록(최상위·화면·portrait·landscape·orbit)에 둘 수 있다
                                              // size: "normal" | "small"(10회) — small이면 토글 단추 세 개가 각각 toggleSize(44 px) 정사각형(「돌려 보기」는 두 줄): 토글 전체 약 138×50(보통 176×52). 터치 크기는 그대로 44 px 이상. 모든 자리 블록에 둘 수 있다(빈자리가 좁은 옆으로 눕힌 폰용)
                                              // orbit: 「돌려 보기」가 켜진 동안의 자리(그 자리 블록 안: 최상위·화면 toggle·portrait 안). 안내 글·「고정 시점으로」가 더 쌓여 고정 자리가 조작 부품을 가릴 때 쓴다.
                                              //   통째 자리(corner 필수, 위 자리와 칸마다 섞지 않음). 없으면 두 보기 모두 같은 자리. orbit 안에 orbit·portrait는 못 쓴다. 모르는 키는 거절
                                              // extras "beside": 안내 글·「고정 시점으로」·「개념도」를 토글 위에 쌓지 않고 토글 옆에 한 줄로(디스플레이 안쪽으로, 내비게이션 막대에 걸리면 그만큼 올림). 기본은 쌓기
                                              //   아래 모서리 토글의 줄은 토글의 아랫변에 맞추고, 막대에 걸친 안내 글·「고정 시점으로」 줄만 막대 위로 올린다(토글은 제자리; 11회 고침: 예전에는 줄이 위쪽에 맞춰져
                                              //   올림이 토글까지 밀어 올렸다. bsshs-semiconductor 1280×720에서 토글 +34 px, 시험 KIT11 4b)
                                              //   그 자리 블록에 자기 `concepts`가 있으면 「개념도」는 늘 그 자리에 있고 줄에 끼지 않는다(11회 시험 KIT11 4a). 자리 블록은 통째라서 landscape·orbit 블록에
                                              //   `concepts`가 없으면 넓은 자리의 `concepts`를 물려받지 않고 「개념도」가 토글 줄로 돌아간다(그 블록에도 `concepts`를 적는다)
                                              // 안내 글·「개념도」는 한국어 낱말 사이에서만 줄을 바꾼다(11회 `word-break: keep-all`; 상자보다 긴 낱말 하나만 상자 안에서 끊김). 좁은 maxWidth에서도 「평면 기 / 준입니다」가 나오지 않는다
                                              // anchor { nav }: 가로 자리만 내비게이션 막대의 그 부분(screens 화면 아이콘 묶음, brand 제목 글자, phet 단추, home) 옆에서 잡고 세로는 corner·dy 그대로(1024~1920 폭에서 px 오프셋이 어긋나지 않게). 그 부분이 없으면(화면 하나) corner 자리
                                              //   12회: 화면이 둘 이상인데 그 joist의 내비게이션 막대에 그 부분이 아예 없으면(옛 joist: circuit-construction-kit-dc는 home만, charges-and-fields·
                                              //   wave-interference·pendulum-lab에는 brand(titleText)가 없음) corner 자리로 가면서 키트가 한 번 알린다: 콘솔 경고
                                              //   「[bsshs-kit] <id>: toggle anchor nav "phet": this joist's navigation bar has no phetButton (the corner place is used)」와
                                              //   `__bsshsKit.notes`. V15 no-cover가 「kit: toggle anchor nav …」 줄로 실패시킨다. 화면 하나인 시뮬레이션의 screens·home은 원래 없으므로 알리지 않는다
                                              // fraction: 모서리 대신 디스플레이의 그 비율 자리(0~1)에 모서리 점을 둔다(그 뒤 dx/dy만 더함. 폰 배치처럼 px 오프셋이 따라가지 못할 때)
                                              // (13회) 디스플레이 안: corner·fraction 자리(anchor 없음)가 토글 줄(`.head`)을 디스플레이 변 밖으로 0.5 px 넘게 내보내면 키트가 그 변 안으로 들이고 한 번 알린다
                                              //   (`__bsshsKit.notes`·콘솔: 「toggle place of screen 2 (landscape-small, 돌려 보기) puts the toggle 6 px past the display's left edge at 568x320: kept inside (fix the place)」).
                                              //   V15 no-cover가 「kit: toggle place …」 줄로 실패시킨다(장면 작업자가 자리를 고치라는 뜻). anchor 자리는 예전처럼 조용히 안으로(기준 노드가 가장자리일 수 있음).
                                              //   예전 「토글을 밖으로 내밀면 더미를 내민 만큼 들인다」(waves-intro dx -16)는 이제 토글이 안에 있으므로 들일 것이 없다.
                                              //   V15는 키트 상자끼리 겹침(토글·「고정 시점으로」·「설명」·안내 글·「개념도」, 2 px 넘게)과 디스플레이를 벗어난 토글도 실패로 본다(uiExtrasFit)
screens: [ {                                  // 장면이 있는 시뮬레이션 화면(홈 제외 번호), 없는 화면은 2D 그대로
  index,
  orbit?: none|observe|interactive,   // 이 화면만의 돌려 보기 허용 정도(없으면 최상위 orbit)
  orbitView?: { … 최상위와 같은 모양 … },  // 이 화면만의 「돌려 보기」 처음 시점·확대·도는 중심: 적은 칸만 최상위 orbitView를 덮는다(portrait 블록도 칸마다). 돌려 보는 중에 이 화면에 들어오면 이 시점에서 시작
  toggle?: { corner, dx, dy, fraction?, extras?, anchor?: { node, place: above|below|left|right, gap? } | { nav, place, gap? }, portrait?, landscape?, orbit? },   // 이 화면만의 토글 자리(없으면 최상위 toggle, 그 orbit 블록도 함께 바뀐다). anchor { node }: 이 화면 노드의 상자 옆(place 쪽, gap px 띄움, 모서리의 쪽이 맞추는 변)에
                                       //   매 프레임 따라 붙는다(폰 배치가 조작 부품을 옮겨도 가리지 않음). corner는 안내 글이 쌓이는 쪽을 정한다. 노드가 없으면 corner 자리
  flatWhen?: { read | viewPath: 이름, equals: 값 },   // 이 값(그 readPaths·viewPaths 이름)이 같은 동안 이 화면은 2D(17번: 회로도 보기)
  readPaths: { 이름: "모델 안 점 경로" },      // 읽기 전용, 이름과 [번호]만 (호출 없음). 값이 목록이면 kit.read가 복사본을 준다
  viewPaths?: { 이름: "화면 뷰 안 점 경로" },  // 읽기 전용 뷰 값(17번), kit.read( 이름 ). readPaths 이름과 겹치지 않는다
  optional?: [ 이름... ],              // 시작할 때 없어도(lost) 화면을 2D로 떨어뜨리지 않을 readPaths·viewPaths 이름
  nodes: { 이름: { path: [자식 번호...], sig: { kind, children } } },   // screen.view 아래 2D 노드
                                   // scenery의 Circle·Line은 누가 `shape`를 읽을 때 모양을 만들어 둔다: 그런 노드는 kind node·shape 둘 다 맞는다(2026-11-12 home-back)
  hide: [ { node, mode: opacity|layer|visible|children|art|self, enforce?, each?, fromChild?, match? } ],   // enforce: opacity/layer/visible 행만, 시뮬레이션이 다시 쓰는 즉시 다시 숨김(4번)
                                   // each: [[0],[1,2]…] (opacity/visible/self) — 노드의 자식마다 그 경로의 자손을 숨김, 나중에 생긴 자식도(4번)
                                   // fromChild: n (opacity/visible/self) — 노드에 실행 중에 덧붙는 자식, 그 번호부터 끝까지, 매 프레임(orbitHide의 fromChild와 같음)
                                   // match: "CoinNode" | "quantumMeasurement.CoinNode" (opacity/visible/self) — window.phet 아래 그 이름의 클래스인 자식 모두, 매 프레임(시뮬레이션이 자식 순서를 바꿔도. 빌드는 클래스 이름을 뭉개므로 namespace 등록 이름으로 찾는다)
  orbitHide: [ 노드 이름 | { node, fromChild } ... ],   // 돌려 보는 동안 숨길 2D 측정 도구와 글자. fromChild: 실행 중에 덧붙는 자식, 그 번호부터
  pickYield: [ { node, yieldTo: [ 노드... ], perChild? } ],  // 「고정」에서 끌 수 있는 장면 물체의 숨은 2D 노드가 조작 부품(캔버스 위에 그려짐)에 눌림을 양보한다
                                   // 구멍(조작 부품 상자)은 노드의 **PhET 자체 마우스·터치 영역**(풍선의 타원, 렌치의 사각형)에서 뺀다. 자체 영역이 없으면 노드 상자,
                                   //   자체 터치 영역이 없으면 자체 마우스 영역(그것도 없으면 상자를 10 넓힌 것). 구멍은 보이는(자신과 모든 부모가 visible) 조작 부품만 낸다.
                                   //   노드 아래에 Shape가 없어도(그림·글자·늦게 그리는 사각형) kite의 Shape로 만든다. PhET가 그 사이 영역을 바꾸면 그것이 새 기준이다
                                   //   노드가 돌아가 있으면(±179°까지 도는 진자 추) 구멍은 조작 부품 상자의 네 꼭짓점을 노드 좌표로 옮긴 사각형이다(그 상자의 축 정렬 상자가 아님)
                                   // perChild: true — node는 끌 물체들이 자식으로 드나드는 층(끌어 놓은 전하의 층). 층은 그대로 두고, 조작 부품과 겹친
                                   //   자식마다 자기 마우스·터치 영역(PhET가 정한 영역, 마우스 영역이 없으면 리스너 아래의 보이고 눌리는 그림 조각들(센서의 고리. pickable:false인
                                   //   화살표·글자는 빼고), 그것도 없으면 자기 상자, 터치는 10 넓힘)에 구멍을 낸다. 자식은 계속 잡히고 끌린다,
                                   //   겹치지 않은 자식은 PhET 영역 그대로, 매 프레임 다시 보므로 자식이 늘거나 줄거나 순서가 바뀌어도 맞다, 2D로 가면 되돌린다.
                                   //   끌기 리스너가 그 자식 자신에 있어야 한다(PhET의 흔한 모양)
  pools?: [ { id, list, parent, match?, optional?, depth?, matchMap?, matchField?, matchNear? } ],   // 실행 중에 생기는 물체(15번). list: 모델 목록 경로,
                                   //   parent: 원소 노드들이 자식으로 드는 노드 이름 또는 그 목록(matchMap이면 생략 가능), depth: 1~3(자식의 자식까지),
                                   //   match: 자식 노드에서 원소를 가리키는 필드(점 이름만, 예 "modelElement"), optional: 목록 경로가 없어도 3D로 연다
                                   //   matchMap: "뷰 아래 원소→노드 Map", matchField: { node, el }(같은 값), matchNear: { at, transform | mvtNode, frame?, maxPx? }(가장 가까운 원점)
                                   //   match·matchMap·matchField·matchNear 중 하나만
  objects: [ { id, node, ref?, prop?, relation?, tol } | { id, pool, ref?, prop?, relation?, tol } ],
                                   // V13: 장면 물체 ↔ 2D 노드. node는 노드 이름 하나 또는 목록(코일을 뒤·앞 PhET 노드 둘로 그린 경우): V13은 노드들의 합집합 상자와 비교한다(투명도는 가장 큰 값, 보임은 하나라도 보이면)
                                   // pool 행: 풀의 물체 하나하나 ↔ 「그 물체의 모델 원소」의 2D 노드(검사기가 원소로 직접 찾는다). 수가 다르거나 짝이 없으면 실패
                                   // prop "points": 위치의 집합을 순서 없이 비교(수가 같고, 양쪽 모든 점의 가장 가까운 상대가 tol 안). pool 행이면 풀의 물체들 ↔
                                   //   원소 노드들(보이는 것), 아니면 kit.register( id, g, { points: () => [Vector3…] } ) ↔ node의 보이는 자식들의 상자 가운데
                                   // ref "origin": 노드 자신의 (0,0)(전하·센서의 모델 위치. 글자가 붙어 상자 가운데가 어긋나는 노드에 쓴다)
                                   // 목록 행 { id, list, at?, transform: { sx, sy, ox?, oy? } | mvtNode, frame?, within?, prop: "points", tol }: 캔버스에 칠하는 입자처럼 2D 노드가
                                   //   없는 목록. kit.register( id, g, { points } )의 점 ↔ **모델 목록**(`list`: readPaths 이름 또는 모델 경로)의 원소 위치(`at` 필드, Property면 값,
                                   //   없으면 원소 자체)를 화면으로 옮긴 점, 순서 없이. list가 viewPaths 이름이면 화면 뷰가 가진 목록(fieldNode._spriteInstances)을 읽는다. 옮기는 법: transform은 모델 점을 frame(기본 화면 뷰) 지역 좌표로(ox + sx·x, oy + sy·y),
                                   //   mvtNode는 그 노드의 modelViewTransform으로 frame(기본 그 노드 자신, CanvasNode가 칠하는 좌표) 지역 좌표로. within: 그 노드 상자 안의 점만(양쪽).
                                   //   검사기는 키트가 한 프레임을 바로 그리게 한 뒤(`__bsshsKit.frameNow`) 같은 순간에 보고와 모델을 읽는다(입자는 매 걸음 움직인다)
  controls: { 이름: 노드 이름 }                // V15가 가운데를 눌러 보는 조작 부품(resetAll, zoomIn 포함)
} ]
states: [ { name, set: { "모델 속성 경로": 값 } } | { name, case: "adapters/<id>/cases.json의 사례 이름" } | { name, add?: [ … ], call?, set?, viewSet?, click?, reset? } ]   // V13이 모델을 이 상태로 만든다
                                   // 쓰는 순서: reset(할 때) → add → call → set → viewSet → click
                                   // click: 노드 이름(또는 목록) — 검사기가 그 노드 가운데를 누른다(뷰 Property뿐인 라디오 선택: hookes-law의 직렬·병렬). 그 상태가 적용되는 모든 화면에 있는 노드여야 한다
                                   // set 값: 수·글자·참거짓·null 그대로, { x, y[, z] }·{ "$vector": [x, y[, z]] }는 지금 값의 생성자로(Vector2/Vector3), { minX, minY, [minZ,] maxX, maxY[, maxZ] }도
                                   //   같은 식(Bounds2/Bounds3), { "$enum": "이름" }은 그 이름의 열거 값(Property의 validValues), { "$ref": "모델 경로" }는 그 경로의 모델 객체(어느 계기를 보이나 같은 Property)
                                   // screen: 화면 번호(선택) — 그 화면에서만 적용(경로·사례가 한 화면에만 있을 때). 없으면 모든 화면
                                   // add: 사용자가 바구니에서 끌어낸 것처럼 원소를 만든다(검사용 쓰기, 검사기만 한다). 줄마다
                                   //   { factory: "모델 함수(점 이름만)", tandem?: "GroupTandem 경로(createNextTandem()이 첫 인자)", args?: [ JSON 값 | { "$vector": [x, y] } | { "$ref": "앞 줄의 as" } | { "$phet": "window.phet 아래 점 경로(정적 enum 값, 예 circuitConstructionKitCommon.ResistorType.DOLLAR_BILL)" } ],
                                   //     into?: "만든 원소를 넣을 목록(add/push) 또는 원소를 받는 모델 함수(addMass)", as?: "이름", set?: { "새 원소의 속성": 값 } }
                                   //   factory 대신 new: "window.phet 아래 생성자 경로"(예 "balancingAct.Boy", 시소에 올릴 사람) — args로 new 한다
                                   // call: { on?: "모델 경로(목록 번호는 .0, 예 pullers.0)", fn: "메서드 이름 하나", args?: [ JSON 값 | { "$vector": [x, y[, z]] } | { "$ref": "모델 경로" } | { "$phet": "window.phet 아래 점 경로" } ], times?: n } 또는 그 목록
                                   //   times: 같은 호출을 n번 잇달아(1~10000). stepInTime( 0.02 )를 n번 = 걸음마다 하는 일(온도 조절기)도 n번(stepInTime( 0.02n ) 한 번과 다르다)
                                   //   (줄다리기 사람을 매듭에 놓기, 입자를 목적지로 바로 옮기기, 트랙 옮기기). 검사기만 한다
                                   // viewSet: { "화면 뷰 속성 경로": 값 } — set과 같은 값 규칙, 뷰 Property(어느 전자 모형을 그리나, 자취 체크 상자)
                                   // add가 있는 상태는 그 화면 모델의 reset()(모두 초기화가 하는 일)부터 한다: 앞 상태가 만든 것이 남지 않는다(상태끼리 독립).
                                   //   reset: true/false로 직접 정할 수 있다(add 없는 상태의 기본은 예전처럼 앞 상태에 이어서). add와 case는 함께 못 쓴다
derived: [ { export, test?, trend?: { read, scene, relation }, concept?, screen?, when? } ]   // trend.scene: 등록 id 또는 "<pool>[<목록 번호>]"(그 원소의 풀 물체 value)
           // screen: V14가 이 행을 검사할 화면(없으면 screens 첫 항목)이면서 「개념도」가 뜨는 화면(없으면 모든 화면)
           // when: { read | viewPath: 이름, equals: 값(수·글자·참거짓·null·{ x, y }) } — concept 행만. 그 값이 같은 동안만 「개념도」가 뜬다(9번). 이름은 그 행이 뜨는 모든 화면의 readPaths·viewPaths에 있어야 한다
operations: [ { op, ...매개변수 } | { op, na: "이유" } ]   // V15 표. drag·click·touch 행: set?(두 페이지에 끌기 전에 같은 모델 상태, 예 멈춤), stepMs?(움직임 사이 쉬는 시간, 기본 30) drag, tab-order, focus-highlight, home-back, screens, reset-all, pause, zoom, resize, touch, pinch, view-switch, no-cover는 꼭 있어야 한다.
            // hitbox(선택, 끌 수 있는 물체가 있으면 행이 없어도 기본값으로 돈다): { op: "hitbox", tolPx, maxShare, step, views: [ { mode, yaw?, pitch?, zoom? } ], poses: [ { name, set?, add?, call?, viewSet?, reset? } ] }
            //   poses[].add는 states의 add와 같다(reset부터): 만든 풀 물체 하나하나의 잡히는 곳(그 원소의 2D 노드)과 보이는 곳(3D 윤곽)을 잰다
            //   「고정」에서 **다른 끌 수 있는 물체의 숨은 2D 노드가 PhET 순서로 위에 있는 칸**은 이 물체에게는 덮인 칸이다(2D에서도 그 물체가 눌린다. 코일 위의 나침반)
            //   objects[].grabMargin: px(0~60) 또는 "phet-dilation" — **PhET가 일부러 그림보다 넓게 잡는** 물체(천체 BodyNode: 반지름 + 터치 넓힘)의 잡는 여유.
            //   그만큼 떨어진 잡히는 칸은 「extra」로 세지 않는다(보이는데 못 잡는 칸은 그대로 실패). "phet-dilation"은 그 노드의 자체 마우스·터치 영역이 그림 상자
            //   밖으로 나간 만큼을 잰다. V15 출력의 칸 이름에 「PhET grab margin N px」로 보인다(조용히 느슨해지지 않게). 끌 수 있는 등록 id(풀은 pool 행)의 행에 적는다
            //   "phet-dilation"은 노드의 **그리는 부분**(칠·선·그림·글자, 또는 키트가 숨겨 3D로 그리는 부분)의 상자에서 잰다(localBounds가 아님: GAO BodyNode의 투명한 글자 밑판 사각형은 상자만 넓힌다)
            //   그 여유는 **덮이기 전의 실루엣**에서 잰다(속도 고리나 글자가 몸체를 덮어도 PhET의 여유는 몸체 둘레에 있다). 여유가 없는 물체는 예전처럼 덮인 뒤의 보이는 칸으로만 판정
            //   한 칸보다 작은 물체(실척 행성)가 id 버퍼에 한 칸도 안 찍히면, 키트가 보인다고 보고하는 동안 그 기준점 칸을 보이는 칸으로 심는다(출력에 「sub-cell body: anchor cell seeded」)
            //   다른 시뮬레이션 노드의 **자체 터치 영역**이 손가락을 가져가는 칸(PointingHandNode의 +10 px)은 터치 비교에서 뺀다(coveredTouch, 2D에서도 그 노드가 받는다)
            //   보이는(불투명도 사슬이 1, 키트가 숨기지 않은) 불투명 칠의 2D 그림이 덮은 칸은 눌림을 받지 않아도(pickable:false 패널 배경) 비교에서 뺀다
            //   (보이지도 않고, 2D에서도 눌림이 그 아래로 지나간다). 글자는 칠로 세지 않고, 끌 물체 자신의 노드는 건너뛴다
            //   objects[].grabArea: { kind: "phet-bounds", node } — PhET가 **일부러 상자 전체를 잡히게 한** 자식 노드(keplers-laws CueingArrowsNode: mouseArea = localBounds.dilated( 3 ), 화살표 사이 빈틈 포함).
            //   그 노드가 (시뮬레이션 기준으로) 보이는 동안 그 상자(자체 마우스 영역의 상자, 없으면 bounds) 안에서 누르면 잡히는 칸은 보이는 칸으로 센다. 출력에 「PhET grab box <노드>: N cells seen」
            //   그 물체 **자신의 2D 노드**가 키트가 맡은 그림(키트가 숨긴 노드를 장면이 다시 보이게 한 것, 또는 kit.reveal)을 불투명도 1로 위에 그리고 그 칸을 누르면 잡히면
            //   보이는 칸으로 센다(패널 위에 PhET 게이지 그림을 그리는 under-pressure. 출력에 「own 2D art on top: N cells seen」). 물체에 등록했지만 그림이 아닌 노드(PhET 조작 부품)는 예전대로
            // no-cover(필수): { op: "no-cover", poses?: [ { name, screen?, set?, add?, call?, viewSet?, click?, reset? } ], phones?: [ 844, 740 ], landscape?: [ [ 844, 390 ], [ 740, 360 ], [ 667, 375 ], [ 568, 320 ] ], minPx?: 2, objects?: true, states?: [ "<truth states 이름>", … ] }
            //   키트 상자(토글·「고정 시점으로」·「설명」·안내 글·「개념도」)를 PhET 조작 부품·글자(조상의 clipArea 밖으로 잘린 부분은 빼고)와 수업 서랍 열기 단추에 대 본다.
            //   objects: true(또는 check-scene-ops `--objects`)면 장면이 등록한 3D 물체(kit.register·풀)와도 대 본다. 8회부터: 상자 안 물체 **면적**이 4 × 4² = 64 px² 이상이면 실패
            //   (상자 창만 1 px id 지도로 그려 세고, 상자 가장자리에 걸친 픽셀은 걸친 만큼만 센다: 상자나 물체 가장자리가 칸보다 조금 움직여도 4 px 열 하나가 통째로 넘어가지 않는다.
            //   출력의 「N cells of 4 px」은 면적 ÷ 16), 재기 전에 「돌려 보기」 카메라를 멈출 때까지 키트 프레임을 그린다(감속 중인 카메라가 실행마다 결과를 바꾸던 것).
            //   12회: 화면 `objects` 행의 `coverOk: true`(참거짓)는 그 등록 물체(풀 행이면 그 풀의 모든 인스턴스 `<pool>#<n>`)를 키트 상자가 덮어도 되는 배경으로 본다
            //   (projectile-data-lab 경기장과 앞 콘크리트 바닥·벽처럼 화면 대부분을 차지하는 물체). 그 물체와의 겹침은 세지 않고, 통과 문구에 「(may cover: screen N <id>)」로 적는다
            //   15회: 화면 `objects` 행의 `minCover: <css px²>`(0 초과 64 이하, `MIN_COVER_MAX`)는 그 등록 물체(풀 행이면 모든 인스턴스)를 상자 안 면적이 그 값
            //   이상이면 덮였다고 본다(기본 64 px²는 3~5 px 행성을 못 본다: gravity-and-orbits b01이 펼친 「개념도」 밑에 숨어도 통과). 출력 「covers 3D object "<id>"
            //   (N.N px², minCover M)」, 통과 문구 「(small objects counted: screen N <id> from M px²)」. 기본보다 느슨하게는 못 하고 `coverOk: true`와 함께 못 쓴다
            //   12회: 상자가 디스플레이 밖으로 뻗은 조작 부품(파이프가 왼쪽 밖으로 나간 수도꼭지 waterFaucetNode [-484,27,216,118]: 키보드 리스너가 노드 전체에 있음)은
            //   입력 리스너를 가진 자손(수도꼭지의 손잡이)이 있으면 그 자손들로만 잰다(파이프 위의 상자는 그림 위). 그런 자손이 없으면 디스플레이 안의 부분으로 잰다.
            //   상자가 디스플레이 안에 있는 조작 부품은 예전대로 상자 전체
            //   「설명」 단추가 보이는 압축 자리(compact)는 「설명」을 펼친 상자(안내 글·「개념도」)도 물체와 대 보고 다시 접는다(출력 「@<자세> (설명 open): caption … covers 3D object …」).
            //   10회부터 펼친 상자도 접힌 상자와 같은 검사(조작 부품·글자·수업 서랍 단추, 폰 크기에서는 디스플레이 안·내비게이션 막대 밖)를 `--objects` 없이도 받는다.
            //   펼쳐서 새로 생긴 줄만 「(설명 open)」으로 적는다(토글 자신의 줄은 되풀이하지 않음)
            //   15회: 펼친 「설명」 상자(안내 글·「개념도」, 넘기는 쪽 포함)가 덮는 **3D 물체**(등록 물체·풀 인스턴스, uiOverObjects 줄)는 실패가 아니라 보고서 `notes`다
            //   (학생이 눌러 펼치고 눌러 접는 상자: coulombs-law 화면 1 740/667/568은 8줄 표시를 놓을 물체 없는 칸이 없다). 통과 문구에 「N cover note(s) of the opened 「설명」 block」.
            //   펼친 상자의 키트 배치(uiExtrasFit)와 PhET 조작 부품·글자·수업 서랍 단추(uiCovers)는 그대로 실패, 접힌 상자는 물체까지 모두 그대로 실패다
            //   흐린(투명) 3D 물체를 덮음 검사에 넣으려면 장면이 그 메시(또는 조상)에 `userData.solidPick = true`를 단다(4회부터: id 지도와 「돌려 보기」 누름이 단단한 물체로 봄)
            //   토글(.seg) 자신도 내비게이션 막대와 대 본다(10회): 막대 위에 있으면서 막대로 0.5 px 넘게 내려온 토글은 「seg [..] dips N px into the navigation bar」로 실패.
            //   토글 아랫변이 막대 가운데를 넘으면 일부러 막대 위에 놓은 자리(collision-lab, projectile-motion, bsshs-laser)로 보고 세지 않는다(막대의 단추·글자는 조작 부품·글자 검사가 잰다)
            //   check-scene-ops `--screen <n>`(10회): 모든 화면을 도는 조작(no-cover, hitbox, reset-all, pause, zoom, resize)을 그 장면 화면 하나에서만 돌리고, 다른 화면에 묶인 행(`screen`)은 건너뛴다.
            //   장면 고칠 때 시간을 줄이는 용도이지 검증 실행이 아니다. 보고서에 `screen`, no-cover 결과에 잰 화면 목록 `screens`
            //   키트의 토글·「고정 시점으로」·안내 글·「개념도」 상자 하나하나가 **시뮬레이션의 조작 부품(보이고 눌리는, 입력 리스너가 있는 노드, 디스플레이의 25% 미만)이나 보이는 글자**와
            //   minPx 이상 겹치면 실패. 1280×800과 390×844·390×740(11회부터 375×667도: `PORTRAIT_PHONES`. 행의 `phones`가 있으면 그 높이의 390 폭만), 9회부터 **옆으로 눕힌 폰** 844×390·740×360(11회부터 667×375·568×320도: 키트의 `isLandscapePhone`이 이미 눕힌 폰으로 보는 크기. QA 15회가 energy-forms-and-changes·molecules-and-light에서 그 크기에서만 가린 것을 찾음)(폰 페이지 하나(터치, DPR 3)를 크기만 바꿈. 넓은 자리가 쓰이고
            //   디스플레이가 낮으며 수업 서랍 단추가 오른쪽 가운데에 있다. `landscape`가 그 목록을 바꾸고, check-scene-ops `--phones portrait|landscape`는 한쪽만 돈다),
            //   「고정」·「돌려 보기」, 처음 상태와 poses 하나하나(같은 페이지에 차례로 쌓임,
            //   reset: true면 처음부터. click은 그 화면의 truth 노드 가운데를 누름: 「추가 데이터」 체크 상자). 키트가 숨긴 노드와 그 아래, 불투명도 0, 키트가 숨긴 노드를 품은
            //   리스너 노드(끌 수 있는 장면 물체와 그 글자)는 빼고 잰다. 출력: 「screen 0 orbit 390x844 @start: caption [..] covers PhET control "…" [..]」
            //   11회 넓은 화면: 1280×800 다음에 1024×768·1366×768·1280×720·1440×900(`WIDE_SIZES`)과, 수업 서랍이 있는 페이지(시험 범위 id)는 서랍을 연 1280×800(「1280x800+drawer」: 시뮬레이션 디스플레이가 줄어듦)도
            //   같은 검사(디스플레이 안·내비게이션 막대 밖 포함)를 한다. check-scene-ops `--wide 1280`이면 예전처럼 1280×800만(장면 고칠 때 시간 줄이기). no-cover 결과에 잰 넓은 크기 `wide`
            //   크기 순서 검사(11회): 처음 상태에서 크기들을 거꾸로 다시 돌며 키트 상자가 처음과 같은 자리(1 px 안, `ORDER_TOL_PX`)에 오는지 본다. 다르면
            //   「the kit's boxes depend on the size visited before (after A vs after B)」로 실패(앞 크기에 따라 결과가 달라지면 그 크기의 줄을 믿을 수 없다). 결과의 통과 문구에 「N order re-checks」
            //   11회: 키트가 숨긴 노드를 품은 리스너 노드라도 디스플레이 위에 놓인 부분이 디스플레이의 25%(`COVER_MAX_CONTROL_SHARE`)보다 크면 장면 물체가 아니라 배경 층(놀이 영역 끌기)으로 보고
            //   그 안으로 내려가 잰다(조작 부품으로 세지는 않음). 예전에는 거기서 멈춰 molecules-and-light의 조작 부품·글자를 하나도 재지 않았다(거짓 통과).
            //   부모가 둘인 노드(버튼과 숨은 목록에 같이 든 콤보 상자 항목, masses-and-springs 「지구」)는 걸어 내려온 경로의 자리로 잰다(globalBounds는 첫 부모 쪽 자리)
            //   states(11회): truth `states`의 이름 목록. 처음 상태와 poses 다음에 그 화면에 해당하는 상태(`screen`이 있으면 그 화면만)를 적은 순서대로 같은 페이지에서
            //   V13과 같은 방법으로 걸고(applyState: add나 reset: true면 화면 리셋부터, add·call·set·viewSet·click, 수업 서랍 `case`) 모든 크기·보기에서 다시 잰다.
            //   상태에서만 나오는 PhET 내용(「에너지 기호」의 에너지 범례, 축전기를 켜면 한 줄 늘어나는 출력 표, 궤도를 도는 행성)을 위한 것. 출력 「@state <이름>: …」.
            //   이름이 truth `states`에 없거나 겹치거나 빈 목록이면 truth 검사가 거절한다. 없으면 예전 그대로
            // view-switch·pinch·no-cover·hitbox의 보기 목록은 화면의 orbit 값을 따른다(pinch는 돌려 보기를 허용하는 첫 화면에서, 허용하는 화면이 없으면 na)
```

`objects`의 `prop`은 `position`(기본, 장면 물체 기준점의 화면 좌표와 2D 노드 `ref`점(`center` 등)의 거리가 `tol` 픽셀 이내), `opacity`/`width`/`height`/`visible`(장면이 `kit.register`의 `value`로 알리는 값과 2D 노드의 그 값)이다. `relation`은 `equal`(기본), `monotone`(순위 상관 0.95 이상), `proportional`(원점을 지나는 직선, 잔차 `tol` 이내)이고 뒤의 둘은 상태가 세 개 이상이어야 한다. 예: 전구 밝기(장면 값)와 2D 전구 투명도(노드 값)는 `monotone`.

### 풀 예: charges-and-fields(전하·센서를 바구니에서 끌어냄)

화면을 열 때 전하도 센서도 없다(모든 장의 값이 0). 실제 동작하는 모양은 `tests/kit3d/fixtures/scenes/charges-and-fields/`(V13·V14·V15 눌림 상자 통과)이고, 그중 풀에 필요한 부분만 옮긴다.

```json
{
  "screens": [ {
    "index": 0,
    "readPaths": { "charges": "chargedParticles._array", "sensorField": "electricFieldSensors._array[0].electricFieldProperty.value" },
    "nodes": { "dragLayer": { "path": [ 8 ], "sig": { "kind": "node" } }, "toolbox": { "path": [ 4 ] }, "bin": { "path": [ 7 ] }, "resetAll": { "path": [ 6 ] } },
    "hide": [ { "node": "dragLayer", "mode": "art" } ],
    "pickYield": [ { "node": "dragLayer", "perChild": true, "yieldTo": [ "toolbox", "bin", "resetAll" ] } ],
    "pools": [
      { "id": "charges", "list": "chargedParticles._array", "parent": "dragLayer", "match": "modelElement" },
      { "id": "sensors", "list": "electricFieldSensors._array", "parent": "dragLayer", "match": "modelElement" }
    ],
    "objects": [
      { "id": "charges", "pool": "charges", "ref": "origin", "tol": 2 },
      { "id": "charge-set", "pool": "charges", "prop": "points", "tol": 2 },
      { "id": "sensors", "pool": "sensors", "ref": "origin", "tol": 2 }
    ],
    "controls": { "resetAll": "resetAll" }
  } ],
  "states": [
    { "name": "pair", "add": [
      { "factory": "addPositiveCharge", "tandem": "chargedParticleGroupTandem", "set": { "positionProperty": { "x": -1, "y": 0.5 }, "isActiveProperty": true } },
      { "factory": "addElectricFieldSensor", "tandem": "electricFieldSensorGroupTandem", "set": { "positionProperty": { "x": 0, "y": 1 }, "isActiveProperty": true } }
    ] }
  ],
  "derived": [ { "export": "fieldAt", "test": "tests/scenes/<id>/field.test.mjs", "trend": { "read": "sensorField", "scene": "sensors[0]", "relation": "increasing" } } ],
  "operations": [ { "op": "hitbox", "poses": [ { "name": "pair", "add": [ "…states의 pair와 같은 줄…" ] } ] } ]
}
```

```js
kit.pool( 'charges', { draggable: true, create: rec => new Mesh( sphere(), kit.materials.physics( rec.charge > 0 ? 'positive' : 'negative' ) ) } );
kit.pool( 'sensors', { draggable: true, create: () => …, value: rec => fieldAt( kit.read( 'charges' ), rec.positionProperty.x, rec.positionProperty.y ).x } );
```

- V14 `trend.scene`의 `"sensors[0]"`은 모델 목록 0번 원소의 풀 물체가 `value`로 알리는 값이다(`<pool>[<번호>]`).
- 3D 캔버스는 모든 2D 그림 **아래**에 있다. PhET는 끌기 층을 패널 위에 그리지만(ScreenView 순서) 3D 전하는 패널·도구 상자·바구니 밑으로 지나간다. 불투명한 2D 그림(전위 지도)은 3D를 덮으므로 `visible`로 숨기고 3D가 다시 그린다.

**다른 시뮬레이션에 맞출 때(같은 형식으로 되도록 만들었다. 실제 경로는 아직 재지 않았다):**

| 시뮬레이션 | `pools[].list` / `parent` / `match` | 상태의 `add` |
|---|---|---|
| circuit-construction-kit-* (부품·전선) | 부품 목록(`circuit.circuitElements`)과 꼭짓점 목록을 풀 둘로, `parent`는 부품 노드 층, `match`는 노드가 부품을 가리키는 필드(`circuitElement`) | 꼭짓점을 먼저 만들고(`as`), 부품 팩토리에 `{ "$ref": … }`로 넘긴 뒤 `into`로 회로 목록에 넣는다(PhetioGroup이면 `createNextElement`) |
| build-an-atom / build-a-nucleus (바구니의 입자) | 입자 목록, 입자 층, `match`는 입자 노드의 `particle` 필드(없으면 생략: 자기 자료 칸 아무 데나) | 바구니에서 꺼내는 함수 + `into`, 또는 원자에 더하는 함수에 `$ref` |
| collision-lab (공) | 공 목록(`balls`), 공 층, `match` 생략 가능 | 인자 없는 `addBall` 같은 팩토리 |

자식 노드가 원소를 필드로 갖지 않으면 `matchField`(같은 값)나 `matchNear`(위치), 뷰가 Map을 가지면 `matchMap`, 원소 노드가 `parent`의 손자 이하이거나 여러 층에 흩어져 있으면 `depth`와 `parent` 목록을 쓴다(15번).

## 장면 모듈

원근 카메라의 먼 평면은 디스플레이 크기와 상관없이 세계 원점에서 `BACKDROP_RADIUS`(9000 css px, `runtime/world.mjs`) 안의 모든 것에 닿는다(14회: 예전 먼 평면 12 D만으로는 높이 약 350 px 아래 디스플레이, 568×320 「고정」에서 장면의 스튜디오 하늘 구(반지름 9000, BackSide)의 뒤쪽이 잘려 구의 각진 테두리 밖으로 바탕이 보였다. gravity-force-lab-basics·gravity-force-lab·diffusion·gas-properties·gases-intro). 배경 구는 원점 둘레 반지름 9000 이하로 둔다. 직교(ortho) 카메라의 범위는 그대로다.

```js
// scenes/<id>/scene.mjs
import { Mesh, BoxGeometry, Group } from 'three';
export default {
  create( kit ) {                 // 화면마다 한 번. 던지면 그 화면은 2D로 돌아간다
    // kit.read( 이름 ), kit.node( 이름 ), kit.follow( object3D, 노드이름 ), kit.place( object3D, 노드이름, { z } )(follow와 같고 z만큼 보는 쪽으로 띄움),
    // kit.register( id, object3D, { anchor, value, draggable, node, points } )(node는 노드 이름 하나 또는 목록: 목록의 어느 노드를 눌러도 잡힌다,
    //   points: () => [ {x,y,z}… ] 물체 자기 좌표의 점 집합, V13 prop "points" 행),
    // kit.pool( id, { create( rec, info, kit ), update?( obj, rec, info, kit ), dispose?( obj, info ), draggable?, anchor?, value?( rec, info ), follow? } )
    //   (truth의 pools[id] 원소마다 물체 하나. rec는 원소의 떨어진 복사본, info { id: "<pool>#<번호>", key, index }. 15번),
    // kit.renderer, kit.scene, kit.lights.{ambient,key,fill}(읽기용 손잡이: 환경맵·조명 세기는 장면이 정하고 dispose에서 되돌린다), kit.camera(지금 쓰는 카메라, 읽기만),
    // kit.setOrbitTarget( x, y )(「돌려 보기」 도는 중심, 월드 px, orbitView.targetX/Y 대신. null이면 truth 값으로), kit.view.targetX/targetY를 직접 써도 키트가 덮어쓰지 않는다,
    // 풀 update의 info에는 node(그 원소의 2D 노드)와 order(부모 자식 목록 안의 번호, PhET 그리기 순서), opacity·visible(시뮬레이션이 정한 노드 값)도 있다,
    // kit.register·kit.pool의 pickArea: true와 kit.pickArea( 노드이름, node => Shape|다각형|{ mouse, touch } )(16번), kit.pool의 draggable은 함수( rec, info )도 된다,
    // kit.add( object3D ), kit.materials.{metal,plastic,glass,rubber,emissive,physics( 토큰이름 )}, kit.quality.{detail,shadows,pixelRatio},
    // kit.instances( geometry, material, max ), kit.setInstance( mesh, i, x, y, z, sx ), kit.lineBatch( 최대선수, 색 ),
    // kit.mode(지금 적용되는 보기 fixed|orbit|flat), kit.onMode( fn )(바뀔 때 fn( mode, previous ), 구독 해제 함수 반환), kit.requestFlat( on )(이 화면을 2D로),
    // kit.isHidden( 노드, { inherited }? )(키트가 숨긴 2D 노드인가. inherited: true면 조상이 숨겨진 자손도), kit.hiddenOpacity( 노드 )(시뮬레이션이 준 불투명도: 키트가 0으로 잡고 있는 동안 저장된 값),
    // kit.reveal( 노드, on )(장면이 그 노드와 아래를 2D 그대로 보이게: hide 행이 숨기지 않고 isHidden false, V15 눌림 상자가 보이는 칸으로 셈. orbitHide 행은 그대로. off면 다음 프레임에 다시 숨김),
    // kit.pictureColour( 노드 | 그림, { minAlpha 200, minLuma 40, whiteCut?, stat: median|mean|darkHalf, minCount, size 64 } )(PhET 그림의 색, three.js Color 또는 null),
    // kit.image( viewPaths 이름 )(뷰의 그림 자산 { image, width, height, offset })(17번),
    // kit.idRender( { step, fine, region, only, classOf } )·kit.idAt( x, y )(키트의 id 그림, 지금 카메라: afterCamera에서 부른다)(17번)
    return { update( kit ) {}, afterCamera( kit, dt ) {}, dispose() {}, deactivate( kit ) {} };   // update는 프레임마다(카메라 놓기 전), afterCamera(선택)는 그 프레임의 카메라를 놓은 뒤·그리기 전(dt 초), deactivate(선택)는 「고정」을 떠날 때와 「돌려 보기」에서 2D로 갈 때(17번)
  }
};
```

`kit.quality.detail`(0~1)은 느릴 때 자동으로 내려간다(V16은 시작 수준으로 되돌린 뒤 일부러 느리게 해서 본다: `__bsshsKit.resetQuality()`). 내려간 단계는 **다음 프레임을 그리기 직전**에 렌더러에 적용된다(픽셀 비율을 바꾸면 그리기 버퍼가 비워지므로, 그린 뒤에 바꾸면 검은 프레임이 한 번 보인다). 장면을 만든 직후 키트가 셰이더를 미리 컴파일한다(`world.precompile`, 첫 화면 끊김을 줄인다). 입자 수 같은 것은 이 값에 맞춘다. 인스턴스 메시와 선 묶음은 `frustumCulled = false`로 만들어진다.

## 작업 방식

- 런타임을 고치면 `tests/kit3d/`를 먼저 돌린다. 색·치수 값은 토큰에 두고 `ui.mjs`의 CSS도 토큰 값으로 채운다.
- 키트 API(`kit.*`, `window.__bsshsKit`)는 장면과 검사 도구가 쓰는 약속이다. 멤버를 지우거나 뜻을 바꾸지 않는다.
- 해시: `scenes/<id>/derive.mjs`와 `truth.json`은 물리 내용 해시에 들어가고(`drawer/hash.mjs`, 범위 버전 3) `scene.mjs`는 들어가지 않는다.
