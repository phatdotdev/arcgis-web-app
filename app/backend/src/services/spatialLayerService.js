const { writeFile } = require("node:fs/promises");
const path = require("node:path");

const { rawUploadDir } = require("../config/paths");
const {
  readLayerDocument,
  writeLayerDocument,
} = require("../repositories/layerFileRepository");
const { ensureDirectory } = require("../utils/fileStorage");
const { toSafeFileName } = require("../utils/fileName");
const { HttpError } = require("../utils/httpError");
const {
  assertGeoJsonText,
  assertLayer,
  assertUploadedGeoJson,
} = require("../validators/spatialLayerValidator");

async function writeUploadedGeoJson(geoJsonFile, geometryType) {
  assertGeoJsonText(geoJsonFile.text, geometryType);

  const safeFileName = toSafeFileName(geoJsonFile.fileName);
  await ensureDirectory(rawUploadDir);
  await writeFile(path.join(rawUploadDir, safeFileName), geoJsonFile.text, "utf8");

  return `/data/raw/uploads/${safeFileName}`;
}

async function listLayers() {
  return readLayerDocument();
}

async function createLayer(payload) {
  const layer = assertLayer(payload?.layer);
  const geoJsonFile = assertUploadedGeoJson(payload?.geoJsonFile);

  if (!geoJsonFile) {
    throw new HttpError(400, "Creating a layer requires a GeoJSON file.");
  }

  const document = await readLayerDocument();

  if (document.layers.some((item) => item.id === layer.id)) {
    throw new HttpError(409, "Layer id already exists.");
  }

  const sourcePath = await writeUploadedGeoJson(geoJsonFile, layer.geometryType);

  return writeLayerDocument({
    ...document,
    layers: [
      ...document.layers,
      {
        ...layer,
        sourcePath,
      },
    ],
  });
}

async function updateLayer(layerId, payload) {
  if (!layerId) {
    throw new HttpError(400, "Missing layer id.");
  }

  const layer = {
    ...assertLayer(payload?.layer),
    id: layerId,
  };
  const geoJsonFile = assertUploadedGeoJson(payload?.geoJsonFile);
  const document = await readLayerDocument();
  const layerIndex = document.layers.findIndex((item) => item.id === layerId);

  if (layerIndex < 0) {
    throw new HttpError(404, "Layer was not found.");
  }

  const existingLayer = document.layers[layerIndex];
  const sourcePath = geoJsonFile
    ? await writeUploadedGeoJson(geoJsonFile, layer.geometryType)
    : layer.sourcePath || existingLayer.sourcePath;

  if (typeof sourcePath !== "string" || !sourcePath) {
    throw new HttpError(400, "Layer requires sourcePath when no file is uploaded.");
  }

  const nextLayers = [...document.layers];
  nextLayers[layerIndex] = {
    ...layer,
    sourcePath,
  };

  return writeLayerDocument({
    ...document,
    layers: nextLayers,
  });
}

async function deleteLayer(layerId) {
  if (!layerId) {
    throw new HttpError(400, "Missing layer id.");
  }

  const document = await readLayerDocument();
  const nextLayers = document.layers.filter((item) => item.id !== layerId);

  if (nextLayers.length === document.layers.length) {
    throw new HttpError(404, "Layer was not found.");
  }

  return writeLayerDocument({
    ...document,
    layers: nextLayers,
  });
}

module.exports = {
  createLayer,
  deleteLayer,
  listLayers,
  updateLayer,
};

