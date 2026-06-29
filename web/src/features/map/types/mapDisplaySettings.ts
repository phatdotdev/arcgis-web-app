export type MapBasemapOption = "osm" | "arcgis-streets";

export type MapDisplaySettings = {
  basemap: MapBasemapOption;
  groundOpacity: number;
  modelSwitchScale: number;
};

export const MAP_DISPLAY_SETTINGS_STORAGE_KEY =
  "arcgis-3d-web.map-display-settings";

export const DEFAULT_MAP_DISPLAY_SETTINGS: MapDisplaySettings = {
  basemap: "osm",
  groundOpacity: 0.45,
  modelSwitchScale: 3000,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function clampGroundOpacity(value: number) {
  if (!Number.isFinite(value)) {
    return DEFAULT_MAP_DISPLAY_SETTINGS.groundOpacity;
  }

  return Math.min(1, Math.max(0.05, value));
}

export function normalizeModelSwitchScale(value: number) {
  if (!Number.isFinite(value) || value < 1) {
    return DEFAULT_MAP_DISPLAY_SETTINGS.modelSwitchScale;
  }

  return Math.round(value);
}

export function normalizeMapDisplaySettings(
  value: unknown,
): MapDisplaySettings {
  if (!isRecord(value)) {
    return DEFAULT_MAP_DISPLAY_SETTINGS;
  }

  const basemap =
    value.basemap === "arcgis-streets" ? "arcgis-streets" : "osm";
  const groundOpacity = clampGroundOpacity(Number(value.groundOpacity));
  const modelSwitchScale = normalizeModelSwitchScale(
    Number(value.modelSwitchScale),
  );

  return {
    basemap,
    groundOpacity,
    modelSwitchScale,
  };
}
