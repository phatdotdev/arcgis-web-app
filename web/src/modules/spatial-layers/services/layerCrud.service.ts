import type {
  SpatialGeometryType,
  SpatialLayerConfig,
  SpatialLayerConfigDocument,
} from "../types/spatial-layer.types";
import { sortLayersByOrder } from "./layerConfig.service";

const API_BASE_URL = "/api/spatial-layers";

type LayerSavePayload = {
  layer: SpatialLayerConfig;
  geoJsonFile?: {
    fileName: string;
    text: string;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFeatureCollection(
  value: unknown,
): value is Record<string, unknown> & { features: unknown[] } {
  return (
    isRecord(value) &&
    value.type === "FeatureCollection" &&
    Array.isArray(value.features)
  );
}

function assertGeometryMatches(
  collection: Record<string, unknown>,
  geometryType: SpatialGeometryType,
) {
  const features = collection.features;

  if (!Array.isArray(features) || features.length === 0) {
    throw new Error("File GeoJSON cần có ít nhất một feature.");
  }

  const invalidFeature = features.find((feature) => {
    if (!isRecord(feature)) return true;
    const geometry = feature.geometry;
    if (geometry === null) return false;
    return !isRecord(geometry) || geometry.type !== geometryType;
  });

  if (invalidFeature) {
    throw new Error(`Geometry trong file không khớp với ${geometryType}.`);
  }
}

async function readGeoJsonFile(
  file: File,
  geometryType: SpatialGeometryType,
) {
  const fileName = file.name.toLowerCase();

  if (!fileName.endsWith(".geojson") && !fileName.endsWith(".json")) {
    throw new Error("Chỉ hỗ trợ file .geojson hoặc .json.");
  }

  const text = await file.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("File GeoJSON không phải JSON hợp lệ.");
  }

  if (!isFeatureCollection(parsed)) {
    throw new Error("File GeoJSON phải là FeatureCollection.");
  }

  assertGeometryMatches(parsed, geometryType);

  return {
    fileName: file.name,
    text,
  };
}

async function parseLayerDocumentResponse(response: Response) {
  const payload = (await response.json()) as unknown;

  if (!response.ok) {
    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "Không thể cập nhật layer-data.json.";
    throw new Error(message);
  }

  if (!isRecord(payload) || !Array.isArray(payload.layers)) {
    throw new Error("API trả về layer-data.json không hợp lệ.");
  }

  return sortLayersByOrder(
    (payload as unknown as SpatialLayerConfigDocument).layers,
  );
}

async function requestLayerUpdate(
  url: string,
  method: "POST" | "PUT" | "DELETE",
  payload?: LayerSavePayload,
) {
  const response = await fetch(url, {
    method,
    headers: payload
      ? {
          "Content-Type": "application/json",
        }
      : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });

  return parseLayerDocumentResponse(response);
}

export async function createStoredLayer(
  layer: SpatialLayerConfig,
  file: File,
) {
  return requestLayerUpdate(API_BASE_URL, "POST", {
    layer,
    geoJsonFile: await readGeoJsonFile(file, layer.geometryType),
  });
}

export async function updateStoredLayer(
  layerId: string,
  layer: SpatialLayerConfig,
  file?: File | null,
) {
  return requestLayerUpdate(`${API_BASE_URL}/${encodeURIComponent(layerId)}`, "PUT", {
    layer,
    geoJsonFile: file
      ? await readGeoJsonFile(file, layer.geometryType)
      : undefined,
  });
}

export async function deleteStoredLayer(layerId: string) {
  return requestLayerUpdate(
    `${API_BASE_URL}/${encodeURIComponent(layerId)}`,
    "DELETE",
  );
}
