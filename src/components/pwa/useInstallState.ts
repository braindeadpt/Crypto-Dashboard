"use client";

import { useSyncExternalStore } from "react";
import {
  getDeferredInstallPrompt,
  subscribeInstallPrompt,
} from "./installBus";

export type InstallPlatform = "android" | "iphone";

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

function detectPlatform(): InstallPlatform {
  if (typeof navigator === "undefined") return "android";
  const ua = navigator.userAgent.toLowerCase();
  const touchMac =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/.test(ua) || touchMac) return "iphone";
  return "android";
}

function subscribePlatform(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}

function readStandalone() {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorWithStandalone;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    nav.standalone === true
  );
}

function subscribeStandalone(listener: () => void) {
  const standaloneMq = window.matchMedia("(display-mode: standalone)");
  const fullscreenMq = window.matchMedia("(display-mode: fullscreen)");
  standaloneMq.addEventListener("change", listener);
  fullscreenMq.addEventListener("change", listener);
  window.addEventListener("appinstalled", listener);
  return () => {
    standaloneMq.removeEventListener("change", listener);
    fullscreenMq.removeEventListener("change", listener);
    window.removeEventListener("appinstalled", listener);
  };
}

export function useInstallState() {
  const deferredPrompt = useSyncExternalStore(
    subscribeInstallPrompt,
    getDeferredInstallPrompt,
    () => null,
  );
  const standalone = useSyncExternalStore(
    subscribeStandalone,
    readStandalone,
    () => false,
  );
  const detectedPlatform = useSyncExternalStore(
    subscribePlatform,
    detectPlatform,
    () => "android" as InstallPlatform,
  );

  return { deferredPrompt, standalone, detectedPlatform };
}
