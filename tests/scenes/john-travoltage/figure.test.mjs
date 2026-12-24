// The mannequin of the john-travoltage scene (scenes/john-travoltage/figure.mjs): over the model's whole angle ranges no part passes
// through another (except a limb folded flat onto its own other half at the knee or elbow hinge, which PhET allows and no depth can
// keep apart), the swinging foot never sinks into the rug, the fingertip is the model's finger point, and the figure covers the
// body outline the model keeps its electrons in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STATIC, ARM_LOCAL, LEG_LOCAL, FINGER_LOCAL, RUG_TOP, Z_WALL, WALL_FURNITURE_FRONT, poseFigure, capsuleGap, surfaceAt, floorY, placePrims, limbAffine, LEG_FRAME, LEG_LANE, primOutlines
} from '../../../scenes/john-travoltage/figure.mjs';

const ARM_PIVOT = { x: 423.6179673321235, y: 229.84969476984 }, LEG_PIVOT = { x: 398, y: 335 };
// the 「고정」 camera of a 1280 x 800 window (layout scale 1.4613) and of a 390 x 844 phone, plus none
const COMPS = [ null, { cx: 384.0, cy: 273.7, D: 1287.2 }, { cx: 384.0, cy: 420.0, D: 3906.0 } ];
// parts that touch by design (joint balls set into the torso, limbs grown from their joints)
const ATTACHED = new Set( [ 'head~neck', 'neck~chest', 'chest~back', 'chest~pelvis', 'chest~seat', 'chest~farShoulder', 'chest~nearShoulder', 'chest~nearUpperArm',
  'back~pelvis', 'pelvis~seat', 'pelvis~farHip', 'pelvis~farThigh', 'pelvis~nearHip', 'pelvis~nearThigh', 'seat~farHip', 'seat~farThigh', 'seat~nearHip', 'seat~nearThigh',
  'farShoulder~farUpperArm', 'farUpperArm~farElbow', 'farUpperArm~farForearm', 'farElbow~farForearm', 'farForearm~farHand', 'farHip~farThigh', 'farThigh~farKnee',
  'farThigh~farShin', 'farKnee~farShin', 'farShin~farAnkle', 'farShin~farFoot', 'farAnkle~farFoot', 'nearHip~nearThigh', 'nearShoulder~nearUpperArm',
  // the fuller trunk (coat width): belly and collar are parts of the torso, the near thigh grows out of the belly as out of the pelvis
  'chest~belly', 'back~belly', 'pelvis~belly', 'belly~nearHip', 'belly~nearThigh', 'seat~belly', 'belly~farHip', 'belly~farThigh', 'belly~collar', 'neck~collar', 'chest~collar', 'back~collar' ] );
// a hinge folded flat: thigh with the lower leg at the knee, upper arm (and shoulder) with the forearm at the elbow
const HINGE = new Set( [ 'nearThigh~knee', 'nearThigh~calf', 'nearThigh~shin', 'nearUpperArm~elbow', 'nearUpperArm~forearm', 'nearShoulder~elbow', 'nearShoulder~forearm' ] );
const pairKey = ( a, b ) => ( ATTACHED.has( `${a}~${b}` ) || HINGE.has( `${a}~${b}` ) ? `${a}~${b}` : `${b}~${a}` );

function sweep( comp, armSteps = 72, legSteps = 36 ) {
  const bad = [], fold = new Map();
  for ( let i = 0; i <= armSteps; i++ ) {
    for ( let j = 0; j <= legSteps; j++ ) {
      const armAngle = -Math.PI + 0.41 + i / armSteps * 2 * Math.PI, legAngle = j / legSteps * Math.PI;
      const { prims } = poseFigure( { armAngle, legAngle, armPivot: ARM_PIVOT, legPivot: LEG_PIVOT }, comp );
      for ( let a = 0; a < prims.length; a++ ) {
        for ( let b = a + 1; b < prims.length; b++ ) {
          const A = prims[ a ], B = prims[ b ];
          if ( A.group && A.group === B.group ) { continue; } // one rigid part
          if ( !A.group && !B.group && !/near(Thigh|UpperArm)/.test( A.id + B.id ) ) { continue; } // the body never moves
          const k = pairKey( A.id, B.id );
          if ( ATTACHED.has( k ) ) { continue; }
          const g = capsuleGap( A, B );
          if ( HINGE.has( k ) ) { if ( g < -0.5 ) { fold.set( k, Math.min( fold.get( k ) || 0, g ) ); } continue; }
          if ( g < -0.5 ) { bad.push( `${k} by ${( -g ).toFixed( 1 )} px at arm ${armAngle.toFixed( 2 )}, leg ${legAngle.toFixed( 2 )}` ); }
        }
      }
    }
  }
  return { bad, fold };
}

for ( const comp of COMPS ) {
  test( `no part passes through another over the model's ranges (camera ${comp ? `${comp.cx},${comp.cy},${comp.D}` : 'none'})`, () => {
    const { bad } = sweep( comp );
    assert.deepEqual( bad.slice( 0, 8 ), [], `${bad.length} intersecting pose-pairs` );
  } );
}

test( 'the parts that touch at rest are exactly the designed attachments', () => {
  const { prims } = poseFigure( { armAngle: -0.5, legAngle: 1.3175443221852239, armPivot: ARM_PIVOT, legPivot: LEG_PIVOT } );
  const st = prims.filter( p => !p.group );
  for ( let a = 0; a < st.length; a++ ) {
    for ( let b = a + 1; b < st.length; b++ ) {
      const g = capsuleGap( st[ a ], st[ b ] ), k = pairKey( st[ a ].id, st[ b ].id );
      if ( g < 0 ) { assert.ok( ATTACHED.has( k ), `${k} touch by ${( -g ).toFixed( 1 )} px but are not an attachment` ); }
    }
  }
} );

test( 'the swinging foot never sinks into the rug, the planted foot stands on it', () => {
  assert.ok( floorY( LEG_PIVOT ) <= RUG_TOP, `lowest reach ${floorY( LEG_PIVOT )} vs rug top ${RUG_TOP}` );
  for ( let j = 0; j <= 720; j++ ) {
    const m = limbAffine( LEG_PIVOT, j / 720 * Math.PI, LEG_FRAME );
    for ( const p of placePrims( LEG_LOCAL, m, LEG_LANE ) ) { assert.ok( Math.max( p.a[ 1 ] + p.ra, p.b[ 1 ] + p.rb ) <= RUG_TOP + 1e-9, `${p.id} at leg ${j / 720 * Math.PI}` ); }
  }
  const foot = STATIC.find( p => p.id === 'farFoot' );
  assert.ok( Math.abs( Math.max( foot.a[ 1 ] + foot.ra, foot.b[ 1 ] + foot.rb ) - RUG_TOP ) < 1e-9 );
} );

test( 'the figure stays in front of the wall, and clear of the skirting, sill and door casing, in every pose', () => {
  // wall furniture sticks out at most 18 px: door casing x 505..765, window and sill x 40..230, skirting below y 440
  const nearFurniture = ( x0, x1, y1 ) => ( x1 > 505 && x0 < 765 ) || ( x1 > 40 && x0 < 230 ) || y1 > 440;
  for ( let i = 0; i <= 36; i++ ) {
    for ( let j = 0; j <= 18; j++ ) {
      const { prims } = poseFigure( { armAngle: -Math.PI + 0.41 + i / 36 * 2 * Math.PI, legAngle: j / 18 * Math.PI, armPivot: ARM_PIVOT, legPivot: LEG_PIVOT } );
      for ( const p of prims ) {
        const r = Math.max( p.ra, p.rb ), back = Math.min( p.a[ 2 ] - p.ra, p.b[ 2 ] - p.rb );
        const x0 = Math.min( p.a[ 0 ], p.b[ 0 ] ) - r, x1 = Math.max( p.a[ 0 ], p.b[ 0 ] ) + r, y1 = Math.max( p.a[ 1 ], p.b[ 1 ] ) + r;
        const y0 = Math.min( p.a[ 1 ], p.b[ 1 ] ) - r, nearKnob = x1 > 530 && x0 < 567 && y1 > 240 && y0 < 300; // brass knob and escutcheon, 31 px out
        const limit = nearKnob ? Z_WALL + 31 : nearFurniture( x0, x1, y1 ) ? WALL_FURNITURE_FRONT : Z_WALL;
        assert.ok( back > limit, `${p.id} reaches z ${back.toFixed( 1 )} (limit ${limit})` );
      }
    }
  }
} );

test( 'the index fingertip is the model finger point (Arm.fingerVector in the arm image frame)', () => {
  const idx = ARM_LOCAL.find( p => p.id === 'index' );
  const d = Math.hypot( FINGER_LOCAL[ 0 ] - idx.b[ 0 ], FINGER_LOCAL[ 1 ] - idx.b[ 1 ] );
  assert.ok( Math.abs( d - idx.rb ) < 1e-9, `tip surface ${d} vs radius ${idx.rb}` );
  assert.ok( Math.abs( FINGER_LOCAL[ 0 ] - 111.8 ) < 0.1 && Math.abs( FINGER_LOCAL[ 1 ] - 10.86 ) < 0.1 );
} );

test( 'the figure covers the model body outline where electrons live (>= 85 %), and the electron source on the sole', () => {
  const body = [ [ 422.2, 455.4 ], [ 403.1, 424.6 ], [ 379.7, 328.4 ], [ 357.5, 335.2 ], [ 309.4, 448.6 ], [ 322.4, 473.9 ], [ 284.1, 461.5 ], [ 327.9, 342 ], [ 281.7, 296.3 ], [ 286.6, 202.7 ], [ 318.7, 147.8 ], [ 349.5, 118.8 ], [ 387.1, 110.2 ], [ 407.4, 75.1 ], [ 425.9, 75.1 ], [ 439.5, 85.5 ], [ 433.9, 118.2 ], [ 421, 126.2 ], [ 403.7, 128.1 ], [ 393.2, 142.3 ], [ 408, 171.2 ], [ 423.4, 221.1 ], [ 487.6, 217.5 ], [ 485.7, 228.5 ], [ 432.1, 240.3 ], [ 392, 224.2 ], [ 390.8, 280.9 ], [ 404.3, 319.2 ], [ 414.8, 404.2 ], [ 435.2, 433.2 ], [ 464.1, 433.8 ] ]; // JohnTravoltageModel.bodyVertices (rounded)
  const inside = ( x, y ) => { let c = false; for ( let i = 0, j = body.length - 1; i < body.length; j = i++ ) { const [ xi, yi ] = body[ i ], [ xj, yj ] = body[ j ]; if ( ( yi > y ) !== ( yj > y ) && x < ( xj - xi ) * ( y - yi ) / ( yj - yi ) + xi ) { c = !c; } } return c; };
  const { prims } = poseFigure( { armAngle: 0.1, legAngle: 1.3175443221852239, armPivot: ARM_PIVOT, legPivot: LEG_PIVOT } ); // rest frame of the body outline
  let n = 0, cov = 0;
  for ( let x = 270; x < 500; x += 2 ) { for ( let y = 60; y < 480; y += 2 ) { if ( inside( x, y ) ) { n++; if ( surfaceAt( prims, x, y ).inside ) { cov++; } } } }
  assert.ok( cov / n >= 0.85, `coverage ${( cov / n * 100 ).toFixed( 1 )} %` );
  for ( const [ x, y ] of [ [ 424.06, 452.29 ], [ 428.7, 448.9 ], [ 433.31, 445.51 ] ] ) { assert.ok( surfaceAt( prims, x, y ).inside, `electron source ${x},${y}` ); }
} );

test( 'no body electron is drawn in the air: every place of the body region (outline minus the leg and arm boxes) is on the static figure or within 3 px of it', async () => {
  const { LEG_BOX, ARM_BOX } = await import( '../../../scenes/john-travoltage/derive.mjs' );
  const body = [ [ 422.2, 455.4 ], [ 403.1, 424.6 ], [ 379.7, 328.4 ], [ 357.5, 335.2 ], [ 309.4, 448.6 ], [ 322.4, 473.9 ], [ 284.1, 461.5 ], [ 327.9, 342 ], [ 281.7, 296.3 ], [ 286.6, 202.7 ], [ 318.7, 147.8 ], [ 349.5, 118.8 ], [ 387.1, 110.2 ], [ 407.4, 75.1 ], [ 425.9, 75.1 ], [ 439.5, 85.5 ], [ 433.9, 118.2 ], [ 421, 126.2 ], [ 403.7, 128.1 ], [ 393.2, 142.3 ], [ 408, 171.2 ], [ 423.4, 221.1 ], [ 487.6, 217.5 ], [ 485.7, 228.5 ], [ 432.1, 240.3 ], [ 392, 224.2 ], [ 390.8, 280.9 ], [ 404.3, 319.2 ], [ 414.8, 404.2 ], [ 435.2, 433.2 ], [ 464.1, 433.8 ] ]; // JohnTravoltageModel.bodyVertices (rounded)
  const inside = ( x, y ) => { let c = false; for ( let i = 0, j = body.length - 1; i < body.length; j = i++ ) { const [ xi, yi ] = body[ i ], [ xj, yj ] = body[ j ]; if ( ( yi > y ) !== ( yj > y ) && x < ( xj - xi ) * ( y - yi ) / ( yj - yi ) + xi ) { c = !c; } } return c; };
  const inBox = ( b, x, y ) => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
  // a body electron is drawn at its model place whatever the limbs do; the thigh and upper arm only change depth, so any pose shows it
  for ( const [ armAngle, legAngle ] of [ [ 0.1, 1.3175443221852239 ], [ -1.9, 0 ], [ 3, Math.PI ] ] ) {
    const st = poseFigure( { armAngle, legAngle, armPivot: ARM_PIVOT, legPivot: LEG_PIVOT } ).prims.filter( p => !p.group );
    const far = [];
    for ( let x = 270; x < 500; x += 2 ) {
      for ( let y = 60; y < RUG_TOP; y += 2 ) { // below the rug top the photo's far shoe heel reaches into the 3D floor (outline to y 474)
        if ( !inside( x, y ) || inBox( LEG_BOX, x, y ) || inBox( ARM_BOX, x, y ) ) { continue; }
        const s = surfaceAt( st, x, y );
        if ( !s.inside && s.off > 3 ) { far.push( `${x},${y} (${s.off.toFixed( 1 )} px)` ); }
      }
    }
    assert.deepEqual( far.slice( 0, 6 ), [], `${far.length} body places float (arm ${armAngle}, leg ${legAngle})` );
  }
} );

test( 'pick outlines: closed loops around every limb part; the arm image centre (where V15 drags) is on the forearm', () => {
  const loops = primOutlines( ARM_LOCAL );
  assert.equal( loops.length, ARM_LOCAL.length );
  const inLoop = ( poly, x, y ) => { let c = false; for ( let i = 0, j = poly.length - 1; i < poly.length; j = i++ ) { const [ xi, yi ] = poly[ i ], [ xj, yj ] = poly[ j ]; if ( ( yi > y ) !== ( yj > y ) && x < ( xj - xi ) * ( y - yi ) / ( yj - yi ) + xi ) { c = !c; } } return c; };
  assert.ok( loops.some( l => inLoop( l, 56, 34 ) ), 'arm image centre (56, 34)' );
  for ( const p of [ ...ARM_LOCAL, ...LEG_LOCAL ] ) {
    const l = primOutlines( [ p ] )[ 0 ];
    assert.ok( inLoop( l, ( p.a[ 0 ] + p.b[ 0 ] ) / 2, ( p.a[ 1 ] + p.b[ 1 ] ) / 2 ), `${p.id} axis midpoint inside its outline` );
  }
} );
