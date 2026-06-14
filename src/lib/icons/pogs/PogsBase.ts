import type { WGData } from '~/lib/WGData.js';
import { ImageBaker } from '~/lib/icons/ImageBaker.js';
import { PogsConstants } from '~/lib/icons/pogs/pogs-constants.js';
import type { IconBuilder } from '~/lib/icons/pogs/icon-builder.js';
import { LayerFactory } from "~/lib/icons/layer-factory.js";

export class PogsBase implements IconBuilder {
  protected readonly version: number = 1;

  createBaker(data: WGData): ImageBaker {
    return new ImageBaker(
      PogsConstants,
      this.getBaseLayers(data),
    );
  }

  protected getBaseLayers(_data: WGData): LayerFactory[] {
    return [];
  }
}
