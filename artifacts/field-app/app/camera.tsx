import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as Location from "expo-location";
import { router } from "expo-router";
import { DeviceMotion } from "expo-sensors";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Image,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { captureRef } from "react-native-view-shot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setCameraResult } from "@/lib/cameraResult";
import { clearCameraParams, isTxDotFua } from "@/lib/cameraParams";
import type { ImageRatio, ImageSize } from "@/lib/cameraSettings";
import { TelemetryOverlay, getTelemetryOverlayHeight } from "@/components/TelemetryOverlay";
import { useCameraLocations } from "@/hooks/useCameraLocations";
import { useCameraSettings } from "@/hooks/useCameraSettings";

// Overlay height at scale=1 — used to push cancel/compass below the FUA strip
const OVERLAY_H = getTelemetryOverlayHeight(1);

const CARDINAL_ABBREVS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
type CardinalAbbrev = (typeof CARDINAL_ABBREVS)[number];

const CARDINAL_FULL: Record<CardinalAbbrev, string> = {
  N: "North", NE: "North East", E: "East", SE: "South East",
  S: "South", SW: "South West", W: "West", NW: "North West",
};

function getCardinal(deg: number): CardinalAbbrev {
  return CARDINAL_ABBREVS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

function formatStampDate(d: Date): string {
  const mo = (d.getMonth() + 1).toString().padStart(2, "0");
  const dy = d.getDate().toString().padStart(2, "0");
  const yr = d.getFullYear();
  let hr = d.getHours();
  const mi = d.getMinutes().toString().padStart(2, "0");
  const ampm = hr >= 12 ? "PM" : "AM";
  hr = hr % 12 || 12;
  return `${mo}/${dy}/${yr}  ${hr}:${mi} ${ampm}`;
}

/** Apply ratio crop and/or size resize to a photo URI.
 *  physW / physH are the pixel dimensions of the source image. */
async function applyImageSettings(
  uri: string,
  physW: number,
  physH: number,
  imageSize: ImageSize,
  imageRatio: ImageRatio,
): Promise<string> {
  const actions: Parameters<typeof manipulateAsync>[1] = [];
  let w = physW;
  let h = physH;

  // ── 1. Ratio crop ───────────────────────────────────────────────────────────
  if (imageRatio !== "4:3") {
    // Pick target [numerator, denominator] oriented to match the photo
    let [rN, rD] = imageRatio === "16:9" ? [16, 9] : imageRatio === "1:1" ? [1, 1] : [3, 2];
    if (w < h) { [rN, rD] = [Math.min(rN, rD), Math.max(rN, rD)]; } // portrait
    else { [rN, rD] = [Math.max(rN, rD), Math.min(rN, rD)]; } // landscape

    const targetRatio = rN / rD;
    const srcRatio = w / h;
    let cropW = w;
    let cropH = h;

    if (srcRatio > targetRatio + 0.001) {
      cropW = Math.round(h * targetRatio);
    } else if (srcRatio < targetRatio - 0.001) {
      cropH = Math.round(w / targetRatio);
    }

    if (cropW !== w || cropH !== h) {
      const originX = Math.floor((w - cropW) / 2);
      const originY = Math.floor((h - cropH) / 2);
      actions.push({ crop: { originX, originY, width: cropW, height: cropH } });
      w = cropW;
      h = cropH;
    }
  }

  // ── 2. Size limit ───────────────────────────────────────────────────────────
  const maxLong =
    imageSize === "large" ? 2048 : imageSize === "medium" ? 1024 : imageSize === "small" ? 640 : 0;
  if (maxLong > 0 && Math.max(w, h) > maxLong) {
    if (w >= h) actions.push({ resize: { width: maxLong } });
    else actions.push({ resize: { height: maxLong } });
  }

  if (actions.length === 0) return uri;

  const result = await manipulateAsync(uri, actions, { compress: 0.88, format: SaveFormat.JPEG });
  return result.uri;
}

/** Save a captured image on native platforms without loading the native-only
 * media library module in the web bundle. */
async function saveToMediaLibraryAsync(uri: string): Promise<void> {
  if (Platform.OS === "web") return;
  // SDK 57 keeps the function-based save API in /legacy; the root export
  // throws instead of saving. Load only on native so web can render this route.
  const MediaLibrary = await import("expo-media-library/legacy");
  let permission = await MediaLibrary.getPermissionsAsync();
  if (!permission.granted) {
    permission = await MediaLibrary.requestPermissionsAsync();
  }
  if (permission.granted) {
    await MediaLibrary.saveToLibraryAsync(uri);
  }
}

// ─── Composite data shape ─────────────────────────────────────────────────────
type CompositeData = {
  rawUri: string;
  /**
   * Logical pixels for the off-screen compositor VIEW — already the
   * post-crop size (== full photo size when ratio is 4:3).
   * Overlays fill this space so they are always within the final frame.
   */
  compositeW: number;
  compositeH: number;
  /**
   * Full photo dimensions in logical pixels (before any crop).
   * Used to position the background image so the crop window is visible.
   */
  fullW: number;
  fullH: number;
  /**
   * Top-left origin of the crop in logical pixels (0, 0 when ratio is 4:3).
   * The background image is offset by (-cropOriginX, -cropOriginY) inside
   * the compositor so only the correct region shows.
   */
  cropOriginX: number;
  cropOriginY: number;
  /** Scale factor: compositeW / screenW — sizes overlays proportionally to image */
  overlayScale: number;
  /** true = render TelemetryOverlay in compositor (TxDOT FUA photos) */
  showTelemetry: boolean;
  heading: number | null;
  headingLabel: string | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
  selectedLocation: string | null;
  /** Frozen at shutter time; null = date stamp disabled */
  dateStampText: string | null;
  imageSize: ImageSize;
  imageRatio: ImageRatio;
};

export default function CameraScreen() {
  const insets = useSafeAreaInsets();
  // useWindowDimensions updates live when the phone rotates — critical for landscape
  const { width: screenW, height: screenH } = useWindowDimensions();
  const isLandscape = screenW > screenH;

  const [permission, requestPermission] = useCameraPermissions();
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  // Persists the most recent valid compass reading so the overlay never
  // disappears when the sensor is momentarily delayed or between readings.
  const lastKnownHeadingRef = useRef<number | null>(null);
  // Screen rotation reported by DeviceMotion: 0=portrait, 90=right-landscape,
  // -90=left-landscape, 180=upside-down. Used to correct the compass heading.
  const [deviceOrientation, setDeviceOrientation] = useState(0);
  // Ref so handleCapture can always read the latest orientation without
  // appearing in the useCallback dep array.
  const deviceOrientationRef = useRef(0);
  const { labels: locationLabels } = useCameraLocations();
  const { settings } = useCameraSettings();
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const headingSub = useRef<Location.LocationSubscription | null>(null);

  // Live GPS for the FUA viewfinder strip (1 s polling)
  const [livePos, setLivePos] = useState<Location.LocationObject | null>(null);
  // Ref so handleCapture reads the latest GPS fix without a stale closure
  // and without being in the useCallback dep array (livePos updates every 1 s).
  const livePosRef = useRef<Location.LocationObject | null>(null);

  // Off-screen compositor state
  const [compositeData, setCompositeData] = useState<CompositeData | null>(null);
  const compositorRef = useRef<View>(null);
  const doCapture = useRef<(() => void) | null>(null);

  // Read camera params once on mount
  const fuaTxDot = useRef(isTxDotFua()).current;

  // ── Heading subscription ─────────────────────────────────────────────────────
  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled || status !== "granted") return;
      headingSub.current = await Location.watchHeadingAsync((h) => {
        const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (raw >= 0) {
          // Store the raw heading as-is. The platform API returns the heading
          // of the device's physical Y-axis (top of phone) projected onto the
          // horizontal plane. Orientation correction (subtracting deviceOrientation)
          // is applied at display/capture time.
          const corrected = Math.round(raw % 360);
          lastKnownHeadingRef.current = corrected;
          setHeading(corrected);
        }
      });
    })();
    return () => {
      cancelled = true;
      headingSub.current?.remove();
      headingSub.current = null;
    };
  }, []);

  // ── Device-orientation subscription ──────────────────────────────────────────
  // iOS/Android compass APIs report heading relative to the portrait Y-axis
  // regardless of screen rotation. We read DeviceMotion.orientation (0, 90,
  // -90, 180) and add it to the raw heading so the displayed and stored value
  // always reflects the direction the camera lens is pointing.
  useEffect(() => {
    if (Platform.OS === "web") return;
    DeviceMotion.setUpdateInterval(500);
    const sub = DeviceMotion.addListener((data) => {
      const o = data.orientation ?? 0;
      deviceOrientationRef.current = o;
      setDeviceOrientation(o);
    });
    return () => sub.remove();
  }, []);

  // ── Live GPS polling — only in FUA mode ─────────────────────────────────────
  useEffect(() => {
    if (!fuaTxDot || Platform.OS === "web") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!cancelled) { livePosRef.current = pos; setLivePos(pos); }
      } catch { /* GPS unavailable */ }
    };
    poll();
    const id = setInterval(poll, 1_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [fuaTxDot]);

  // ── Wire compositor capture callback whenever compositeData changes ──────────
  useEffect(() => {
    if (!compositeData) { doCapture.current = null; return; }

    doCapture.current = async () => {
      await new Promise<void>((r) => setTimeout(r, 80));
      try {
        const composited = await captureRef(compositorRef, {
          format: "jpg",
          quality: 0.88,
          result: "tmpfile",
        });

        // Apply ratio / size after compositing
        const pr = PixelRatio.get();
        let finalUri = composited;
        try {
          finalUri = await applyImageSettings(
            composited,
            compositeData.compositeW * pr,
            compositeData.compositeH * pr,
            compositeData.imageSize,
            compositeData.imageRatio,
          );
        } catch { /* keep composited as-is */ }

        await saveToMediaLibraryAsync(finalUri);

        setCameraResult({
          uri: finalUri,
          location: compositeData.selectedLocation,
          headingLabel: compositeData.headingLabel,
          gpsLat: compositeData.lat,
          gpsLon: compositeData.lon,
          gpsAccuracyFt: compositeData.accuracyFt,
          altitudeFt: compositeData.altitudeFt,
          headingDeg: compositeData.heading,
        });
      } catch {
        // Compositor failed — fall back to raw photo
        setCameraResult({
          uri: compositeData.rawUri,
          location: compositeData.selectedLocation,
          headingLabel: compositeData.headingLabel,
          gpsLat: compositeData.lat,
          gpsLon: compositeData.lon,
          gpsAccuracyFt: compositeData.accuracyFt,
          altitudeFt: compositeData.altitudeFt,
          headingDeg: compositeData.heading,
        });
      } finally {
        clearCameraParams();
        setCompositeData(null);
        setCapturing(false);
        router.back();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compositeData]);

  // ── Shutter handler ─────────────────────────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });

      // Compositor is needed when FUA overlay OR date stamp must be burned in
      const needsCompositor = fuaTxDot || settings.dateStamp;

      if (needsCompositor) {
        // Use the most recent GPS fix from the live viewfinder poll (≤1 s old).
        // Previously this called getCurrentPositionAsync(High) which forced a
        // fresh satellite fix and blocked the shutter for 5–10 seconds.
        const pos = fuaTxDot ? livePosRef.current : null;

        // Correct the raw compass heading for the current screen orientation.
        // The platform API reports the heading of the physical Y-axis (top of
        // phone). Subtracting deviceOrientation converts that to the direction
        // the camera lens is pointing:
        //   portrait  (0°):   raw − 0   = raw           ✓
        //   landscape-right (+90°): raw − 90  = camera heading ✓
        //   landscape-left  (−90°): raw + 90  = camera heading ✓
        // Use lastKnownHeadingRef so a brief sensor gap at shutter time still
        // records a valid heading.
        const headingAtCapture = heading ?? lastKnownHeadingRef.current;
        const adjustedH = headingAtCapture !== null
          ? ((headingAtCapture - deviceOrientationRef.current) % 360 + 360) % 360
          : null;
        const headingLabel = fuaTxDot && adjustedH !== null ? CARDINAL_FULL[getCardinal(adjustedH)] : null;
        const dateStampText = settings.dateStamp ? formatStampDate(new Date()) : null;

        const pr = PixelRatio.get();
        const photoW = photo.width ?? 4032;
        const photoH = photo.height ?? 3024;
        const fullW = Math.round(photoW / pr);
        const fullH = Math.round(photoH / pr);

        // Pre-compute the ratio crop in logical pixels so the compositor view
        // is sized to the exact final frame. Overlays are placed inside this
        // frame so they can never be sliced off by a post-composite crop.
        let compositeW = fullW;
        let compositeH = fullH;
        let cropOriginX = 0;
        let cropOriginY = 0;

        if (settings.imageRatio !== "4:3") {
          let [rN, rD] = settings.imageRatio === "16:9" ? [16, 9]
                       : settings.imageRatio === "1:1"  ? [1, 1]
                       : [3, 2];
          if (fullW < fullH) { [rN, rD] = [Math.min(rN, rD), Math.max(rN, rD)]; }
          else               { [rN, rD] = [Math.max(rN, rD), Math.min(rN, rD)]; }

          const targetRatio = rN / rD;
          const srcRatio = fullW / fullH;

          if (srcRatio > targetRatio + 0.001) {
            compositeW = Math.round(fullH * targetRatio);
            cropOriginX = Math.floor((fullW - compositeW) / 2);
          } else if (srcRatio < targetRatio - 0.001) {
            compositeH = Math.round(fullW / targetRatio);
            cropOriginY = Math.floor((fullH - compositeH) / 2);
          }
        }

        const overlayScale = compositeW / screenW;

        setCompositeData({
          rawUri: photo.uri,
          compositeW,
          compositeH,
          fullW,
          fullH,
          cropOriginX,
          cropOriginY,
          overlayScale,
          showTelemetry: fuaTxDot,
          heading: fuaTxDot ? adjustedH : null,
          headingLabel,
          lat: pos?.coords.latitude ?? null,
          lon: pos?.coords.longitude ?? null,
          accuracyFt: pos?.coords.accuracy != null ? pos.coords.accuracy * 3.28084 : null,
          altitudeFt: pos?.coords.altitude != null ? pos.coords.altitude * 3.28084 : null,
          selectedLocation,
          dateStampText,
          imageSize: settings.imageSize,
          imageRatio: settings.imageRatio,
        });
        // doCapture fires via Image.onLoad — setCapturing stays true until then

      } else {
        // No compositor — apply size/ratio directly then save
        let finalUri = photo.uri;
        if (Platform.OS !== "web") {
          try {
            finalUri = await applyImageSettings(
              photo.uri,
              photo.width ?? 4032,
              photo.height ?? 3024,
              settings.imageSize,
              settings.imageRatio,
            );
          } catch { /* use raw */ }

          await saveToMediaLibraryAsync(finalUri);
        }

        const adjustedH = heading !== null
          ? ((heading - deviceOrientationRef.current) % 360 + 360) % 360
          : null;
        clearCameraParams();
        setCameraResult({
          uri: finalUri,
          location: selectedLocation,
          headingLabel: adjustedH !== null ? CARDINAL_FULL[getCardinal(adjustedH)] : null,
          gpsLat: null,
          gpsLon: null,
          gpsAccuracyFt: null,
          altitudeFt: null,
          headingDeg: adjustedH,
        });
        router.back();
      }
    } catch {
      setCapturing(false);
    }
  }, [
    capturing, fuaTxDot, heading, selectedLocation, settings, screenW,
  ]);

  const handleCancel = useCallback(() => {
    clearCameraParams();
    setCameraResult(null);
    router.back();
  }, []);

  if (Platform.OS === "web") {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <Text style={{ color: "#fff", marginBottom: 20 }}>Camera not available in web preview.</Text>
        <Pressable onPress={handleCancel} style={styles.permBtn}>
          <Text style={styles.permBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  if (!permission) return <View style={styles.container} />;

  if (!permission.granted) {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center", gap: 16 }]}>
        <Feather name="camera-off" size={40} color="rgba(255,255,255,0.6)" />
        <Text style={{ color: "#fff", fontSize: 16, textAlign: "center" }}>
          Camera permission required
        </Text>
        <Pressable onPress={requestPermission} style={styles.permBtn}>
          <Text style={styles.permBtnText}>Grant Permission</Text>
        </Pressable>
      </View>
    );
  }

  // In FUA mode, cancel/compass badges shift down below the telemetry strip
  const btnTopOffset = fuaTxDot ? OVERLAY_H : 0;
  const liveAccFt = livePos?.coords.accuracy != null ? livePos.coords.accuracy * 3.28084 : null;
  const liveAltFt = livePos?.coords.altitude != null ? livePos.coords.altitude * 3.28084 : null;

  // Orientation-corrected heading for live display.
  // Falls back to lastKnownHeadingRef so the strip never goes blank when
  // the sensor pauses between readings or the component first mounts.
  const effectiveHeading = heading ?? lastKnownHeadingRef.current;
  const adjustedHeading = effectiveHeading !== null
    ? ((effectiveHeading - deviceOrientation) % 360 + 360) % 360
    : null;

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      {/* ── Live telemetry strip (FUA mode) ─────────────────────────────────── */}
      {fuaTxDot && (
        <View style={styles.viewfinderOverlay} pointerEvents="none">
          <View style={styles.viewfinderOverlayInner}>
            <TelemetryOverlay
              width={screenW}
              scale={1}
              heading={adjustedHeading}
              lat={livePos?.coords.latitude ?? null}
              lon={livePos?.coords.longitude ?? null}
              accuracyFt={liveAccFt}
              altitudeFt={liveAltFt}
            />
            <View style={styles.previewBadge}>
              <Text style={styles.previewBadgeText}>PREVIEW</Text>
            </View>
          </View>
        </View>
      )}

      {/* ── Cancel — top left ───────────────────────────────────────────────── */}
      <Pressable
        onPress={handleCancel}
        hitSlop={12}
        style={[styles.iconBtn, { top: btnTopOffset + insets.top + 12, left: 16 }]}
      >
        <Feather name="x" size={22} color="#fff" />
      </Pressable>

      {/* ── Compass badge — top right ───────────────────────────────────────── */}
      {adjustedHeading !== null && (
        <View style={[styles.compass, { top: btnTopOffset + insets.top + 8, right: 16 }]}>
          <Text style={styles.compassDeg}>{adjustedHeading}°</Text>
          <Text style={styles.compassCard}>{getCardinal(adjustedHeading)}</Text>
        </View>
      )}

      {/* ── Bottom control bar ──────────────────────────────────────────────── */}
      <View style={[
        styles.bottomBar,
        isLandscape
          ? { flexDirection: "row", alignItems: "center", paddingBottom: insets.bottom + 8, paddingHorizontal: 16, gap: 16 }
          : { paddingBottom: insets.bottom + 20 },
      ]}>
        {isLandscape ? (
          /* ── Landscape: chips on left, shutter on right ─────────────────── */
          <>
            <View style={{ flex: 1, gap: 8 }}>
              {settings.dateStamp && (
                <View style={styles.dateStampIndicator}>
                  <Feather name="calendar" size={11} color="#FF8800" />
                  <Text style={styles.dateStampIndicatorText}>DATE STAMP ON</Text>
                </View>
              )}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRowCompact}
              >
                {locationLabels.map((loc) => {
                  const active = selectedLocation === loc;
                  return (
                    <Pressable
                      key={loc}
                      onPress={() => { Haptics.selectionAsync(); setSelectedLocation(active ? null : loc); }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{loc}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <Pressable
              onPress={handleCapture}
              disabled={capturing}
              style={[styles.shutter, capturing && { opacity: 0.6 }, { marginRight: insets.right }]}
            >
              <View style={styles.shutterInner} />
            </Pressable>
          </>
        ) : (
          /* ── Portrait: stacked layout ───────────────────────────────────── */
          <>
            {settings.dateStamp && (
              <View style={styles.dateStampIndicator}>
                <Feather name="calendar" size={11} color="#FF8800" />
                <Text style={styles.dateStampIndicatorText}>DATE STAMP ON</Text>
              </View>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {locationLabels.map((loc) => {
                const active = selectedLocation === loc;
                return (
                  <Pressable
                    key={loc}
                    onPress={() => { Haptics.selectionAsync(); setSelectedLocation(active ? null : loc); }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{loc}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              onPress={handleCapture}
              disabled={capturing}
              style={[styles.shutter, capturing && { opacity: 0.6 }]}
            >
              <View style={styles.shutterInner} />
            </Pressable>
          </>
        )}
      </View>

      {/* ── Off-screen compositor ────────────────────────────────────────────────
          Mounted only while a photo is being processed.
          The view is sized to compositeW × compositeH — the POST-crop dimensions —
          so overlays are always rendered within the exact final frame regardless of
          the chosen aspect ratio.  The background image is offset by the crop origin
          so the correct region fills the view.  captureRef therefore captures a
          natively-cropped composite; applyImageSettings only applies the size limit.
          Positioned left of screen so it is invisible to the user.
      ──────────────────────────────────────────────────────────────────────────── */}
      {compositeData !== null && (
        <View
          ref={compositorRef}
          collapsable={false}
          style={{
            position: "absolute",
            top: 0,
            left: -(compositeData.compositeW + 200),
            width: compositeData.compositeW,
            height: compositeData.compositeH,
            overflow: "hidden",
          }}
        >
          {/* Raw photo — offset so only the crop window is visible.
              onLoad triggers captureRef after layout settles. */}
          <Image
            source={{ uri: compositeData.rawUri }}
            style={{
              position: "absolute",
              top: -compositeData.cropOriginY,
              left: -compositeData.cropOriginX,
              width: compositeData.fullW,
              height: compositeData.fullH,
            }}
            resizeMode="cover"
            onLoad={() => doCapture.current?.()}
          />

          {/* TelemetryOverlay — TxDOT FUA photos only, always at top */}
          {compositeData.showTelemetry && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <TelemetryOverlay
                width={compositeData.compositeW}
                scale={compositeData.overlayScale}
                heading={compositeData.heading}
                lat={compositeData.lat}
                lon={compositeData.lon}
                accuracyFt={compositeData.accuracyFt}
                altitudeFt={compositeData.altitudeFt}
                showAccuracyDot={false}
              />
            </View>
          )}

          {/* Date stamp — bottom-right, orange text, proportionally scaled */}
          {compositeData.dateStampText !== null && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                bottom: Math.round(20 * compositeData.overlayScale),
                right: Math.round(20 * compositeData.overlayScale),
                paddingHorizontal: Math.round(5 * compositeData.overlayScale),
                paddingVertical: Math.round(2 * compositeData.overlayScale),
                backgroundColor: "rgba(0,0,0,0.50)",
                borderRadius: Math.round(2 * compositeData.overlayScale),
              }}
            >
              <Text
                style={{
                  color: "#FF8800",
                  fontSize: Math.round(8 * compositeData.overlayScale),
                  fontWeight: "700",
                  letterSpacing: 0.4,
                }}
              >
                {compositeData.dateStampText}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  viewfinderOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: OVERLAY_H,
    zIndex: 20,
    overflow: "hidden",
  },
  viewfinderOverlayInner: { opacity: 0.82 },
  previewBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderTopLeftRadius: 4,
  },
  previewBadgeText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  iconBtn: {
    position: "absolute",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 20,
    padding: 8,
    zIndex: 10,
  },
  compass: {
    position: "absolute",
    zIndex: 10,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 36,
    width: 66,
    height: 66,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  compassDeg: { color: "#fff", fontSize: 15, fontWeight: "700", letterSpacing: -0.3 },
  compassCard: { color: "rgba(255,255,255,0.7)", fontSize: 12, fontWeight: "600", marginTop: 1 },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 12,
    backgroundColor: "rgba(0,0,0,0.52)",
    alignItems: "center",
    gap: 12,
  },
  dateStampIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(255,136,0,0.5)",
  },
  dateStampIndicatorText: {
    color: "#FF8800",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  chipRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  chipRowCompact: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  chip: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  chipActive: { backgroundColor: "#007AFF", borderColor: "#007AFF" },
  chipText: { color: "rgba(255,255,255,0.88)", fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  shutter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 3,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#fff" },
  permBtn: {
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  permBtnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
});
