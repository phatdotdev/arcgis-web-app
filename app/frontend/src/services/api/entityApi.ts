import type { MapPoint3D } from "../../features/map/types/mapPoint";
import {
  toMapPoint3DList,
  type IndependentEntityFeature,
} from "../../features/map/types/independentEntity";
import { apiRequest } from "./client";

type EntityListResponse = {
  entities?: MapPoint3D[];
  features?: IndependentEntityFeature[];
};

type EntityResponse = {
  entity?: MapPoint3D | null;
  feature?: IndependentEntityFeature;
};

export async function fetchIndependentEntities() {
  const response = await apiRequest<EntityListResponse>("/independent-entities");
  return response.entities ?? toMapPoint3DList(response.features ?? []);
}

export async function fetchIndependentEntityFeatures(params?: {
  bbox?: string;
  scale?: number;
}) {
  const searchParams = new URLSearchParams();

  if (params?.bbox) {
    searchParams.set("bbox", params.bbox);
  }

  if (params?.scale !== undefined) {
    searchParams.set("scale", String(params.scale));
  }

  const query = searchParams.toString();
  const response = await apiRequest<EntityListResponse>(
    `/independent-entities${query ? `?${query}` : ""}`,
  );

  return response.features ?? [];
}

export async function fetchIndependentEntityById(entityId: string) {
  const response = await apiRequest<EntityResponse>(
    `/independent-entities/${encodeURIComponent(entityId)}`,
  );

  return response.feature ?? null;
}

export async function createIndependentEntity(feature: IndependentEntityFeature) {
  const response = await apiRequest<EntityResponse>("/independent-entities", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ feature }),
  });

  return response.feature;
}

export async function updateIndependentEntityFeature(
  feature: IndependentEntityFeature,
) {
  const response = await apiRequest<EntityResponse>(
    `/independent-entities/${encodeURIComponent(feature.properties.id)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ feature }),
    },
  );

  return response.feature;
}

export async function updateIndependentEntity(entity: MapPoint3D) {
  const response = await apiRequest<EntityResponse>(
    `/independent-entities/${encodeURIComponent(entity.id)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ entity }),
    },
  );

  if (response.entity) {
    return response.entity;
  }

  const points = response.feature ? toMapPoint3DList([response.feature]) : [];
  return points[0] ?? entity;
}

export async function deleteIndependentEntity(entityId: string) {
  await apiRequest<{ id: string }>(
    `/independent-entities/${encodeURIComponent(entityId)}`,
    {
      method: "DELETE",
    },
  );
}
