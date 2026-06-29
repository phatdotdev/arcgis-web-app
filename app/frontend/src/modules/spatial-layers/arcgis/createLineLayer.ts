import Graphic from "@arcgis/core/Graphic";
import Polyline from "@arcgis/core/geometry/Polyline";
import GroupLayer from "@arcgis/core/layers/GroupLayer";

import {
  createSpatialEntityFeatureLayer,
  createSpatialEntityGroupLayer,
} from "./entityFeatureLayerFactory";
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
): GroupLayer {
  const symbol = createLineSymbol(config);
  const layers = features.flatMap((feature) => {
    const path = toLinePath(feature.coordinates, config);

    if (path.length < 2) {
      console.warn(`Skipped line feature ${feature.id} in ${config.id}: invalid path.`);
      return [];
    }

    const graphic = new Graphic({
        geometry: new Polyline({
          paths: [path],
          hasZ: true,
          spatialReference: {
            wkid: 4326,
          },
        }),
        attributes: {
          ...createSpatialGraphicAttributes(feature, config),
          OBJECTID: 1,
        },
        popupTemplate: null,
      });

    return [
      createSpatialEntityFeatureLayer({
        config,
        feature,
        geometryType: "polyline",
        graphic,
        symbol,
      }),
    ];
  });

  return createSpatialEntityGroupLayer(config, layers);
}
