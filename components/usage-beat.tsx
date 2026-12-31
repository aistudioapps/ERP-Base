"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Tells the ERP, anonymously, that a page was opened and, once a minute, that it is in use (visible and touched in the last minute), so
 * the owner can see usage (lib/usage). Sends only the first part of the address (the module), never anything typed. Stops for good if the
 * server answers 404 (usage reporting is off) or 401 (signed out).
 */
export function UsageBeat() {
  const path = usePathname();
  const off = useRef(false);
  const send = (k: "open" | "minute", p: string) => {
    if (off.current) return;
    fetch("/api/usage/beat", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ p: `/${p.split("/")[1] ?? ""}`, k }) })
      .then((r) => { if (r.status === 404 || r.status === 401) off.current = true; })
      .catch(() => undefined); // offline: the next beat tries again
  };
  useEffect(() => { send("open", path); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let touched = Date.now();
    const touch = () => { touched = Date.now(); };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - touched <= 60_000) send("minute", location.pathname);
    }, 60_000);
    return () => { window.clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touch)); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
