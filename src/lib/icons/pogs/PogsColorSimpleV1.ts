import type { WGData } from '~/lib/WGData.js';
import { ImageBaker } from '~/lib/icons/ImageBaker.js';
import { PogsConstants } from '~/lib/icons/pogs/pogs-constants.js';
import { vehicleIcon } from '~/lib/icons/layers/vehicle-icon.js';
import { tierText } from '~/lib/icons/layers/tier-text.js';
import { nameText } from '~/lib/icons/layers/name-text.js';
import { createAligner } from '~/lib/box-utils/index.js';
import { preRenderedBackground } from "~/lib/icons/layers/pre-rendered-background.js";
import { PogsBase } from "~/lib/icons/pogs/PogsBase.js";

const iconAligner = createAligner(PogsConstants, 'bl.+', [ 18, 24 ]);

export class PogsColorSimpleV1 extends PogsBase {
  createBaker(data: WGData): ImageBaker {
    return new ImageBaker(
      PogsConstants,
      this.getBaseLayers(data),
      (s) => s.removeAlpha(),
    );
  }

  protected override getBaseLayers(data: WGData) {
    return [
      preRenderedBackground(this.version, ''),
      vehicleIcon(data, iconAligner),
      tierText(),
      nameText()
    ];
  }
}
