import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { Category } from "@/lib/categoriesDb";

interface Props {
  value: string;
  onChange: (name: string) => void;
  categories: Category[];
}

export function CategoryPicker({ value, onChange, categories }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, query]);

  const showCustom =
    query.trim().length > 0 &&
    !categories.some((c) => c.name.toLowerCase() === query.trim().toLowerCase());

  const select = (name: string) => {
    Haptics.selectionAsync();
    onChange(name);
    setQuery("");
    setOpen(false);
  };

  const openSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery("");
    setOpen(true);
  };

  return (
    <>
      <TouchableOpacity
        onPress={openSheet}
        activeOpacity={0.7}
        style={[
          styles.trigger,
          { borderColor: colors.border, backgroundColor: colors.card },
        ]}
      >
        <Text
          style={[
            styles.triggerText,
            { color: value ? colors.foreground : colors.mutedForeground },
          ]}
          numberOfLines={1}
        >
          {value || "Select category…"}
        </Text>
        <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
      </TouchableOpacity>

      <Modal
        visible={open}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={[styles.sheet, { backgroundColor: colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>
              Category
            </Text>
            <TouchableOpacity onPress={() => setOpen(false)} hitSlop={12}>
              <Feather name="x" size={22} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <View style={[styles.searchWrap, { borderColor: colors.border }]}>
            <Feather name="search" size={15} color={colors.mutedForeground} style={styles.searchIcon} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search or type a custom category…"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.searchInput, { color: colors.foreground }]}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => {
                const text = query.trim();
                if (text) select(text);
              }}
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
                <Feather name="x-circle" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(c) => c.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
            ListHeaderComponent={
              showCustom ? (
                <TouchableOpacity
                  onPress={() => select(query.trim())}
                  activeOpacity={0.7}
                  style={[
                    styles.item,
                    styles.customItem,
                    { borderColor: colors.primary, backgroundColor: colors.card },
                  ]}
                >
                  <Feather name="plus" size={15} color={colors.primary} />
                  <Text style={[styles.customText, { color: colors.primary }]} numberOfLines={1}>
                    Use "{query.trim()}"
                  </Text>
                </TouchableOpacity>
              ) : null
            }
            renderItem={({ item }) => {
              const isSelected = item.name === value;
              return (
                <TouchableOpacity
                  onPress={() => select(item.name)}
                  activeOpacity={0.7}
                  style={[
                    styles.item,
                    { borderColor: colors.border, backgroundColor: colors.card },
                    isSelected && { borderColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.itemText,
                      { color: isSelected ? colors.primary : colors.foreground },
                    ]}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  {isSelected && (
                    <Feather name="check" size={16} color={colors.primary} />
                  )}
                </TouchableOpacity>
              );
            }}
            ItemSeparatorComponent={() => (
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
            )}
            ListEmptyComponent={
              !showCustom ? (
                <Text style={[styles.empty, { color: colors.mutedForeground }]}>
                  No categories match. Type above to use a custom value.
                </Text>
              ) : null
            }
          />
        </KeyboardAvoidingView>
      </Modal>
    </>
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
    gap: 8,
  },
  triggerText: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  sheet: { flex: 1, paddingTop: 8 },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchIcon: { flexShrink: 0 },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    padding: 0,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderLeftWidth: 0,
  },
  itemText: { fontSize: 15, fontFamily: "Inter_500Medium", flex: 1 },
  customItem: {
    flexDirection: "row",
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 4,
    borderWidth: 1,
    borderRadius: 8,
    borderStyle: "dashed",
    paddingHorizontal: 14,
  },
  customText: { fontSize: 15, fontFamily: "Inter_600SemiBold", flex: 1 },
  empty: {
    textAlign: "center",
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    padding: 32,
  },
});
