import { defineApp } from "@openfalcon/sdk";
import ShadePage from "./pages/index.vue";
import TasksPage from "./pages/tasks.vue";

export default defineApp({
  name: "极简控制中心",
  version: "1.0.0",
  pages: {
    index: async () => ShadePage,
    tasks: async () => TasksPage,
  },
});
