import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "@bridge_monkey/camera_settings_v1";

export type ImageSize = "original" | "large" | "medium" | "small";
export type ImageRatio = "4:3" | "16:9" | "1:1" | "3:2";

export interface CameraSettings {
  dateStamp: boolean;
  imageSize: ImageSize;
  imageRatio: ImageRatio;
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  dateStamp: false,
  imageSize: "original",
  imageRatio: "4:3",
};

export async function loadCameraSettings(): Promise<CameraSettings> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAMERA_SETTINGS };
    return { ...DEFAULT_CAMERA_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CAMERA_SETTINGS };
  }
}

export async function saveCameraSettings(s: CameraSettings): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}
