import { useEffect } from "react";

// Warn the user before a browser refresh/close/tab-close when `enabled` is true.
// Browsers no longer allow custom text in the native dialog — we can only trigger it.
export function useBeforeUnloadWarning(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [enabled]);
}
