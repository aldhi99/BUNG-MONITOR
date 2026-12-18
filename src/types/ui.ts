import type { ConnectionStatus, Snapshot } from "./metrics";
import type { History } from "../lib/history";

export type Tab = "overview" | "processes" | "ports" | "history";

/** Props yang diterima setiap layout template. */
export interface LayoutProps {
  snapshot: Snapshot | null;
  history: History;
  status: ConnectionStatus;
  error: string | null;
  configError: string | null;
  tab: Tab;
  onTab: (tab: Tab) => void;
  settingsOpen: boolean;
  settingsDisabled: boolean;
  onToggleSettings: () => void;
}
