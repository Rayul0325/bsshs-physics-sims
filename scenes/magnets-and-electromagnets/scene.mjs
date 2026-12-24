// magnets-and-electromagnets as a real-time 3D lab bench, one scene per screen (kit.screenIndex): 0 bar magnet, 1 electromagnet.
// The sim is built from the faradays-electromagnetic-lab code base (same model and view classes), so the parts are copies of that
// scene's modules (env, field, coil, lanes, devices, derive), kept in this folder. World units are layout px (y up); every moving thing
// is placed from a model value (kit.read) or from the data PhET's own view nodes already hold (the needle grid, the charges on the
// wire). The scene never writes the model.
import { createEnv } from './env.mjs';
import { createNeedleField, createCompass, createBarMagnet } from './field.mjs';
import { createCoil } from './coil.mjs';
import { discFootprint, rectFootprint, slabDepth, placeCoil, partBoxes, moveBoxes } from './lanes.mjs';
import { createBattery, createAcBox } from './devices.mjs';

const MAX_STRENGTH = 300; // FELConstants.MAGNET_STRENGTH_RANGE.max (G)
/** Half depths of the movable solids (magnet 250 x 50 x 50; compass ring 5 px tube + needle) and the copper wire radius. */
const MAGNET_HD = 25, COMPASS_HD = 8, COMPASS_RAD = 40, WIRE_R = 7.6;

/** Centre of the union of two scenery Bounds2 written into `out` as a y-up anchor (both bounds in the coil's own frame). */
function unionCentre( out, a, b ) {
  out[ 0 ] = ( Math.min( a.minX, b.minX ) + Math.max( a.maxX, b.maxX ) ) / 2; out[ 1 ] = -( Math.min( a.minY, b.minY ) + Math.max( a.maxY, b.maxY ) ) / 2;
}

/** Bar magnet in the lane z = 0 (screen 0 has nothing else it could cut but the compass, which lies in its own lane behind it). */
function magnetPart( env, kit ) {
  const mag = createBarMagnet( env );
  const insideNode = kit.node( 'insideField' );
  const anchor = [ 0, 0, 0 ];
  kit.register( 'magnet', mag.group, { anchor, draggable: true, node: 'magnetNode', value: () => kit.read( 'magnetStrength' ) } );
  env.flat.add( mag.group );
  return {
    update( k, ctx ) {
      const pos = k.read( 'magnetPos' ), rot = k.read( 'magnetRot' );
      mag.update( pos, rot, k.read( 'magnetStrength' ) / MAX_STRENGTH, !!insideNode.visible );
      const fp = rectFootprint( pos.x, -pos.y, 125, 25, -rot );
      ctx.solids.push( { ...fp.rect, z1: -MAGNET_HD, z2: MAGNET_HD } );
    }
  };
}

/**
 * Electromagnet: coil + DC battery (or AC box) on top, one draggable object. PhET draws the coil as two nodes (back strokes under the
 * needle grid and compass, front strokes with the supplies above them); both are ONE registered object (`node: [ bg, fg ]`).
 * The charges on the wire are PhET's CurrentNode sprites (moved by the model's coil current), lifted onto the 3D wire.
 */
function electromagnet( env, kit ) {
  const coil = createCoil( env, { name: 'electromagnet' } );
  const h = env.counterStage( coil.frontGroup, { x: -0.25, y: 0 } ); // supplies are flat in the 2D art: same picture in 「고정」, true depth when turned
  const bat = createBattery( env ), ac = createAcBox( env );
  h.add( bat.group, ac.group );
  const batBoxes = partBoxes( bat.group ), acBoxes = partBoxes( ac.group );
  const fg = kit.node( 'emFg' ), bg = kit.node( 'emBg' ), dcNode = kit.node( 'dcNode' ), acNode = kit.node( 'acNode' ), charges = kit.node( 'emCharges' );
  const anchor = [ 0, 0, 0 ];
  kit.register( 'eCoil', coil.group, { anchor, draggable: true, node: [ 'emBg', 'emFg' ], value: () => coil.turns } );
  kit.register( 'eDc', bat.group, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'eAc', ac.group, { anchor: [ 0, 0, 0 ] } );
  return {
    update( k, ctx ) {
      const pos = k.read( 'ePos' );
      coil.update( { N: k.read( 'eLoops' ), R: k.read( 'eRadius' ), sp: k.read( 'eWire' ) + k.read( 'eSpacing' ), pos,
        charges: k.read( 'eCharges' ) ? charges : null, flow: k.read( 'eFlow' ), tailZ: 0, shear: ctx.sh, lift: 0 } );
      unionCentre( anchor, fg.localBounds, bg.localBounds );
      // the supplies sit on the coil: their picture positions are PhET's own node placements (parent = the coil's frame)
      const dc = dcNode.translation, a = acNode.bounds;
      bat.group.position.set( dc.x, -dc.y, 0 ); bat.group.visible = dcNode.visible;
      ac.group.position.set( a.centerX, -a.centerY, 0 ); ac.group.visible = acNode.visible;
      bat.update( k.read( 'eVoltage' ), k.read( 'eCurrent' ) );
      ctx.emWire = placeCoil( coil.points, pos, 0, ctx.sh );
      const supply = bat.group.visible ? [ batBoxes, bat.group.position ] : ac.group.visible ? [ acBoxes, ac.group.position ] : null;
      if ( supply ) { ctx.solids.push( ...moveBoxes( supply[ 0 ], pos.x + supply[ 1 ].x, -pos.y + supply[ 1 ].y, supply[ 1 ].z ) ); }
    }
  };
}

export default {
  create( kit ) {
    const env = createEnv( kit );
    const idx = kit.screenIndex;
    const needles = createNeedleField( env, 'field' );
    kit.register( 'needleField', needles.group, { anchor: [ 0, 0, 0 ], value: () => needles.count } );
    const compass = createCompass( env );
    env.flat.add( compass.group );
    // registered twice (position row and visibility row); the draggable registration keeps owning the meshes for picking
    const compassAnchor = [ 0, 0, -env.Z.compass ]; // on the plane z = 0 (the compass itself sits in a lane behind it)
    kit.register( 'compass', compass.group, { anchor: compassAnchor, draggable: true, node: 'compassNode' } );
    kit.register( 'compassVisible', compass.group, { anchor: compassAnchor } );
    const mag = idx === 0 ? magnetPart( env, kit ) : null;
    const em = idx === 1 ? electromagnet( env, kit ) : null;
    // the compass lies in its lane behind the magnet; where a wire or a solid part is in the way it takes the nearest clear depth,
    // but never behind the needle sheet
    const compassFloor = env.Z.needles + 4 + COMPASS_HD;
    return {
      update( k ) {
        env.update( k );
        const ctx = { sh: env.shear, solids: [], emWire: null };
        needles.update( !!k.read( 'fieldOn' ) );
        if ( em ) { em.update( k, ctx ); }
        if ( mag ) { mag.update( k, ctx ); }
        const cp = k.read( 'compassPos' ), shown = !!k.read( 'compassVisible' ) && k.mode !== 'flat'; // the compass is the object the field acts on, not a measuring tool: it stays in 돌려 보기
        let cz = env.Z.compass;
        if ( shown ) { cz = slabDepth( discFootprint( cp.x, -cp.y, COMPASS_RAD ), COMPASS_HD, [ ctx.emWire ], WIRE_R, ctx.solids, env.Z.compass, compassFloor ); }
        compass.update( cp, k.read( 'compassAngle' ), shown, cz );
        compassAnchor[ 2 ] = -cz;
      },
      dispose() { env.dispose(); }
    };
  }
};
