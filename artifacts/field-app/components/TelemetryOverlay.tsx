/**
 * TelemetryOverlay — TxDOT FUA photo header.
 *
 * Renders two stacked bands at the top of a photo:
 *   1. Dark compass strip — scrolled degree scale centered on current heading
 *   2. White data bar   — HDG / GPS / ALT fields in monospace text
 *
 * The `scale` prop multiplies all fixed sizes so the same component works
 * both in the live viewfinder (scale=1, 390px wide) and in the high-res
 * off-screen compositor (scale ≈ photo.width / PixelRatio / SCREEN_W).
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";

// ─── Band heights at scale=1 ──────────────────────────────────────────────────
const BASE_COMPASS_H = 32;   // ~50% shorter than the original 64
const BASE_DATA_H = 40;

// ─── Cardinal mapping ────────────────────────────────────────────────────────
const CARDINALS: Partial<Record<number, string>> = {
  0: "N", 45: "NE", 90: "E", 135: "SE",
  180: "S", 225: "SW", 270: "W", 315: "NW",
  360: "N",
};

/** Degrees visible on each side of the centre line */
const HALF_RANGE = 50;

// ─── Helpers ─────────────────────────────────────────────────────────────────
function decimalToDMSStr(decimal: number, posChar: string, negChar: string): string {
  const dir = decimal >= 0 ? posChar : negChar;
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.round((minFloat - min) * 60);
  return `${deg}\u00b0${String(min).padStart(2, "0")}'${String(sec).padStart(2, "0")}"${dir}`;
}

function headingToCardinal(deg: number): string {
  const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
  return DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

// ─── Compass strip ───────────────────────────────────────────────────────────
function CompassStrip({
  heading,
  width,
  scale,
}: {
  heading: number;
  width: number;
  scale: number;
}) {
  const compassH = BASE_COMPASS_H * scale;
  const pxPerDeg = width / (HALF_RANGE * 2);
  const cx = width / 2;

  const markers: React.ReactNode[] = [];

  // ── Tick marks and degree numbers at 5° increments ────────────────────────
  for (let offset = -HALF_RANGE; offset <= HALF_RANGE; offset += 5) {
    const rawDeg = heading + offset;
    const normDeg = ((rawDeg % 360) + 360) % 360;
    const x = cx + offset * pxPerDeg;

    const isCardinal = normDeg % 45 === 0;
    const isTen = normDeg % 10 === 0;

    const tickH = isCardinal ? 11 * scale : isTen ? 7 * scale : 4 * scale;
    const tickBottom = isCardinal ? 2 * scale : isTen ? 3 * scale : 5 * scale;

    markers.push(
      <View
        key={`t${offset}`}
        style={{
          position: "absolute",
          left: x - 0.75 * scale,
          bottom: tickBottom,
          width: 1.5 * scale,
          height: tickH,
          backgroundColor: "rgba(255,255,255,0.75)",
        }}
      />,
    );

    // Degree numbers — only for non-cardinal multiples of 30
    if (normDeg % 30 === 0 && !isCardinal) {
      markers.push(
        <Text
          key={`n${offset}`}
          numberOfLines={1}
          style={{
            position: "absolute",
            top: 17 * scale,
            left: x - 11 * scale,
            color: "rgba(255,255,255,0.50)",
            fontSize: 7 * scale,
            width: 22 * scale,
            textAlign: "center",
          }}
        >
          {normDeg}
        </Text>,
      );
    }
  }

  // ── Cardinal labels at exact 1° positions ─────────────────────────────────
  // Rendered separately so they always appear regardless of whether the
  // cardinal degree aligns with a 5° tick step.
  const CARDINAL_DEGREES = [0, 45, 90, 135, 180, 225, 270, 315] as const;
  for (const cardinalDeg of CARDINAL_DEGREES) {
    // Shortest angular offset from current heading to this cardinal
    let diff = cardinalDeg - heading;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;

    if (Math.abs(diff) > HALF_RANGE) continue; // outside visible range

    const x = cx + diff * pxPerDeg;
    const label = CARDINALS[cardinalDeg];
    if (!label) continue;

    markers.push(
      <Text
        key={`c${cardinalDeg}`}
        numberOfLines={1}
        style={{
          position: "absolute",
          top: 2 * scale,
          left: x - 17 * scale,
          color: "#ffffff",
          fontSize: 13 * scale,
          fontFamily: "Inter_700Bold",
          width: 34 * scale,
          textAlign: "center",
          letterSpacing: -0.3,
        }}
      >
        {label}
      </Text>,
    );
  }

  return (
    <View
      style={{
        width,
        height: compassH,
        backgroundColor: "rgba(0,0,0,0.60)",
        overflow: "hidden",
        position: "relative",
      }}
    >
      {markers}
      {/* Green centre-line */}
      <View
        style={{
          position: "absolute",
          top: 1 * scale,
          left: cx - 1 * scale,
          width: 2 * scale,
          height: compassH - 2 * scale,
          backgroundColor: "#22c55e",
          borderRadius: 1 * scale,
        }}
      />
      {/* Green top-triangle indicator */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: cx - 5 * scale,
          width: 0,
          height: 0,
          borderLeftWidth: 5 * scale,
          borderRightWidth: 5 * scale,
          borderTopWidth: 7 * scale,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderTopColor: "#22c55e",
        }}
      />
    </View>
  );
}

// ─── GPS accuracy dot ─────────────────────────────────────────────────────────
function accuracyColor(accuracyFt: number | null): string {
  if (accuracyFt === null) return "#ef4444";
  if (accuracyFt < 30) return "#22c55e";
  if (accuracyFt < 100) return "#eab308";
  return "#ef4444";
}

// ─── Data bar ────────────────────────────────────────────────────────────────
function DataBar({
  width,
  scale,
  heading,
  lat,
  lon,
  accuracyFt,
  altitudeFt,
  showAccuracyDot,
}: {
  width: number;
  scale: number;
  heading: number | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
  showAccuracyDot: boolean;
}) {
  const dataH = BASE_DATA_H * scale;
  const fontSize = 10 * scale;

  const hdgStr =
    heading !== null
      ? `${Math.round(heading)}\u00b0 ${headingToCardinal(heading)} (T)`
      : "-- (T)";

  const gpsStr =
    lat !== null && lon !== null
      ? `${decimalToDMSStr(lat, "N", "S")}, ${decimalToDMSStr(lon, "E", "W")}` +
        (accuracyFt !== null ? ` \u00b1${Math.round(accuracyFt)}ft` : "")
      : "Acquiring\u2026";

  const altStr = altitudeFt !== null ? `${Math.round(altitudeFt)}ft` : "--";

  const dotColor = accuracyColor(accuracyFt);
  const dotSize = 8 * scale;

  return (
    <View
      style={{
        width,
        height: dataH,
        backgroundColor: "#f0f0f0",
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 10 * scale,
        gap: 8 * scale,
      }}
    >
      <Text style={{ fontFamily: "Courier", fontSize, color: "#111", fontWeight: "600" }} numberOfLines={1}>
        <Text style={{ color: "#555" }}>{"\u2191 "}</Text>
        {hdgStr}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", flex: 1, gap: 4 * scale, overflow: "hidden" }}>
        {showAccuracyDot && (
          <View
            style={{
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: dotColor,
              flexShrink: 0,
            }}
          />
        )}
        <Text style={{ fontFamily: "Courier", fontSize, color: "#111", fontWeight: "600", flex: 1 }} numberOfLines={1}>
          <Text style={{ color: "#555" }}>{"\u2609 "}</Text>
          {gpsStr}
        </Text>
      </View>
      <Text style={{ fontFamily: "Courier", fontSize, color: "#111", fontWeight: "600" }} numberOfLines={1}>
        <Text style={{ color: "#555" }}>{"\u25b3 "}</Text>
        {altStr}
      </Text>
    </View>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────
export interface TelemetryOverlayProps {
  width: number;
  scale?: number;
  heading: number | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
  /** Show the color-coded GPS accuracy dot. Default true. Set false for baked composites. */
  showAccuracyDot?: boolean;
}

export function TelemetryOverlay({
  width,
  scale = 1,
  heading,
  lat,
  lon,
  accuracyFt,
  altitudeFt,
  showAccuracyDot = true,
}: TelemetryOverlayProps) {
  return (
    <View style={{ width }}>
      <CompassStrip heading={heading ?? 0} width={width} scale={scale} />
      <DataBar
        width={width}
        scale={scale}
        heading={heading}
        lat={lat}
        lon={lon}
        accuracyFt={accuracyFt}
        altitudeFt={altitudeFt}
        showAccuracyDot={showAccuracyDot}
      />
    </View>
  );
}

export function getTelemetryOverlayHeight(scale = 1): number {
  return (BASE_COMPASS_H + BASE_DATA_H) * scale;
}
