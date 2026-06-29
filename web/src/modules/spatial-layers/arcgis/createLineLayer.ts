import Graphic from "@arcgis/core/Graphic";
import Polyline from "@arcgis/core/geometry/Polyline";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer";

import { createSpatialGraphicAttributes } from "./graphicAttributes";
import { createLineSymbol } from "./symbolFactory";
import type {
  ParsedSpatialFeature,
  SpatialLayerConfig,
} from "../types/spatial-layer.types";
import { toLinePath } from "../utils/geometryUtils";

export function createLineLayer(
  config: SpatialLayerConfig,
  features: ParsedSpatialFeature[],
): GraphicsLayer {
  const layer = new GraphicsLayer({
    id: config.id,
    title: config.name,
    visible: config.visible,
    minScale: config.display.minScale,
    maxScale: config.display.maxScale,
    elevationInfo: {
      mode: "absolute-height",
    },
  });

  const symbol = createLineSymbol(config);
  const graphics = features.flatMap((feature) => {
    const path = toLinePath(feature.coordinates, config);

    if (path.length < 2) {
      console.warn(`Skipped line feature ${feature.id} in ${config.id}: invalid path.`);
      return [];
    }

    return [
      new Graphic({
        geometry: new Polyline({
          paths: [path],
          hasZ: true,
          spatialReference: {
            wkid: 4326,
          },
        }),
        symbol,
        attributes: createSpatialGraphicAttributes(feature, config),
        popupTemplate: null,
      }),
    ];
  });

  layer.graphics.addMany(graphics);

  return layer;
}
