import type { MapPoint3D } from "../types/mapPoint";

export const MOCK_POINTS: MapPoint3D[] = [
  {
    id: "can-tho-1",
    name: "Diem Can Tho",
    longitude: 105.7469,
    latitude: 10.0452,
    z: 0,
    pin: {
      enabled: true,
      iconUrl: "/icons/map-pin.svg",
      color: "#ef4444",
      size: 20,
    },
    model3D: {
      enabled: true,
      url: "/models/manhole.glb",
      width: 3,
      depth: 3,
      height: 3,
      heading: 0,
      tilt: 0,
      roll: 0,
      showModelAtScale: 500,
    },
  },
];
