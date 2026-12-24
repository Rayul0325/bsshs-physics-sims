// bsshs-semiconductor in real-time 3D, both screens:
//   0 「PN 접합」 junction.mjs: glassy crystal block with carriers and ions, contacts, resistor, cell, wire electrons; band diagram slabs;
//   1 「정류 회로」 rectifier.mjs: the rectifier on a circuit board, and a bench oscilloscope around the sim's scope screen.
// Read-only: the scene never writes the model. Shared light rig, materials and stage frames: common.mjs. Physics: derive.mjs.
import { createLook } from './common.mjs';
import { createJunction } from './junction.mjs';
import { createRectifier } from './rectifier.mjs';

export default {
  create( kit ) {
    const look = createLook( kit );
    let screen;
    try { screen = kit.screenIndex === 1 ? createRectifier( kit, look ) : createJunction( kit, look ); }
    catch ( e ) { look.dispose(); throw e; }
    look.applyShear( 1 );
    return {
      update( k ) {
        const dt = look.tick( k );
        screen.update( k, dt );
      },
      dispose() { screen.dispose(); look.dispose(); }
    };
  }
};
