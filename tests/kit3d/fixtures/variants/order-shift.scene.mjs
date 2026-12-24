// Test fixture (mutation, kit round 11): the fixture scene, plus a kit box that lands 12 px up-left when the window was a tall (portrait)
// one just before: a result that depends on the size visited before (what V15 no-cover's order check must catch).
import { BoxGeometry, Group, Mesh } from 'three';

let last = null;
const onResize = () => {
  const size = `${innerWidth}x${innerHeight}`;
  if ( last && size === last.size ) { return; }
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( ui ) { ui.style.translate = last && last.tall && !( innerHeight > innerWidth * 1.15 ) ? '-12px -12px' : ''; }
  last = { size, tall: innerHeight > innerWidth * 1.15 };
};

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    if ( !last ) { onResize(); window.addEventListener( 'resize', onResize ); }
    return { update() {}, dispose() {} };
  }
};
