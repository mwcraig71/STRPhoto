import { useCallback, useEffect, useState } from "react";
import {
  CameraSettings,
  DEFAULT_CAMERA_SETTINGS,
  loadCameraSettings,
  saveCameraSettings,
} from "@/lib/cameraSettings";

export function useCameraSettings() {
  const [settings, setSettings] = useState<CameraSettings>(DEFAULT_CAMERA_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadCameraSettings().then((s) => {
      setSettings(s);
      setLoaded(true);
    });
  }, []);

  const update = useCallback(async (patch: Partial<CameraSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveCameraSettings(next);
      return next;
    });
  }, []);

  return { settings, loaded, update };
}
