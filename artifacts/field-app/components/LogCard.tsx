import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ReanimatedSwipeable, { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { SharedValue, useAnimatedStyle, interpolate } from "react-native-reanimated";
import { useColors } from "@/hooks/useColors";
import { LocalLog } from "@/lib/logsDb";
import { getTemplateName } from "@/lib/categoriesDb";

interface Props {
  log: LocalLog;
  onPress: () => void;
  onDelete?: () => void;
}

function DeleteAction({
  dragX,
  onDelete,
}: {
  dragX: SharedValue<number>;
  onDelete: () => void;
}) {
  const colors = useColors();
  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragX.value, [-80, -40], [1, 0], "clamp"),
  }));

  return (
    <Animated.View style={[styles.deleteAction, animStyle]}>
      <TouchableOpacity
        style={[styles.deleteBtn, { backgroundColor: colors.destructive }]}
        onPress={onDelete}
        activeOpacity={0.8}
      >
        <Feather name="trash-2" size={20} color="#fff" />
        <Text style={styles.deleteBtnText}>Delete</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

export function LogCard({ log, onPress, onDelete }: Props) {
  const colors = useColors();
  const swipeRef = useRef<SwipeableMethods>(null);
  const isDirty = log.dirty && !log.synced;
  const isOffline = !log.server_id;

  const handleDeletePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    swipeRef.current?.close();
    Alert.alert(
      "Delete log from phone?",
      "This removes the log from your phone only. If it was already synced, it stays on the website.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            onDelete?.();
          },
        },
      ]
    );
  };

  const renderRightActions = (_prog: SharedValue<number>, dragX: SharedValue<number>) => (
    <DeleteAction dragX={dragX} onDelete={handleDeletePress} />
  );

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={renderRightActions}
      enabled={!!onDelete}
    >
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.75}
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={styles.body}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
              {log.structure_id ?? "No bridge number"}
            </Text>
            {(isDirty || isOffline) && (
              <View style={[styles.badge, { backgroundColor: colors.warning + "22" }]}>
                <Feather name="upload-cloud" size={11} color={colors.warning} />
              </View>
            )}
          </View>

          <View style={styles.meta}>
            {log.state && (
              <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                {getTemplateName(log.state)}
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

          {log.title && (
            <Text style={[styles.team, { color: colors.mutedForeground }]} numberOfLines={1}>
              {log.title}
            </Text>
          )}
        </View>
        <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
      </TouchableOpacity>
    </ReanimatedSwipeable>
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
  deleteAction: {
    justifyContent: "center",
    alignItems: "flex-end",
  },
  deleteBtn: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    width: 72,
    alignSelf: "stretch",
    paddingHorizontal: 12,
  },
  deleteBtnText: {
    color: "#fff",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
});
