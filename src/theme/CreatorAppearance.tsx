import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import "./creator-appearance.css";

export default function CreatorAppearance() {
  const { pathname } = useLocation();
  const { themeKey } = useInfluencerTheme();
  const creator = /^\/(dashboard|profile-setup|account-setup|apply|influencer-login|login|signup|join|i)(\/|$)/.test(pathname);
  useLayoutEffect(() => {
    if (!creator) {
      if (!/^\/(agency|company|admin)(\/|$)/.test(pathname)) return;
      const manifest = document.createElement("link");
      manifest.rel = "manifest";
      manifest.href = "/workspace.webmanifest";
      document.head.append(manifest);
      return () => manifest.remove();
    }
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = "/manifest.webmanifest";
    document.head.append(manifest);
    document.body.dataset.creatorAppearance = themeKey;
    return () => { manifest.remove(); delete document.body.dataset.creatorAppearance; };
  }, [creator, themeKey, pathname]);
  return null;
}
