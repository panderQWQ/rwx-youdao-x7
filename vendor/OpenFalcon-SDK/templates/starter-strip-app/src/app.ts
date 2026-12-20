import { defineApp } from "@openfalcon/sdk";
import IndexPage from "./pages/index.vue";

export default defineApp({
  name: "OpenFalcon 示例",
  version: "1.0.0",
  pages: {
    index: async () => IndexPage,
  },
});
