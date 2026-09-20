import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { changePassword, requestPasswordRecovery } from "@/lib/auth";

export function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mustChange, setMustChange] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const onSubmit = async () => {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const user = await signIn(email, password);
      setTemporaryPassword(password);
      setMustChange(user.mustChangePassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const onRecover = async () => {
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setMessage(await requestPasswordRecovery(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery failed");
    } finally {
      setBusy(false);
    }
  };

  const onChangePassword = async () => {
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(temporaryPassword, newPassword);
      await signIn(email, newPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password change failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.card}>
          <Text style={styles.title}>Bridge Monkey</Text>
          <Text style={styles.subtitle}>{mustChange ? "Choose a new password" : "Sign in to continue"}</Text>

          {mustChange ? (
            <TextInput style={styles.input} placeholder="New password" placeholderTextColor="#8a8a8e" secureTextEntry value={newPassword} onChangeText={setNewPassword} editable={!busy} onSubmitEditing={onChangePassword} />
          ) : (
            <>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor="#8a8a8e"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor="#8a8a8e"
            secureTextEntry
            textContentType="password"
            value={password}
            onChangeText={setPassword}
            editable={!busy}
            onSubmitEditing={onSubmit}
          />
            </>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.success}>{message}</Text> : null}

          <TouchableOpacity
            style={[styles.button, busy && styles.buttonDisabled]}
            onPress={mustChange ? onChangePassword : onSubmit}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>{mustChange ? "Set New Password" : "Sign In"}</Text>
            )}
          </TouchableOpacity>

          {!mustChange && (
            <>
              <TouchableOpacity onPress={onRecover} disabled={busy}><Text style={styles.recovery}>Forgot password?</Text></TouchableOpacity>
              <Text style={styles.hint}>Need an account? Ask your administrator to add you.</Text>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0b0b0c" },
  container: { flex: 1, justifyContent: "center", padding: 24 },
  card: { width: "100%", maxWidth: 420, alignSelf: "center" },
  title: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    color: "#fff",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#9a9aa0",
    textAlign: "center",
    marginTop: 6,
    marginBottom: 28,
  },
  input: {
    backgroundColor: "#1c1c1f",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2c2c30",
    color: "#fff",
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  error: {
    color: "#ff6b6b",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    marginBottom: 12,
    textAlign: "center",
  },
  success: { color: "#66d19e", fontSize: 14, textAlign: "center", marginBottom: 12 },
  recovery: { color: "#6ea0ff", fontSize: 14, textAlign: "center", marginTop: 16 },
  button: {
    backgroundColor: "#2f6fed",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  hint: {
    color: "#6f6f76",
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginTop: 20,
  },
});
