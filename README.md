# 부산과학고 물리 시뮬레이션 (학생 제작판)

부산과학고 「전자기와 양자」 수업에서 쓰려고 만든 물리 시뮬레이션 모음입니다.

> **부산과학고 학생 제작 · 학교 공식 자료 아님**

> **베타입니다.** 열어서 써 볼 수 있지만 검사가 다 끝나지 않았습니다. 아래 「되는 것 / 안 되는 것」을 먼저 봐 주세요.
>
> *Beta. Korean-language physics simulations for a high-school class: PhET simulations rebuilt from source and modified, plus five new ones. Unofficial student work, not endorsed by PhET or the school.*

## 바로 써 보기

설치 없이 보기: <https://bsshs-physics-sims.pages.dev> (평면판 67개. 3D판은 아직 사이트에 올리지 않았습니다)

3D 장면이 있는 시뮬레이션 하나를 직접 만들어 보기(콤프턴 산란):

```sh
git clone https://github.com/Rayul0325/bsshs-physics-sims.git
cd bsshs-physics-sims
npm install
node tools/build-new-sim.mjs bsshs-compton                    # 평면(2D) 화면을 만듭니다
node tools/inject-scene.mjs build/bsshs-theme/bsshs-compton/bsshs-compton_ko.html bsshs-compton --out build/compton-3d.html   # 3D 장면을 넣습니다
open build/compton-3d.html                                    # 파일 하나라서 인터넷 없이도 열립니다
```

이렇게 만든 파일에는 「수업 서랍」(측정 기록)이 들어 있지 않습니다. 서랍은 전체를 만들 때 붙습니다. 이 명령은 macOS에서 확인했습니다. Node 24 이상과 git이 있어야 합니다. 처음에는 PhET 공통 부품을 GitHub에서 받습니다. 전체를 만드는 방법은 `docs/operations.md`에 있습니다.

## 되는 것 / 안 되는 것 (2026-12-28)

**되는 것**

- 시뮬레이션 68개가 모두 빌드됩니다(2026-12-25 전체 빌드). 그 가운데 61개에 3D 장면이 있고, 「2D」 단추로 원래 그림을 볼 수 있습니다.
- 시험 범위 14개에서 측정값을 기록하고, 그래프로 보고, CSV와 PNG로 내려받습니다. 기록은 자기 브라우저에만 남습니다.

**안 되는 것, 아직 모르는 것**

- 3D판의 마지막 전체 검사는 끝나지 않았습니다. 672개 가운데 460개를 했고 32개가 실패했습니다. 실패한 것은 다시 확인하지 못했습니다. 단위 시험 전체도 끝까지 돌리지 못했습니다.
- 실패한 것 가운데 3개는 3D 그림을 이론 식과 비교하는 검사입니다(줄 위의 파동, 교류 회로 실험실, 광전효과). 광전효과는 시간 초과였고, 나머지는 원인을 아직 모릅니다.
- 윈도우에서 몇몇 3D 화면의 안내 상자나 단추가 다른 글자와 겹칠 수 있습니다.
- 그래픽 카드가 약하면 3D가 끊깁니다. 실제 태블릿에서는 재지 않았습니다.
- 윈도우에서는 도구를 따로 맞춰서 한 번 전체를 빌드했습니다. 위 명령 그대로는 확인하지 않았습니다. 리눅스는 해 보지 않았습니다.
- 물리 내용은 아직 선생님의 확인을 받지 않았습니다.
- 「존 트라볼티지」는 원본 그림 3장이 사용 허락을 받지 않은 것이라 사이트에서 뺐습니다. 소스에서는 새로 그린 그림으로 바꿨습니다.
- 지금 사이트에 있는 평면판 파일의 머리말에는 PhET 원본의 라이선스 문구가 남아 있고 「Adapted from PhET」 표시가 없습니다. 이 저장소의 소스에서는 고쳤고, 다음 배포에 들어갑니다.

## 구성

- PhET 물리 시뮬레이션 63개를 공개 소스로 다시 빌드하고 학교 디자인을 입힌 수정본
- 직접 설계한 시뮬레이션 5개: 광전효과, 콤프턴 산란, 레이저, 반도체·다이오드, 편광·브루스터각
- 기말 시험 범위 14개에 붙인 「수업 서랍」: 측정 기록, 그래프, 수업 공식·용어
- 3D 장면을 붙인 시뮬레이션(`scenes/`, 공통 부품 `kit3d/`): 화면은 PhET 원본 위에 투명하게 겹치고 계산은 원본 모델을 읽기만 합니다(만드는 순서는 `kit3d/README.md`)

## 출처와 라이선스

- Simulation by PhET Interactive Simulations, University of Colorado Boulder (https://phet.colorado.edu)
- 원작: PhET Interactive Simulations, University of Colorado Boulder. 이 저장소의 시뮬레이션은 부산과학고 학생이 수정했습니다.
- PhET 원본 배포본은 CC BY-NC 4.0(2026-03-29 전에 나온 판은 CC BY 4.0), PhET 소스는 GPL-3.0(공통 부품 일부는 MIT)입니다. 이 저장소 전체는 GPL-3.0으로 공개합니다(`LICENSE`).
- 3D 장면이 있는 시뮬레이션 파일에는 three.js(MIT, © 2010-2026 three.js authors)가 묶여 들어갑니다. 라이선스 전문과 다른 외부 부품은 `THIRD_PARTY_NOTICES.md`에 있습니다.
- 무엇을 언제 고쳤는지는 `MODIFICATIONS.md`에 있습니다.
- PhET 이름과 로고는 University of Colorado의 상표입니다. 이 저장소는 출처 표기 외에는 PhET 이름과 로고를 쓰지 않습니다.
- 이 사이트는 광고나 판매 없이 비상업으로 운영합니다. 운영 방침이며, GPL-3.0이 주는 권리를 줄이지 않습니다.
