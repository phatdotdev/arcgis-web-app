import Graphic, { type GraphicProperties } from "@arcgis/core/Graphic";
import Map from "@arcgis/core/Map";
import Polygon from "@arcgis/core/geometry/Polygon";
import Polyline from "@arcgis/core/geometry/Polyline";
import GraphicsLayer from "@arcgis/core/layers/GraphicsLayer";

import {
  getIndependentEntityId,
  getIndependentEntityType,
  toMapPoint3D,
  toMapPoint3DList,
  type CreationCoordinate,
  type GeoJsonPosition,
  type IndependentEntityFeature,
  type IndependentEntityStyle,
} from "../../features/map/types/independentEntity";
import {
  clearPointFeatureLayers,
  renderPoint,
  renderPoints,
} from "./renderPoint";

export const INDEPENDENT_GEOMETRY_LAYER_ID = "independent-entity-geometry-layer";

type GraphicSymbol = NonNullable<GraphicProperties["symbol"]>;

function toCoordinate(position: GeoJsonPosition): CreationCoordinate {
  return [position[0], position[1], position[2] ?? 0];
}

function createAttributes(feature: IndependentEntityFeature) {
  return {
    entityId: getIndependentEntityId(feature),
    sourceKind: "independent",
    name: feature.properties.name,
    entityType: getIndependentEntityType(feature),
    geometryType: feature.geometry.type,
  };
}

function createLineSymbol(style?: IndependentEntityStyle): GraphicSymbol {
  return {
    type: "simple-line",
    color: style?.color ?? "#2563eb",
    width: style?.width ?? 4,
    style: style?.style ?? "solid",
    cap: "round",
    join: "round",
  } as GraphicSymbol;
}

function createPolygonSymbol(style?: IndependentEntityStyle): GraphicSymbol {
  return {
    type: "simple-fill",
    color: style?.fillColor ?? "rgba(37, 99, 235, 0.25)",
    outline: {
      color: style?.outlineColor ?? style?.color ?? "#2563eb",
      width: style?.outlineWidth ?? 2,
    },
  } as GraphicSymbol;
}

function createPolyline(paths: CreationCoordinate[][]) {
  return new Polyline({
    paths,
    hasZ: true,
    spatialReference: {
      wkid: 4326,
    },
  });
}

function createPolygon(rings: CreationCoordinate[][]) {
  return new Polygon({
    rings,
    hasZ: true,
    spatialReference: {
      wkid: 4326,
    },
  });
}

export function getIndependentGeometryLayer(map: Map) {
  return map.findLayerById(INDEPENDENT_GEOMETRY_LAYER_ID) as GraphicsLayer | null;
}

export function getOrCreateIndependentGeometryLayer(map: Map) {
  const existingLayer = getIndependentGeometryLayer(map);

  if (existingLayer) {
    return existingLayer;
  }

  const layer = new GraphicsLayer({
    id: INDEPENDENT_GEOMETRY_LAYER_ID,
    title: "Independent entity geometry",
    elevationInfo: {
      mode: "absolute-height",
    },
  });

  map.add(layer);
  return layer;
}

export function clearIndependentGeometryLayer(map: Map) {
  getIndependentGeometryLayer(map)?.graphics.removeAll();
}

export function renderIndependentPoint(
  feature: IndependentEntityFeature,
  map: Map,
) {
  const point = toMapPoint3D(feature);

  if (!point) return;

  renderPoint(point, map);
}

export function renderIndependentModel3D(
  feature: IndependentEntityFeature,
  map: Map,
) {
  renderIndependentPoint(feature, map);
}

export function renderIndependentLineString(
  feature: IndependentEntityFeature,
  layer: GraphicsLayer,
) {
  if (feature.geometry.type !== "LineString") return;

  const path = feature.geometry.coordinates.map(toCoordinate);

  if (path.length < 2) return;

  layer.graphics.add(
    new Graphic({
      geometry: createPolyline([path]),
      symbol: createLineSymbol(feature.properties.style),
      attributes: createAttributes(feature),
      popupTemplate: null,
    }),
  );
}

export function renderIndependentPolygon(
  feature: IndependentEntityFeature,
  layer: GraphicsLayer,
) {
  if (feature.geometry.type !== "Polygon") return;

  const rings = feature.geometry.coordinates.map((ring) => ring.map(toCoordinate));

  if (rings.length === 0) return;

  layer.graphics.add(
    new Graphic({
      geometry: createPolygon(rings),
      symbol: createPolygonSymbol(feature.properties.style),
      attributes: createAttributes(feature),
      popupTemplate: null,
    }),
  );
}

export function renderIndependentMultiPolygon(
  feature: IndependentEntityFeature,
  layer: GraphicsLayer,
) {
  if (feature.geometry.type !== "MultiPolygon") return;

  const rings = feature.geometry.coordinates.flatMap((polygon) =>
    polygon.map((ring) => ring.map(toCoordinate)),
  );

  if (rings.length === 0) return;

  layer.graphics.add(
    new Graphic({
      geometry: createPolygon(rings),
      symbol: createPolygonSymbol(feature.properties.style),
      attributes: createAttributes(feature),
      popupTemplate: null,
    }),
  );
}

export function renderIndependentEntity(
  feature: IndependentEntityFeature,
  map: Map,
) {
  if (feature.geometry.type === "Point") {
    renderIndependentPoint(feature, map);
    return;
  }

  const layer = getOrCreateIndependentGeometryLayer(map);

  if (feature.geometry.type === "LineString") {
    renderIndependentLineString(feature, layer);
    return;
  }

  if (feature.geometry.type === "Polygon") {
    renderIndependentPolygon(feature, layer);
    return;
  }

  renderIndependentMultiPolygon(feature, layer);
}

export function renderIndependentEntities(
  features: IndependentEntityFeature[],
  map: Map,
) {
  clearPointFeatureLayers(map);
  clearIndependentGeometryLayer(map);

  renderPoints(toMapPoint3DList(features), map);

  const geometryLayer = getOrCreateIndependentGeometryLayer(map);

  features.forEach((feature) => {
    if (feature.geometry.type === "LineString") {
      renderIndependentLineString(feature, geometryLayer);
      return;
    }

    if (feature.geometry.type === "Polygon") {
      renderIndependentPolygon(feature, geometryLayer);
      return;
    }

    if (feature.geometry.type === "MultiPolygon") {
      renderIndependentMultiPolygon(feature, geometryLayer);
    }
  });
}
