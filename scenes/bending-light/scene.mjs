// bending-light as real objects on a lab bench: a laser pointer, slabs of water / glass, polished glass prisms. The PhET 2D
// sim keeps drawing everything that carries the physics ON TOP of this scene (the display is transparent): rays, wave fronts,
// normal line, protractor, intensity meter, sensors and every control. This scene replaces only the pictures of the media
// (colour = the model's own medium colour), of the laser and of the prisms (outline = the model's own prism shapes).
// Read-only: the scene never writes the model. See truth.json for the nodes, derive.mjs for the prism outline.
//
// Frames. Every object is built in the layout pixels of a 2D node (x right, y down, z toward the viewer) and placed by `place`,
// which does what kit.follow does PLUS a depth lane: an object whose 2D-art plane (its local z = 0) lies at world depth `z`
// is scaled about the display centre by (D - z) / D, so that plane projects exactly onto the 2D node (the camera is the kit's fixed
// perspective, D = H / (2 tan(fov / 2))) while the object keeps its own depth. Objects therefore never touch each other (each has
// its own lane) and still sit on the 2D art to the pixel, at every window size.
import {
  Group, Mesh, Color, Matrix4, Vector2, Shape, ExtrudeGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, LatheGeometry,
  BufferGeometry, Float32BufferAttribute, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PMREMGenerator, DoubleSide,
  CanvasTexture, SRGBColorSpace
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { prismOutline } from './derive.mjs';
import { readPrisms } from './model-access.mjs';
import { laneElements } from './lane.mjs';

const BIG = 4000;       // half extent of the media slabs (layout px): far past every edge of the display
const INTERFACE_Y = 252.5; // layout y of the model's interface (model y = 0): the 2D media meet here
// Laser, from the 2D art (node-local px, origin = the emitting tip, the body extends to -x, 31 px across)
const LASER = { r: 15.5, bodyFrom: -82, bodyTo: -11, nozzleR: 13, nozzleFrom: -13, button: { x: -29, r: 12 }, knob: { from: -101, to: -87.6, r: 8.4, neckR: 3.3 } };
const MEDIA_Z = -26;    // front plane of the water / glass slabs (the laser barrel reaches z = -15.5)
const PRISM = { thick: 14, bevel: 2.2, pitch: 18, laneTop: -22, laneDepth: 170, envZ: -236 };
// A lane at layout depth z is drawn scaled by k = 1 + |z| / 1452 (lane.mjs: s is proportional to the display height, so k does not depend on the window),
// at most 1.13 for the deepest lane: a prism of thickness t needs t * 1.14 < pitch - 1 to keep clear of its neighbour in every lane.
const LANE_K = 1.14;
const white = c => Math.min( c.r, c.g, c.b ) > 0.985;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

export default {
  create( kit ) {
    const T = kit.tokens;
    const idx = kit.screenIndex;
    const prismsScreen = idx === 1;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      glass: C( T.scene.material.glass.color ), red: C( T.physics.positive ), brass: C( T.physics.insulator ), text: C( T.text )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const fov = T.scene.view.fov;
    const view = kit.node( 'view' );

    // ---- environment and light rig (restored in dispose) -------------------------------------------------------------
    const kitWorld = window.__bsshsKit && window.__bsshsKit.world;
    let envTarget = null;
    const rig = [];
    if ( kitWorld ) {
      const pm = new PMREMGenerator( kitWorld.renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      kitWorld.scene.environment = envTarget.texture;
      kitWorld.scene.environmentIntensity = 0.5;
      pm.dispose();
      for ( const l of kitWorld.scene.children ) {
        if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.5; }
        else if ( l.isDirectionalLight ) {
          rig.push( [ l, l.intensity, l.position.clone() ] );
          l.intensity *= l.castShadow ? 0.85 : 0.35;
          if ( l.castShadow ) { l.position.set( -0.1, 0.22, 1 ).multiplyScalar( 600 ); l.shadow.radius = 4; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.5; }
        }
      }
    }

    // ---- placing: node matrix + depth lane ---------------------------------------------------------------------------
    const m4 = new Matrix4();
    /** Puts `g` (built in the layout pixels of `node`) on the node's 2D art, its local z = 0 plane at layout depth `z` (see lane.mjs). */
    const place = ( g, node, z ) => {
      const G = node.getLocalToGlobalMatrix();
      m4.set( ...laneElements( { m00: G.m00(), m01: G.m01(), m02: G.m02(), m10: G.m10(), m11: G.m11(), m12: G.m12() }, kit.view.W, kit.view.H, fov, z ) );
      g.matrixAutoUpdate = false;
      g.matrix.copy( m4 );
      g.matrixWorldNeedsUpdate = true;
    };
    const placed = [];
    const frame = ( nodeId, z ) => { const g = new Group(); placed.push( { g, node: kit.node( nodeId ), z } ); kit.add( g ); return g; };

    // ---- materials ---------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      barrel: phys( col.metal, { metalness: 0.9, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.25, envMapIntensity: 1.25 } ),
      nozzle: phys( col.metal.clone().lerp( col.rubber, 0.25 ), { metalness: 0.85, roughness: 0.38, envMapIntensity: 1.1 } ),
      grip: phys( col.rubber, { roughness: 0.55, metalness: 0.1, clearcoat: 0.3 } ),
      shaft: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.2 } ),
      brass: phys( col.brass, { metalness: 0.7, roughness: 0.36, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.1 } ),
      button: phys( col.red, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, emissive: col.red, emissiveIntensity: 0.06, envMapIntensity: 0.8 } ),
      waterline: phys( col.plastic, { roughness: 0.2, transparent: true, opacity: 0.55, emissive: col.plastic, emissiveIntensity: 0.3, depthWrite: false } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const add = ( parent, geo, material, x = 0, y = 0, z = 0, cast = true, recv = true ) => {
      const o = shadowed( new Mesh( own( geo ), material ), cast, recv ); o.position.set( x, y, z ); parent.add( o ); return o;
    };
    const alongX = g => { g.rotateZ( Math.PI / 2 ); return g; };
    const alongZ = g => { g.rotateX( Math.PI / 2 ); return g; };
    /** Body of revolution around the x axis from a profile [ [ x, r ], ... ] (x grows along +x). */
    const turned = pts => new LatheGeometry( pts.map( ( [ x, r ] ) => new Vector2( r, x ) ), 40 ).rotateZ( -Math.PI / 2 );
    const roundedCap = ( from, to, r, rr ) => { // a short rounded cylinder: [ x, r ] profile
      const p = [ [ from, 0 ], [ from, r - rr ] ];
      for ( let i = 1; i <= 5; i++ ) { const a = i / 5 * Math.PI / 2; p.push( [ from + rr - rr * Math.cos( a ), r - rr + rr * Math.sin( a ) ] ); }
      for ( let i = 0; i <= 5; i++ ) { const a = i / 5 * Math.PI / 2; p.push( [ to - rr + rr * Math.sin( a ), r - rr + rr * Math.cos( a ) ] ); }
      p.push( [ to, 0 ] );
      return p;
    };

    // ---- media slabs: the model's own colour (flat, so rays read exactly as in 2D), a depth fade and a glass sheen ---------
    const glareTexture = ( () => {
      const c = document.createElement( 'canvas' ); c.width = 256; c.height = 64;
      const g = c.getContext( '2d' ), gr = g.createLinearGradient( 0, 0, 256, 0 );
      gr.addColorStop( 0, withAlpha( col.plastic, 0 ) ); gr.addColorStop( 0.5, withAlpha( col.plastic, 0.42 ) ); gr.addColorStop( 1, withAlpha( col.plastic, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, 256, 64 );
      const v = g.createLinearGradient( 0, 0, 0, 64 ); // fade the streak out toward its long edges
      v.addColorStop( 0, withAlpha( col.plastic, 0 ) ); v.addColorStop( 0.5, withAlpha( col.plastic, 1 ) ); v.addColorStop( 1, withAlpha( col.plastic, 0 ) );
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = v; g.fillRect( 0, 0, 256, 64 );
      const t = own( new CanvasTexture( c ) ); t.colorSpace = SRGBColorSpace; return t;
    } )();
    const FADE = [ [ 0, 0.1 ], [ 10, 0.05 ], [ 45, 0 ], [ 220, -0.05 ], [ 800, -0.1 ], [ BIG, -0.12 ] ]; // [ distance from the edge (px), light(+) / dark(-) mix ]
    /** A slab front: x0..x1, from `edgeY` away by `sign` * BIG (sign +1 below, -1 above). Vertex colours carry the fade. */
    const makeSlab = ( x0, x1, edgeY, sign, material ) => {
      const g = new Group(), pos = [], idx2 = [];
      FADE.forEach( ( [ d ], i ) => { const y = edgeY + sign * d; pos.push( x0, y, 0, x1, y, 0 ); if ( i ) { const a = 2 * ( i - 1 ); idx2.push( a, a + 1, a + 2, a + 1, a + 3, a + 2 ); } } );
      const geo = own( new BufferGeometry() );
      geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
      geo.setAttribute( 'color', new Float32BufferAttribute( new Float32Array( pos.length ), 3 ) );
      geo.setIndex( sign > 0 ? idx2 : idx2.map( ( v, i, a ) => a[ i - ( i % 3 ) + ( 2 - ( i % 3 ) ) ] ) );
      const body = new Mesh( geo, material ); body.userData.noPick = true; g.add( body );
      const glare = new Mesh( own( new PlaneGeometry( 520, 48 ) ), own( new MeshBasicMaterial( { map: glareTexture, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false } ) ) );
      glare.userData.noPick = true; glare.position.set( 250, edgeY + sign * 110, 0.1 ); glare.rotation.z = sign * 0.22; // stays clear of the water line (lowest corner 29 px away) glare.renderOrder = 4; g.add( glare );
      return { g, body, glare, geo };
    };
    const slabMat = () => own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false, side: DoubleSide } ) );
    /** The model's colour of a medium (`name` + R, G, B reads); white means air-like: the slab is not drawn. */
    const modelColor = name => new Color().setRGB( kit.read( `${name}R` ) / 255, kit.read( `${name}G` ) / 255, kit.read( `${name}B` ) / 255, SRGBColorSpace );
    const paint = ( s, c ) => {
      const clear = white( c ), cc = s.geo.attributes.color, tmp = new Color();
      s.body.visible = !clear; s.glare.visible = !clear && !s.noGlare;
      if ( clear ) { return; }
      s.material.color.setRGB( 1, 1, 1 );
      FADE.forEach( ( [ , mix ], i ) => { tmp.copy( c ).lerp( mix >= 0 ? col.plastic : col.rubber, Math.abs( mix ) ); cc.setXYZ( 2 * i, tmp.r, tmp.g, tmp.b ); cc.setXYZ( 2 * i + 1, tmp.r, tmp.g, tmp.b ); } );
      cc.needsUpdate = true;
    };
    const slabs = [];
    if ( !prismsScreen ) {
      for ( const [ id, name, sign ] of [ [ 'topMedium', 'top', -1 ], [ 'bottomMedium', 'bottom', 1 ] ] ) {
        const g = frame( id, MEDIA_Z ), material = slabMat(), s = makeSlab( -BIG, BIG, INTERFACE_Y, sign, material );
        s.material = material; s.name = name; g.add( s.g ); slabs.push( s );
        kit.register( id, g, { anchor: [ 0, 0, 0 ] } );
      }
      // the water line: a thin bright edge exactly on the model's interface
      const nb = kit.node( 'interface' ).localBounds, gi = frame( 'interface', MEDIA_Z + 1.4 ); // the bead rests ON the slab front (radius 1.3), it does not sink into it
      add( gi, alongX( new CylinderGeometry( 1.3, 1.3, BIG * 2, 12 ) ), mat.waterline, 0, INTERFACE_Y, 0, false, false ).userData.noPick = true;
      kit.register( 'interface', gi, { anchor: [ ( nb.minX + nb.maxX ) / 2, ( nb.minY + nb.maxY ) / 2, 0 ] } );
    }
    else {
      const nb = kit.node( 'environment' ).localBounds, g = frame( 'environment', PRISM.envZ ), material = slabMat();
      // the environment fills the stage rectangle of the 2D art: a slab of that medium behind the prisms
      const s = makeSlab( nb.minX, nb.maxX, nb.minY, 1, material );
      s.material = material; s.name = 'env';
      s.geo.attributes.position.array.forEach( ( v, i, a ) => { if ( i % 3 === 1 && v > nb.maxY ) { a[ i ] = nb.maxY; } } ); // clip to the rectangle's bottom
      s.noGlare = true; g.add( s.g ); slabs.push( s );
      kit.register( 'environment', g, { anchor: [ 0, 0, 0 ] } );
    }

    // ---- laser pointer -------------------------------------------------------------------------------------------------
    const laser = frame( 'laserBody', 0 );
    const L = LASER;
    add( laser, alongX( new CylinderGeometry( L.r, L.r, L.bodyTo - L.bodyFrom, 56 ) ), mat.barrel, ( L.bodyFrom + L.bodyTo ) / 2 );
    add( laser, alongX( new CylinderGeometry( L.r + 0.3, L.r + 0.3, 3.5, 56 ) ), mat.grip, L.bodyFrom + 1.75 );
    add( laser, alongX( new CylinderGeometry( L.r + 0.3, L.r + 0.3, 3, 56 ) ), mat.grip, L.bodyTo - 1.5 );
    add( laser, alongX( new CylinderGeometry( L.nozzleR, L.nozzleR, -L.nozzleFrom, 48 ) ), mat.nozzle, L.nozzleFrom / 2 );
    // red button: rubber bezel + glossy dome that lights up when the laser is on
    add( laser, alongZ( new CylinderGeometry( L.button.r + 1.4, L.button.r + 1.4, 12, 40 ) ), mat.grip, L.button.x, 0, L.r - 4.5 ); // sunk into the barrel so no gap shows at its rim
    add( laser, new SphereGeometry( L.button.r - 0.4, 36, 18 ), mat.button, L.button.x, 0, L.r + 0.6 ).scale.set( 1, 1, 0.55 );
    if ( prismsScreen ) { // the brass rotation knob at the back with its neck (the drag handle of the 2D art)
      add( laser, alongX( new CylinderGeometry( L.knob.neckR, L.knob.neckR, L.bodyFrom - L.knob.to + 0.6, 24 ) ), mat.shaft, ( L.bodyFrom + L.knob.to ) / 2 );
      add( laser, turned( roundedCap( L.knob.from, L.knob.to, L.knob.r, 2.2 ) ), mat.brass );
    }
    // contact shadow (bench screens): a small see-through plane behind the laser, riding with it, that only shows the laser's shadow (a full-screen
    // catcher costs a shadow lookup per pixel). Not on the Prisms screen: there everything floats over one flat backdrop and a shadow far behind would look like a smudge.
    if ( !prismsScreen ) {
      const m = new Mesh( own( new PlaneGeometry( 200, 90 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.14 } ) ) );
      m.position.set( -41, 0, MEDIA_Z + 1.5 ); m.receiveShadow = true; m.userData.noPick = true; m.renderOrder = 6; laser.add( m );
    }
    const lb = kit.node( 'laserBody' ).localBounds;
    kit.register( 'laser', laser, { anchor: [ ( lb.minX + lb.maxX ) / 2, ( lb.minY + lb.maxY ) / 2, 0 ], draggable: true, node: 'laserBody' } );

    // ---- prisms (Prisms screen): one slot per model prism, each in its own depth lane, newest in front ---------------------
    const prismsRoot = new Group();
    const slots = [];
    let prismCount = 0;
    const prismMat = phys( col.glass, { metalness: 0, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false, emissive: col.glass, emissiveIntensity: 0.12 } );
    const knobGeo = { shaft: own( alongX( new CylinderGeometry( 1.9, 1.9, 6, 16 ) ).translate( 1.5, 0, 0 ) ), cap: own( turned( roundedCap( 3.4, 11.2, 5, 1.6 ) ) ) };
    if ( prismsScreen ) {
      kit.add( prismsRoot );
      kit.register( 'prisms', prismsRoot, { anchor: [ 0, 0, 0 ], value: () => prismCount } );
    }
    const newSlot = () => {
      const g = new Group(); prismsRoot.add( g );
      const slot = { g, body: null, knob: null, sig: '', z: 0 };
      slots.push( slot );
      placed.push( { g, node: view, z: 0, slot } );
      return slot;
    };
    const dropSlot = slot => {
      const i = placed.findIndex( p => p.slot === slot ); if ( i >= 0 ) { placed.splice( i, 1 ); }
      if ( slot.body ) { slot.body.geometry.dispose(); }
      prismsRoot.remove( slot.g );
    };
    const buildSlot = ( slot, data, map, thick ) => {
      const o = prismOutline( data, 40 );
      const px = q => ( { x: map.x0 + map.kx * q.x, y: map.y0 + map.ky * q.y } );
      const b = Math.min( PRISM.bevel, thick / 4 ), depth = Math.max( 0.5, thick - 2 * b );
      const shape = new Shape( o.points.map( q => { const p = px( q ); return new Vector2( p.x, p.y ); } ) );
      const geo = new ExtrudeGeometry( shape, { depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 1, steps: 1 } );
      geo.translate( 0, 0, -depth ); // the widest outline (the polygon itself) lies in the front plane z = 0
      if ( slot.body ) { slot.body.geometry.dispose(); slot.g.remove( slot.body ); }
      slot.body = shadowed( new Mesh( geo, prismMat ), false, true );
      slot.g.add( slot.body );
      if ( slot.knob ) { slot.g.remove( slot.knob ); slot.knob = null; }
      if ( o.reference ) { // the rotation knob sits on the reference vertex, pointing away from the prism's centre
        const v = px( o.reference ), c = px( o.centroid ), dx = v.x - c.x, dy = v.y - c.y, h = Math.hypot( dx, dy ) || 1;
        const kg = new Group(), s = Math.min( 1, ( thick - 0.5 ) / 10 );
        kg.position.set( v.x, v.y, -depth / 2 ); kg.rotation.z = Math.atan2( dy, dx );
        for ( const [ geoK, m ] of [ [ knobGeo.shaft, mat.shaft ], [ knobGeo.cap, mat.brass ] ] ) { const mesh = shadowed( new Mesh( geoK, m ) ); mesh.scale.set( 1, s, s ); kg.add( mesh ); }
        void h;
        slot.g.add( kg ); slot.knob = kg;
      }
    };

    // ---- per-frame -----------------------------------------------------------------------------------------------------
    return {
      update( k ) {
        for ( const s of slabs ) { paint( s, modelColor( s.name ) ); }
        mat.button.emissiveIntensity = k.read( 'laserOn' ) ? 0.95 : 0.06;
        if ( prismsScreen ) {
          const data = readPrisms( idx );
          if ( data ) {
            const K = data.prisms.length;
            prismCount = K;
            const pitch = K > 1 ? Math.min( PRISM.pitch, PRISM.laneDepth / ( K - 1 ) ) : PRISM.pitch;
            const thick = Math.max( 2.4, Math.min( PRISM.thick, ( pitch - 1 ) / LANE_K ) );
            while ( slots.length < K ) { newSlot(); }
            while ( slots.length > K ) { dropSlot( slots.pop() ); }
            data.prisms.forEach( ( p, i ) => {
              const slot = slots[ i ];
              const sig = [ p.type, ...( p.points || [] ).flatMap( q => [ q.x, q.y ] ), p.position.x, p.position.y, p.radius, thick, data.map.x0, data.map.y0, data.map.kx ].map( v => ( typeof v === 'number' ? v.toExponential( 6 ) : v ) ).join( ',' );
              if ( sig !== slot.sig ) { buildSlot( slot, p, data.map, thick ); slot.sig = sig; }
              placed.find( e => e.slot === slot ).z = PRISM.laneTop - ( K - 1 - i ) * pitch;
            } );
            prismMat.color.setRGB( k.read( 'prismR' ) / 255, k.read( 'prismG' ) / 255, k.read( 'prismB' ) / 255, SRGBColorSpace );
            prismMat.emissive.copy( prismMat.color );
          }
        }
        for ( const p of placed ) { place( p.g, p.node, p.z ); }
      },
      dispose() {
        if ( kitWorld ) { kitWorld.scene.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const s of slots ) { if ( s.body ) { s.body.geometry.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
