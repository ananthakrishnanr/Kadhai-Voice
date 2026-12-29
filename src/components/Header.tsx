import { Settings } from "lucide-react";
import type { AppView } from "../types";

interface HeaderProps {
  currentView: AppView;
  hasReport: boolean;
  onNavigate: (view: AppView) => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onOpenApiSettings: () => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: "start", label: "Start" },
  { id: "report", label: "Report" },
  { id: "reader", label: "Adaptive Reader" },
  { id: "test", label: "Test Page" },
];

export function Header({
  currentView,
  hasReport,
  onNavigate,
  onPrimaryAction,
  primaryActionLabel,
  onOpenApiSettings,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border-warm bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 md:h-16 md:flex-nowrap md:gap-8 md:py-0">
        {/* Zone 1: Single wordmark element */}
        <button
          type="button"
          onClick={() => onNavigate("start")}
          className="order-1 shrink-0 whitespace-nowrap font-display text-xl font-semibold tracking-tight text-ink transition-opacity hover:opacity-80"
        >
          Reading Check
        </button>

        {/* Zone 2: Clean text navigation links (no scroll container or overflow) */}
        <nav
          aria-label="Main navigation"
          className="order-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 md:order-2 md:w-auto md:flex-nowrap md:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              currentView === item.id ||
              (item.id === "start" && currentView === "tasks");
            const isDisabled = item.id === "report" && !hasReport;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onNavigate(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-1.5 text-sm font-medium leading-tight transition-colors ${
                  isActive
                    ? "text-ink"
                    : isDisabled
                      ? "cursor-not-allowed text-ink-muted/45"
                      : "text-ink-muted hover:text-ink"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-sage"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: API Settings (grown-up) + Primary action button */}
        <div className="order-2 flex shrink-0 items-center gap-2 md:order-3">
          <button
            type="button"
            onClick={onOpenApiSettings}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border-warm bg-ivory px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-oat"
          >
            <Settings className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            API Settings
          </button>
          <button
            type="button"
            onClick={onPrimaryAction}
            className="whitespace-nowrap rounded-lg bg-sage px-4 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover active:translate-y-px"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
