import { defineApp } from "@openfalcon/sdk";
import IndexPage from "./pages/index.vue";

export default defineApp({
  name: "Strip Defender 2D",
  version: "1.0.0",
  pages: {
    index: async () => IndexPage,
  },
});
