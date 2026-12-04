import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.futurehackers.h4ck",
  appName: "H4CK",
  webDir: "../web/dist",
  server: {
    androidScheme: "https",
    cleartext: true,
  },
};

export default config;
