"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import styles from "./SeekerAppBanner.module.css";

const PACKAGE = "com.seekertracker";
const DEEP_LINK = "solanadappstore://details?id=" + PACKAGE;
const FALLBACK = "https://seekertracker.com/dapps/" + PACKAGE;
const DISMISSED_KEY = "seekertracker-app-banner-dismissed";

type UAData = {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string }>;
};

function isSeekerUserAgent(ua: string): boolean {
  const details = ua.match(/\(([^)]*\bAndroid\b[^)]*)\)/i)?.[1];
  if (!details) return false;
  return details.split(";").some((part) => {
    const device = part.trim().split(/\s+Build\//i)[0].trim();
    return /^(?:Solana\s+)?Seeker$/i.test(device);
  });
}

function isInApp(): boolean {
  const win = window as Window & {
    ReactNativeWebView?: unknown;
    seekerTrackerApp?: unknown;
  };
  const ua = navigator.userAgent || "";
  if (win.ReactNativeWebView || win.seekerTrackerApp) return true;
  if (/\bSeekerTracker(?:App)?\//i.test(ua) || /\bcom\.seekertracker\b/i.test(ua)) {
    return true;
  }
  const referrer = document.referrer || "";
  if (/^android-app:\/\/com\.seekertracker(?:\.mobile)?(?:[/?#]|$)/i.test(referrer)) {
    try {
      window.sessionStorage.setItem("seekertracker-in-app", "1");
    } catch {
      // Storage may be unavailable.
    }
    return true;
  }
  try {
    if (window.sessionStorage.getItem("seekertracker-in-app") === "1") return true;
  } catch {
    // Continue without session storage.
  }
  return false;
}

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export default function SeekerAppBanner() {
  const [mode, setMode] = useState<"hidden" | "seeker" | "preview">("hidden");
  const [notice, setNotice] = useState("");
  const cleanupLaunch = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const override = params.get("seekerbanner");

    if (override === "0" || isInApp()) return;

    if (override === "1") {
      setMode("preview");
      return;
    }

    if (wasDismissed()) return;

    const ua = navigator.userAgent || "";
    const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
    const android = /\bAndroid\b/i.test(ua) || uaData?.platform?.toLowerCase() === "android";
    if (!android) return;

    const show = () => {
      if (!cancelled && !isInApp() && !wasDismissed()) setMode("seeker");
    };

    if (isSeekerUserAgent(ua)) {
      show();
    } else if (uaData?.getHighEntropyValues) {
      try {
        uaData
          .getHighEntropyValues(["model"])
          .then((values) => {
            if (/^(?:Solana\s+)?Seeker$/i.test((values.model || "").trim())) show();
          })
          .catch(() => {
            // Leave the banner hidden when the device cannot be identified.
          });
      } catch {
        // Some browsers disallow high-entropy client hints.
      }
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === DISMISSED_KEY && event.newValue === "1") {
        cleanupLaunch.current?.();
        setMode("hidden");
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
      cleanupLaunch.current?.();
    };
  }, []);

  useEffect(() => () => cleanupLaunch.current?.(), []);

  const dismiss = () => {
    cleanupLaunch.current?.();
    if (mode !== "preview") {
      try {
        window.localStorage.setItem(DISMISSED_KEY, "1");
      } catch {
        // The banner still closes for this page view.
      }
    }
    setMode("hidden");
  };

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    cleanupLaunch.current?.();
    setNotice("");

    const fallback = () => {
      const path = window.location.pathname.replace(/\/$/, "");
      if (path === "/dapps/" + PACKAGE || path === "/apps/" + PACKAGE) {
        setNotice("Couldn't open the dApp Store. You're viewing the listing here.");
        return;
      }
      window.location.assign("/dapps/" + PACKAGE);
    };

    const ua = navigator.userAgent || "";
    const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData;
    if (!/\bAndroid\b/i.test(ua) && uaData?.platform?.toLowerCase() !== "android") {
      event.preventDefault();
      fallback();
      return;
    }

    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", cleanup);
      window.removeEventListener("pagehide", cleanup);
      cleanupLaunch.current = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") cleanup();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      if (document.visibilityState === "visible" && document.hasFocus()) fallback();
    }, 1800);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", cleanup);
    window.addEventListener("pagehide", cleanup);
    cleanupLaunch.current = cleanup;
  };

  if (mode === "hidden") return null;

  return (
    <aside
      className={styles.banner}
      aria-label="Open in the Seeker Tracker app"
      data-seeker-app-banner=""
    >
      <div className={styles.inner}>
        <button
          type="button"
          className={styles.close}
          onClick={dismiss}
          aria-label="Dismiss Seeker Tracker app banner"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.icon}
          src="/seeker-tracker-app-icon.png"
          alt=""
          width={40}
          height={40}
        />
        <div className={styles.copy}>
          <strong className={styles.title}>Seeker Tracker</strong>
          <span className={styles.subtitle}>
            {notice || "Open in the Solana dApp Store"}
          </span>
        </div>
        <a
          className={styles.open}
          href={DEEP_LINK}
          onClick={open}
          aria-label="Open Seeker Tracker in the Solana dApp Store"
        >
          Open
        </a>
      </div>
      <span className={styles.srOnly} role="status">
        {notice}
      </span>
    </aside>
  );
}
