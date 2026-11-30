import { THEMES } from "@/theme/themes";

const darkTheme = {
  theme: THEMES.dark,
  themeKey: "dark" as const,
  loading: false,
};

export const useInfluencerThemeContext = (): {
  theme: typeof THEMES.dark;
  themeKey: keyof typeof THEMES;
  loading: boolean;
} => darkTheme;
