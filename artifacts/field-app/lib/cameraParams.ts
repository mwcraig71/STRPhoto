/**
 * Module-level store for passing per-launch camera context (FUA flag + template)
 * from the calling screen to the camera screen.
 *
 * Pattern mirrors cameraResult.ts — the caller sets params just before navigating
 * to /camera, and the camera screen reads them on mount.
 */

export type CameraParams = {
  isFua: boolean;
  templateId: string | null;
  entryType: "inventory" | "defect";
};

let _params: CameraParams = { isFua: false, templateId: null, entryType: "inventory" };

export function setCameraParams(p: CameraParams): void {
  _params = p;
}

export function getCameraParams(): CameraParams {
  return _params;
}

export function clearCameraParams(): void {
  _params = { isFua: false, templateId: null, entryType: "inventory" };
}

/** True when the current params should trigger the TxDOT FUA telemetry overlay. */
export function isTxDotFua(): boolean {
  return (
    _params.isFua &&
    (_params.templateId === "TX" || _params.templateId === "TX-NSTM")
  );
}
