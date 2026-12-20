import { defineConfig } from "vite";
import openfalcon from "@openfalcon/vite-plugin";

export default defineConfig({
  plugins: [openfalcon()],
});
