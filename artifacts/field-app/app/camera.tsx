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
import { getCameraParams, clearCameraParams, isTxDotFua } from "@/lib/cameraParams";
import { TelemetryOverlay } from "@/components/TelemetryOverlay";
import { useCameraLocations } from "@/hooks/useCameraLocations";

const SCREEN_W = Dimensions.get("screen").width;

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
  photoWidth: number;
  photoHeight: number;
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

  // Compositor state — set after taking a FUA photo, cleared after compositing
  const [compositeData, setCompositeData] = useState<CompositeData | null>(null);
  const compositorRef = useRef<View>(null);
  // Triggered by the off-screen Image's onLoad after compositeData is set
  const doCapture = useRef<(() => void) | null>(null);

  // Read camera params once on mount — caller sets them before navigating here
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fuaTxDot = useRef(isTxDotFua()).current;

  // Use Location.watchHeadingAsync() — tilt-compensated, declination-corrected —
  // instead of the raw Magnetometer which requires manual tilt compensation.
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

  // When compositeData is set, wire up the async capture callback for Image.onLoad
  useEffect(() => {
    if (!compositeData) {
      doCapture.current = null;
      return;
    }

    doCapture.current = async () => {
      // Brief settle — let layout + image decode finish
      await new Promise<void>((r) => setTimeout(r, 80));
      try {
        const uri = await captureRef(compositorRef, {
          format: "jpg",
          quality: 0.88,
          result: "tmpfile",
        });

        // Save composited (stamped) photo to device library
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

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85 });

      if (fuaTxDot) {
        // ── TxDOT FUA path: capture GPS then composite overlay ───────────────
        let pos: Location.LocationObject | null = null;
        try {
          pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
        } catch {
          // GPS unavailable — overlay still shows heading; GPS fields show "--"
        }

        const headingLabel = heading !== null ? CARDINAL_FULL[getCardinal(heading)] : null;

        setCompositeData({
          rawUri: photo.uri,
          photoWidth: photo.width ?? 4032,
          photoHeight: photo.height ?? 3024,
          heading,
          headingLabel,
          lat: pos?.coords.latitude ?? null,
          lon: pos?.coords.longitude ?? null,
          accuracyFt: pos?.coords.accuracy != null ? pos.coords.accuracy * 3.28084 : null,
          altitudeFt: pos?.coords.altitude != null ? pos.coords.altitude * 3.28084 : null,
          selectedLocation,
        });
        // doCapture will fire when the off-screen Image finishes loading.
        // setCapturing stays true until then.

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

  // ── Compositor dimensions ──────────────────────────────────────────────────
  const compositeW = SCREEN_W;
  const compositeH = compositeData
    ? Math.round(compositeW * (compositeData.photoHeight / compositeData.photoWidth))
    : 0;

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

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      {/* TxDOT FUA mode indicator — subtle top banner while overlay is active */}
      {fuaTxDot && heading !== null && (
        <View style={[styles.fuaBanner, { top: insets.top + 4 }]} pointerEvents="none">
          <Text style={styles.fuaBannerText}>TxDOT FUA · telemetry overlay active</Text>
        </View>
      )}

      {/* Cancel / back — top left */}
      <Pressable
        onPress={handleCancel}
        hitSlop={12}
        style={[styles.iconBtn, { top: insets.top + 12, left: 16 }]}
      >
        <Feather name="x" size={22} color="#fff" />
      </Pressable>

      {/* Compass badge — top right */}
      {heading !== null && (
        <View style={[styles.compass, { top: insets.top + 8, right: 16 }]}>
          <Text style={styles.compassDeg}>{heading}°</Text>
          <Text style={styles.compassCard}>{getCardinal(heading)}</Text>
        </View>
      )}

      {/* Bottom overlay */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 20 }]}>
        {/* Location chips */}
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

        {/* Shutter button */}
        <Pressable
          onPress={handleCapture}
          disabled={capturing}
          style={[styles.shutter, capturing && { opacity: 0.6 }]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
      </View>

      {/* ── Off-screen compositor ─────────────────────────────────────────────
          Mounted only while a FUA photo is being processed. The Image's onLoad
          triggers captureRef(), which composites photo + overlay into a single
          JPEG and routes the result back through the normal camera result path.
      ─────────────────────────────────────────────────────────────────────── */}
      {compositeData !== null && (
        <View
          ref={compositorRef}
          collapsable={false}
          style={[
            styles.compositor,
            { left: -(compositeW + 200), width: compositeW, height: compositeH },
          ]}
        >
          <Image
            source={{ uri: compositeData.rawUri }}
            style={{ width: compositeW, height: compositeH }}
            resizeMode="cover"
            onLoad={() => doCapture.current?.()}
          />
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <TelemetryOverlay
              width={compositeW}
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
  fuaBanner: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 10,
  },
  fuaBannerText: {
    color: "#22c55e",
    fontSize: 11,
    fontWeight: "600",
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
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
  compositor: {
    position: "absolute",
    top: 0,
    overflow: "hidden",
  },
});
