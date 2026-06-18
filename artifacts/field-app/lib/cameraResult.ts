/**
 * Module-level store for passing a captured photo result from the camera screen
 * back to the EntryEditSheet. The camera screen calls setCameraResult() before
 * navigating back; the sheet calls consumeCameraResult() when it becomes visible.
 */

export type CameraResult = {
  uri: string;
  location: string | null;
  headingLabel: string | null;
  gpsLat: number | null;
  gpsLon: number | null;
  gpsAccuracyFt: number | null;
  altitudeFt: number | null;
  headingDeg: number | null;
};

let _pending: CameraResult | null = null;

export function setCameraResult(r: CameraResult | null): void {
  _pending = r;
}

export function consumeCameraResult(): CameraResult | null {
  const r = _pending;
  _pending = null;
  return r;
}

/** Returns true if a result is waiting without consuming it. */
export function hasCameraResult(): boolean {
  return _pending !== null;
}
