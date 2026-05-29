import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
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

const TEMPLATES: { id: string; label: string; subtitle: string }[] = [
  { id: "NC",      label: "NCDOT",   subtitle: "North Carolina DOT" },
  { id: "TX",      label: "TxDOT",   subtitle: "Texas DOT" },
  { id: "TX-NSTM", label: "TxDOT NSTM", subtitle: "Texas — Non-Std Members" },
  { id: "SC",      label: "SCDOT",   subtitle: "South Carolina DOT" },
];

export function NewLogSheet({ visible, onClose, onCreate }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const handleCreate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onCreate({
      title: title.trim() || undefined,
      state: selectedTemplate ?? undefined,
      structure_id: structureId.trim() || undefined,
      team: team.trim() || undefined,
      date: date.trim() || undefined,
    });
    setTitle(""); setSelectedTemplate(null); setStructureId(""); setTeam("");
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
          {/* Template picker */}
          <Text style={labelStyle}>Template</Text>
          <View style={styles.templateGrid}>
            {TEMPLATES.map((tpl) => {
              const active = selectedTemplate === tpl.id;
              return (
                <TouchableOpacity
                  key={tpl.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedTemplate(active ? null : tpl.id);
                  }}
                  style={[
                    styles.templateCard,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary + "14" : colors.card,
                    },
                  ]}
                >
                  <Text style={[styles.templateLabel, { color: active ? colors.primary : colors.foreground }]}>
                    {tpl.label}
                  </Text>
                  <Text style={[styles.templateSub, { color: active ? colors.primary + "bb" : colors.mutedForeground }]}>
                    {tpl.subtitle}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={labelStyle}>Title</Text>
          <TextInput
            style={inputStyle}
            value={title}
            onChangeText={setTitle}
            placeholder={selectedTemplate ? `${TEMPLATES.find(t => t.id === selectedTemplate)?.label} Inspection` : "e.g. Main St Bridge Inspection"}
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

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={handleCreate}
            style={[
              styles.createBtn,
              { backgroundColor: selectedTemplate ? colors.primary : colors.muted },
            ]}
          >
            <Text style={[styles.createBtnText, { color: selectedTemplate ? colors.primaryForeground : colors.mutedForeground }]}>
              {selectedTemplate
                ? `Create ${TEMPLATES.find(t => t.id === selectedTemplate)?.label} Log`
                : "Select a template to continue"}
            </Text>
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
  templateGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  templateCard: {
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: "47%",
    flex: 1,
  },
  templateLabel: { fontSize: 14, fontFamily: "Inter_700Bold" },
  templateSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1 },
  createBtn: {
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: "center",
  },
  createBtnText: { fontSize: 16, fontFamily: "Inter_700Bold" },
});
