// 「반사와 브루스터각」 screen in 3D: a glass block filling the 2D diagram's lower half (the 2D medium, so 「매질」 points at it), a lamp head on a goniometer arm
// that turns about the point of incidence, and the incident, reflected and refracted rays in the plane of incidence with their
// polarization marks: p (field in the plane of incidence) as double arrows across the ray in that plane, s (field perpendicular
// to it) as double arrows standing out of the plane, which is what the 2D diagram's dots mean. World units are layout px of the
// sim's ray diagram node (kit.follow); the stage flips y up. Read-only: θ₁, θ₂, Rₛ, Rₚ, R and the light type are read from the
// model (kit.read); ray directions and mark sizes come from derive.mjs (rayGeometry, rayFields), ray shades follow the 2D diagram.
// The block is the 2D medium rectangle (x 0..540, y 190..380 of the diagram) with its top-left corner bevelled: at θ₁ = 89° the lamp head
// (r 23, centre 186.5 px from the point of incidence) sits at x ≈ 84, so a full rectangle would swallow it; the bevelled face clears it.
import {
  Group, Mesh, Vector3, Shape, ExtrudeGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, MeshStandardMaterial,
  MeshPhysicalMaterial, LineSegments, LineBasicMaterial, BufferGeometry, Float32BufferAttribute
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStudio, shearStage, colorOfPaint } from './studio.mjs';
import { rayGeometry, rayFields } from './derive.mjs';

// ---- diagram geometry in the ray diagram node's coordinates (layout px, y DOWN); mirrors RayDiagramNode.ts of the sim -------------
const ORIGIN = { x: 270, y: 190 }, RAY_LENGTH = 170, RAY_R = 3.5, MARK_FRACTIONS = [ 0.3, 0.55, 0.8 ];
const BLOCK = { x0: 0, x1: 540, top: 190, bottom: 380, bevelX: 116, halfDepth: 40 }; // the 2D medium rectangle (RayDiagramNode WIDTH × lower half);
                                            // top-left corner cut from (bevelX, top) to (x0, bottom): the lamp head at θ₁ = 89° clears it by ≥ 3 px
const TABLE = 380;                          // table top = the block's bottom face (the 2D medium's bottom edge)
const LAMP_R = 23;                          // lamp head radius (the 2D press area is a circle of 28 around the lamp's origin)
const ARM_Z = -52;                          // goniometer arm plane, behind the block's back face (z = -40)
const NORMAL = { y0: 32, y1: 366 };         // dashed normal; starts below the lamp head at θ₁ = 0
const SHEAR = { x: 0.12, y: -0.16 };
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

/** 2D ray shade of RayDiagramNode (opacity 0.15 … 1 with √power, 0 when there is no light). */
const rayShade = power => ( power < 1e-6 ? 0 : 0.15 + 0.85 * Math.sqrt( Math.min( 1, power ) ) );

export function createReflection( kit ) {
  const root = new Group(); kit.follow( root, 'diagram' );
  const stage = shearStage( root, SHEAR );
  const S = stage.group;
  const st = createStudio( kit, { parent: S, floorY: TABLE, centerX: ORIGIN.x, poolSize: [ 1300, 700 ], poolZ: -40 } );
  const { col, mat, own, mesh, blob, pane, glow } = st;
  const beamColor = colorOfPaint( kit.node( 'incidentLine' ).stroke, col.light );
  const markColor = col.text;

  // ---- glass block: the 2D medium (whole lower half of the diagram), standing on the table; the refracted ray ends inside it as in 2D --
  const bev = 1.2;
  const dShape = new Shape();
  dShape.moveTo( BLOCK.bevelX + bev, -BLOCK.top - bev );
  dShape.lineTo( BLOCK.x1 - bev, -BLOCK.top - bev );
  dShape.lineTo( BLOCK.x1 - bev, -BLOCK.bottom + bev );
  dShape.lineTo( BLOCK.x0 + bev, -BLOCK.bottom + bev );
  dShape.lineTo( BLOCK.bevelX + bev, -BLOCK.top - bev );
  const dGeo = new ExtrudeGeometry( dShape, { depth: 2 * BLOCK.halfDepth - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 } );
  dGeo.translate( 0, 0, -BLOCK.halfDepth + bev );
  const glassMat = own( new MeshPhysicalMaterial( { color: col.glass, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false } ) );
  const block = new Mesh( own( dGeo ), glassMat ); block.name = 'block'; block.renderOrder = 7; block.castShadow = false; block.receiveShadow = false; S.add( block );
  let mediumShade = 0;
  kit.register( 'medium', block, { anchor: [ ORIGIN.x, -ORIGIN.y, 0 ], value: () => mediumShade } );
  blob( ( BLOCK.x0 + BLOCK.x1 ) / 2, 0, ( BLOCK.x1 - BLOCK.x0 ) / 2 + 30, BLOCK.halfDepth + 26, 0.6 );
  { // the block's edges: clear glass on a pale studio backdrop needs them to read as a solid (front and back outline, four depth edges)
    const c = [ [ BLOCK.bevelX, -BLOCK.top ], [ BLOCK.x1, -BLOCK.top ], [ BLOCK.x1, -BLOCK.bottom ], [ BLOCK.x0, -BLOCK.bottom ] ], h = BLOCK.halfDepth, p = [];
    c.forEach( ( q, i ) => { const n = c[ ( i + 1 ) % 4 ]; for ( const z of [ h, -h ] ) { p.push( q[ 0 ], q[ 1 ], z, n[ 0 ], n[ 1 ], z ); } p.push( q[ 0 ], q[ 1 ], h, q[ 0 ], q[ 1 ], -h ); } );
    const g = new BufferGeometry(); g.setAttribute( 'position', new Float32BufferAttribute( p, 3 ) );
    const edges = new LineSegments( own( g ), own( new LineBasicMaterial( { color: col.text, transparent: true, opacity: 0.32, depthWrite: false } ) ) );
    edges.name = 'blockEdges'; edges.renderOrder = 8; edges.userData.noPick = true; S.add( edges ); }
  // ---- dashed normal through the point of incidence ----------------------------------------------------------------------------
  const normalMat = own( new MeshStandardMaterial( { color: col.text, roughness: 0.6 } ) );
  for ( let y = NORMAL.y0; y < NORMAL.y1; y += 14 ) {
    const len = Math.min( 8, NORMAL.y1 - y );
    const d = mesh( new CylinderGeometry( 0.9, 0.9, len, 8 ), normalMat, S, L( ORIGIN.x, y + len / 2 ) ); d.castShadow = false; d.userData.noPick = true;
  }

  // ---- goniometer: hub behind the block on a post, arm in the plane z = ARM_Z, stub forward into the lamp head --------------------
  { const post = mesh( new CylinderGeometry( 4, 4, TABLE - ORIGIN.y, 20 ), mat.chrome, S, L( ORIGIN.x, ( TABLE + ORIGIN.y ) / 2, ARM_Z ) ); post.name = 'post';
    mesh( new CylinderGeometry( 9, 10, 5, 32 ), mat.paint, S, L( ORIGIN.x, TABLE - 2.5, ARM_Z ) ).name = 'postFoot'; // r 10: stays behind the block's back face (z = -40)
    const hub = mesh( new CylinderGeometry( 7, 7, 10, 32 ), mat.chrome, S, L( ORIGIN.x, ORIGIN.y, ARM_Z ) ); hub.rotation.x = Math.PI / 2; hub.name = 'hub';
    blob( ORIGIN.x, ARM_Z, 40, 32, 0.8 ); }
  const arm = new Group(); arm.name = 'lampArm'; arm.position.copy( L( ORIGIN.x, ORIGIN.y, ARM_Z ) ); S.add( arm );
  const armBar = mesh( new RoundedBoxGeometry( 1, 8, 4, 1, 1.5 ), mat.alu, arm ); // stretched to the lamp distance each frame
  const armStub = mesh( new CylinderGeometry( 3, 3, 1, 16 ), mat.chrome, arm ); armStub.rotation.x = Math.PI / 2;
  const armCap = mesh( new SphereGeometry( 4.2, 16, 10 ), mat.chrome, arm );
  const armAnchor = [ 0, 0, -ARM_Z ];
  kit.register( 'lampArm', arm, { anchor: armAnchor } );

  // ---- lamp head: painted ball with a chrome bezel and the emitting lens toward the point of incidence ---------------------------
  const lamp = new Group(); lamp.name = 'lamp'; S.add( lamp );
  const head = mesh( new SphereGeometry( LAMP_R, 40, 28 ), mat.paint, lamp ); head.name = 'head';
  const bezel = mesh( new TorusGeometry( 10.5, 2.2, 12, 40 ), mat.chrome, lamp, new Vector3( LAMP_R - 3.2, 0, 0 ) ); bezel.rotation.y = Math.PI / 2;
  const lensMat = own( new MeshStandardMaterial( { color: beamColor, emissive: beamColor, emissiveIntensity: 1.4, roughness: 0.1 } ) );
  const lens = mesh( new CylinderGeometry( 9, 9, 1, 32 ), lensMat, lamp, new Vector3( LAMP_R - 2.4, 0, 0 ) ); lens.rotation.z = Math.PI / 2; lens.castShadow = false;
  const band = mesh( new TorusGeometry( LAMP_R - 0.4, 1, 8, 48 ), mat.chrome, lamp ); band.rotation.y = Math.PI / 2; band.position.x = -6;
  kit.register( 'lamp', lamp, { anchor: [ 8, 0, 0 ], draggable: true, node: 'lamp' } ); // anchor: the 2D lens circle (x = 8 in the lamp's frame)

  // ---- rays: core in the opaque pass (seen through the glass), additive glow, arrowhead, polarization marks -----------------------
  const markMat = own( new MeshStandardMaterial( { color: markColor, roughness: 0.45, metalness: 0.1 } ) );
  const shaftGeo = own( new CylinderGeometry( 1.15, 1.15, 1, 8 ) ), coneGeo = own( new ConeGeometry( 2.8, 5, 12 ) ), dotGeo = own( new SphereGeometry( 1, 14, 10 ) );
  /** A double arrow along local +y of its group (scaled to half-length h at set time). */
  const doubleArrow = parent => {
    const g = new Group(); parent.add( g );
    const shaft = new Mesh( shaftGeo, markMat ), c1 = new Mesh( coneGeo, markMat ), c2 = new Mesh( coneGeo, markMat );
    c2.rotation.z = Math.PI; g.add( shaft, c1, c2 );
    for ( const m of [ shaft, c1, c2 ] ) { m.castShadow = true; }
    return { g, set( h ) { g.visible = h > 0.5; const cone = h >= 6 ? 5 : 0; shaft.scale.y = Math.max( 0.01, 2 * h - 2 * cone * 0.6 ); c1.visible = c2.visible = cone > 0; c1.position.y = h - 2.5; c2.position.y = -h + 2.5; } };
  };
  const makeRay = id => {
    const g = new Group(); g.name = id; g.position.copy( L( ORIGIN.x, ORIGIN.y ) ); S.add( g );
    const coreMat = pane( beamColor, { emissive: beamColor, emissiveIntensity: 0.9, roughness: 0.3, opacity: 1 } );
    const coreGeo = new CylinderGeometry( RAY_R, RAY_R, RAY_LENGTH, 16, 1, true ); coreGeo.rotateZ( -Math.PI / 2 ); coreGeo.translate( RAY_LENGTH / 2, 0, 0 );
    const core = new Mesh( own( coreGeo ), coreMat ); core.renderOrder = 1; core.userData.noPick = true; g.add( core );
    const cap = new Mesh( own( new SphereGeometry( RAY_R, 16, 10 ) ), coreMat ); cap.position.x = RAY_LENGTH; cap.renderOrder = 1; cap.userData.noPick = true; g.add( cap );
    const haloGeo = new CylinderGeometry( 7.5, 7.5, RAY_LENGTH, 20, 1, true ); haloGeo.rotateZ( -Math.PI / 2 ); haloGeo.translate( RAY_LENGTH / 2, 0, 0 );
    const halo = new Mesh( own( haloGeo ), glow( beamColor, 0.3 ) ); halo.renderOrder = 9; halo.userData.noPick = true; g.add( halo );
    const head = new Mesh( own( new ConeGeometry( 10, 16, 24 ) ), coreMat ); head.renderOrder = 1; head.userData.noPick = true; g.add( head );
    const marks = MARK_FRACTIONS.map( () => {
      const holder = new Group(); g.add( holder );
      const pArrow = doubleArrow( holder ); // along local y of the ray: across it, in the plane of incidence
      const sHolder = new Group(); sHolder.rotation.x = Math.PI / 2; holder.add( sHolder ); const sArrow = doubleArrow( sHolder ); // along z
      const dot = new Mesh( dotGeo, markMat ); holder.add( dot );
      return { holder, pArrow, sArrow, dot };
    } );
    const ray = { g, core, cap, halo, head, coreMat, marks, shade: 0, power: 0, angle: 0 };
    kit.register( id, g, { anchor: [ RAY_LENGTH / 2, 0, 0 ] } );                         // V13: the 2D ray line's centre
    kit.register( `${id}Shade`, core, { anchor: [ RAY_LENGTH / 2, 0, 0 ], value: () => ray.shade } );
    return ray;
  };
  const rays = { incident: makeRay( 'incident' ), reflected: makeRay( 'reflected' ), refracted: makeRay( 'refracted' ) };
  kit.register( 'reflectedPower', rays.reflected.halo, { anchor: [ RAY_LENGTH / 2, 0, 0 ], value: () => rays.reflected.power } );
  kit.register( 'reflectedAngle', rays.reflected.cap, { anchor: [ 0, 0, 0 ], value: () => rays.reflected.angle } );

  /** @param ray @param dir unit vector the light travels along (stage, y up) @param incoming the ray ends at the point of incidence */
  const setRay = ( ray, dir, f, incoming ) => {
    const out = incoming ? { x: -dir.x, y: -dir.y } : dir; // the group's +x runs from the point of incidence outward
    ray.g.rotation.z = Math.atan2( out.y, out.x );
    ray.shade = rayShade( f.power ); ray.power = f.power;
    ray.coreMat.opacity = ray.shade; ray.halo.material.opacity = 0.3 * ray.shade;
    const lit = ray.shade > 0; ray.core.visible = ray.cap.visible = ray.halo.visible = ray.head.visible = lit;
    // arrowhead as in the 2D diagram: tip 10 px past the point 42 % along the ray (in the light's direction), 16 px long
    const midFrom = incoming ? RAY_LENGTH * ( 1 - 0.42 ) : RAY_LENGTH * 0.42, sense = incoming ? -1 : 1;
    ray.head.position.x = midFrom + sense * ( 10 - 8 ); ray.head.rotation.z = -sense * Math.PI / 2;
    ray.marks.forEach( ( m, i ) => {
      const fr = MARK_FRACTIONS[ i ];
      m.holder.position.x = incoming ? RAY_LENGTH * ( 1 - fr ) : RAY_LENGTH * fr;
      m.holder.visible = lit;
      m.pArrow.set( f.p > 0.03 ? 16 * f.p : 0 );
      m.sArrow.set( f.s > 0.03 ? 16 * f.s : 0 );
      m.dot.visible = f.s > 0.03; m.dot.scale.setScalar( 1.5 + 4.5 * f.s );
    } );
  };

  let last = performance.now();
  const lampNode = kit.node( 'lamp' );
  return {
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      stage.ease( k.mode === 'fixed' ? 1 : 0, dt );
      const theta1 = k.read( 'theta1' ) || 0, theta2 = k.read( 'theta2' ), Rs = k.read( 'Rs' ) || 0, Rp = k.read( 'Rp' ) || 0, n2 = k.read( 'n2' ) || 1;
      const light = k.read( 'light' ) || 'unpolarized';
      const g = rayGeometry( theta1, theta2 ), f = rayFields( light, Rs, Rp );
      setRay( rays.incident, g.incident, f.incident, true );
      setRay( rays.reflected, g.reflected, f.reflected, false );
      setRay( rays.refracted, g.refracted, f.refracted, false );
      rays.reflected.angle = Math.atan2( g.reflected.x, g.reflected.y ) * 180 / Math.PI; // from the upward normal
      // glass: a denser medium looks a little darker, the same cue as the 2D diagram (opacity 0.06 + 0.2 (n₂ - 1) / 1.5)
      mediumShade = 0.06 + 0.2 * ( n2 - 1 ) / 1.5;
      glassMat.opacity = 0.16 + 0.9 * mediumShade;
      // lamp head at the 2D lamp's own frame (its press area is a circle around that origin); the arm turns with it
      const t = lampNode.translation, rot = lampNode.rotation;
      lamp.position.set( t.x, -t.y, 0 ); lamp.rotation.z = -rot;
      const dx = t.x - ORIGIN.x, dy = -( t.y - ORIGIN.y ), d = Math.hypot( dx, dy );
      arm.rotation.z = Math.atan2( dy, dx );
      armBar.scale.x = Math.max( 1, d - 12 ); armBar.position.x = ( d - 12 ) / 2 + 6;
      armStub.scale.y = -ARM_Z - 12; armStub.position.set( d, 0, ( -ARM_Z - 12 ) / 2 );
      armCap.position.set( d, 0, 0 );
      armAnchor[ 0 ] = d - 8;
    },
    dispose() { st.dispose(); }
  };
}
