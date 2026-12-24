// Copyright 2026, bsshs-physics-sims contributors
// SPDX-License-Identifier: GPL-3.0-only

/**
 * Layout numbers, fonts and the few physically meaningful colors of the view. Fonts are stock PhetFont sizes (the
 * theme patch supplies the family); colors come from the design tokens (SimTokens, generated at staging time from
 * theme/tokens.json) or are computed from the wavelength.
 */

import Color from '../../../scenery/js/util/Color.js';
import PhetFont from '../../../scenery-phet/js/PhetFont.js';
import VisibleColor from '../../../scenery-phet/js/VisibleColor.js';
import bsshsPhotoelectric from '../bsshsPhotoelectric.js';
import SimTokens from './SimTokens.js';

const PhotoelectricViewConstants = {
  MARGIN: 15,
  PANEL_SPACING: 10,
  PANEL_WIDTH: 380,
  TITLE_FONT: new PhetFont( { size: 17, weight: 'bold' } ),
  LABEL_FONT: new PhetFont( 15 ),
  SMALL_FONT: new PhetFont( 13 ),
  READOUT_FONT: new PhetFont( 15 ),

  // Pointer areas reach the 44 px touch-target minimum on a 390 px phone (scale ≈ 0.68 → about 65 view units).
  TOUCH_DILATION: 12,

  // Electrons are drawn in the token electron blue; glass and metal in the neutral tokens. A sim that has not got
  // the new look yet (SimTokens.newLook false, see data/scene-done.json) keeps the scenery colors it had before.
  ELECTRON_COLOR: SimTokens.newLook ? new Color( SimTokens.physics.electron ) : Color.BLUE,
  GLASS_STROKE: SimTokens.newLook ? new Color( SimTokens.color.borderStrong ) : Color.GRAY,
  GLASS_FILL: ( SimTokens.newLook ? new Color( SimTokens.physics.glass ) : Color.LIGHT_GRAY ).withAlpha( 0.18 ),
  CATHODE_FILL: SimTokens.newLook ? new Color( SimTokens.physics.conductor ) : Color.GRAY,
  ANODE_FILL: SimTokens.newLook ? new Color( SimTokens.color.textMuted ) : Color.DARK_GRAY,
  WIRE_STROKE: SimTokens.newLook ? new Color( SimTokens.color.textMuted ) : Color.DARK_GRAY,
  LAMP_FILL: SimTokens.newLook ? new Color( SimTokens.color.inverseSurface ) : Color.DARK_GRAY,
  LAMP_TEXT: SimTokens.newLook ? new Color( SimTokens.textOnDark ) : Color.WHITE,
  LAMP_WINDOW_OFF: SimTokens.newLook ? new Color( SimTokens.color.textSubtle ) : Color.LIGHT_GRAY,
  CARD_FILL: SimTokens.newLook ? new Color( SimTokens.surface ) : Color.WHITE,
  GRID_STROKE: SimTokens.newLook ? new Color( SimTokens.line ) : Color.LIGHT_GRAY,
  AXIS_STROKE: SimTokens.newLook ? new Color( SimTokens.text ) : Color.BLACK,
  MARKER_FILL: SimTokens.newLook ? new Color( SimTokens.physics.positive ) : Color.RED,
  MARKER_STROKE: SimTokens.newLook ? new Color( SimTokens.surface ) : Color.BLACK,
  MARKER_LINE_WIDTH: SimTokens.newLook ? 1.5 : 1,
  CUTOFF_STROKE: SimTokens.newLook ? new Color( SimTokens.color.textMuted ) : Color.DARK_GRAY,
  INVISIBLE_LIGHT_COLOR: SimTokens.newLook ? new Color( SimTokens.color.textSubtle ) : Color.GRAY, // ultraviolet / infrared: drawn gray because the eye cannot see them

  /** Color of light of this wavelength (nm); gray outside the visible band. */
  lightColor( wavelength: number ): Color {
    const invisible = SimTokens.newLook ? new Color( SimTokens.color.textSubtle ) : Color.GRAY;
    return VisibleColor.wavelengthToColor( wavelength, {
      uvColor: invisible,
      irColor: invisible
    } );
  },

  isVisible( wavelength: number ): boolean {
    return wavelength >= VisibleColor.MIN_WAVELENGTH && wavelength <= VisibleColor.MAX_WAVELENGTH;
  }
};

bsshsPhotoelectric.register( 'PhotoelectricViewConstants', PhotoelectricViewConstants );

export default PhotoelectricViewConstants;
