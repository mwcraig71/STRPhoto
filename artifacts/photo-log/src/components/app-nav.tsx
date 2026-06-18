import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ClipboardList, Images, Settings, MessageSquarePlus, Archive } from "lucide-react";

const TABS = [
  { href: "/", label: "Photo Logs", icon: ClipboardList, desktopOnly: false },
  { href: "/photos", label: "Photos Working", icon: Images, desktopOnly: true },
  { href: "/archive", label: "Archive", icon: Archive, desktopOnly: true },
  { href: "/settings", label: "Settings", icon: Settings, desktopOnly: true },
  { href: "/feedback", label: "Feedback", icon: MessageSquarePlus, desktopOnly: true },
] as const;

interface AppNavProps {
  actions?: ReactNode;
}

export default function AppNav({ actions }: AppNavProps) {
  const [location] = useLocation();

  const isActive = (href: string) => {
    if (href === "/") return location === "/";
    return location.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-20 bg-card border-b shadow-sm">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-6 min-w-0">
          <img src="/logo.png" alt="Bridge Monkey" className="h-7 w-7 rounded" />
          <span className="font-bold text-sm tracking-tight whitespace-nowrap hidden sm:inline">Bridge Monkey</span>
          <nav className="flex items-center gap-1">
            {TABS.map(({ href, label, icon: Icon, desktopOnly }) => (
              <Link key={href} href={href}>
                <span
                  className={`${desktopOnly ? "hidden sm:inline-flex" : "inline-flex"} items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer select-none ${
                    isActive(href)
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </span>
              </Link>
            ))}
          </nav>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}
