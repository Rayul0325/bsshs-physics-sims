// magnet-and-compass as a real-time 3D bench (one screen, 막대자석). World units are layout px (y up); every moving thing is placed
// from a model value (kit.read) or from the data PhET's own view nodes already hold (the needle grid). The scene never writes the model.
// Depth lanes (env.mjs Z): magnet |z| <= 25, compass at -50 (half depth 8), needle sheet -105, wall -122. The camera is orthographic,
// so depth does not move anything in the 「고정」 picture and every silhouette lies on its 2D node.
// Kept as PhET 2D on purpose: the field meter (a measuring tool, hidden in 「돌려 보기」), the Earth picture (a translucent drawing over
// the magnet, hidden in 「돌려 보기」), the panels and the reset button.
import { createEnv, Z } from './env.mjs';
import { createNeedleField, createCompass, createBarMagnet } from './field.mjs';
import { insideNeedleShare } from './derive.mjs';

export default {
  create( kit ) {
    const env = createEnv( kit );
    const needles = createNeedleField( env, 'field' );
    kit.register( 'needleField', needles.group, { anchor: [ 0, 0, 0 ], value: () => needles.count } );

    const compass = createCompass( env );
    env.flat.add( compass.group );
    // registered twice (position row and visibility row); the draggable registration owns the meshes for picking.
    // The anchor is the compass centre on the plane z = 0 (the compass itself sits in its lane behind it).
    const compassAnchor = [ 0, 0, -Z.compass ];
    kit.register( 'compass', compass.group, { anchor: compassAnchor, draggable: true, node: 'compassNode' } );
    kit.register( 'compassVisible', compass.group, { anchor: compassAnchor } );

    const insideNode = kit.node( 'insideField' );
    const mag = createBarMagnet( env, insideNode );
    env.flat.add( mag.group );
    let share = 0;
    kit.register( 'magnet', mag.group, { anchor: [ 0, 0, 0 ], draggable: true, node: 'magnetNode', value: () => kit.read( 'magnetStrength' ) } );
    kit.register( 'insideNeedles', mag.inside, { anchor: [ 0, 0, 0 ], value: () => share } );

    return {
      update( k ) {
        env.update( k );
        needles.update( !!k.read( 'fieldOn' ) );
        share = insideNeedleShare( k.read( 'magnetStrength' ) );
        mag.update( k.read( 'magnetPos' ), k.read( 'magnetRot' ), share, insideNode.visible );
        compass.update( k.read( 'compassPos' ), k.read( 'compassAngle' ), !!k.read( 'compassVisible' ) );
      },
      dispose() { env.dispose(); }
    };
  }
};
