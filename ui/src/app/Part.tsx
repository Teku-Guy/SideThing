import type { ReactNode } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";

/**
 * Round everything that is not the screen itself: the tabs, the backdrop and each overlay, so that
 * one that breaks while drawing never takes the rest with it. A small part is then left out without
 * a word, because the message is made to fill a screen. `fills` is for a part that covers the whole
 * stage and hides what is behind it: there the message shows in its place. `contents`, so the part
 * is laid out as if this were not here.
 */
export function Part({ look, fills = false, children }: { look: string; fills?: boolean; children: ReactNode }) {
  return (
    <div className={`contents ${fills ? "[&>[role=alert]]:absolute [&>[role=alert]]:inset-0 [&>[role=alert]]:z-40" : "[&>[role=alert]]:hidden"}`}>
      <ErrorBoundary resetKey={look}>{children}</ErrorBoundary>
    </div>
  );
}
