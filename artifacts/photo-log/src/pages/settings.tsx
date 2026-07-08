import { useState, type ComponentType } from "react";
import { logout as logoutSession } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { LayoutTemplate, FileText, Users, LogOut } from "lucide-react";
import AppNav from "@/components/app-nav";
import PhotoLogTemplatesSection from "@/components/settings/photo-log-templates-section";
import WorkTemplatesSection from "@/components/settings/work-templates-section";
import UsersSection from "@/components/settings/users-section";

type Section = "photo-log-templates" | "work-templates" | "users";

const NAV_ITEMS: { id: Section; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { id: "photo-log-templates", label: "Photo Log Templates", icon: LayoutTemplate },
  { id: "work-templates", label: "Work Templates", icon: FileText },
  { id: "users", label: "Users", icon: Users },
];

export default function Settings() {
  const [activeSection, setActiveSection] = useState<Section>("photo-log-templates");

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AppNav />

      <main className="flex-1 flex max-w-[1400px] mx-auto w-full">
        {/* Left sidebar nav */}
        <aside className="w-56 shrink-0 border-r flex flex-col py-6 px-3 gap-1">
          <p className="px-3 mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Settings
          </p>
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveSection(id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors text-left w-full ${
                activeSection === id
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}

          <div className="mt-auto pt-4 border-t">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground"
              onClick={async () => {
                await logoutSession();
                window.dispatchEvent(new Event("app:unauthorized"));
              }}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </aside>

        {/* Main content */}
        <div className="flex-1 p-6 min-w-0 overflow-auto">
          {activeSection === "photo-log-templates" && <PhotoLogTemplatesSection />}
          {activeSection === "work-templates" && <WorkTemplatesSection />}
          {activeSection === "users" && <UsersSection />}
        </div>
      </main>
    </div>
  );
}
