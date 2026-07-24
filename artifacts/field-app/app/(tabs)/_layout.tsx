import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, View, useColorScheme } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useSyncContext } from "@/context/SyncContext";

export default function TabLayout() {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const { pendingCount, pendingBridgeCount } = useSyncContext();
  const isDark = colorScheme === "dark";
  const isWeb = Platform.OS === "web";

  const tabBarBg = isDark ? "rgba(18,18,18,0.92)" : "rgba(255,255,255,0.92)";

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: false,
        tabBarStyle: {
          position: "absolute",
          backgroundColor: tabBarBg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () => (
          <View style={{ flex: 1, backgroundColor: tabBarBg }} />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Logs",
          tabBarIcon: ({ color }) => (
            <Feather name="file-text" size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="sync"
        options={{
          title: "Sync",
          tabBarBadge: pendingBridgeCount > 0 ? pendingBridgeCount : undefined,
          tabBarIcon: ({ color }) => (
            <Feather name="refresh-cw" size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color }) => (
            <Feather name="settings" size={22} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
