import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "@bridge_field/rewrite_prompt";

export const DEFAULT_REWRITE_PROMPT =
  "Rewrite the following bridge inspection note to be concise and technically accurate. Use standard bridge inspection terminology. Return only the rewritten text, no commentary.";

export async function getRewritePrompt(): Promise<string> {
  try {
    const stored = await AsyncStorage.getItem(KEY);
    return stored ?? DEFAULT_REWRITE_PROMPT;
  } catch {
    return DEFAULT_REWRITE_PROMPT;
  }
}

export async function setRewritePrompt(prompt: string): Promise<void> {
  await AsyncStorage.setItem(KEY, prompt);
}
