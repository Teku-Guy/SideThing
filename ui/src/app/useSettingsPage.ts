import { useEffect, useRef, useState } from "react";
import { loadSettings, saveSettings, type ScreenId } from "../settings";
import { startPage, stepPage, type PageEvent, type PageState } from "../settings-page/model";
import { applyValues, ROWS, valuesOf } from "../settings-page/rows";

/** The settings, kept in the browser, and the Settings page that changes them (`page` is null while closed). */
export function useSettingsPage(startsOpen: boolean) {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => saveSettings(settings), [settings]);

  const [page, setPage] = useState<PageState | null>(() => (startsOpen ? startPage(ROWS, valuesOf(settings)) : null));
  // The page as it stands right now, not as it was at the last draw: several dial steps can
  // arrive before the screen redraws, and each must step from the one before it.
  const pageNow = useRef(page);
  const showPage = (next: PageState | null) => {
    pageNow.current = next;
    setPage(next);
  };
  return {
    settings,
    page,
    show: (screen: ScreenId) => setSettings((now) => ({ ...now, screen })),
    open: () => showPage(startPage(ROWS, valuesOf(settings))),
    /** Closes it and keeps what a row edited in place stands at. */
    close: () => showPage(null),
    // A row that changes in place moves its value as the dial turns; a row with its own page
    // moves it only on a press. The settings are touched only when a value really changed.
    onEvent: (event: PageEvent) => {
      const before = pageNow.current;
      if (!before) return;
      const result = stepPage(ROWS, before, event);
      if (result.state.values !== before.values) setSettings((now) => applyValues(now, result.state.values));
      showPage(result.close ? null : result.state);
    },
  };
}
