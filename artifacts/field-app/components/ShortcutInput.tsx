import React, { useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";

interface Shortcut {
  id: string;
  text: string;
  category: string | null;
}

interface Props extends Omit<TextInputProps, "value" | "onChangeText"> {
  value: string;
  onChangeText: (text: string) => void;
  shortcuts: Shortcut[];
  activeCategory?: string;
  inputStyle?: TextInputProps["style"];
}

function normCat(c: string | null | undefined): string {
  return c?.toLowerCase().trim() ?? "";
}

export function ShortcutInput({
  value,
  onChangeText,
  shortcuts,
  activeCategory,
  inputStyle,
  ...rest
}: Props) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  const suggestions = useMemo(() => {
    if (!shortcuts.length) return [];
    const query = value.toLowerCase().trim();
    const activeCat = normCat(activeCategory);

    const filtered = shortcuts.filter(
      (s) => query === "" || s.text.toLowerCase().includes(query)
    );

    filtered.sort((a, b) => {
      const aMatch = activeCat && normCat(a.category) === activeCat ? 0 : 1;
      const bMatch = activeCat && normCat(b.category) === activeCat ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.text.localeCompare(b.text);
    });

    return filtered;
  }, [value, shortcuts, activeCategory]);

  const showChips = focused && suggestions.length > 0;

  return (
    <View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 180)}
        style={[
          styles.input,
          { borderColor: colors.border, backgroundColor: colors.card, color: colors.foreground },
          inputStyle,
        ]}
        placeholderTextColor={colors.mutedForeground}
        {...rest}
      />

      {showChips && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
        >
          {suggestions.map((s) => {
            const activeCat = normCat(activeCategory);
            const isPriority = activeCat !== "" && normCat(s.category) === activeCat;
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => onChangeText(s.text)}
                activeOpacity={0.7}
                style={[
                  styles.chip,
                  isPriority
                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                    : { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: isPriority ? colors.primaryForeground : colors.foreground },
                  ]}
                  numberOfLines={1}
                >
                  {s.text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  chipScroll: {
    marginTop: 6,
  },
  chipRow: {
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 2,
    paddingBottom: 2,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
});
