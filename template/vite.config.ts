import { defineConfig } from "vite";
import alloy from "vite-plugin-alloy";

export default defineConfig({
  plugins: [
    alloy({
      entry: "src/watch/main.ts",
    }),
  ],
});
