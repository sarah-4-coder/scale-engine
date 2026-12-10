import { useSyncExternalStore } from "react";
import { THEMES, type ThemeKey } from "@/theme/themes";

const key = "dotfluence.creator.appearance";
const eventName = "creator-appearance-change";
function readTheme(): ThemeKey {
  return localStorage.getItem(key) === "light" ? "light" : "dark";
}
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(eventName, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(eventName, callback);
  };
}
export function setCreatorAppearance(value: ThemeKey) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event(eventName));
}
export function useInfluencerThemeContext() {
  const themeKey = useSyncExternalStore(subscribe, readTheme, () => "dark" as const);
  return { theme: THEMES[themeKey], themeKey, loading: false };
}
