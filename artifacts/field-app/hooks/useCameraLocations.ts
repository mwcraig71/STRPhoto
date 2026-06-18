import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useDb } from "@/context/DbContext";
import {
  CameraLocation,
  getCameraLocations,
  createCameraLocation,
  updateCameraLocation,
  deleteCameraLocation,
  moveCameraLocationUp,
  moveCameraLocationDown,
} from "@/lib/cameraLocationsDb";

export function useCameraLocations() {
  const { ready } = useDb();
  const [locations, setLocations] = useState<CameraLocation[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setLocations(getCameraLocations());
  }, [ready]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    locations,
    labels: locations.map((l) => l.label),
    add: (label: string) => { createCameraLocation(label); load(); },
    update: (id: string, label: string) => { updateCameraLocation(id, label); load(); },
    remove: (id: string) => { deleteCameraLocation(id); load(); },
    moveUp: (id: string) => { moveCameraLocationUp(id); load(); },
    moveDown: (id: string) => { moveCameraLocationDown(id); load(); },
    refresh: load,
  };
}
