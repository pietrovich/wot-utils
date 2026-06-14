import { textViewRange } from "~/lib/icons/layers/text-view-range.js";
import { textReload } from "~/lib/icons/layers/text-reload.js";
import { textPenetration } from "~/lib/icons/layers/text-penetration.js";
import { textDamage } from "~/lib/icons/layers/text-damage.js";
import { textHullArmor } from "~/lib/icons/layers/text-hull-armor.js";
import { textTurretArmor } from "~/lib/icons/layers/text-turret-armor.js";
import type { WGData } from "~/lib/WGData.js";
import { LayerFactory } from "~/lib/icons/layer-factory.js";

export function getLayers(data: WGData): LayerFactory[] {
  return [
    textViewRange(data),
    textReload(data),
    textPenetration(data),
    textDamage(data),
    textHullArmor(data),
    textTurretArmor(data),
  ];
}
