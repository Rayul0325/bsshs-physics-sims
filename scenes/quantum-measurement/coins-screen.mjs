// Coins screen (screen index 0): a metal coin in the preparation area, the glass test box with its frosted lid, and the coin
// that travels into the box. Both scenes of the sim (classical, quantum) get their own set of objects at their own 2D nodes.
// Timing follows the model: the coin spins while measurementState is 'preparingToBeMeasured' (3 flips per second, like the 2D
// animation), the lid is open exactly while the state is 'revealed', and a face is drawn only then (from measuredValue). The
// 10 / 100 / 10000 coin views stay 2D.
import { Group, MathUtils } from 'three';
import { buildCoin, buildTestBox, COIN_R, BOX } from './coin3d.mjs';
import { frame, shadowCatcher } from './common.mjs';
import { coinBlend } from './derive.mjs';

const FLIP_RATE = 3;              // SingleCoinViewManager COIN_FLIP_RATE: full flips per second
const HOVER = 58;                 // coin height while it passes over the box frame
const TRAVEL = 0.95;              // SingleCoinViewManager COIN_TRAVEL_ANIMATION_DURATION (MEASUREMENT_PREPARATION_TIME * 0.95)
const wrap = a => { while ( a > Math.PI ) { a -= 2 * Math.PI; } while ( a <= -Math.PI ) { a += 2 * Math.PI; } return a; };

/**
 * Pose of the travelling coin at time t (s) of its TRAVEL-second trip: first half over the frame to the point left of the box (the
 * coin hovers in front of the bars at z = HOVER), second half into the box (quadratic ease-out, descending to z = 0 while the lid is lifted).
 * @param {number} t @param {{ from: { x: number, y: number }, wp: { x: number, y: number }, to: { x: number, y: number } }} a
 * @returns {{ x: number, y: number, z: number, lidOpen: number, done: boolean }}
 */
export function travelPose( t, a ) {
  if ( t >= TRAVEL ) { return { x: a.to.x, y: a.to.y, z: 0, lidOpen: 0, done: true }; }
  let x, y, lidOpen;
  if ( t < TRAVEL / 2 ) { const u = t / ( TRAVEL / 2 ); x = MathUtils.lerp( a.from.x, a.wp.x, u ); y = MathUtils.lerp( a.from.y, a.wp.y, u ); lidOpen = u; }
  else { const u = ( t - TRAVEL / 2 ) / ( TRAVEL / 2 ), e = 1 - ( 1 - u ) * ( 1 - u ); x = MathUtils.lerp( a.wp.x, a.to.x, e ); y = MathUtils.lerp( a.wp.y, a.to.y, e ); lidOpen = 1; }
  // the coin stays above the bars until it is inside the opening (|dx| < 38 = inner half width 73.5 - coin radius 36), then drops into the box
  const f = Math.min( 1, Math.hypot( x - a.to.x, y - a.to.y ) / 38 );
  return { x, y, z: HOVER * f * f * ( 3 - 2 * f ), lidOpen, done: false };
}

export function createCoinsScreen( kit, ctx ) {
  const { own, col } = ctx;
  const lay = frame( kit, 'view' );
  const V2 = kit.node( 'view' ).translation.constructor;
  const viewNode = kit.node( 'view' );
  /** Layout coordinates (y down) of a node's own origin. */
  const layPos = n => { const g = n.getLocalToGlobalMatrix(), vg = viewNode.getLocalToGlobalMatrix().inverted(); return vg.timesVector2( g.timesVector2( new V2( 0, 0 ) ) ); };

  const sets = [ 'classical', 'quantum' ].map( kind => {
    const P = kind === 'classical' ? 'cl' : 'q', quantum = kind === 'quantum';
    const K = quantum ? 'Quantum' : 'Classical';
    const prep = buildCoin( ctx, kind ), boxCoin = buildCoin( ctx, kind ), box = buildTestBox( ctx );
    const prepRoot = new Group(), boxRoot = new Group();
    prepRoot.add( prep.group ); boxRoot.add( box.group );
    lay.stage.add( prepRoot, boxRoot, boxCoin.group );
    // shadow catchers right behind the preparation coin (it turns about y, so up to COIN_R deep) and behind the test box
    shadowCatcher( own, prepRoot, 2 * COIN_R + 70, 2 * COIN_R + 70, -COIN_R - 6, col );
    shadowCatcher( own, boxRoot, BOX.w + BOX.bar + 220, BOX.h + BOX.bar + 220, -BOX.depth / 2 - 4, col, 30, -30 ); // reaches past the soft shadow edge (no cut line)
    prepRoot.name = `prepCoin${K}`; boxRoot.name = `testBox${K}`; boxCoin.group.name = `boxCoin${K}`;
    let blendUp = 0.5;
    kit.register( prepRoot.name, prepRoot, { anchor: [ 0, 0, 0 ], value: () => blendUp } );
    kit.register( boxRoot.name, boxRoot, { anchor: [ 0, 0, 0 ] } );
    kit.register( boxCoin.group.name, boxCoin.group, { anchor: [ 0, 0, 0 ] } );
    const set = {
      kind, P, K, prep, boxCoin, box, prepRoot, boxRoot, travel: null, prevPreparing: null, prevState: null,
      angle: 0, tilt: 0, prepAngle: 0, lid: 0.86, lidUp: 0, boxAngle: 0,
      update( k, dt, active ) {
        prepRoot.visible = boxRoot.visible = active;
        const preparing = !!k.read( `${P}Preparing` ), state = k.read( `${P}State` ), value = k.read( `${P}Value` ), initial = k.read( `${P}Initial` ), up = k.read( `${P}Up` );
        const pPrep = layPos( kit.node( `${P}PrepCoin` ) ), pBox = layPos( kit.node( `${P}TestBox` ) );
        prepRoot.position.set( pPrep.x, -pPrep.y, 0 ); boxRoot.position.set( pBox.x, -pBox.y, 0 );
        const startTravel = again => { set.travel = { t: 0, from: { x: pPrep.x, y: -pPrep.y }, wp: { x: pBox.x - ( BOX.w + BOX.bar ) / 2 - ( again ? 80 : 140 ), y: -pBox.y }, to: { x: pBox.x, y: -pBox.y } }; };
        if ( set.prevPreparing === null ) { set.prevPreparing = preparing; set.prevState = state; }
        else {
          if ( set.prevPreparing && !preparing ) { startTravel( false ); }
          else if ( quantum && state === 'preparingToBeMeasured' && set.prevState !== 'preparingToBeMeasured' && !preparing ) { startTravel( true ); }
          if ( preparing ) { set.travel = null; }
          set.prevPreparing = preparing; set.prevState = state;
        }
        // ---- preparation coin: the prepared state (heads/tails, or the cross-fade of a quantum coin) ----
        if ( quantum ) {
          blendUp = coinBlend( up ).up;
          const w = { up: Math.round( blendUp * 100 ) / 100, down: Math.round( ( 1 - blendUp ) * 100 ) / 100 };
          prep.setFaces( w, { up: w.down, down: w.up } );
        }
        else { prep.setFaces( prep.face.A, prep.face.B ); }
        const prepTarget = !quantum && initial === 'tails' ? Math.PI : 0;
        const dPrep = wrap( prepTarget - set.prepAngle ); set.prepAngle += Math.max( -18 * dt, Math.min( 18 * dt, dPrep ) );
        prep.spin.rotation.y = set.prepAngle;
        // ---- coin in the box ----
        let lidOpen = 0;
        const flipping = !quantum && state === 'preparingToBeMeasured';
        let pos = { x: pBox.x, y: -pBox.y }, z = 0;
        const traveling = !!set.travel;
        if ( traveling ) {
          set.travel.t += dt;
          const q = travelPose( set.travel.t, set.travel );
          if ( q.done ) { set.travel = null; } else { pos = { x: q.x, y: q.y }; z = q.z; lidOpen = q.lidOpen; }
        }
        set.lidUp += ( lidOpen - set.lidUp ) * Math.min( 1, dt * 10 );
        boxCoin.group.position.set( pos.x, pos.y, z );
        boxCoin.group.visible = active && !preparing && ( traveling || !quantum || state !== 'preparingToBeMeasured' );
        const showFaces = traveling || state === 'revealed';
        if ( showFaces ) {
          if ( quantum ) { const w = traveling ? { up: Math.round( blendUp * 100 ) / 100, down: Math.round( ( 1 - blendUp ) * 100 ) / 100 } : { up: value === 'up' ? 1 : 0, down: value === 'down' ? 1 : 0 }; boxCoin.setFaces( w, { up: w.down, down: w.up } ); }
          else { boxCoin.setFaces( boxCoin.face.A, boxCoin.face.B ); }
        }
        else { boxCoin.setFaces( null, null ); }
        if ( flipping ) { set.angle += 2 * Math.PI * FLIP_RATE * dt; set.tilt += ( 0.32 - set.tilt ) * Math.min( 1, dt * 8 ); }
        else {
          const faceB = traveling ? ( !quantum && initial === 'tails' ) : ( state === 'revealed' && ( value === 'tails' || value === 'down' ) );
          const target = faceB ? Math.PI : 0, d = wrap( target - set.angle );
          set.angle += Math.max( -18 * dt, Math.min( 18 * dt, d ) ); set.tilt += ( 0 - set.tilt ) * Math.min( 1, dt * 8 );
        }
        boxCoin.spin.rotation.set( 0, set.angle, set.tilt );
        // ---- lid: frosted while the sim hides the coin, open when it is revealed; it slides up while the coin comes in ----
        const wantLid = state === 'revealed' ? 0 : 0.86;
        set.lid += ( wantLid - set.lid ) * Math.min( 1, dt * 7 );
        box.lidMat.opacity = set.lid; box.group.children.forEach( c => { if ( c.renderOrder === 6 ) { c.visible = set.lid > 0.01; c.position.y = set.lidUp * ( BOX.h + 30 ); } } );
      }
    };
    return set;
  } );

  // The sim's own travelling coin (a CoinNode the sim adds at run time as the FIRST child of the scene view, then moves into the
  // hidden test box) has no fixed node path: truth.json hides it with the `match: "quantumMeasurement.CoinNode"` rows on clView and
  // qView (the kit hides every CoinNode child each frame and gives the opacity back when the screen leaves 「고정」 or goes 2D).

  let last = performance.now();
  return {
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      const quantumActive = k.read( 'mode' ) === 'QUANTUM';
      for ( const s of sets ) { s.update( k, dt, quantumActive === ( s.kind === 'quantum' ) ); }
    }
  };
}
