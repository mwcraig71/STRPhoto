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
          <Router />
          <SyncManager />
          <OfflineBanner />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </PersistQueryClientProvider>
  );
}

export default App;
