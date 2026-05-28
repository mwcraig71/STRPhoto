import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import { LocalLog } from "@/lib/logsDb";

interface Props {
  log: LocalLog;
  onPress: () => void;
}

export function LogCard({ log, onPress }: Props) {
  const colors = useColors();
  const isDirty = log.dirty && !log.synced;
  const isOffline = !log.server_id;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <View style={styles.body}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
            {log.title ?? "Untitled log"}
          </Text>
          {(isDirty || isOffline) && (
            <View style={[styles.badge, { backgroundColor: colors.warning + "22" }]}>
              <Feather name="upload-cloud" size={11} color={colors.warning} />
            </View>
          )}
        </View>

        <View style={styles.meta}>
          {log.structure_id && (
            <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
              {log.structure_id}
            </Text>
          )}
          {log.state && (
            <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
              {log.state}
            </Text>
          )}
          {log.date && (
            <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
              {log.date}
            </Text>
          )}
        </View>

        {log.team && (
          <Text style={[styles.team, { color: colors.mutedForeground }]}>{log.team}</Text>
        )}
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 8,
  },
  body: { flex: 1, gap: 4 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontFamily: "Inter_600SemiBold" },
  badge: { borderRadius: 4, padding: 3 },
  meta: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metaText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  team: { fontSize: 12, fontFamily: "Inter_400Regular" },
});
