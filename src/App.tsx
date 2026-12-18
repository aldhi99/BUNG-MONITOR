import { useState } from "react";
import { SettingsPanel } from "./components/SettingsPanel";
import { useMonitor } from "./hooks/useMonitor";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { useAppearance } from "./lib/appearance";
import type { LayoutProps, Tab } from "./types/ui";

export default function App() {
  const monitor = useMonitor();
  const [appearance, saveAppearance] = useAppearance();
  const [tab, setTab] = useState<Tab>("overview");
  const [showSettings, setShowSettings] = useState(false);

  const layoutProps: LayoutProps = {
    snapshot: monitor.snapshot,
    history: monitor.history,
    status: monitor.status,
    error: monitor.error,
    configError: monitor.configError,
    tab,
    onTab: setTab,
    settingsOpen: showSettings,
    settingsDisabled: !monitor.config,
    onToggleSettings: () => setShowSettings((v) => !v),
  };

  return (
    <>
      <DashboardLayout {...layoutProps} />

      {showSettings && monitor.config && (
        <div className="fixed right-4 top-16 z-30 w-[330px] max-w-[calc(100vw-2rem)]">
          <SettingsPanel
            key={JSON.stringify(monitor.config)}
            config={monitor.config}
            error={monitor.configError}
            onSave={monitor.saveConfig}
            appearance={appearance}
            onSaveAppearance={saveAppearance}
          />
        </div>
      )}
    </>
  );
}
