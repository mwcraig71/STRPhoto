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
  categories: string[];
  placeholder?: string;
}

export function CategoryPicker({ value, onChange, categories, placeholder = "Select category…" }: Props) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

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

  // No template categories → free-text fallback
  if (categories.length === 0) {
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
          {categories.map((cat, idx) => {
            const selected = cat === value;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => {
                  Haptics.selectionAsync();
                  onChange(cat);
                  setOpen(false);
                }}
                activeOpacity={0.7}
                style={[
                  styles.item,
                  { borderColor: colors.border },
                  idx < categories.length - 1 && styles.itemBorder,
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
          })}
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
});
