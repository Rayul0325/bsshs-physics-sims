// faradays-electromagnetic-lab as a real-time 3D lab bench, one scene per screen (kit.screenIndex): 0 bar magnet, 1 pickup coil,
// 2 electromagnet, 3 transformer, 4 generator. World units are layout px (y up); every moving thing is placed from a model value (kit.read) or
// from the data PhET's own view nodes already hold (the needle grid, the charges). The scene never writes the model.
import { createEnv } from './env.mjs';
import { createNeedleField, createCompass, createBarMagnet } from './field.mjs';
import { createCoil } from './coil.mjs';
import { placeCoil, partBoxes, moveBoxes, rectFootprint, discFootprint, slabDepth, suppliedCoilLift } from './lanes.mjs';
import { createBulb, createVoltmeter, createBattery, createAcBox, createWheel, createRpmDial, coilTop } from './devices.mjs';

/** The bulb / voltmeter hang in front of the magnet's lane (PhET draws them above the magnet), the coil's wire ends lean forward to them. */
const DEVICE_Z = 50;
const MAX_STRENGTH = 300; // FELConstants.MAGNET_STRENGTH_RANGE.max (G)
/** Half depths of the movable solids (magnet 250 x 50 x 50; compass ring 5 px tube + needle) and the copper wire radius. */
const MAGNET_HD = 25, COMPASS_HD = 8, COMPASS_RAD = 40, WIRE_R = 7.6, SUPPLY_HD = 23;
/** Boxes of solid parts that lie flat on a coil (counter-sheared holder): in the world they sit at the coil's model position, unsheared. */
const onCoil = ( boxes, pos, local, lift ) => moveBoxes( boxes, pos.x + local.x, -pos.y + local.y, lift + local.z );

/** Marks every mesh below `o` as "not grabbable" (PhET's bulb and voltmeter are pickable: false, so a press there does not drag the coil). */
const noPick = o => { o.traverse( m => { m.userData.noPick = true; } ); return o; };

/** Centre of the union of two scenery Bounds2 written into `out` as a y-up anchor (both bounds in the coil's own frame). */
function unionCentre( out, a, b ) {
  out[ 0 ] = ( Math.min( a.minX, b.minX ) + Math.max( a.maxX, b.maxX ) ) / 2; out[ 1 ] = -( Math.min( a.minY, b.minY ) + Math.max( a.maxY, b.maxY ) ) / 2;
}

/** Counter-sheared holder for flat parts of a coil assembly, a child of the coil's front group. */
function holder( env, parent ) { return env.counterStage( parent, { x: -0.25, y: 0 } ); }

/**
 * Pickup coil (bulb + voltmeter on top). `p` = prefix of the readPaths names. It stays in the lane z = 0 (the other objects make room).
 * update() writes into `ctx` the wire points and the solid parts (bulb / voltmeter) in the world for the depth lanes.
 */
function pickupCoil( env, kit, p, { draggable, nodes } ) {
  const coil = createCoil( env, { name: 'pickupCoil' } );
  const h = holder( env, coil.frontGroup );
  const bulb = createBulb( env ), meter = createVoltmeter( env );
  noPick( bulb.group ); noPick( meter.group );
  h.add( bulb.group, meter.group );
  const bulbBoxes = partBoxes( bulb.group ), meterBoxes = partBoxes( meter.group );
  const segs = kit.node( nodes.segs ), bg = kit.node( nodes.bg );
  const anchor = [ 0, 0, 0 ];
  // one object for the whole coil: PhET draws it as two draggable nodes (back strokes under the magnet, front strokes over it), a press on either grabs it
  kit.register( `${p}Coil`, coil.group, { anchor, draggable, node: draggable ? [ nodes.bg, nodes.fg ] : undefined, value: () => coil.turns } );
  kit.register( `${p}Bulb`, bulb.group, { anchor: [ 0, 0, 0 ], value: () => bulb.glow } );
  kit.register( `${p}Meter`, meter.group, { anchor: [ 0, 0, 0 ] } );
  const bulbNode = kit.node( nodes.bulb ), meterNode = kit.node( nodes.meter ), charges = kit.node( nodes.charges );
  return {
    coil,
    update( k, ctx ) {
      const N = k.read( `${p}Loops` ), R = k.read( `${p}Radius` ), pos = k.read( `${p}Pos` );
      coil.update( { N, R, sp: k.read( `${p}Wire` ) + k.read( `${p}Spacing` ), pos, charges: k.read( `${p}Charges` ) ? charges : null, flow: k.read( `${p}Flow` ), tailZ: DEVICE_Z, shear: ctx.sh } );
      unionCentre( anchor, segs.localBounds, bg.localBounds );
      // PhET: light bulb x = coil x - 6, base on the coil top; voltmeter body bottom 14 px below the coil's picture top
      const top = coilTop( 0, R );
      bulb.group.position.set( -6, -( top + 18 ), DEVICE_Z ); meter.group.position.set( -6, -( top + 14 ), DEVICE_Z );
      bulb.group.visible = bulbNode.visible; meter.group.visible = meterNode.visible;
      bulb.update( k.read( `${p}Bright` ) ); meter.update( k.read( `${p}Needle` ) );
      ctx.pickupWire = placeCoil( coil.points, pos, 0, ctx.sh );
      ctx.solids.push( ...( bulb.group.visible ? onCoil( bulbBoxes, pos, bulb.group.position, 0 ) : [] ), ...( meter.group.visible ? onCoil( meterBoxes, pos, meter.group.position, 0 ) : [] ) );
    }
  };
}

/**
 * Electromagnet: coil + DC battery (or AC box). Where it overlaps the pickup coil (transformer) it takes the nearest depth at which its
 * wire clears the pickup's wire and devices; its supply then moves on in depth if it would cut the pickup's wire or devices, and the
 * wire ends lean to it (lanes.suppliedCoilLift).
 */
function electromagnet( env, kit, p, { nodes } ) {
  const coil = createCoil( env, { name: 'electromagnet' } );
  const h = holder( env, coil.frontGroup );
  const bat = createBattery( env ), ac = createAcBox( env );
  h.add( bat.group, ac.group );
  const batBoxes = partBoxes( bat.group ), acBoxes = partBoxes( ac.group );
  const fg = kit.node( nodes.fg ), bg = kit.node( nodes.bg ), dcNode = kit.node( nodes.dc ), acNode = kit.node( nodes.ac ), charges = kit.node( nodes.charges );
  const anchor = [ 0, 0, 0 ];
  kit.register( `${p}Coil`, coil.group, { anchor, draggable: true, node: [ nodes.bg, nodes.fg ], value: () => coil.turns } );
  kit.register( `${p}Dc`, bat.group, { anchor: [ 0, 0, 0 ] } );
  kit.register( `${p}Ac`, ac.group, { anchor: [ 0, 0, 0 ] } );
  let tail = 0;
  return {
    coil,
    update( k, ctx ) {
      const pos = k.read( `${p}Pos` ), s = { N: k.read( `${p}Loops` ), R: k.read( `${p}Radius` ), sp: k.read( `${p}Wire` ) + k.read( `${p}Spacing` ), pos,
        charges: k.read( `${p}Charges` ) ? charges : null, flow: k.read( `${p}Flow` ), tailZ: tail, shear: ctx.sh, lift: 0 };
      coil.update( s );
      unionCentre( anchor, fg.localBounds, bg.localBounds );
      // the supplies sit on the coil: their picture positions are PhET's own node placements (parent = the coil's frame)
      const dc = dcNode.translation, a = acNode.bounds;
      bat.group.position.set( dc.x, -dc.y, 0 ); bat.group.visible = dcNode.visible;
      ac.group.position.set( a.centerX, -a.centerY, 0 ); ac.group.visible = acNode.visible;
      bat.update( k.read( `${p}Voltage` ), k.read( `${p}Current` ) );
      const supply = bat.group.visible ? [ batBoxes, bat.group.position ] : ac.group.visible ? [ acBoxes, ac.group.position ] : null;
      let lift = 0;
      if ( ctx.pickupWire ) {
        ( { lift, tail } = suppliedCoilLift( { pointsFor: t => coil.pointsFor( s.N, s.R, s.sp, t ), pos, k: ctx.sh, supply: supply && onCoil( supply[ 0 ], pos, supply[ 1 ], 0 ),
          wire: ctx.pickupWire, solids: ctx.solids, r: WIRE_R,
          lo: env.Z.needles + 4 + s.R + WIRE_R, supplyLo: env.Z.needles + 4 + SUPPLY_HD } ) );
      }
      else { tail = 0; }
      bat.group.position.z = ac.group.position.z = tail;
      s.lift = lift; s.tailZ = tail; coil.update( s );
      ctx.emWire = placeCoil( coil.points, pos, lift, ctx.sh );
      if ( supply ) { ctx.solids.push( ...onCoil( supply[ 0 ], pos, supply[ 1 ], lift ) ); }
    }
  };
}

/** Bar magnet in the lane z = 0; where it would cut a coil's wire or a device on the coil, the nearest clear depth (ties toward the viewer). */
function magnetPart( env, kit, { draggable, node } ) {
  const mag = createBarMagnet( env );
  const insideNode = node.inside ? kit.node( node.inside ) : null;
  const anchor = [ 0, 0, 0 ];
  kit.register( 'magnet', mag.group, { anchor, draggable, node: draggable ? node.body : undefined, value: () => kit.read( 'magnetStrength' ) } );
  env.flat.add( mag.group );
  return {
    mag,
    update( k, ctx ) {
      const pos = k.read( 'magnetPos' ), rot = k.read( 'magnetRot' );
      mag.update( pos, rot, k.read( 'magnetStrength' ) / MAX_STRENGTH, !!( insideNode && insideNode.visible ) );
      const fp = rectFootprint( pos.x, -pos.y, 125, 25, -rot );
      const z = slabDepth( fp, MAGNET_HD, [ ctx.pickupWire, ctx.emWire ], WIRE_R, ctx.solids, 0, env.Z.needles + 4 + MAGNET_HD );
      mag.group.position.z = z; anchor[ 2 ] = -z;
      ctx.solids.push( { ...fp.rect, z1: z - MAGNET_HD, z2: z + MAGNET_HD } );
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
    const pickupNodes = { fg: 'pickupFg', bg: 'pickupBg', segs: 'pickupSegs', bulb: 'bulbNode', meter: 'meterNode', charges: 'pickupCharges' };
    let wheel = null, rpm = null, mag = null, pickup = null, em = null;
    if ( idx === 0 || idx === 1 ) { mag = magnetPart( env, kit, { draggable: true, node: { body: 'magnetNode', inside: idx === 0 ? 'insideField' : null } } ); }
    if ( idx === 1 || idx === 3 ) { pickup = pickupCoil( env, kit, 'p', { draggable: true, nodes: pickupNodes } ); }
    if ( idx === 2 || idx === 3 ) { em = electromagnet( env, kit, 'e', { nodes: { fg: 'emFg', bg: 'emBg', dc: 'dcNode', ac: 'acNode', charges: 'emCharges' } } ); }
    if ( idx === 4 ) {
      mag = magnetPart( env, kit, { draggable: false, node: { body: 'magnetNode' } } );
      wheel = createWheel( env ); rpm = createRpmDial( env );
      env.flat.add( wheel.group, rpm.group );
      kit.register( 'wheel', wheel.group, { anchor: [ 0, 0, 0 ] } );
      pickup = pickupCoil( env, kit, 'p', { draggable: false, nodes: pickupNodes } );
    }
    // the compass lies in its lane behind the magnet; where a wire or a solid part is in the way it takes the nearest clear depth,
    // but never behind the needle sheet
    const compassFloor = env.Z.needles + 4 + COMPASS_HD;
    return {
      update( k ) {
        env.update( k );
        const ctx = { sh: env.shear, solids: [], pickupWire: null, emWire: null };
        needles.update( !!k.read( 'fieldOn' ) );
        if ( pickup ) { pickup.update( k, ctx ); }
        if ( em ) { em.update( k, ctx ); }
        if ( mag ) { mag.update( k, ctx ); }
        if ( wheel ) {
          const pos = k.read( 'magnetPos' ), a = k.read( 'magnetRot' );
          wheel.group.position.set( pos.x, -pos.y, env.Z.wheel ); wheel.update( a );
          rpm.group.position.set( pos.x, -pos.y, 27 ); rpm.update( k.read( 'rpm' ) );
          // the turning wheel as the box around its 282 px spokes (rims and hub 7 px deep each side), the RPM dial in front of the magnet
          const X = pos.x, Y = -pos.y;
          ctx.solids.push( { x1: X - 141, x2: X + 141, y1: Y - 141, y2: Y + 141, z1: env.Z.wheel - 8, z2: env.Z.wheel + 8 }, { x1: X - 35, x2: X + 35, y1: Y - 35, y2: Y + 35, z1: 25, z2: 33 } );
        }
        // the compass is the object the field acts on, not a measuring tool: it stays in 돌려 보기 whenever 나침반 is checked
        const cp = k.read( 'compassPos' ), shown = !!k.read( 'compassVisible' ) && k.mode !== 'flat';
        let cz = env.Z.compass;
        if ( shown ) {
          cz = slabDepth( discFootprint( cp.x, -cp.y, COMPASS_RAD ), COMPASS_HD, [ ctx.pickupWire, ctx.emWire ], WIRE_R, ctx.solids, env.Z.compass, compassFloor );
        }
        compass.update( cp, k.read( 'compassAngle' ), shown, cz );
        compassAnchor[ 2 ] = -cz;
      },
      dispose() { env.dispose(); }
    };
  }
};
