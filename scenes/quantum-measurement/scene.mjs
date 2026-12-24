// quantum-measurement as real-time 3D (screens 0 coins, 1 photons, 2 spin, 3 Bloch sphere). World units
// are layout pixels of the PhET screen (y up). Everything with a 2D counterpart follows that node (kit.follow) or is read
// from the model (kit.read); the scene never writes the model.
import { palette, setupLook, owner, materials } from './common.mjs';
import { createBlochScreen } from './bloch-screen.mjs';
import { createSpinScreen } from './spin-screen.mjs';
import { createCoinsScreen } from './coins-screen.mjs';
import { createPhotonsScreen } from './photons-screen.mjs';

export default {
  create( kit ) {
    const own = owner();
    const col = palette( kit.tokens );
    const look = setupLook( kit );
    const mats = materials( col, own.own );
    const ctx = { T: kit.tokens, col, mats, own: own.own, kit };
    let part;
    try {
      if ( kit.screenIndex === 3 ) { part = createBlochScreen( kit, ctx ); }
      else if ( kit.screenIndex === 0 ) { part = createCoinsScreen( kit, ctx ); }
      else if ( kit.screenIndex === 1 ) { part = createPhotonsScreen( kit, ctx ); }
      else if ( kit.screenIndex === 2 ) { part = createSpinScreen( kit, ctx ); }
      else { throw new Error( `no 3D scene for screen ${kit.screenIndex}` ); }
    }
    catch ( e ) { look.dispose(); own.disposeAll(); throw e; }
    return {
      update( k ) { part.update( k ); }, // the kit paints the screen colour itself (parseCssColor reads scenery Colors)
      deactivate( k ) { part.deactivate && part.deactivate( k ); },
      dispose() { part.dispose && part.dispose(); look.dispose(); own.disposeAll(); }
    };
  }
};
