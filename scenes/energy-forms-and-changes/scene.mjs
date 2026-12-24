// energy-forms-and-changes as a real-time 3D lab (both screens). World units are layout px of the PhET screen. Screen 0
// (소개): bench, heater-coolers in wire stands, iron and brick blocks, beakers of water and olive oil (intro.mjs). Screen 1
// (시스템): the energy sources, converters and users the carousels bring in, as solid objects that follow the carousel
// (systems.mjs). Energy chunks are the model's own list drawn as 「E」 tokens (a diagram, labelled 개념도). Read-only: the
// scene never writes the model. The selection carousels, sliders, thermometers and every PhET control stay 2D.
import { createStudio } from './studio.mjs';
import { buildIntro } from './intro.mjs';
import { buildSystems } from './systems.mjs';

export default {
  create( kit ) {
    const st = createStudio( kit );
    const sc = kit.screenIndex === 0 ? buildIntro( kit, st ) : buildSystems( kit, st );
    return {
      update( k ) { const dt = st.update( k ); sc.update( k, dt ); },
      dispose() { sc.dispose(); st.dispose(); }
    };
  }
};
