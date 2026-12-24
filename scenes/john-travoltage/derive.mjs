// Pure functions of the john-travoltage scene that carry model meaning (truth.json `derived` rows):
// - where PhET draws an electron of the model (ElectronNode: the model keeps electrons of the leg and arm in the rest pose and the
//   view turns them with the limb, blended over the last 10 places the electron was in),
// - the fingertip the spark starts from (Arm.getFingerPosition),
// - the spark's zigzag (SparkNode: 10 steps, each turned at random by up to +-0.5 rad toward the knob; seeded here, never Math.random).
// john-travoltage 1.6 sources: model/Arm.js, model/Leg.js, view/ElectronNode.js, view/SparkNode.js.

/** ElectronNode region boxes (layout px): a leg box from (368.70, 332.01) 600 x 600, an arm box from (427.84, 154.03) to (558.13, 294.68). */
export const LEG_BOX = Object.freeze( { minX: 368.70275791624107, minY: 332.0122574055158, maxX: 368.70275791624107 + 600, maxY: 332.0122574055158 + 600 } );
export const ARM_BOX = Object.freeze( { minX: 427.83601359003404, minY: 154.03488108720273, maxX: 558.1263873159684, maxY: 294.67542468856175 } );

const rotateAbout = ( p, c, a ) => {
  const dx = p.x - c.x, dy = p.y - c.y, cs = Math.cos( a ), sn = Math.sin( a );
  return { x: dx * cs - dy * sn + c.x, y: dx * sn + dy * cs + c.y };
};

/**
 * Where PhET draws a model electron (layout px). `history` is the electron's list of the last regions ('leg' | 'arm' | 'body'),
 * as the view keeps it. An electron that was only in the body is drawn where the model has it; one that was in the leg (at least as
 * often as in the arm) is turned around the knee by the leg's change from its first angle, one in the arm around the elbow by the
 * arm's whole angle (PhET's own rule), and a mix is blended toward the model place by the share of 'body' entries.
 * @param {{x:number,y:number}} pos - model position
 * @param {string[]} history
 * @param {{ legAngle: number, legInitialAngle: number, legPivot: {x:number,y:number}, armAngle: number, armPivot: {x:number,y:number} }} limbs
 * @returns {{x:number,y:number}}
 */
export function electronDisplayPosition( pos, history, limbs ) {
  const h = history && history.length ? history : [ 'body' ];
  let leg = 0, arm = 0, body = 0;
  for ( const e of h ) { if ( e === 'leg' ) { leg++; } else if ( e === 'arm' ) { arm++; } else { body++; } }
  if ( body === h.length ) { return { x: pos.x, y: pos.y }; }
  const turned = leg >= arm ? rotateAbout( pos, limbs.legPivot, limbs.legAngle - limbs.legInitialAngle ) : rotateAbout( pos, limbs.armPivot, limbs.armAngle );
  if ( ( leg >= arm ? leg : arm ) === h.length ) { return turned; }
  const f = body / h.length; // Vector2.blend( a, b, ratio ) = a + ( b - a ) * ratio
  return { x: turned.x + ( pos.x - turned.x ) * f, y: turned.y + ( pos.y - turned.y ) * f };
}

/**
 * The fingertip (layout px): Arm.getFingerPosition = fingerVector turned by the arm angle, from the elbow pivot.
 * @param {{x:number,y:number}} pivot @param {{x:number,y:number}} fingerVector @param {number} armAngle
 */
export function fingerPosition( pivot, fingerVector, armAngle ) {
  const cs = Math.cos( armAngle ), sn = Math.sin( armAngle );
  return { x: pivot.x + fingerVector.x * cs - fingerVector.y * sn, y: pivot.y + fingerVector.x * sn + fingerVector.y * cs };
}

/** Small seeded generator (mulberry32): the zigzag must not touch the page's Math.random. @param {number} seed */
function seeded( seed ) {
  let a = seed >>> 0;
  return () => {
    a = ( a + 0x6D2B79F5 ) >>> 0;
    let t = a;
    t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
    t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
    return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;
  };
}

/**
 * The spark's path as PhET draws it (SparkNode): `segments` steps from the fingertip, each as long as the straight distance divided by
 * `segments`, aimed at the knob and turned by a random angle in [-0.5, 0.5) rad; the last step ends on the knob.
 * @param {{x:number,y:number}} start @param {{x:number,y:number}} end @param {number} seed @param {number} [segments]
 * @returns {{x:number,y:number}[]} segments + 1 points
 */
export function sparkPath( start, end, seed, segments = 10 ) {
  const rnd = seeded( seed );
  const pts = [ { x: start.x, y: start.y } ];
  const total = Math.hypot( end.x - start.x, end.y - start.y );
  const step = total / segments;
  let p = { x: start.x, y: start.y };
  for ( let i = 0; i < segments; i++ ) {
    if ( i === segments - 1 ) { p = { x: end.x, y: end.y }; }
    else {
      const dx = end.x - p.x, dy = end.y - p.y, d = Math.hypot( dx, dy ) || 1;
      const a = rnd() - 0.5, cs = Math.cos( a ), sn = Math.sin( a );
      const ux = dx / d * step, uy = dy / d * step;
      p = { x: p.x + ux * cs - uy * sn, y: p.y + ux * sn + uy * cs };
    }
    pts.push( p );
  }
  return pts;
}
