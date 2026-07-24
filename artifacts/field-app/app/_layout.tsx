import { beacon } from "@/lib/startupTrace";
import { Feather } from "@expo/vector-icons";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { useFonts } from "expo-font";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DbProvider } from "@/context/DbContext";
import { SyncProvider } from "@/context/SyncContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { LoginScreen } from "@/components/LoginScreen";
import { getToken } from "@/lib/auth";
import { setBaseUrl, setAuthTokenGetter } from "@workspace/api-client-react";

console.log("[trace] 3. _layout module init");
beacon("3-layout-module-init");
setBaseUrl(`https://${process.env.EXPO_PUBLIC_DOMAIN}`);
// Every generated-client call carries the stored bearer token.
setAuthTokenGetter(getToken);

SplashScreen.preventAutoHideAsync();
console.log("[trace] 4. _layout module init done");
beacon("4-layout-module-init-done");

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="log/[id]" options={{ headerShown: false }} />
    </Stack>
  );
}

/** Blocks the app behind sign-in. A stored token counts as signed in even
 *  when offline — the server re-validates on every sync. */
function AuthGate({ children }: { children: React.ReactNode }) {
  const { ready, signedIn } = useAuth();
  if (!ready) return null;
  if (!signedIn) return <LoginScreen />;
  return <>{children}</>;
}

export default function RootLayout() {
  console.log("[trace] 5. RootLayout rendering");
  beacon("5-root-layout-rendering");
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    ...Feather.font,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <AuthProvider>
              <AuthGate>
                <DbProvider>
                  <SyncProvider>
                    <RootLayoutNav />
                  </SyncProvider>
                </DbProvider>
              </AuthGate>
            </AuthProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
