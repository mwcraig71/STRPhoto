import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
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
import { getMetaValue, setMetaValue } from "@/lib/db";
import { getAvailableTemplates, type AvailableTemplate } from "@/lib/categoriesDb";
import { TEMPLATE_OPTIONS } from "@/lib/templateData";
import { useSyncContext } from "@/context/SyncContext";

const FALLBACK_TEMPLATES: AvailableTemplate[] = TEMPLATE_OPTIONS.map((t) => ({
  id: t.id,
  name: t.label,
  hidden_columns: null,
  fua_label: null,
}));

const DIRECTIONS = ["North", "East", "South", "West"] as const;
type Direction = typeof DIRECTIONS[number];

interface Props {
  visible: boolean;
  onClose: () => void;
  onCreate: (data: {
    title?: string;
    state?: string;
    structure_id?: string;
    team?: string;
    date?: string;
    stations_ahead?: string;
  }) => void;
}

export function NewLogSheet({ visible, onClose, onCreate }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { templatesVersion } = useSyncContext();
  const [title, setTitle] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [selectedDirection, setSelectedDirection] = useState<Direction | null>(null);
  const [structureId, setStructureId] = useState("");
  const [team, setTeam] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [templateOptions, setTemplateOptions] = useState<AvailableTemplate[]>(FALLBACK_TEMPLATES);

  // Re-read the template list from SQLite whenever:
  //  • the sheet becomes visible, OR
  //  • a pullTemplates() call completes (startup pull or manual sync).
  // This ensures newly synced templates (e.g. Oklahoma) appear without the
  // user needing to close and reopen the sheet.
  useEffect(() => {
    const dbTemplates = getAvailableTemplates();
    setTemplateOptions(dbTemplates.length > 0 ? dbTemplates : FALLBACK_TEMPLATES);
  }, [templatesVersion]);

  // Pre-fill template, title, and team from the last successful create when
  // the sheet opens.
  useEffect(() => {
    if (!visible) return;
    const savedTemplate = getMetaValue("newlog:template");
    const savedTitle = getMetaValue("newlog:title");
    const savedTeam = getMetaValue("newlog:team");
    if (savedTemplate) setSelectedTemplate(savedTemplate);
    if (savedTitle) setTitle(savedTitle);
    if (savedTeam) setTeam(savedTeam);
    setDate(new Date().toISOString().slice(0, 10));
    const dbTemplates = getAvailableTemplates();
    setTemplateOptions(dbTemplates.length > 0 ? dbTemplates : FALLBACK_TEMPLATES);
  }, [visible]);

  const reset = () => {
    setTitle(""); setSelectedTemplate(null); setSelectedDirection(null);
    setStructureId(""); setTeam("");
    setDate(new Date().toISOString().slice(0, 10));
  };

  const handleCreate = () => {
    if (!selectedTemplate) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    // Persist template, title, and team for the next log creation.
    setMetaValue("newlog:template", selectedTemplate);
    setMetaValue("newlog:title", title.trim());
    setMetaValue("newlog:team", team.trim());
    // Always send a title so logs are never untitled. Fall back to a composed
    // title from state + structure ID, matching the web app's behavior.
    const composedTitle =
      title.trim() ||
      (structureId.trim()
        ? `${selectedTemplate} - ${structureId.trim()} Inspection`
        : "New Photo Log");
    onCreate({
      title: composedTitle,
      state: selectedTemplate,
      structure_id: structureId.trim() || undefined,
      team: team.trim() || undefined,
      date: date.trim() || undefined,
      stations_ahead: selectedDirection ?? undefined,
    });
    reset();
    onClose();
  };

  const handleClose = () => { reset(); onClose(); };

  const selectedTemplateLabel = templateOptions.find(t => t.id === selectedTemplate)?.name;

  const inputStyle = [styles.input, { borderColor: colors.border, backgroundColor: colors.card, color: colors.foreground }];
  const labelStyle = [styles.label, { color: colors.mutedForeground }];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.sheet, { backgroundColor: colors.background }]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />

        <View style={styles.topRow}>
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>New Inspection Log</Text>
          <TouchableOpacity onPress={handleClose} hitSlop={12}>
            <Feather name="x" size={22} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">

          {/* Template dropdown */}
          <Text style={labelStyle}>Template</Text>
          <TouchableOpacity
            onPress={() => { Haptics.selectionAsync(); setShowTemplatePicker(true); }}
            style={[styles.select, { borderColor: selectedTemplate ? colors.primary : colors.border, backgroundColor: colors.card }]}
            activeOpacity={0.7}
          >
            <Text style={[styles.selectText, { color: selectedTemplate ? colors.foreground : colors.mutedForeground }]}>
              {selectedTemplateLabel ?? "Select a template…"}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>

          {/* Stations Ahead selector */}
          <Text style={labelStyle}>Stations Ahead</Text>
          <View style={styles.templateRow}>
            {DIRECTIONS.map((dir) => {
              const active = selectedDirection === dir;
              return (
                <TouchableOpacity
                  key={dir}
                  onPress={() => { Haptics.selectionAsync(); setSelectedDirection(active ? null : dir); }}
                  style={[
                    styles.templateChip,
                    {
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primary : colors.card,
                    },
                  ]}
                >
                  <Text style={[styles.templateChipText, { color: active ? colors.primaryForeground : colors.foreground }]}>
                    {dir}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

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
            returnKeyType="next"
          />

          <Text style={labelStyle}>Title <Text style={{ textTransform: "none", letterSpacing: 0 }}>(optional)</Text></Text>
          <TextInput
            style={inputStyle}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Inspection 05/28/2026"
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="done"
          />
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12, borderTopColor: colors.border }]}>
          <TouchableOpacity
            onPress={handleCreate}
            disabled={!selectedTemplate}
            style={[styles.createBtn, { backgroundColor: selectedTemplate ? colors.primary : colors.muted }]}
          >
            <Text style={[styles.createBtnText, { color: selectedTemplate ? colors.primaryForeground : colors.mutedForeground }]}>
              {selectedTemplate ? "Create Log" : "Select a template above"}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* Template picker modal */}
      <Modal
        visible={showTemplatePicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTemplatePicker(false)}
      >
        <Pressable style={styles.pickerBackdrop} onPress={() => setShowTemplatePicker(false)}>
          <Pressable
            style={[styles.pickerSheet, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => {}}
          >
            <Text style={[styles.pickerTitle, { color: colors.mutedForeground }]}>SELECT TEMPLATE</Text>
            {templateOptions.map((tpl, i) => {
              const active = selectedTemplate === tpl.id;
              const isLast = i === templateOptions.length - 1;
              return (
                <TouchableOpacity
                  key={tpl.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedTemplate(tpl.id);
                    setShowTemplatePicker(false);
                  }}
                  style={[
                    styles.pickerRow,
                    !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                  ]}
                  activeOpacity={0.6}
                >
                  <Text style={[styles.pickerRowText, { color: active ? colors.primary : colors.foreground }]}>
                    {tpl.name}
                  </Text>
                  {active && <Feather name="check" size={16} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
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
  select: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectText: { fontSize: 15, fontFamily: "Inter_400Regular", flex: 1 },
  templateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  templateChip: {
    borderWidth: 1.5,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  templateChipText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  footer: { paddingHorizontal: 20, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  createBtn: {
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: "center",
  },
  createBtnText: { fontSize: 16, fontFamily: "Inter_700Bold" },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  pickerSheet: {
    width: "100%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  pickerTitle: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    textAlign: "center",
    paddingVertical: 12,
  },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  pickerRowText: { fontSize: 16, fontFamily: "Inter_400Regular" },
});
