import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changePassword, login, requestPasswordRecovery, type AuthUser } from "@/lib/auth";

export default function LoginPage({ onLogin }: { onLogin: (user: AuthUser) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(email, password);
      if (user.mustChangePassword) {
        setTemporaryPassword(password);
        setPendingUser(user);
      } else {
        onLogin(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const recover = async () => {
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setMessage(await requestPasswordRecovery(email));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery failed");
    } finally {
      setBusy(false);
    }
  };

  const finishPasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(temporaryPassword, newPassword);
      if (pendingUser) onLogin({ ...pendingUser, mustChangePassword: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password change failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Bridge Monkey</CardTitle>
          <CardDescription>{pendingUser ? "Choose a new password" : "Sign in to continue"}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={pendingUser ? finishPasswordChange : onSubmit} className="space-y-4">
            {pendingUser ? (
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={busy} minLength={8} required autoFocus />
              </div>
            ) : (
              <>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                required
              />
            </div>
              </>
            )}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Please wait…" : pendingUser ? "Set New Password" : "Sign In"}
            </Button>
            {!pendingUser && (
              <>
                <Button type="button" variant="link" className="w-full" onClick={recover} disabled={busy}>Forgot password?</Button>
                <p className="text-xs text-muted-foreground text-center">Need an account? Ask your administrator to add you.</p>
              </>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
