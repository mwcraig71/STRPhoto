import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";

interface Props {
  value: string;
  onChange: (cat: string) => void;
  templateCategories: string[];
  customCategories: string[];
  recentCategories?: string[];
  onClearRecents?: () => void;
  placeholder?: string;
}

export function CategoryPicker({
  value,
  onChange,
  templateCategories = [],
  customCategories = [],
  recentCategories = [],
  onClearRecents,
  placeholder = "Select category…",
}: Props) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

  const hasRecent = recentCategories.length > 0;
  const hasTemplate = templateCategories.length > 0;
  const hasCustom = customCategories.length > 0;
  const hasAny = hasTemplate || hasCustom;

  const inputBase = {
    borderWidth: 1 as const,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    borderColor: colors.border,
    backgroundColor: colors.card,
    color: colors.foreground,
  };

  // No categories at all → free-text fallback
  if (!hasAny) {
    return (
      <TextInput
        style={inputBase as TextInputProps["style"]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
      />
    );
  }

  const renderItem = (cat: string, idx: number, isLast: boolean) => {
    const selected = cat === value;
    return (
      <TouchableOpacity
        key={cat + idx}
        onPress={() => {
          Haptics.selectionAsync();
          onChange(cat);
          setOpen(false);
        }}
        activeOpacity={0.7}
        style={[
          styles.item,
          { borderColor: colors.border },
          !isLast && styles.itemBorder,
          selected && { backgroundColor: colors.primary + "18" },
        ]}
      >
        <Text
          style={[
            styles.itemText,
            { color: selected ? colors.primary : colors.foreground },
          ]}
          numberOfLines={1}
        >
          {cat}
        </Text>
        {selected && (
          <Feather name="check" size={15} color={colors.primary} />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View>
      {/* Trigger */}
      <TouchableOpacity
        onPress={() => {
          Haptics.selectionAsync();
          setOpen((o) => !o);
        }}
        activeOpacity={0.7}
        style={[
          styles.trigger,
          {
            borderColor: open ? colors.primary : colors.border,
            backgroundColor: colors.card,
          },
        ]}
      >
        <Text
          style={[
            styles.triggerText,
            { color: value ? colors.foreground : colors.mutedForeground },
          ]}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
        <Feather
          name={open ? "chevron-up" : "chevron-down"}
          size={16}
          color={colors.mutedForeground}
        />
      </TouchableOpacity>

      {/* Dropdown list */}
      {open && (
        <View
          style={[
            styles.list,
            { borderColor: colors.border, backgroundColor: colors.card },
          ]}
        >
          {/* Recently used categories */}
          {hasRecent && (
            <>
              <View
                style={[
                  styles.divider,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <Feather name="clock" size={11} color={colors.mutedForeground} />
                <Text style={[styles.dividerText, { color: colors.mutedForeground }]}>
                  Recently used
                </Text>
                {onClearRecents && (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      onClearRecents();
                    }}
                    hitSlop={8}
                  >
                    <Text style={[styles.clearText, { color: colors.mutedForeground }]}>
                      Clear
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              {recentCategories.map((cat, idx) =>
                renderItem(
                  cat,
                  idx,
                  !hasTemplate && !hasCustom && idx === recentCategories.length - 1
                )
              )}
              {(hasTemplate || hasCustom) && (
                <View style={[styles.sectionGap, { borderColor: colors.border }]} />
              )}
            </>
          )}

          {/* Template-sourced categories */}
          {templateCategories.map((cat, idx) =>
            renderItem(cat, idx + recentCategories.length, !hasCustom && idx === templateCategories.length - 1)
          )}

          {/* Divider + custom categories */}
          {hasCustom && (
            <>
              <View
                style={[
                  styles.divider,
                  { backgroundColor: colors.muted, borderColor: colors.border },
                ]}
              >
                <Feather name="alert-triangle" size={11} color={colors.mutedForeground} />
                <Text style={[styles.dividerText, { color: colors.mutedForeground }]}>
                  Only use if no option above applies
                </Text>
              </View>
              {customCategories.map((cat, idx) =>
                renderItem(cat, idx + recentCategories.length + templateCategories.length, idx === customCategories.length - 1)
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  triggerText: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    marginRight: 8,
  },
  list: {
    marginTop: 4,
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  itemBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  itemText: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    marginRight: 8,
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.3,
    flex: 1,
  },
  sectionGap: {
    height: StyleSheet.hairlineWidth,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  clearText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.3,
    textDecorationLine: "underline",
  },
});
