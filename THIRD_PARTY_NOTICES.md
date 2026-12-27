# 외부 부품과 라이선스 (Third-party notices)

이 저장소 전체는 GPL-3.0입니다(`LICENSE`). 아래는 함께 쓰는 다른 사람의 작품입니다.

## 1. PhET

- Adapted from PhET Interactive Simulations. Simulation by PhET Interactive Simulations, University of Colorado Boulder (https://phet.colorado.edu)
- 시뮬레이션 63개의 소스는 `https://github.com/phetsims`의 저장소 95개에서 받습니다. 67개는 GPL-3.0, 28개는 MIT(© University of Colorado Boulder)입니다. 외부 라이브러리를 모은 `sherpa`는 파일마다 라이선스가 다릅니다(아래 5). 쓴 커밋은 `data/build-matrix.bsshs-theme.json`에 시뮬레이션마다 적혀 있고 `npm run fetch-sources`가 그 커밋을 그대로 받습니다.
- 그림·소리의 출처는 각 PhET 저장소의 `license.json`에 있고, 빌드한 HTML 안에도 들어 있습니다(`phet.chipper.thirdPartyLicenseEntries`). PhET이 만든 그림·소리에는 「contact phethelp@colorado.edu」라고 적혀 있습니다.
- `brand/bsshs`는 PhET `adapted-from-phet` 브랜드(MIT)에서 나왔습니다(`brand/bsshs/LICENSE`).
- PhET 이름과 로고는 University of Colorado의 등록 상표입니다. 이 저장소는 출처를 밝힐 때만 이름을 쓰고 로고는 쓰지 않습니다.

## 2. three.js (3D 장면이 있는 61개)

three 0.187.0과 그 안의 `RoomEnvironment`, `RoundedBoxGeometry`, `BufferGeometryUtils`. https://github.com/mrdoob/three.js

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

3D 장면(`scenes/`, `kit3d/`)의 모양·재질·조명은 모두 이 저장소의 코드로 그립니다. 내려받은 3D 모델, 사진 무늬, 배경 사진, 소리는 쓰지 않습니다.

## 3. 글꼴

| 글꼴 | 라이선스 | 전문 |
|---|---|---|
| Geist, Geist Mono 1.9.0 | SIL OFL 1.1 | `theme/fonts/OFL-Geist.txt` |
| Instrument Serif 5.3.0 | SIL OFL 1.1 | `theme/fonts/OFL-InstrumentSerif.txt` |

한글은 보는 기기의 글꼴로 그립니다.

## 4. 새로 그린 그림과 손본 그림 (`theme/art/`)

- SVG 35개는 이 프로젝트가 새로 그렸습니다(GPL-3.0).
- PNG 3개(`default-image-no-name`, `sweater-no-label`, `dollar-bill-no-name`)는 PhET 그림에서 글자만 지운 것입니다. 원본의 라이선스 기록을 남기고 바꾼 점을 덧붙입니다.

## 5. 빌드한 HTML에 들어가는 라이브러리

PhET 빌드 도구가 HTML마다 넣은 기록에서 뽑았습니다. 라이선스 전문은 각 HTML 안에 있습니다.

| 이름 | 라이선스 | 저작권 | 주소 |
|---|---|---|---|
| almond-0.2.9.js | The MIT License | Copyright (c) 2011-2014, The Dojo Foundation | https://github.com/jrburke/almond |
| base64-js-1.2.0.js | The MIT License | Copyright (c) 2014 | https://github.com/beatgammit/base64-js |
| big-6.2.1.mjs | MIT | Copyright © <2022> Michael Mclaughlin | https://github.com/MikeMcl/big.js |
| easing-equations-r12 | Revised BSD License | Copyright (c) 2001 Robert Penner | http://robertpenner.com/easing/ |
| es6-promise-1e68dc.auto.min.js | The MIT License | Copyright (c) 2014 Yehuda Katz, Tom Dale, Stefan Penner and contributors | https://github.com/stefanpenner/es6-promise |
| FileSaver-b8054a2.js | The MIT License | Copyright (c) 2015 Eli Grey | https://github.com/eligrey/FileSaver.js |
| flatqueue-1.2.1.js | ISC License | Copyright (c) 2018, Vladimir Agafonkin | https://github.com/mourner/flatqueue |
| fluent-bundle-0.18.0 | Apache 2.0 | Copyright 2013 Mozilla Foundation and others | https://projectfluent.org/ |
| font-awesome-4.5.0 | Font Awesome licensed under SIL OFL 1.1 · Code licensed under MIT License · Documentation licensed under CC BY 3.0 | Created by Dave Gandy | http://fontawesome.io/ |
| fontawesome-free-5.15.2-desktop | CC BY 4.0 License (https://creativecommons.org/licenses/by/4.0/) | Font Awesome Free is free, open source, and GPL friendly. You can use it for commercial projects, open source projects, or really almost whatever you  | https://fontawesome.com/ |
| fontawesome-webfont-3.0.2.svg | SIL Open Font License, Version 1.1 | by Dave Gandy | https://github.com/FortAwesome/Font-Awesome/tree/v3.0.2 |
| game-up-camera-1.0.0.js | MIT | Copyright (c) BrainPOP | https://github.com/phetsims/sherpa/blob/master/lib/game-up-camera-1.0.0.js |
| he-1.1.1.js | MIT | Copyright Mathias Bynens <https://mathiasbynens.be/> | https://github.com/mathiasbynens/he |
| himalaya-0.2.7.js | ISC License | Copyright (c) 2015, Chris Andrejewski | https://github.com/andrejewski/himalaya |
| himalaya-1.1.0.js | ISC License | Copyright (c) 2017, Chris Andrejewski | https://github.com/andrejewski/himalaya |
| imageprocessing-labs-fft-1.0.0.js | The MIT License | Copyright (c) 2017 wellflat | https://github.com/wellflat/imageprocessing-labs |
| jama-1.0.2 | Public Domain | a basic linear algebra package for Java. | http://math.nist.gov/javanumerics/jama/ |
| jquery-2.1.0.js | The MIT License | Copyright (c) 2005, 2014 jQuery Foundation, Inc | http://jquery.com |
| katex-0.11.0-css-all.js | SIL Open Font License, Version 1.1 | Copyright (c) 2009-2010, Design Science, Inc | https://github.com/KaTeX/KaTeX |
| katex-0.11.0.min.js | The MIT License | Copyright (c) 2013-2018 Khan Academy | https://github.com/KaTeX/KaTeX |
| linebreak-1.1.0.js | The MIT License | Copyright (c) 2015-present Devon Govett unicode-trie 2.0.0 (https://github.com/foliojs/unicode-trie) Copyright 2018 linebreak 1.1.0 (https://github.co | https://github.com/foliojs/linebreak |
| lit-core-3.3.1 | BSD-3-Clause | Copyright 2017 Google LLC Copyright 2019 Google LLC Copyright 2022 Google LLC | https://lit.dev/ |
| lodash-2.4.1.js | The MIT License | Copyright (c) 2012-2013 The Dojo Foundation, http://dojofoundation.org> Based on Underscore.js 1.5.2, http://underscorejs.org/LICENSE Copyright (c) 20 | http://lodash.com |
| lodash-4.17.4.js | The MIT License | Copyright JS Foundation and other contributors <https://js.foundation/> Released under MIT license <https://lodash.com/license> Based on Underscore.js | http://lodash.com |
| mdn-array-from-polyfill.js | CC0 1.0 Universal (CC0 1.0) | Any copyright is dedicated to the Public Domain. http://creativecommons.org/publicdomain/zero/1.0/ | https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/from |
| ngspice-emscripten-glue-2025.js | The MIT License | Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file. | https://emscripten.org/ |
| ngspice-wasm-2025.js | BSD | Copyright 1985 - 2018, Regents of the University of California and others | https://ngspice.sourceforge.io/ |
| numeric-1.2.6.js | The MIT License | Copyright (c) 2011 by Sébastien Loisel | http://www.numericjs.com |
| numeric-quadratic-programming-1.2.6 | The MIT License | Copyright (c) 2011 Alberto Santini | http://www.numericjs.com |
| p2-0.7.1.js | The MIT License | Copyright (c) 2016 p2.js authors | https://github.com/schteppe/p2.js |
| paper-js-0.12.17.js | The MIT License | Copyright (c) 2011 - 2020, Jürg Lehni & Jonathan Puckey, http://juerglehni.com/ & https://puckey.studio/ | https://github.com/paperjs/paper.js |
| peggy-3.0.2.js | The MIT License | Copyright (c) 2010-2022 The Peggy AUTHORS | https://peggyjs.org/ |
| pegjs-0.7.0.js | The MIT License | Copyright (c) 2010-2012 David Majda | http://pegjs.majda.cz |
| seedrandom-2.4.2.js | MIT | Copyright 2015 David Bau. | https://github.com/davidbau/seedrandom |
| text-2.0.12.js | The MIT License | Copyright (c) 2010-2014, The Dojo Foundation | http://github.com/requirejs/text |
| TextEncoderLite-3c9f6f0.js | Apache 2.0 | AJ ONeal | https://github.com/coolaj86/TextEncoderLite |
| three-r104.js | The MIT License | Copyright © 2010-2019 three.js authors | http://threejs.org |
| Tween-r12.js | The MIT License | Copyright (c) 2010-2012 Tween.js authors. | https://github.com/tweenjs/tween.js/ |
