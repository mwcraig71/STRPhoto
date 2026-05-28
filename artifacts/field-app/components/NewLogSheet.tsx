import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";

interface Props {
  visible: boolean;
  onClose: () => void;
  onCreate: (data: {
    title?: string;
    state?: string;
    structure_id?: string;
    team?: string;
    date?: string;
  }) => void;
}

export function NewLogSheet({ visible, onClose, onCreate }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [state, setState] = useState("");
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const handleCreate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onCreate({
      title: title.trim() || undefined,
      state: state.trim() || undefined,
      structure_id: structureId.trim() || undefined,
      team: team.trim() || undefined,
      date: date.trim() || undefined,
    });
    setTitle(""); setState(""); setStructureId(""); setTeam("");
    setDate(new Date().toISOString().slice(0, 10));
    onClose();
  };

  const inputStyle = [styles.input, { borderColor: colors.border, backgroundColor: colors.card, color: colors.foreground }];
  const labelStyle = [styles.label, { color: colors.mutedForeground }];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.sheet, { backgroundColor: colors.background }]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />

        <View style={styles.topRow}>
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>New Inspection Log</Text>
          <TouchableOpacity onPress={onClose}>
            <Feather name="x" size={22} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <Text style={labelStyle}>Title</Text>
          <TextInput
            style={inputStyle}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. TX - 12-102 Inspection"
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="next"
          />

          <Text style={labelStyle}>Structure ID</Text>
          <TextInput
            style={inputStyle}
            value={structureId}
            onChangeText={setStructureId}
            placeholder="e.g. 12-102-0271-14-450"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="characters"
            returnKeyType="next"
          />

          <Text style={labelStyle}>State</Text>
          <TextInput
            style={inputStyle}
            value={state}
            onChangeText={setState}
            placeholder="e.g. TX"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="characters"
            returnKeyType="next"
          />

          <Text style={labelStyle}>Team</Text>
          <TextInput
            style={inputStyle}
            value={team}
            onChangeText={setTeam}
            placeholder="e.g. FDS"
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="next"
          />

          <Text style={labelStyle}>Date</Text>
          <TextInput
            style={inputStyle}
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="done"
          />
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity
            onPress={handleCreate}
            style={[styles.createBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.createBtnText, { color: colors.primaryForeground }]}>Create Log</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingTop: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  form: { paddingHorizontal: 20, gap: 8, paddingBottom: 24 },
  label: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  footer: { paddingHorizontal: 20, paddingTop: 12 },
  createBtn: {
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: "center",
  },
  createBtnText: { fontSize: 16, fontFamily: "Inter_700Bold" },
});
