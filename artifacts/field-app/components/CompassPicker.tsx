import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
type Dir = (typeof DIRS)[number];

const DIR_LABELS: Record<Dir, string> = {
  N: "North",
  NE: "North East",
  E: "East",
  SE: "South East",
  S: "South",
  SW: "South West",
  W: "West",
  NW: "North West",
};

/** Convert 0-360 heading to nearest 8-point compass abbreviation */
function headingToDir(heading: number): Dir {
  const norm = ((heading % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return DIRS[idx];
}

/** Stored value ↔ Dir abbreviation */
function valueToDir(value: string): Dir | null {
  const upper = value.trim().toUpperCase();
  // Match "North", "North East", "NE", "N", etc.
  for (const d of DIRS) {
    if (upper === d) return d;
    if (upper === DIR_LABELS[d].toUpperCase()) return d;
  }
  return null;
}

interface Props {
  value: string;
  onChange: (label: string) => void;
  autoDetectOnMount?: boolean;
}

export function CompassPicker({ value, onChange, autoDetectOnMount = true }: Props) {
  const colors = useColors();
  const [detecting, setDetecting] = useState(false);
  const subRef = useRef<Location.LocationSubscription | null>(null);

  const selected = valueToDir(value);

  const pick = (d: Dir) => {
    Haptics.selectionAsync();
    onChange(DIR_LABELS[d]);
  };

  const detect = async () => {
    setDetecting(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setDetecting(false);
        return;
      }

      let settled = false;
      subRef.current?.remove();
      subRef.current = await Location.watchHeadingAsync((h) => {
        const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (raw >= 0 && !settled) {
          settled = true;
          // +180° corrects for the platform compass convention: the API reports
          // the direction the device Y-axis points, which is 180° opposite the
          // rear camera lens direction.
          const corrected = (raw + 180) % 360;
          const dir = headingToDir(corrected);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onChange(DIR_LABELS[dir]);
          subRef.current?.remove();
          subRef.current = null;
          setDetecting(false);
        }
      });

      // Fallback: give up after 3s
      setTimeout(() => {
        if (!settled) {
          subRef.current?.remove();
          subRef.current = null;
          setDetecting(false);
        }
      }, 3000);
    } catch {
      setDetecting(false);
    }
  };

  // Auto-detect on mount only when no value is set yet
  useEffect(() => {
    if (autoDetectOnMount && !value.trim()) {
      detect();
    }
    return () => {
      subRef.current?.remove();
      subRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="always"
      >
        {DIRS.map((d) => {
          const isSelected = selected === d;
          return (
            <TouchableOpacity
              key={d}
              onPress={() => pick(d)}
              activeOpacity={0.7}
              style={[
                styles.btn,
                isSelected
                  ? { backgroundColor: colors.primary, borderColor: colors.primary }
                  : { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text
                style={[
                  styles.btnText,
                  { color: isSelected ? colors.primaryForeground : colors.mutedForeground },
                ]}
              >
                {d}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* Compass auto-detect button */}
        <TouchableOpacity
          onPress={detect}
          activeOpacity={0.7}
          disabled={detecting}
          style={[
            styles.btn,
            styles.detectBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {detecting ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Feather name="navigation" size={14} color={colors.primary} />
          )}
        </TouchableOpacity>
      </ScrollView>

      {selected && (
        <Text style={[styles.label, { color: colors.mutedForeground }]}>
          {DIR_LABELS[selected]}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
    paddingHorizontal: 1,
  },
  btn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  detectBtn: {
    width: 32,
    marginLeft: 4,
  },
  btnText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  label: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    paddingLeft: 2,
  },
});
