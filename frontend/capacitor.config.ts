import type { CapacitorConfig } from "@capacitor/cli";

// Remote mode: the native shell renders the LIVE board, so the app updates on
// every atlas deploy and never carries a stale bundle. webDir is only the
// bootstrap fallback (cap sync copies it into the shell).
const config: CapacitorConfig = {
  appId: "beer.guapo613.familyhub",
  appName: "Family Hub",
  webDir: "dist",
  server: {
    url: "https://family.guapo613.beer",
    allowNavigation: ["family.guapo613.beer"],
  },
  ios: {
    contentInset: "automatic",
  },
};

export default config;
