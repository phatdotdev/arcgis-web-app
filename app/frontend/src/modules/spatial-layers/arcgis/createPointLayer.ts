import Graphic from "@arcgis/core/Graphic";
import Point from "@arcgis/core/geometry/Point";
import GroupLayer from "@arcgis/core/layers/GroupLayer";

import {
  createSpatialEntityFeatureLayer,
  createSpatialEntityGroupLayer,
} from "./entityFeatureLayerFactory";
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
): GroupLayer {
  const symbol = createPointSymbol(config);
  const layers = features.flatMap((feature) => {
    const coordinate = toPointCoordinate(feature.coordinates, config);

    if (!coordinate) {
      console.warn(`Skipped point feature ${feature.id} in ${config.id}: invalid coordinates.`);
      return [];
    }

    const graphic = new Graphic({
        geometry: new Point({
          longitude: coordinate[0],
          latitude: coordinate[1],
          z: coordinate[2],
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
        geometryType: "point",
        graphic,
        symbol,
      }),
    ];
  });

  return createSpatialEntityGroupLayer(config, layers);
}
