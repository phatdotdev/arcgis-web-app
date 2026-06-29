import Graphic from "@arcgis/core/Graphic";
import Polygon from "@arcgis/core/geometry/Polygon";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer";

import { createSpatialGraphicAttributes } from "./graphicAttributes";
import { createPolygonSymbol } from "./symbolFactory";
import type {
  ParsedSpatialFeature,
  SpatialLayerConfig,
} from "../types/spatial-layer.types";
import { toPolygonRings } from "../utils/geometryUtils";

export function createPolygonLayer(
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

  const symbol = createPolygonSymbol(config);
  const graphics = features.flatMap((feature) => {
    const rings = toPolygonRings(feature.coordinates, config);

    if (rings.length === 0) {
      console.warn(`Skipped polygon feature ${feature.id} in ${config.id}: invalid rings.`);
      return [];
    }

    return [
      new Graphic({
        geometry: new Polygon({
          rings,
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
