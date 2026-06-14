import { PogsClearSimpleV2 } from "~/lib/icons/pogs/PogsClearSimpleV2.js";
import type { WGData } from "~/lib/WGData.js";
import { ImageBaker } from "~/lib/icons/ImageBaker.js";
import { PogsConstants } from "~/lib/icons/pogs/pogs-constants.js";
import { getLayers } from "~/lib/icons/pogs/max-rld-fsr-vr.js";

export class PogsClearV2 extends PogsClearSimpleV2 {
  createBaker(data: WGData): ImageBaker {
    return new ImageBaker(
      PogsConstants,
      [
        ...this.getBaseLayers(data),
        ...getLayers(data),
      ]
    );
  }
}
