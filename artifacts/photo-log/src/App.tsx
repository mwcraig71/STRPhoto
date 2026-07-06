import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { persister } from "@/lib/persister";
import OfflineBanner from "@/components/offline-banner";
import { useOfflineSync } from "@/lib/use-offline-sync";
import { useTemplates } from "@/lib/use-templates";

import { useEffect, useState } from "react";
import { setUnauthorizedHandler } from "@workspace/api-client-react";
import LoginPage from "./pages/login";
import { checkSession } from "@/lib/auth";

// Any generated-client call that gets a 401 flips the app to the login screen.
setUnauthorizedHandler(() => {
  window.dispatchEvent(new Event("app:unauthorized"));
});

import Dashboard from "./pages/dashboard";
import PhotoLogEditor from "./pages/photo-log-editor";
import FileRename from "./pages/file-rename";
import PhotosLanding from "./pages/photos-landing";
import PhotosWorking from "./pages/photos-working";
import Settings from "./pages/settings";
import Feedback from "./pages/feedback";
import ArchivePage from "./pages/archive";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "offlineFirst",
      staleTime: 1000 * 60 * 5,        // data fresh for 5 min
      gcTime: 1000 * 60 * 60 * 24,     // keep in cache for 24 h
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      networkMode: "offlineFirst",
    },
  },
});

function SyncManager() {
  useOfflineSync();
  useTemplates(); // keeps localStorage template cache in sync with server
  return null;
}

/**
 * Gate the whole app behind sign-in. A network failure during the check
 * counts as signed in so offline mode keeps working — the server re-checks
 * every request once connectivity returns, and any 401 flips us back here.
 */
function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<"checking" | "in" | "out">("checking");

  useEffect(() => {
    let cancelled = false;
    checkSession().then((result) => {
      if (!cancelled) setState(result === "out" ? "out" : "in");
    });

    // Any API response anywhere in the app that comes back 401 flips to the
    // login screen (e.g. cookie expired mid-session).
    const onUnauthorized = () => setState("out");
    window.addEventListener("app:unauthorized", onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener("app:unauthorized", onUnauthorized);
    };
  }, []);

  if (state === "checking") return null;
  if (state === "out") return <LoginPage onLogin={() => setState("in")} />;
  return <>{children}</>;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/photos" component={PhotosLanding} />
      <Route path="/photos/:structureId" component={PhotosWorking} />
      <Route path="/logs/:id" component={PhotoLogEditor} />
      <Route path="/logs/:id/rename" component={FileRename} />
      <Route path="/archive" component={ArchivePage} />
      <Route path="/settings" component={Settings} />
      <Route path="/feedback" component={Feedback} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 1000 * 60 * 60 * 24, // 24 h
      }}
    >
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AuthGate>
            <Router />
            <SyncManager />
            <OfflineBanner />
          </AuthGate>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </PersistQueryClientProvider>
  );
}

export default App;
