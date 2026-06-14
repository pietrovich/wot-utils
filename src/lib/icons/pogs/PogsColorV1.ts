import type { WGData } from '~/lib/WGData.js';
import { ImageBaker } from '~/lib/icons/ImageBaker.js';
import { PogsConstants } from '~/lib/icons/pogs/pogs-constants.js';
import { PogsColorSimpleV1 } from "~/lib/icons/pogs/PogsColorSimpleV1.js";
import { getLayers } from "~/lib/icons/pogs/max-rld-fsr-vr.js";

export class PogsColorV1 extends PogsColorSimpleV1 {
  createBaker(data: WGData): ImageBaker {
    return new ImageBaker(
      PogsConstants,
      [
        ...this.getBaseLayers(data),
        ...getLayers(data),
      ],
      (s) => s.removeAlpha(),
    );
  }
}
