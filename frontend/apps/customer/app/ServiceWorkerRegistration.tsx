"use client";
import { useEffect } from "react";

/** Registers /sw.js after the page is idle so it never competes with the first data requests. */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => { void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {}); };
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const schedule = () => (idle ? idle(register, { timeout: 5000 }) : window.setTimeout(register, 3000));
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
  }, []);
  return null;
}
