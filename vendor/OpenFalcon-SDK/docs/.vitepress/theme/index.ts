// SPDX-License-Identifier: MIT
import DefaultTheme from "vitepress/theme";
import StripPreview from "./StripPreview.vue";
import "./custom.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }: { app: any }) {
    app.component("StripPreview", StripPreview);
  },
};
