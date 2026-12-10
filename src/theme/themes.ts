/* eslint-disable @typescript-eslint/no-explicit-any */
export type ThemeKey = "light" | "dark";

export type ThemeConfig = {
  [x: string]: any;
  key: ThemeKey;
  name: string;
  background: string;
  card: string;
  primary: string;
  accent: string;
  text: string;
  muted: string;
  radius: string;
};

export const THEMES: Record<ThemeKey, ThemeConfig> = {
  dark: {
    key: "dark",
    name: "Studio Dark",
    background: "#0A0A0B",
    card: "bg-card text-card-foreground border border-border rounded-2xl shadow-sm",
    primary: "from-[#3B82F6] to-[#1D4ED8]", // Professional Blue/Indigo
    accent: "text-primary",
    text: "text-foreground",
    muted: "text-muted-foreground",
    radius: "rounded-[24px]",
  },
  light: {
    key: "light",
    name: "Studio Light",
    background: "#FFFFFF", // Pure White
    card: "bg-card text-card-foreground border border-border rounded-2xl shadow-sm",
    primary: "from-[#2563eb] to-[#3b82f6]", // Professional Blue
    accent: "text-primary",
    text: "text-foreground", // Dark Navy/Slate for better contrast than pure black
    muted: "text-muted-foreground",
    radius: "rounded-[40px]",
  },
};