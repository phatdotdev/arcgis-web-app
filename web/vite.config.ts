import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_PREFIX = "/api/spatial-layers";
const LAYER_DATA_FILE = path.join(__dirname, "public", "data", "layer-data.json");
const UPLOAD_DIR = path.join(__dirname, "public", "data", "raw", "uploads");
const MAX_BODY_BYTES = 120 * 1024 * 1024;

type LayerDataDocument = {
  version: string;
  updatedAt?: string;
  layers: Record<string, unknown>[];
};

type UploadedGeoJsonPayload = {
  fileName: string;
  text: string;
};

type LayerSavePayload = {
  layer?: unknown;
  geoJsonFile?: unknown;
};

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readRequestJson(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;

    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "Payload upload quá lớn cho API tạm.");
    }

    chunks.push(buffer);
  }

  const rawBody = Buffer.concat(chunks).toString("utf8").trim();
  if (!rawBody) return {};

  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    throw new HttpError(400, "Body phải là JSON hợp lệ.");
  }
}

async function readLayerDataDocument(): Promise<LayerDataDocument> {
  try {
    const content = await readFile(LAYER_DATA_FILE, "utf8");
    const parsed = JSON.parse(content) as unknown;

    if (!isRecord(parsed) || !Array.isArray(parsed.layers)) {
      throw new HttpError(500, "public/data/layer-data.json không đúng schema.");
    }

    return {
      version: typeof parsed.version === "string" ? parsed.version : "1.0.0",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
      layers: parsed.layers.filter(isRecord),
    };
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return {
        version: "1.0.0",
        updatedAt: new Date().toISOString(),
        layers: [],
      };
    }

    throw error;
  }
}

async function writeLayerDataDocument(document: LayerDataDocument) {
  const nextDocument = {
    ...document,
    updatedAt: new Date().toISOString(),
  };

  await mkdir(path.dirname(LAYER_DATA_FILE), { recursive: true });
  await writeFile(
    LAYER_DATA_FILE,
    `${JSON.stringify(nextDocument, null, 2)}\n`,
    "utf8",
  );

  return nextDocument;
}

function assertLayer(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new HttpError(400, "Thiếu thông tin layer.");
  }

  if (typeof value.id !== "string" || !value.id.trim()) {
    throw new HttpError(400, "Layer cần có id.");
  }

  if (typeof value.name !== "string" || !value.name.trim()) {
    throw new HttpError(400, "Layer cần có tên.");
  }

  if (value.sourceType !== "geojson") {
    throw new HttpError(400, "Layer chỉ hỗ trợ sourceType geojson.");
  }

  if (typeof value.geometryType !== "string") {
    throw new HttpError(400, "Layer cần có geometryType.");
  }

  return value;
}

function assertUploadedGeoJson(value: unknown): UploadedGeoJsonPayload | null {
  if (value === undefined || value === null) return null;

  if (!isRecord(value)) {
    throw new HttpError(400, "File GeoJSON upload không hợp lệ.");
  }

  const fileName = value.fileName;
  const text = value.text;

  if (typeof fileName !== "string" || typeof text !== "string") {
    throw new HttpError(400, "File GeoJSON upload cần có fileName và text.");
  }

  return {
    fileName,
    text,
  };
}

function assertGeoJsonText(text: string, geometryType: unknown) {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, "File GeoJSON không phải JSON hợp lệ.");
  }

  if (!isRecord(parsed) || parsed.type !== "FeatureCollection") {
    throw new HttpError(400, "File GeoJSON phải có type FeatureCollection.");
  }

  if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
    throw new HttpError(400, "File GeoJSON cần có mảng features.");
  }

  const invalidFeature = parsed.features.find((feature) => {
    if (!isRecord(feature)) return true;
    const geometry = feature.geometry;
    if (geometry === null) return false;
    return !isRecord(geometry) || geometry.type !== geometryType;
  });

  if (invalidFeature) {
    throw new HttpError(
      400,
      `Geometry trong file không khớp với layer ${String(geometryType)}.`,
    );
  }
}

function toSafeFileName(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  const safeExtension = extension === ".json" || extension === ".geojson"
    ? extension
    : ".geojson";
  const baseName = path
    .basename(fileName, extension)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  return `${Date.now()}-${baseName || "layer"}${safeExtension}`;
}

async function writeUploadedGeoJson(
  geoJsonFile: UploadedGeoJsonPayload,
  geometryType: unknown,
) {
  assertGeoJsonText(geoJsonFile.text, geometryType);

  const safeFileName = toSafeFileName(geoJsonFile.fileName);
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, safeFileName), geoJsonFile.text, "utf8");

  return `/data/raw/uploads/${safeFileName}`;
}

function getLayerIdFromPath(pathname: string) {
  const layerId = pathname.slice(API_PREFIX.length).replace(/^\/+/, "");
  return layerId ? decodeURIComponent(layerId) : "";
}

function createSpatialLayerDevApi(): Plugin {
  return {
    name: "spatial-layer-dev-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const requestUrl = new URL(req.url ?? "/", "http://localhost");

        if (!requestUrl.pathname.startsWith(API_PREFIX)) {
          next();
          return;
        }

        try {
          const method = req.method ?? "GET";
          const layerId = getLayerIdFromPath(requestUrl.pathname);

          if (method === "GET") {
            sendJson(res, 200, await readLayerDataDocument());
            return;
          }

          if (method === "POST") {
            const body = (await readRequestJson(req)) as LayerSavePayload;
            const layer = assertLayer(body.layer);
            const geoJsonFile = assertUploadedGeoJson(body.geoJsonFile);

            if (!geoJsonFile) {
              throw new HttpError(400, "Thêm layer mới cần upload file GeoJSON.");
            }

            const document = await readLayerDataDocument();

            if (document.layers.some((item) => item.id === layer.id)) {
              throw new HttpError(409, "Layer id đã tồn tại.");
            }

            const sourcePath = await writeUploadedGeoJson(
              geoJsonFile,
              layer.geometryType,
            );
            const nextDocument = await writeLayerDataDocument({
              ...document,
              layers: [...document.layers, { ...layer, sourcePath }],
            });

            sendJson(res, 201, nextDocument);
            return;
          }

          if (method === "PUT") {
            if (!layerId) {
              throw new HttpError(400, "Thiếu layer id cần sửa.");
            }

            const body = (await readRequestJson(req)) as LayerSavePayload;
            const layer: Record<string, unknown> = {
              ...assertLayer(body.layer),
              id: layerId,
            };
            const geoJsonFile = assertUploadedGeoJson(body.geoJsonFile);
            const document = await readLayerDataDocument();
            const layerIndex = document.layers.findIndex((item) => item.id === layerId);

            if (layerIndex < 0) {
              throw new HttpError(404, "Không tìm thấy layer cần sửa.");
            }

            const sourcePath = geoJsonFile
              ? await writeUploadedGeoJson(geoJsonFile, layer["geometryType"])
              : layer["sourcePath"];

            if (typeof sourcePath !== "string") {
              throw new HttpError(400, "Layer cần có sourcePath khi không upload file mới.");
            }

            const nextLayers = [...document.layers];
            nextLayers[layerIndex] = {
              ...layer,
              sourcePath,
            };
            const nextDocument = await writeLayerDataDocument({
              ...document,
              layers: nextLayers,
            });

            sendJson(res, 200, nextDocument);
            return;
          }

          if (method === "DELETE") {
            if (!layerId) {
              throw new HttpError(400, "Thiếu layer id cần xóa.");
            }

            const document = await readLayerDataDocument();
            const nextLayers = document.layers.filter((item) => item.id !== layerId);

            if (nextLayers.length === document.layers.length) {
              throw new HttpError(404, "Không tìm thấy layer cần xóa.");
            }

            const nextDocument = await writeLayerDataDocument({
              ...document,
              layers: nextLayers,
            });

            sendJson(res, 200, nextDocument);
            return;
          }

          throw new HttpError(405, "Method không được hỗ trợ.");
        } catch (error) {
          const status = error instanceof HttpError ? error.status : 500;
          const message = error instanceof Error ? error.message : String(error);
          sendJson(res, status, {
            error: message,
          });
        }
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [createSpatialLayerDevApi(), react(), tailwind()],
});
