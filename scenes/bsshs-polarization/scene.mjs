// bsshs-polarization in real-time 3D: the 「편광판」 screen as an optical bench (bench.mjs) and the 「반사와 브루스터각」 screen as a
// D-block of glass with a lamp on a goniometer arm (reflection.mjs). Read-only: the scenes read the model (kit.read) and follow
// the 2D nodes (kit.follow); they never write the model. Physics: derive.mjs.
import { createBench } from './bench.mjs';
import { createReflection } from './reflection.mjs';

export default {
  create( kit ) {
    if ( kit.screenIndex === 0 ) { return createBench( kit ); }
    if ( kit.screenIndex === 1 ) { return createReflection( kit ); }
    throw new Error( `no scene for screen ${kit.screenIndex}` );
  }
};
