import Graphic from "@arcgis/core/Graphic";
import Point from "@arcgis/core/geometry/Point";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer";

import { createSpatialGraphicAttributes } from "./graphicAttributes";
import { createPointSymbol } from "./symbolFactory";
import type {
  ParsedSpatialFeature,
  SpatialLayerConfig,
} from "../types/spatial-layer.types";
import { toPointCoordinate } from "../utils/geometryUtils";

export function createPointLayer(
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

  const symbol = createPointSymbol(config);
  const graphics = features.flatMap((feature) => {
    const coordinate = toPointCoordinate(feature.coordinates, config);

    if (!coordinate) {
      console.warn(`Skipped point feature ${feature.id} in ${config.id}: invalid coordinates.`);
      return [];
    }

    return [
      new Graphic({
        geometry: new Point({
          longitude: coordinate[0],
          latitude: coordinate[1],
          z: coordinate[2],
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
