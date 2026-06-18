import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Image,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { captureRef } from "react-native-view-shot";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setCameraResult } from "@/lib/cameraResult";
import { clearCameraParams, isTxDotFua } from "@/lib/cameraParams";
import { TelemetryOverlay, getTelemetryOverlayHeight } from "@/components/TelemetryOverlay";
import { useCameraLocations } from "@/hooks/useCameraLocations";

const SCREEN_W = Dimensions.get("screen").width;
// Overlay height at scale=1 (screen width baseline)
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

// ─── Composite data shape ─────────────────────────────────────────────────────
type CompositeData = {
  rawUri: string;
  /** Logical pixels — photo.width / PixelRatio so captureRef gives native res */
  compositeW: number;
  compositeH: number;
  /** How much to scale the overlay relative to the screen-width baseline */
  overlayScale: number;
  heading: number | null;
  headingLabel: string | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
  selectedLocation: string | null;
};

export default function CameraScreen() {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions();
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const { labels: locationLabels } = useCameraLocations();
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const headingSub = useRef<Location.LocationSubscription | null>(null);

  // Live GPS for the viewfinder overlay (FUA mode only)
  const [livePos, setLivePos] = useState<Location.LocationObject | null>(null);

  // Compositor state — set after taking a FUA photo, cleared after compositing
  const [compositeData, setCompositeData] = useState<CompositeData | null>(null);
  const compositorRef = useRef<View>(null);
  // Called by the off-screen Image's onLoad
  const doCapture = useRef<(() => void) | null>(null);

  // Read camera params once on mount — caller sets them before navigating here
  const fuaTxDot = useRef(isTxDotFua()).current;

  // ── Heading subscription ────────────────────────────────────────────────────
  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled || status !== "granted") return;
      headingSub.current = await Location.watchHeadingAsync((h) => {
        const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (deg >= 0) setHeading(Math.round(deg));
      });
    })();
    return () => {
      cancelled = true;
      headingSub.current?.remove();
      headingSub.current = null;
    };
  }, []);

  // ── Live GPS polling for FUA viewfinder display ────────────────────────────
  useEffect(() => {
    if (!fuaTxDot || Platform.OS === "web") return;
    let cancelled = false;

    const poll = async () => {
      try {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!cancelled) setLivePos(pos);
      } catch {
        // GPS unavailable — viewfinder shows "Acquiring…"
      }
    };

    poll();
    const interval = setInterval(poll, 1_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [fuaTxDot]);

  // ── Wire up compositor capture callback ────────────────────────────────────
  useEffect(() => {
    if (!compositeData) {
      doCapture.current = null;
      return;
    }

    doCapture.current = async () => {
      // Let layout + image decode settle
      await new Promise<void>((r) => setTimeout(r, 80));
      try {
        const uri = await captureRef(compositorRef, {
          format: "jpg",
          quality: 0.88,
          result: "tmpfile",
        });

        // Save composited photo to device library
        let granted = mediaPermission?.granted;
        if (!granted) {
          const res = await requestMediaPermission();
          granted = res.granted;
        }
        if (granted) {
          await MediaLibrary.saveToLibraryAsync(uri);
        }

        setCameraResult({
          uri,
          location: compositeData.selectedLocation,
          headingLabel: compositeData.headingLabel,
        });
      } catch {
        // Fallback: use raw photo without overlay
        setCameraResult({
          uri: compositeData.rawUri,
          location: compositeData.selectedLocation,
          headingLabel: compositeData.headingLabel,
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

  // ── Capture handler ────────────────────────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });

      if (fuaTxDot) {
        // ── TxDOT FUA: get a fresh high-accuracy GPS fix at shutter time ─────
        let pos: Location.LocationObject | null = null;
        try {
          pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
        } catch {
          // GPS unavailable — overlay still shows heading; GPS fields show "--"
        }

        const headingLabel = heading !== null ? CARDINAL_FULL[getCardinal(heading)] : null;

        // Compute compositor logical dimensions so captureRef produces
        // the same physical pixel count as the original photo.
        const pixelRatio = PixelRatio.get();
        const photoW = photo.width ?? 4032;
        const photoH = photo.height ?? 3024;
        const compositeW = Math.round(photoW / pixelRatio);
        const compositeH = Math.round(photoH / pixelRatio);
        // Scale the TelemetryOverlay proportionally to compositor width
        const overlayScale = compositeW / SCREEN_W;

        setCompositeData({
          rawUri: photo.uri,
          compositeW,
          compositeH,
          overlayScale,
          heading,
          headingLabel,
          lat: pos?.coords.latitude ?? null,
          lon: pos?.coords.longitude ?? null,
          accuracyFt: pos?.coords.accuracy != null ? pos.coords.accuracy * 3.28084 : null,
          altitudeFt: pos?.coords.altitude != null ? pos.coords.altitude * 3.28084 : null,
          selectedLocation,
        });
        // doCapture fires when off-screen Image finishes loading.
        // setCapturing remains true until then.

      } else {
        // ── Normal path ──────────────────────────────────────────────────────
        if (Platform.OS !== "web") {
          let granted = mediaPermission?.granted;
          if (!granted) {
            const result = await requestMediaPermission();
            granted = result.granted;
          }
          if (granted) {
            await MediaLibrary.saveToLibraryAsync(photo.uri);
          }
        }
        clearCameraParams();
        setCameraResult({
          uri: photo.uri,
          location: selectedLocation,
          headingLabel: heading !== null ? CARDINAL_FULL[getCardinal(heading)] : null,
        });
        router.back();
      }
    } catch {
      setCapturing(false);
    }
  }, [capturing, fuaTxDot, heading, mediaPermission, requestMediaPermission, selectedLocation]);

  const handleCancel = useCallback(() => {
    clearCameraParams();
    setCameraResult(null);
    router.back();
  }, []);

  if (Platform.OS === "web") {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <Text style={{ color: "#fff", marginBottom: 20 }}>
          Camera not available in web preview.
        </Text>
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

  // Buttons offset below the live overlay when FUA mode is active
  const btnTopOffset = fuaTxDot ? OVERLAY_H : 0;
  const liveAccuracyFt = livePos?.coords.accuracy != null ? livePos.coords.accuracy * 3.28084 : null;
  const liveAltFt = livePos?.coords.altitude != null ? livePos.coords.altitude * 3.28084 : null;

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      {/* ── Live TelemetryOverlay — visible on viewfinder when TxDOT FUA ──── */}
      {fuaTxDot && (
        <View style={styles.viewfinderOverlay} pointerEvents="none">
          <View style={styles.viewfinderOverlayInner}>
            <TelemetryOverlay
              width={SCREEN_W}
              scale={1}
              heading={heading}
              lat={livePos?.coords.latitude ?? null}
              lon={livePos?.coords.longitude ?? null}
              accuracyFt={liveAccuracyFt}
              altitudeFt={liveAltFt}
            />
            {/* PREVIEW badge — signals this strip is live, not the saved overlay */}
            <View style={styles.previewBadge} pointerEvents="none">
              <Text style={styles.previewBadgeText}>PREVIEW</Text>
            </View>
          </View>
        </View>
      )}

      {/* Cancel / back — top left, below overlay in FUA mode */}
      <Pressable
        onPress={handleCancel}
        hitSlop={12}
        style={[styles.iconBtn, { top: btnTopOffset + insets.top + 12, left: 16 }]}
      >
        <Feather name="x" size={22} color="#fff" />
      </Pressable>

      {/* Compass badge — top right, below overlay in FUA mode */}
      {heading !== null && (
        <View style={[styles.compass, { top: btnTopOffset + insets.top + 8, right: 16 }]}>
          <Text style={styles.compassDeg}>{heading}°</Text>
          <Text style={styles.compassCard}>{getCardinal(heading)}</Text>
        </View>
      )}

      {/* Bottom overlay */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 20 }]}>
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
                onPress={() => {
                  Haptics.selectionAsync();
                  setSelectedLocation(active ? null : loc);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {loc}
                </Text>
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
      </View>

      {/* ── Off-screen compositor ─────────────────────────────────────────────
          Mounted only while a FUA photo is being processed.
          Width/height are set to photo.width/height ÷ PixelRatio so captureRef
          produces an image at the original camera resolution.
          The Image's onLoad triggers captureRef() to composite the raw photo
          and the scaled TelemetryOverlay into a single JPEG.
      ─────────────────────────────────────────────────────────────────────── */}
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
          <Image
            source={{ uri: compositeData.rawUri }}
            style={{ width: compositeData.compositeW, height: compositeData.compositeH }}
            resizeMode="cover"
            onLoad={() => doCapture.current?.()}
          />
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <TelemetryOverlay
              width={compositeData.compositeW}
              scale={compositeData.overlayScale}
              heading={compositeData.heading}
              lat={compositeData.lat}
              lon={compositeData.lon}
              accuracyFt={compositeData.accuracyFt}
              altitudeFt={compositeData.altitudeFt}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  viewfinderOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  viewfinderOverlayInner: {
    opacity: 0.82,
  },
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
  compassDeg: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  compassCard: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 1,
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 18,
    backgroundColor: "rgba(0,0,0,0.52)",
    alignItems: "center",
    gap: 18,
  },
  chipRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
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
  chipActive: {
    backgroundColor: "#007AFF",
    borderColor: "#007AFF",
  },
  chipText: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 13,
    fontWeight: "500",
  },
  chipTextActive: {
    color: "#fff",
    fontWeight: "600",
  },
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
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#fff",
  },
  permBtn: {
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  permBtnText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
});
