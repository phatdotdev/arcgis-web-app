const path = require("node:path");

const backendRoot = path.resolve(__dirname, "..", "..");
const dataDir = path.join(backendRoot, "data");
const rawDataDir = path.join(dataDir, "raw");
const rawUploadDir = path.join(rawDataDir, "uploads");
const publicDir = path.join(backendRoot, "public");
const modelsDir = path.join(publicDir, "models");
const layerDataFile = path.join(dataDir, "layer-data.json");
const independentEntitiesFile = path.join(dataDir, "independent-entities.geojson");

module.exports = {
  backendRoot,
  dataDir,
  independentEntitiesFile,
  layerDataFile,
  modelsDir,
  publicDir,
  rawDataDir,
  rawUploadDir,
};
