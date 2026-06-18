/**
 * TelemetryOverlay — TxDOT FUA photo header.
 *
 * Renders two stacked bands at the top of a photo:
 *   1. Dark compass strip — scrolled degree scale centered on current heading
 *   2. White data bar   — HDG / GPS / ALT fields in monospace text
 *
 * Props are the frozen telemetry values captured at shutter time.
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";

// ─── Band heights ────────────────────────────────────────────────────────────
const COMPASS_H = 64;
const DATA_H = 40;

// ─── Compass geometry ────────────────────────────────────────────────────────
/** Degrees visible on each side of the center line */
const HALF_RANGE = 50;
/** Pixels per degree (computed at render time from `width`) */

// ─── Cardinal mapping ────────────────────────────────────────────────────────
const CARDINALS: Partial<Record<number, string>> = {
  0: "N", 45: "NE", 90: "E", 135: "SE",
  180: "S", 225: "SW", 270: "W", 315: "NW",
  360: "N",
};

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
function CompassStrip({ heading, width }: { heading: number; width: number }) {
  const pxPerDeg = width / (HALF_RANGE * 2);
  const cx = width / 2;

  const markers: React.ReactNode[] = [];

  // Render one tick/label for every 5° in the visible range
  for (let offset = -HALF_RANGE; offset <= HALF_RANGE; offset += 5) {
    const rawDeg = heading + offset;
    const normDeg = ((rawDeg % 360) + 360) % 360;
    const x = cx + offset * pxPerDeg;

    const isCardinal = normDeg % 45 === 0;
    const isTen = normDeg % 10 === 0;

    // Tick mark
    const tickH = isCardinal ? 18 : isTen ? 11 : 6;
    markers.push(
      <View
        key={`t${offset}`}
        style={[
          styles.tick,
          {
            left: x - 0.75,
            height: tickH,
            bottom: isCardinal ? 4 : isTen ? 7 : 10,
          },
        ]}
      />,
    );

    // Cardinal label (N, NE, E …)
    if (isCardinal && CARDINALS[normDeg]) {
      markers.push(
        <Text key={`c${offset}`} style={[styles.cardinalLabel, { left: x - 11 }]}>
          {CARDINALS[normDeg]}
        </Text>,
      );
    }

    // Numeric degree label every 30°
    if (normDeg % 30 === 0 && !isCardinal) {
      markers.push(
        <Text key={`n${offset}`} style={[styles.degLabel, { left: x - 11 }]}>
          {normDeg}
        </Text>,
      );
    }
  }

  return (
    <View style={[styles.compassStrip, { width, height: COMPASS_H }]}>
      {markers}
      {/* Center bearing line */}
      <View style={[styles.centerLine, { left: cx - 1, height: COMPASS_H - 2 }]} />
      {/* Top triangle indicator */}
      <View style={[styles.centerTriangle, { left: cx - 5 }]} />
    </View>
  );
}

// ─── Data bar ────────────────────────────────────────────────────────────────
function DataBar({
  width,
  heading,
  lat,
  lon,
  accuracyFt,
  altitudeFt,
}: {
  width: number;
  heading: number | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
}) {
  const hdgStr =
    heading !== null
      ? `${Math.round(heading)}\u00b0\u00a0${headingToCardinal(heading)}\u00a0(T)`
      : "--\u00b0";

  const gpsStr =
    lat !== null && lon !== null
      ? `${decimalToDMSStr(lat, "N", "S")}, ${decimalToDMSStr(lon, "E", "W")}` +
        (accuracyFt !== null ? ` \u00b1${Math.round(accuracyFt)}ft` : "")
      : "--";

  const altStr = altitudeFt !== null ? `${Math.round(altitudeFt)}ft` : "--";

  return (
    <View style={[styles.dataBar, { width, height: DATA_H }]}>
      <Text style={styles.dataItem} numberOfLines={1}>
        <Text style={styles.dataIcon}>{"\u2191\u00a0"}</Text>
        {hdgStr}
      </Text>
      <Text style={styles.dataSep}>{"  "}</Text>
      <Text style={[styles.dataItem, { flex: 1 }]} numberOfLines={1}>
        <Text style={styles.dataIcon}>{"\u2609\u00a0"}</Text>
        {gpsStr}
      </Text>
      <Text style={styles.dataSep}>{"  "}</Text>
      <Text style={styles.dataItem} numberOfLines={1}>
        <Text style={styles.dataIcon}>{"\u25b3\u00a0"}</Text>
        {altStr}
      </Text>
    </View>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────
export interface TelemetryOverlayProps {
  width: number;
  heading: number | null;
  lat: number | null;
  lon: number | null;
  accuracyFt: number | null;
  altitudeFt: number | null;
}

export function TelemetryOverlay({
  width,
  heading,
  lat,
  lon,
  accuracyFt,
  altitudeFt,
}: TelemetryOverlayProps) {
  return (
    <View style={{ width }}>
      <CompassStrip heading={heading ?? 0} width={width} />
      <DataBar
        width={width}
        heading={heading}
        lat={lat}
        lon={lon}
        accuracyFt={accuracyFt}
        altitudeFt={altitudeFt}
      />
    </View>
  );
}

export const TELEMETRY_OVERLAY_H = COMPASS_H + DATA_H;

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  compassStrip: {
    backgroundColor: "#1a1a1a",
    overflow: "hidden",
    position: "relative",
  },
  tick: {
    position: "absolute",
    width: 1.5,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
  cardinalLabel: {
    position: "absolute",
    top: 6,
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
    width: 22,
    textAlign: "center",
    letterSpacing: -0.2,
  },
  degLabel: {
    position: "absolute",
    top: 6,
    color: "rgba(255,255,255,0.55)",
    fontSize: 10,
    fontWeight: "500",
    width: 22,
    textAlign: "center",
  },
  centerLine: {
    position: "absolute",
    top: 1,
    width: 2,
    backgroundColor: "#22c55e",
    borderRadius: 1,
  },
  centerTriangle: {
    position: "absolute",
    top: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#22c55e",
  },
  dataBar: {
    backgroundColor: "#f0f0f0",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
  },
  dataItem: {
    fontFamily: "Courier",
    fontSize: 10,
    color: "#111",
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  dataIcon: {
    color: "#555",
    fontWeight: "700",
  },
  dataSep: {
    fontSize: 10,
    color: "transparent",
  },
});
