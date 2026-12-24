// capacitor-lab-basics as a real-time 3D circuit (both screens: 전기 용량, 전구). World units are layout px of the PhET screen.
// PhET already draws this circuit in its own oblique projection (CLBModelViewTransform3D: scale 12000 px/m, yaw -45 deg,
// pitch 30 deg: a point at model depth z is drawn shifted by z sin(pitch) (cos yaw, sin yaw)). The 3D circuit is built from the
// MODEL (plate size, separation, hinge and contact points, wire segments, battery and bulb positions) and, in 「고정」, its stages
// carry exactly that oblique shear under an orthographic camera, so every hidden 2D node lies on its 3D object; while the camera
// turns the shear eases to zero and the true geometry shows. Read-only: the scene never writes the model.
// Physics drawn: charge symbols and field lines (count and spacing as the sim computes them, derive.mjs), bulb glow (derive.mjs).
import { Group, Mesh, Vector3, Matrix4, Quaternion, CylinderGeometry, SphereGeometry, BoxGeometry, ConeGeometry, InstancedMesh, TubeGeometry, DynamicDrawUsage } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createStudio, L } from './studio.mjs';
import { BATTERY, buildBattery, buildSwitch, buildBulb, buildMeter, buildProbe, leadCurve, METER, PROBE, PROBE_Z } from './parts.mjs';
import { CLB, effectiveField, plateChargeCount, chargeGrid, fieldLineGrid, bulbHalo } from './derive.mjs';

const WIRE_R = 3.6;          // WireShapeCreator: 7 px stroke + 1 px outline
const SWITCH_LENGTH = 0.0064; // CLBConstants.SWITCH_WIRE_LENGTH (m)
const MAX_CHARGES = 625, MAX_LINES = 900;

export default {
  create( kit ) {
    const st = createStudio( kit );
    const { mat, own, mesh, roundedTube, frame } = st;
    const s = kit.read( 'mvtScale' ) || CLB.mvtScale;
    const yaw = kit.read( 'yaw' ), pitch = kit.read( 'pitch' );
    // PhET's projection as a shear of the stage (y up, z toward the viewer = model -z)
    const SH = { x: -Math.sin( pitch ) * Math.cos( yaw ), y: Math.sin( pitch ) * Math.sin( yaw ) };
    const lay = frame( 'view', SH ); st.setLayoutRoot( lay.root );
    const S = lay.stage;
    const view = kit.node( 'view' );
    const V2 = view.translation.constructor;
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    /** a point of a 2D node in layout px */
    const layoutOf = ( nodeId, x, y ) => view.globalToLocalPoint( kit.node( nodeId ).localToGlobalPoint( new V2( x, y ) ) );
    const px = p => ( { x: p.x * s, y: p.y * s } ); // model m (z = 0 plane) -> layout px

    // ---- capacitor plates ---------------------------------------------------------------------------------------------
    const cap = px( kit.read( 'capLoc' ) );
    const H = ( kit.read( 'plateThickness' ) || 0.0005 ) * s;
    const plates = {};
    for ( const name of [ 'top', 'bottom' ] ) {
      const g = new Group(); g.name = `${name}Plate`; S.add( g );
      const box = new Mesh( undefined, mat.aluminium ); box.castShadow = true; box.receiveShadow = true; box.position.y = -H / 2; g.add( box );
      // brass terminal where the wire meets the plate (top face of the top plate, bottom face of the bottom plate)
      const term = mesh( new CylinderGeometry( 5.2, 5.6, 3, 28 ), mat.brass, g, new Vector3( 0, name === 'top' ? 1.5 : -H - 1.5, 0 ) );
      // charge symbols standing on the top face, as the sim draws them on each plate's top face (PlateChargeNode y = 0)
      const charges = new Group(); charges.name = 'charges'; g.add( charges );
      const plus = new InstancedMesh( own( mergeGeometries( [ new BoxGeometry( 7, 2, 1.6 ), new BoxGeometry( 2, 7, 1.6 ) ] ) ), mat.plus, MAX_CHARGES );
      const minus = new InstancedMesh( own( new BoxGeometry( 7, 2, 1.6 ) ), mat.minus, MAX_CHARGES );
      for ( const im of [ plus, minus ] ) { im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage( DynamicDrawUsage ); charges.add( im ); }
      plates[ name ] = { g, box, term, charges, plus, minus, width: -1 };
    }
    const setPlateWidth = w => {
      for ( const p of Object.values( plates ) ) {
        if ( Math.abs( p.width - w ) < 0.01 ) { continue; }
        if ( p.box.geometry ) { p.box.geometry.dispose(); }
        p.box.geometry = new RoundedBoxGeometry( w, H, w, 2, Math.min( 1.4, H / 2 - 0.1 ) );
        p.width = w;
      }
    };
    // field lines between the plates: thin shafts and arrowheads, one instance per line of the sim's grid
    const field = new Group(); field.name = 'field'; field.position.copy( L( cap.x, cap.y ) ); S.add( field );
    const shafts = new InstancedMesh( own( new CylinderGeometry( 0.55, 0.55, 1, 6 ) ), mat.field, MAX_LINES );
    const heads = new InstancedMesh( own( new ConeGeometry( 2.3, 6, 10 ) ), mat.field, MAX_LINES );
    for ( const im of [ shafts, heads ] ) { im.count = 0; im.frustumCulled = false; im.userData.noPick = true; im.instanceMatrix.setUsage( DynamicDrawUsage ); field.add( im ); }

    // ---- battery: its own 2D graphic is drawn with an ellipse ratio 0.304, so its stage shears depth straight down by that much
    const bf = frame( 'batteryGraphic', { x: 0, y: -BATTERY.perspective } );
    const battery = buildBattery( st, bf.stage );
    const batTop = layoutOf( 'batteryGraphic', 0, 0 ), batBottom = layoutOf( 'batteryGraphic', 0, BATTERY.h );

    // ---- knife switches --------------------------------------------------------------------------------------------------
    const switches = {};
    for ( const which of [ 'top', 'bottom' ] ) {
      const hinge = px( kit.read( `${which}Hinge` ) );
      const conns = ( kit.read( `${which}Connections` ) || [] ).map( c => ( { type: c.type, ...px( c.location ) } ) );
      const sw = buildSwitch( st, S, hinge, conns, SWITCH_LENGTH * s, L );
      switches[ which ] = { ...sw, hinge, conns };
    }

    // ---- wires (model segments; ends tucked into the battery caps, the contact posts, the switch hubs and the bulb base) ------
    const wires = new Group(); wires.name = 'wires'; S.add( wires );
    const contactOf = ( which, type ) => switches[ which ].conns.find( c => c.type === type );
    for ( let i = 0; i < 6; i++ ) {
      const cp = kit.read( `w${i}cp` );
      if ( !cp || cp.startsWith( 'CAPACITOR' ) ) { continue; } // capacitor wires move with the plates: built below
      const pts = [];
      for ( let j = 0; j < 2; j++ ) { const a = kit.read( `w${i}s${j}a` ), b = kit.read( `w${i}s${j}b` ); if ( a && b ) { if ( !pts.length ) { pts.push( px( a ) ); } pts.push( px( b ) ); } }
      if ( pts.length < 2 ) { continue; }
      const which = cp.endsWith( 'TOP' ) ? 'top' : 'bottom';
      if ( cp === 'BATTERY_TOP' ) { pts[ 0 ] = { x: batTop.x, y: batTop.y }; }
      if ( cp === 'BATTERY_BOTTOM' ) { pts[ 0 ] = { x: batBottom.x, y: batBottom.y }; }
      const contact = contactOf( which, cp.startsWith( 'BATTERY' ) ? 'BATTERY_CONNECTED' : 'LIGHT_BULB_CONNECTED' );
      const end = pts.pop();
      const d = { x: end.x - contact.x, y: end.y - contact.y }, dl = Math.hypot( d.x, d.y ) || 1, u = { x: d.x / dl, y: d.y / dl };
      const at = ( k, z ) => L( contact.x + u.x * k, contact.y + u.y * k, z );
      const path = [ ...pts.map( p => L( p.x, p.y, 0 ) ), at( 20, 0 ), at( 10, -12.3 ), at( 2, -12.3 ) ];
      wires.add( roundedTube( path, 9, WIRE_R, mat.jacket ) );
    }
    // capacitor wires: a straight run from the plate terminal and a fixed bend into the back of the switch hub
    const capWires = {};
    for ( const which of [ 'top', 'bottom' ] ) {
      const hinge = switches[ which ].hinge;
      const g = new Group(); g.name = `capWire-${which}`; S.add( g );
      const straight = mesh( new CylinderGeometry( WIRE_R, WIRE_R, 1, 16, 1, true ), mat.jacket, g );
      const sgn = which === 'top' ? 1 : -1; // the plate is below (+y layout) the top hinge, above the bottom one
      const rel = ( dy, z ) => new Vector3( 0, -sgn * dy, z ); // relative to the hinge, stage y up
      const bend = roundedTube( [ rel( 36, 0 ), rel( 30, 0 ), rel( 20, -7 ), rel( 12, -9 ), rel( 2, -9 ) ], 6, WIRE_R, mat.jacket );
      g.add( bend );
      capWires[ which ] = { g, straight, bend, hinge, sgn };
    }
    const layCapWire = ( which, faceY ) => {
      const w = capWires[ which ], hy = w.hinge.y, joinY = hy + w.sgn * 36;
      const mid = ( faceY + hy ) / 2;
      w.g.position.copy( L( cap.x, mid ) );
      const len = Math.abs( faceY - joinY );
      w.straight.scale.y = Math.max( 0.01, len ); w.straight.position.set( 0, -( ( faceY + joinY ) / 2 - mid ), 0 );
      w.bend.position.set( 0, -( hy - mid ), 0 );
    };

    // ---- light bulb (screen 전구) -------------------------------------------------------------------------------------
    let bulb = null;
    if ( kit.read( 'bulbLoc' ) ) {
      const bfr = frame( 'bulbIcon' );
      bulb = buildBulb( st, bfr.stage );
    }

    // ---- voltmeter (measuring tool: 「고정」 only), in front of every plate --------------------------------------------------
    const mfr = frame( 'meterBody' ), meter = buildMeter( st, mfr.stage );
    const probes = {};
    for ( const [ id, node, m, z ] of [ [ 'probePos', 'probePos', mat.probeRed, PROBE_Z.pos ], [ 'probeNeg', 'probeNeg', mat.jacketBlack, PROBE_Z.neg ] ] ) {
      const ib = kit.node( `${node}Img` ).bounds; // the probe image in its probe node: centre line and length differ per colour
      const f = frame( node ); buildProbe( st, f.stage, m, z, ib.centerX, ib.maxY ); probes[ id ] = { ...f, axisX: ib.centerX, length: ib.maxY };
    }
    // KIT WORKAROUND: makePickYield (kit3d/runtime/sim.mjs) takes its Shape class from a materialised `_shape` in the node's subtree and
    // silently skips the yield when there is none. The meter body holds only an Image, Texts and a Rectangle whose shape is built lazily,
    // so ask the Rectangle for its shape once (a read of view state; it only fills scenery's own cache).
    for ( const c of kit.node( 'meterBody' ).children ) { if ( c.getShape && c._rectWidth !== undefined ) { c.getShape(); } }
    const lf = frame( 'voltmeter' );
    const leads = new Group(); leads.name = 'leads'; lf.stage.add( leads );
    const leadMesh = { pos: null, neg: null }, leadKey = { pos: '', neg: '' };
    const zJack = METER.z + METER.depth / 2 + 2.4;
    const layLead = ( k, nodeId, m, zLane, zProbe ) => {
      const seg = kit.node( nodeId ).shape && kit.node( nodeId ).shape.subpaths[ 0 ] && kit.node( nodeId ).shape.subpaths[ 0 ].segments[ 0 ];
      if ( !seg || !seg.control1 ) { return; }
      const key = [ seg.start, seg.control1, seg.control2, seg.end ].map( p => `${p.x.toFixed( 2 )},${p.y.toFixed( 2 )}` ).join( ';' );
      if ( key === leadKey[ k ] ) { return; }
      leadKey[ k ] = key;
      if ( leadMesh[ k ] ) { leads.remove( leadMesh[ k ] ); leadMesh[ k ].geometry.dispose(); }
      const o = new Mesh( new TubeGeometry( leadCurve( seg, zJack, zLane, zProbe ), 96, 1.6, 8, false ), m ); o.castShadow = true; leads.add( o ); leadMesh[ k ] = o;
    };
    const meterParts = [ mfr.root, probes.probePos.root, probes.probeNeg.root, lf.root ];

    // ---- registrations (V13 rows, V15 grab targets) ------------------------------------------------------------------------
    let chargeValue = 0, fieldValue = 0, areaValue = 0, glowDiameter = 0;
    kit.register( 'topPlate', plates.top.g, { anchor: [ 0, -H / 2, 0 ] } );
    kit.register( 'bottomPlate', plates.bottom.g, { anchor: [ 0, -H / 2, 0 ] } );
    kit.register( 'plateArea', plates.top.box, { anchor: [ 0, 0, 0 ], value: () => areaValue } );
    kit.register( 'plateCharges', plates.top.charges, { anchor: [ 0, 0, 0 ], value: () => chargeValue } );
    kit.register( 'eField', field, { anchor: [ 0, 0, 0 ], value: () => fieldValue } );
    kit.register( 'capWireTop', capWires.top.g, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'capWireBottom', capWires.bottom.g, { anchor: [ 0, 0, 0 ] } );
    const swLen = SWITCH_LENGTH * s;
    // not registered as draggable: in PhET the blade's own picture takes no press; a press anywhere in the wedge-shaped mouse area of
    // the current contact (ConnectionNode, hidden here, still pickable) turns the switch, exactly as in the 2D page
    kit.register( 'topSwitch', switches.top.blade, { anchor: [ swLen, 0, 0 ] } );
    kit.register( 'bottomSwitch', switches.bottom.blade, { anchor: [ swLen, 0, 0 ] } );
    kit.register( 'battery', battery, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'meterBody', mfr.root, { anchor: [ METER.w / 2, METER.h / 2, 0 ], draggable: true, node: 'meterBody' } );
    kit.register( 'voltmeterShown', meter, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'probePos', probes.probePos.root, { anchor: [ probes.probePos.axisX, probes.probePos.length / 2, 0 ], draggable: true, node: 'probePos' } );
    kit.register( 'probeNeg', probes.probeNeg.root, { anchor: [ probes.probeNeg.axisX, probes.probeNeg.length / 2, 0 ], draggable: true, node: 'probeNeg' } );
    kit.register( 'meterLeads', leads, { anchor: [ 0, 0, 0 ] } );
    if ( bulb ) { kit.register( 'bulbGlow', bulb.glow, { anchor: [ 0, 0, 0 ], value: () => glowDiameter } ); }

    // ---- per frame -------------------------------------------------------------------------------------------------------------
    const m4 = new Matrix4(), one = new Vector3( 1, 1, 1 ), pos = new Vector3(), scl = new Vector3();
    const down = new Quaternion().setFromAxisAngle( new Vector3( 0, 0, 1 ), Math.PI ), still = new Quaternion();
    let flip = ( kit.read( 'batteryVoltage' ) || 0 ) < 0 ? Math.PI : 0;
    let lastGrid = '';
    const layCharges = ( p, show, count, positive, w ) => {
      const grid = chargeGrid( count, w / s );
      const target = positive ? p.plus : p.minus, other = positive ? p.minus : p.plus;
      other.count = 0;
      const n = Math.min( grid.length, MAX_CHARGES );
      for ( let i = 0; i < n; i++ ) {
        pos.set( grid[ i ].x * s, positive ? 3.5 + 0.3 : 1 + 0.3, -grid[ i ].z * s ); // model z (away from the viewer) -> stage -z
        m4.compose( pos, still, one ); target.setMatrixAt( i, m4 );
      }
      target.count = n; target.instanceMatrix.needsUpdate = true;
      p.charges.visible = show;
    };

    return {
      update( k ) {
        const dt = st.update( k );
        const fixed = k.mode === 'fixed';
        const w = ( k.read( 'plateWidth' ) || 0.01 ) * s, sep = ( k.read( 'plateSeparation' ) || 0.006 ) * s;
        const V = k.read( 'plateVoltage' ) || 0, Q = k.read( 'plateCharge' ) || 0, Qmax = k.read( 'maxPlateCharge' ) || 2.6562e-12;
        // plates: top face of the top plate at cy - sep/2 - H, top face of the bottom plate at cy + sep/2 (model geometry, Capacitor.js)
        setPlateWidth( w );
        const topFace = cap.y - sep / 2 - H, bottomFace = cap.y + sep / 2;
        plates.top.g.position.copy( L( cap.x, topFace ) );
        plates.bottom.g.position.copy( L( cap.x, bottomFace ) );
        areaValue = ( w * ( 1 + Math.abs( SH.x ) ) + 1 ) * viewScale(); // the drawn top face: w + w |sin(pitch) cos(yaw)| wide, 1 px outline
        layCapWire( 'top', topFace );
        layCapWire( 'bottom', bottomFace + H );
        // charges: the sim's count and grid on each plate; the top plate shows + when Q >= 0
        const count = plateChargeCount( Q, Qmax ), chargesOn = !!k.read( 'chargesOn' );
        const gkey = `${count}|${w.toFixed( 2 )}|${Q >= 0}|${chargesOn}`;
        if ( gkey !== lastGrid ) {
          lastGrid = gkey;
          layCharges( plates.top, chargesOn, count, Q >= 0, w );
          layCharges( plates.bottom, chargesOn, count, Q < 0, w );
        }
        chargeValue = Math.sign( Q ) * count;
        // field lines: the sim's grid at spacing 0.0258 / sqrt|E|, from the bottom face of the top plate to the top face of the bottom plate
        const E = effectiveField( V, Q, sep / s ), grid = fieldLineGrid( E, w / s ), n = Math.min( grid.length, MAX_LINES );
        fieldValue = Math.sign( E ) * grid.length;
        field.visible = !!k.read( 'fieldOn' );
        if ( field.visible ) {
          const headQ = E >= 0 ? down : still;
          for ( let i = 0; i < n; i++ ) {
            pos.set( grid[ i ].x * s, 0, -grid[ i ].z * s );
            scl.set( 1, sep, 1 ); m4.compose( pos, still, scl ); shafts.setMatrixAt( i, m4 );
            m4.compose( pos, headQ, one ); heads.setMatrixAt( i, m4 );
          }
          shafts.count = n; heads.count = sep > 14 ? n : 0;
          shafts.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
        }
        // switches: the model angle (layout y down -> stage y up)
        switches.top.blade.rotation.z = -( k.read( 'topAngle' ) || 0 );
        switches.bottom.blade.rotation.z = -( k.read( 'bottomAngle' ) || 0 );
        // battery turns over with the polarity (BatteryNode swaps to the positive-down graphic)
        const want = ( k.read( 'batteryVoltage' ) || 0 ) < 0 ? Math.PI : 0;
        flip += ( want - flip ) * Math.min( 1, dt * 14 ); if ( Math.abs( want - flip ) < 1e-3 ) { flip = want; }
        battery.rotation.z = flip;
        // bulb: PhET's halo diameter (BulbNode), shown only while the bulb is connected; filament and light follow the current
        if ( bulb ) {
          const on = k.read( 'connection' ) === 'LIGHT_BULB_CONNECTED';
          const h = bulbHalo( V, k.read( 'bulbResistance' ) || CLB.bulbResistance );
          const lit = on && h.visible;
          bulb.glow.visible = lit;
          glowDiameter = lit ? h.diameterPx * viewScale() : 0;
          bulb.halo.scale.setScalar( Math.max( 1e-3, h.diameterPx ) );
          const drive = lit ? Math.min( 1, h.scale / 120 ) : 0;
          bulb.halo.material.opacity = ( 0.35 + 0.65 * drive ) * Math.min( 1, 160 / Math.max( h.diameterPx / 2, 1 ) + 0.35 );
          mat.tungsten.emissiveIntensity = 0.1 + 3.2 * drive;
          bulb.light.intensity = 3000 * drive;
        }
        // voltmeter: only in 「고정」 (a measuring tool, like the 2D one hidden while turning)
        const meterOn = !!k.read( 'voltmeterOn' ) && fixed;
        for ( const r of meterParts ) { r.visible = meterOn; }
        if ( meterOn ) {
          layLead( 'pos', 'probeWirePos', mat.probeRed, PROBE_Z.posLead, PROBE_Z.pos );
          layLead( 'neg', 'probeWireNeg', mat.jacketBlack, PROBE_Z.negLead, PROBE_Z.neg );
        }
      },
      dispose() {
        for ( const p of Object.values( plates ) ) { if ( p.box.geometry ) { p.box.geometry.dispose(); } }
        for ( const m of Object.values( leadMesh ) ) { if ( m ) { m.geometry.dispose(); } }
        st.dispose();
      }
    };
  }
};
