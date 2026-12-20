// SPDX-License-Identifier: MIT
import { navigateBack, openIme, setClipboardText } from "@openfalcon/sdk";
import type { CreateElementFn } from "@openfalcon/types";
import { MdShape, useMdColors } from "./tokens.js";

export interface MdNavItem {
  key: string;
  /** Material Symbol name prefixed with `md:` (e.g. `"md:dashboard"`) or plain glyph string. */
  icon: string;
  label: string;
}

export function resolveMdIconUri(iconName: string, tone: "light" | "muted" | "dark" = "light"): string {
  const clean = iconName.trim().replace(/^md:/, "").replace(/_/g, "-").toLowerCase();
  const suffix = tone === "dark" ? "__dark" : tone === "muted" ? "__muted" : "";
  return `app://assets/md-icons/${clean}${suffix}.png`;
}

function resolveSlotNodes(vm: any, name: string): any[] {
  const rawScoped = vm?.$vnode?.data?.scopedSlots;
  if (rawScoped && typeof rawScoped[name] === "function") {
    const res = rawScoped[name]({});
    return Array.isArray(res) ? res : res ? [res] : [];
  }
  const renderChildren: any[] = vm?.$options?._renderChildren || [];
  return renderChildren.filter((n: any) => (n?.data?.slot || "default") === name);
}

function renderIconOrGlyph(
  h: CreateElementFn,
  icon: string,
  size: string,
  tone: "light" | "muted" | "dark",
  textColor: string
) {
  if (icon.startsWith("md:")) {
    return h("image", {
      style: { width: size, height: size },
      attrs: { src: resolveMdIconUri(icon, tone), resize: "contain" },
    });
  }
  return h(
    "text",
    {
      style: { fontSize: size, fontWeight: "bold", color: textColor, textAlign: "center" },
    },
    [icon]
  );
}

/**
 * Material 3 Symbol Icon (`<MdIcon name="translate" size="18spx" />`).
 * Automatically extracted from `@iconify-json/material-symbols` at build time by `@openfalcon/vite-plugin`.
 */
export const MdIcon = {
  name: "MdIcon",
  props: {
    name: { type: String, default: "" },
    size: { type: String, default: "18spx" },
    tone: { type: String, default: "light" }, // "light" | "muted" | "dark"
  },
  render(this: any, h: CreateElementFn) {
    if (!this.name) return null;
    const t = this.tone === "dark" ? "dark" : this.tone === "muted" ? "muted" : "light";
    return h("image", {
      style: { width: this.size, height: this.size },
      attrs: { src: resolveMdIconUri(this.name, t), resize: "contain" },
    });
  },
};

/**
 * Material 3 Pure-Black Scaffold.
 * Automatically arranges a horizontal split layout when `<template #rail>` (`MdNavRail`) is provided,
 * or a standard vertical stack otherwise.
 */
export const MdScaffold = {
  name: "MdScaffold",
  props: {
    padded: { type: Boolean, default: true },
  },
  style: {
    scaffoldRow: {
      width: "100%",
      height: "100%",
      flexDirection: "row",
      backgroundColor: "#000000",
    },
    bodyCol: {
      flex: 1,
      height: "100%",
      flexDirection: "column",
    },
    bodyPadded: {
      flex: 1,
      height: "100%",
      flexDirection: "column",
      paddingLeft: "16spx",
      paddingRight: "16spx",
      paddingTop: "10spx",
      paddingBottom: "10spx",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const railSlot = resolveSlotNodes(this, "rail");
    const defaultSlot = resolveSlotNodes(this, "default");
    const mainBody = h(
      "div",
      { staticClass: [this.padded ? "bodyPadded" : "bodyCol"] },
      defaultSlot
    );
    if (railSlot.length > 0) {
      return h(
        "div",
        { staticClass: ["scaffoldRow"], style: { backgroundColor: c.background } },
        [...railSlot, mainBody]
      );
    }
    return h(
      "div",
      {
        staticClass: [this.padded ? "bodyPadded" : "bodyCol"],
        style: { width: "100%", backgroundColor: c.background },
      },
      defaultSlot
    );
  },
};

/**
 * Material 3 Compact Vertical Navigation Rail designed for wide strip displays (640x172 ~ 960x280).
 * Features M3's iconic stadium pill active indicator (`secondaryContainer`).
 */
export const MdNavRail = {
  name: "MdNavRail",
  props: {
    items: { type: Array, default: () => [] as MdNavItem[] },
    activeKey: { type: String, default: "" },
    showBack: { type: Boolean, default: false },
  },
  style: {
    rail: {
      width: "70spx",
      height: "100%",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: "8spx",
      paddingBottom: "8spx",
      borderRightWidth: "1px",
    },
    itemsWrap: {
      flex: 1,
      width: "100%",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      rowGap: "6spx",
    },
    itemsScroller: {
      flex: 1,
      width: "100%",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "flex-start",
      paddingTop: "2spx",
      paddingBottom: "8spx",
      rowGap: "6spx",
    },
    destItem: {
      width: "62spx",
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      rowGap: "2spx",
    },
    indicator: {
      width: "46spx",
      height: "26spx",
      borderRadius: MdShape.full,
      alignItems: "center",
      justifyContent: "center",
    },
    iconTxt: {
      fontSize: "15spx",
      fontWeight: "bold",
      textAlign: "center",
    },
    labelTxt: {
      fontSize: "11spx",
      fontWeight: "bold",
      textAlign: "center",
      maxLines: 1,
    },
    backFab: {
      width: "40spx",
      height: "28spx",
      flexShrink: 0,
      borderRadius: MdShape.medium,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: "4spx",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const navList = (this.items as MdNavItem[]) || [];
    const needsScroll = navList.length > (this.showBack ? 3 : 4);
    const navNodes = navList.map((item) => {
      const selected = item.key === this.activeKey;
      return h(
        "div",
        {
          key: item.key,
          staticClass: ["destItem"],
          on: { click: () => this.$emit("change", item.key) },
        },
        [
          h(
            "div",
            {
              staticClass: ["indicator"],
              style: {
                backgroundColor: selected ? c.secondaryContainer : "transparent",
              },
            },
            [
              renderIconOrGlyph(
                h,
                item.icon,
                "17spx",
                selected ? "light" : "muted",
                selected ? c.onSecondaryContainer : c.onSurfaceVariant
              ),
            ]
          ),
          h(
            "text",
            {
              staticClass: ["labelTxt"],
              style: { color: selected ? c.onSurface : c.onSurfaceVariant },
            },
            [item.label]
          ),
        ]
      );
    });

    const children: any[] = [];
    if (this.showBack) {
      children.push(
        h(
          "div",
          {
            staticClass: ["backFab"],
            style: { backgroundColor: c.surfaceContainerHigh },
            on: {
              click: () => {
                if (this.$listeners?.back) this.$emit("back");
                else navigateBack();
              },
            },
          },
          [renderIconOrGlyph(h, "md:arrow-back", "17spx", "light", c.onSurface)]
        )
      );
    }
    if (needsScroll) {
      children.push(
        h(
          "scroller",
          {
            staticClass: ["itemsScroller"],
            attrs: { scrollDirection: "vertical" },
          },
          navNodes
        )
      );
    } else {
      children.push(h("div", { staticClass: ["itemsWrap"] }, navNodes));
    }

    return h(
      "div",
      {
        staticClass: ["rail"],
        style: {
          backgroundColor: c.surfaceContainerLowest,
          borderColor: c.outlineVariant,
          paddingBottom: needsScroll ? "0spx" : "8spx",
        },
      },
      children
    );
  },
};

/**
 * Material 3 Small Top App Bar (`40spx`).
 */
export const MdTopAppBar = {
  name: "MdTopAppBar",
  props: {
    title: { type: String, default: "" },
    subtitle: { type: String, default: "" },
    showBack: { type: Boolean, default: false },
  },
  style: {
    bar: {
      width: "100%",
      height: "40spx",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: "8spx",
    },
    leftRow: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: "10spx",
    },
    backCircle: {
      width: "34spx",
      height: "34spx",
      borderRadius: MdShape.full,
      alignItems: "center",
      justifyContent: "center",
    },
    backIcon: {
      fontSize: "16spx",
      fontWeight: "bold",
    },
    titleTxt: {
      fontSize: "19spx",
      fontWeight: "bold",
      maxLines: 1,
    },
    subTxt: {
      fontSize: "13spx",
      maxLines: 1,
    },
    actionsRow: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: "8spx",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const leftItems: any[] = [];
    if (this.showBack) {
      leftItems.push(
        h(
          "div",
          {
            staticClass: ["backCircle"],
            style: { backgroundColor: c.surfaceContainerHigh },
            on: {
              click: () => {
                if (this.$listeners?.back) this.$emit("back");
                else navigateBack();
              },
            },
          },
          [renderIconOrGlyph(h, "md:arrow-back", "18spx", "light", c.onSurface)]
        )
      );
    }
    leftItems.push(
      h("text", { staticClass: ["titleTxt"], style: { color: c.onSurface } }, [this.title])
    );
    if (this.subtitle) {
      leftItems.push(
        h("text", { staticClass: ["subTxt"], style: { color: c.onSurfaceVariant } }, [this.subtitle])
      );
    }

    const actionsSlot = resolveSlotNodes(this, "actions");
    const rightSlot = resolveSlotNodes(this, "right");
    const trailing =
      actionsSlot.length > 0
        ? actionsSlot
        : rightSlot.length > 0
          ? rightSlot
          : resolveSlotNodes(this, "default");
    return h("div", { staticClass: ["bar"] }, [
      h("div", { staticClass: ["leftRow"] }, leftItems),
      h("div", { staticClass: ["actionsRow"] }, trailing),
    ]);
  },
};

/**
 * Material 3 Card supporting official `"elevated"`, `"filled"`, `"outlined"`, and `"tonal"` variants.
 */
export const MdCard = {
  name: "MdCard",
  props: {
    variant: { type: String, default: "elevated" }, // "elevated" | "filled" | "outlined" | "tonal"
    active: { type: Boolean, default: false },
    width: { type: String, default: "" },
    height: { type: String, default: "100%" },
  },
  data() {
    return { pressed: false };
  },
  style: {
    card: {
      padding: "14spx",
      borderRadius: MdShape.large,
      flexDirection: "column",
      justifyContent: "space-between",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    let bg = c.surfaceContainerLow;
    let borderW = "0px";
    let borderCol = "transparent";

    if (this.active || this.variant === "tonal") {
      bg = this.pressed ? c.surfaceContainerHighest : c.secondaryContainer;
      if (this.active) {
        borderW = "1px";
        borderCol = c.primary;
      }
    } else if (this.variant === "filled") {
      bg = this.pressed ? c.outlineVariant : c.surfaceContainerHighest;
    } else if (this.variant === "outlined") {
      bg = this.pressed ? c.surfaceContainerLow : c.surfaceContainerLowest;
      borderW = "1px";
      borderCol = c.outlineVariant;
    } else {
      // elevated (M3 Dark uses tonal surfaceContainerLow + subtle outline)
      bg = this.pressed ? c.surfaceContainerHigh : c.surfaceContainerLow;
      borderW = "1px";
      borderCol = "#23252E";
    }

    const interactive = Boolean(this.$listeners?.click);
    const on: Record<string, any> = {};
    if (interactive) {
      on.touchstart = () => {
        this.pressed = true;
      };
      on.touchend = () => {
        this.pressed = false;
      };
      on.touchcancel = () => {
        this.pressed = false;
      };
      on.click = (e: any) => this.$emit("click", e);
    }

    const dynStyle: Record<string, string> = {
      backgroundColor: bg,
      borderWidth: borderW,
      borderColor: borderCol,
    };
    if (this.width) dynStyle.width = this.width;
    if (this.height) dynStyle.height = this.height;

    return h("div", { staticClass: ["card"], style: dynStyle, on }, this.$slots.default || []);
  },
};

/**
 * Material 3 Common Button (`"filled" | "tonal" | "outlined" | "text" | "danger"`).
 * Stadium pill shape (`999spx`), M3 `labelLarge` typography, and pressed state layer.
 */
export const MdButton = {
  name: "MdButton",
  props: {
    label: { type: String, default: "" },
    icon: { type: String, default: "" },
    variant: { type: String, default: "filled" }, // "filled" | "tonal" | "outlined" | "text" | "danger" | "primary" | "secondary"
    disabled: { type: Boolean, default: false },
  },
  data() {
    return { pressed: false };
  },
  style: {
    btn: {
      height: "36spx",
      paddingLeft: "18spx",
      paddingRight: "18spx",
      borderRadius: MdShape.full,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      columnGap: "6spx",
    },
    txt: {
      fontSize: "14spx",
      fontWeight: "bold",
      textAlign: "center",
      maxLines: 1,
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const v = this.variant === "primary" ? "filled" : this.variant === "secondary" ? "tonal" : this.variant;

    let bg = c.primary;
    let fg = c.onPrimary;
    let bw = "0px";
    let bc = "transparent";

    if (this.disabled) {
      bg = v === "outlined" || v === "text" ? "transparent" : c.disabledContainer;
      fg = c.onDisabled;
      if (v === "outlined") {
        bw = "1px";
        bc = c.disabledContainer;
      }
    } else if (v === "tonal") {
      bg = c.secondaryContainer;
      fg = c.onSecondaryContainer;
    } else if (v === "outlined") {
      bg = this.pressed ? c.surfaceContainerHigh : "transparent";
      fg = c.primary;
      bw = "1px";
      bc = c.outline;
    } else if (v === "text") {
      bg = this.pressed ? c.surfaceContainerHigh : "transparent";
      fg = c.primary;
    } else if (v === "danger") {
      bg = c.errorContainer;
      fg = c.onErrorContainer;
    } else {
      bg = c.primary;
      fg = c.onPrimary;
    }

    const on: Record<string, any> = {};
    if (!this.disabled) {
      on.touchstart = () => {
        this.pressed = true;
      };
      on.touchend = () => {
        this.pressed = false;
      };
      on.touchcancel = () => {
        this.pressed = false;
      };
      on.click = (e: any) => this.$emit("click", e);
    }

    const content: any[] = [];
    if (this.icon) {
      const iconTone = !this.disabled && v === "filled" ? "dark" : this.disabled ? "muted" : "light";
      content.push(renderIconOrGlyph(h, this.icon, "16spx", iconTone, fg));
    }
    content.push(h("text", { staticClass: ["txt"], style: { color: fg } }, [this.label]));

    return h(
      "div",
      {
        staticClass: ["btn"],
        style: {
          backgroundColor: bg,
          borderWidth: bw,
          borderColor: bc,
          opacity: !this.disabled && this.pressed ? 0.86 : 1,
        },
        on,
      },
      content
    );
  },
};

/**
 * Material 3 Circular Icon Button (`36spx`).
 */
export const MdIconButton = {
  name: "MdIconButton",
  props: {
    icon: { type: String, default: "•" },
    variant: { type: String, default: "standard" }, // "standard" | "filled" | "tonal" | "outlined"
  },
  style: {
    circle: {
      width: "36spx",
      height: "36spx",
      borderRadius: MdShape.full,
      alignItems: "center",
      justifyContent: "center",
    },
    glyph: {
      fontSize: "16spx",
      fontWeight: "bold",
      textAlign: "center",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    let bg = "transparent";
    let fg = c.onSurfaceVariant;
    let bw = "0px";
    let bc = "transparent";

    if (this.variant === "filled") {
      bg = c.primary;
      fg = c.onPrimary;
    } else if (this.variant === "tonal") {
      bg = c.secondaryContainer;
      fg = c.onSecondaryContainer;
    } else if (this.variant === "outlined") {
      bw = "1px";
      bc = c.outlineVariant;
      fg = c.onSurfaceVariant;
    }

    return h(
      "div",
      {
        staticClass: ["circle"],
        style: { backgroundColor: bg, borderWidth: bw, borderColor: bc },
        on: { click: (e: any) => this.$emit("click", e) },
      },
      [renderIconOrGlyph(h, this.icon, "18spx", this.variant === "filled" ? "dark" : "light", fg)]
    );
  },
};

/**
 * Material 3 Assist / Filter Chip (`8spx` M3 small corner radius).
 */
export const MdChip = {
  name: "MdChip",
  props: {
    label: { type: String, default: "" },
    selected: { type: Boolean, default: false },
    tone: { type: String, default: "" }, // optional semantic override: "primary" | "tertiary" | "error"
  },
  style: {
    chip: {
      height: "28spx",
      paddingLeft: "11spx",
      paddingRight: "11spx",
      borderRadius: MdShape.small,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
    },
    txt: {
      fontSize: "12spx",
      fontWeight: "bold",
      maxLines: 1,
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    let bg = "transparent";
    let fg = c.onSurfaceVariant;
    let bw = "1px";
    let bc = c.outlineVariant;

    if (this.selected || this.tone === "blue" || this.tone === "primary") {
      bg = c.secondaryContainer;
      fg = c.onSecondaryContainer;
      bw = "0px";
      bc = "transparent";
    } else if (this.tone === "green" || this.tone === "tertiary") {
      bg = c.tertiaryContainer;
      fg = c.onTertiaryContainer;
      bw = "0px";
    } else if (this.tone === "amber" || this.tone === "error") {
      bg = c.primaryContainer;
      fg = c.onPrimaryContainer;
      bw = "0px";
    }

    const on: Record<string, any> = {};
    if (this.$listeners?.click) {
      on.click = (e: any) => this.$emit("click", e);
    }

    const children: any[] = [];
    if (this.selected) {
      children.push(renderIconOrGlyph(h, "md:check", "14spx", "light", fg));
    }
    children.push(h("text", { staticClass: ["txt"], style: { color: fg } }, [this.label]));
    return h(
      "div",
      {
        staticClass: ["chip"],
        style: { backgroundColor: bg, borderWidth: bw, borderColor: bc, columnGap: "4spx" },
        on,
      },
      children
    );
  },
};

/**
 * Authentic Material 3 Switch (`48spx × 28spx` stadium track with expanding thumb).
 */
export const MdSwitch = {
  name: "MdSwitch",
  props: {
    checked: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
  },
  style: {
    track: {
      width: "48spx",
      height: "28spx",
      borderRadius: MdShape.full,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: "4spx",
      paddingRight: "4spx",
    },
    thumbOff: {
      width: "16spx",
      height: "16spx",
      borderRadius: MdShape.full,
      marginLeft: "2spx",
    },
    thumbOn: {
      width: "20spx",
      height: "20spx",
      borderRadius: MdShape.full,
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const isOn = Boolean(this.checked);
    const trackStyle: Record<string, string | number> = {
      backgroundColor: isOn ? c.primary : c.surfaceContainerHighest,
      borderWidth: isOn ? "0px" : "2px",
      borderColor: isOn ? "transparent" : c.outline,
      justifyContent: isOn ? "flex-end" : "flex-start",
      opacity: this.disabled ? 0.45 : 1,
    };
    const thumbColor = isOn ? c.onPrimary : c.outline;

    const on: Record<string, any> = {};
    if (!this.disabled) {
      on.click = (e: any) => {
        if (e?.stopPropagation) e.stopPropagation();
        this.$emit("change", !isOn);
        this.$emit("input", !isOn);
      };
    }

    return h("div", { staticClass: ["track"], style: trackStyle, on }, [
      h("div", {
        staticClass: [isOn ? "thumbOn" : "thumbOff"],
        style: { backgroundColor: thumbColor },
      }),
    ]);
  },
};

/**
 * Material 3 List Item (`52spx` two-line capable row for settings, history, and menus).
 */
export const MdListItem = {
  name: "MdListItem",
  props: {
    headline: { type: String, default: "" },
    supportingText: { type: String, default: "" },
    trailingText: { type: String, default: "" },
    divider: { type: Boolean, default: false },
  },
  data() {
    return { pressed: false };
  },
  style: {
    row: {
      width: "100%",
      minHeight: "52spx",
      paddingLeft: "14spx",
      paddingRight: "14spx",
      paddingTop: "8spx",
      paddingBottom: "8spx",
      borderRadius: MdShape.medium,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      columnGap: "12spx",
    },
    leftWrap: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      columnGap: "12spx",
    },
    textCol: {
      flex: 1,
      flexDirection: "column",
      rowGap: "2spx",
    },
    headlineTxt: {
      fontSize: "15spx",
      fontWeight: "bold",
      maxLines: 1,
    },
    supportTxt: {
      fontSize: "12spx",
      maxLines: 1,
    },
    trailingWrap: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: "8spx",
    },
    trailingTxt: {
      fontSize: "13spx",
      fontWeight: "bold",
      maxLines: 1,
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const interactive = Boolean(this.$listeners?.click);
    const on: Record<string, any> = {};
    if (interactive) {
      on.touchstart = () => {
        this.pressed = true;
      };
      on.touchend = () => {
        this.pressed = false;
      };
      on.touchcancel = () => {
        this.pressed = false;
      };
      on.click = (e: any) => this.$emit("click", e);
    }

    const textNodes: any[] = [
      h("text", { staticClass: ["headlineTxt"], style: { color: c.onSurface } }, [this.headline]),
    ];
    if (this.supportingText) {
      textNodes.push(
        h(
          "text",
          { staticClass: ["supportTxt"], style: { color: c.onSurfaceVariant } },
          [this.supportingText]
        )
      );
    }

    const leftChildren: any[] = [...resolveSlotNodes(this, "leading")];
    leftChildren.push(h("div", { staticClass: ["textCol"] }, textNodes));

    const rightChildren: any[] = [];
    if (this.trailingText) {
      rightChildren.push(
        h("text", { staticClass: ["trailingTxt"], style: { color: c.primary } }, [this.trailingText])
      );
    }
    rightChildren.push(...resolveSlotNodes(this, "trailing"));
    rightChildren.push(...resolveSlotNodes(this, "default"));

    return h(
      "div",
      {
        staticClass: ["row"],
        style: {
          backgroundColor: this.pressed ? c.surfaceContainerHigh : c.surfaceContainerLow,
          borderBottomWidth: this.divider ? "1px" : "0px",
          borderColor: c.outlineVariant,
        },
        on,
      },
      [
        h("div", { staticClass: ["leftWrap"] }, leftChildren),
        h("div", { staticClass: ["trailingWrap"] }, rightChildren),
      ]
    );
  },
};

/**
 * Material 3 Linear Progress Indicator (`6spx` pill track).
 */
export const MdLinearProgress = {
  name: "MdLinearProgress",
  props: {
    value: { type: Number, default: 0 }, // 0..100
  },
  style: {
    track: {
      width: "100%",
      height: "6spx",
      borderRadius: MdShape.full,
      overflow: "hidden",
      flexDirection: "row",
    },
    fill: {
      height: "100%",
      borderRadius: MdShape.full,
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const pct = Math.max(0, Math.min(100, Number(this.value) || 0));
    return h(
      "div",
      { staticClass: ["track"], style: { backgroundColor: c.secondaryContainer } },
      [
        h("div", {
          staticClass: ["fill"],
          style: { width: `${pct}%`, backgroundColor: c.primary },
        }),
      ]
    );
  },
};

/**
 * Material 3 Divider (`1px` `outlineVariant`).
 */
export const MdDivider = {
  name: "MdDivider",
  props: {
    vertical: { type: Boolean, default: false },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    return h("div", {
      style: this.vertical
        ? { width: "1px", height: "100%", backgroundColor: c.outlineVariant }
        : { width: "100%", height: "1px", backgroundColor: c.outlineVariant },
    });
  },
};

/**
 * Material 3 Strip Scroller.
 */
export const MdScroller = {
  name: "MdScroller",
  props: {
    direction: { type: String, default: "horizontal" },
  },
  style: {
    hScroll: {
      flex: 1,
      width: "100%",
      flexDirection: "row",
      columnGap: "12spx",
    },
    vScroll: {
      flex: 1,
      width: "100%",
      flexDirection: "column",
      rowGap: "8spx",
    },
  },
  render(this: any, h: CreateElementFn) {
    const isH = this.direction !== "vertical";
    return h(
      "scroller",
      {
        staticClass: [isH ? "hScroll" : "vScroll"],
        attrs: { scrollDirection: isH ? "horizontal" : "vertical" },
      },
      this.$slots.default || []
    );
  },
};

/**
 * Material 3 Strip Text Field (`openIme`-backed input box for 240p screens).
 */
export const MdTextField = {
  name: "MdTextField",
  props: {
    value: { type: String, default: "" },
    placeholder: { type: String, default: "点击输入..." },
    label: { type: String, default: "" },
    inputType: { type: String, default: "text" },
    keyboardMode: { type: String, default: "default" },
    maxLength: { type: Number, default: -1 },
    clearable: { type: Boolean, default: true },
    readonly: { type: Boolean, default: false },
    multiline: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    leadingIcon: { type: String, default: "" },
  },
  data() {
    return { editing: false };
  },
  methods: {
    async triggerEdit(this: any) {
      if (this.disabled || this.readonly || this.editing) return;
      this.editing = true;
      try {
        const res = await openIme({
          text: String(this.value ?? ""),
          placeholder: String(this.placeholder ?? ""),
          maxLength: this.maxLength > 0 ? this.maxLength : undefined,
          inputType: this.inputType,
          keyboardMode: this.keyboardMode,
        });
        if (res.confirmed) {
          this.$emit("input", res.text);
          this.$emit("change", res.text);
          this.$emit("submit", res.text);
        } else {
          this.$emit("cancel");
        }
      } finally {
        this.editing = false;
      }
    },
    handleClear(this: any, e: any) {
      if (e && typeof e.stopPropagation === "function") e.stopPropagation();
      if (this.disabled || this.readonly) return;
      this.$emit("input", "");
      this.$emit("change", "");
      this.$emit("clear");
    },
  },
  style: {
    wrap: {
      width: "100%",
      flexDirection: "column",
      gap: "4spx",
    },
    label: {
      fontSize: "12spx",
      fontWeight: "600",
    },
    box: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: "12spx",
      paddingVertical: "8spx",
      gap: "8spx",
      borderWidth: "1px",
    },
    text: {
      flex: 1,
      fontSize: "15spx",
    },
    clearBtn: {
      width: "28spx",
      height: "28spx",
      alignItems: "center",
      justifyContent: "center",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const hasVal = String(this.value ?? "").length > 0;
    const textColor = this.disabled
      ? c.onDisabled
      : hasVal
      ? c.onSurface
      : c.onSurfaceVariant;
    const boxChildren: any[] = [];
    if (this.leadingIcon) {
      boxChildren.push(renderIconOrGlyph(h, this.leadingIcon, "18spx", "muted", textColor));
    }
    boxChildren.push(
      h(
        "text",
        {
          staticClass: ["text"],
          style: {
            color: textColor,
            lines: this.multiline ? 3 : 1,
            textOverflow: "ellipsis",
          },
        },
        [hasVal ? String(this.value) : String(this.placeholder)]
      )
    );
    if (this.clearable && hasVal && !this.readonly && !this.disabled) {
      boxChildren.push(
        h(
          "div",
          {
            staticClass: ["clearBtn"],
            style: { borderRadius: MdShape.full, backgroundColor: c.surfaceContainerHigh },
            on: { click: (e: any) => this.handleClear(e) },
          },
          [renderIconOrGlyph(h, "md:close", "16spx", "muted", c.onSurfaceVariant)]
        )
      );
    }

    const rootChildren: any[] = [];
    if (this.label) {
      rootChildren.push(
        h("text", { staticClass: ["label"], style: { color: c.onSurfaceVariant } }, [
          String(this.label),
        ])
      );
    }
    rootChildren.push(
      h(
        "div",
        {
          staticClass: ["box"],
          style: {
            minHeight: this.multiline ? "64spx" : "44spx",
            height: this.multiline ? "auto" : "44spx",
            borderRadius: MdShape.medium,
            backgroundColor: this.disabled ? c.disabledContainer : c.surfaceContainer,
            borderColor: this.editing ? c.primary : c.outlineVariant,
            opacity: this.disabled ? 0.6 : 1,
          },
          on: { click: () => this.triggerEdit() },
        },
        boxChildren
      )
    );
    return h("div", { staticClass: ["wrap"] }, rootChildren);
  },
};

/**
 * Material 3 Strip Prompt Bar (`48spx` compact AI / command input bar with mic, scan & send/stop).
 */
export const MdPromptBar = {
  name: "MdPromptBar",
  props: {
    value: { type: String, default: "" },
    placeholder: { type: String, default: "输入指令或点击提问..." },
    streaming: { type: Boolean, default: false },
    showMic: { type: Boolean, default: true },
    showScan: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    keyboardMode: { type: String, default: "pinyin26" },
    autoSubmit: { type: Boolean, default: true },
  },
  methods: {
    async openInput(this: any) {
      if (this.disabled || this.streaming) return;
      const res = await openIme({
        text: String(this.value ?? ""),
        placeholder: String(this.placeholder ?? ""),
        keyboardMode: this.keyboardMode,
      });
      if (res.confirmed) {
        this.$emit("input", res.text);
        this.$emit("change", res.text);
        if (this.autoSubmit && res.text.trim()) {
          this.$emit("submit", res.text);
        }
      }
    },
    handleAction(this: any, e: any) {
      if (e && typeof e.stopPropagation === "function") e.stopPropagation();
      if (this.disabled) return;
      if (this.streaming) {
        this.$emit("stop");
        return;
      }
      const txt = String(this.value ?? "").trim();
      if (txt) {
        this.$emit("submit", txt);
      } else {
        this.openInput();
      }
    },
  },
  style: {
    bar: {
      width: "100%",
      height: "48spx",
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: "8spx",
      gap: "6spx",
      borderWidth: "1px",
    },
    inputArea: {
      flex: 1,
      height: "36spx",
      justifyContent: "center",
      paddingHorizontal: "10spx",
    },
    inputText: {
      fontSize: "15spx",
      lines: 1,
      textOverflow: "ellipsis",
    },
    iconBtn: {
      width: "34spx",
      height: "34spx",
      alignItems: "center",
      justifyContent: "center",
    },
    sendBtn: {
      width: "36spx",
      height: "36spx",
      alignItems: "center",
      justifyContent: "center",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const hasVal = String(this.value ?? "").trim().length > 0;
    const children: any[] = [];

    if (this.showMic) {
      children.push(
        h(
          "div",
          {
            staticClass: ["iconBtn"],
            style: { borderRadius: MdShape.full, backgroundColor: c.surfaceContainerHighest },
            on: {
              click: (e: any) => {
                if (e?.stopPropagation) e.stopPropagation();
                if (!this.disabled) this.$emit("mic");
              },
            },
          },
          [renderIconOrGlyph(h, "md:mic", "18spx", "light", c.onSurface)]
        )
      );
    }

    if (this.showScan) {
      children.push(
        h(
          "div",
          {
            staticClass: ["iconBtn"],
            style: { borderRadius: MdShape.full, backgroundColor: c.surfaceContainerHighest },
            on: {
              click: (e: any) => {
                if (e?.stopPropagation) e.stopPropagation();
                if (!this.disabled) this.$emit("scan");
              },
            },
          },
          [renderIconOrGlyph(h, "md:document-scanner", "18spx", "light", c.onSurface)]
        )
      );
    }

    children.push(
      h(
        "div",
        {
          staticClass: ["inputArea"],
          on: { click: () => this.openInput() },
        },
        [
          h(
            "text",
            {
              staticClass: ["inputText"],
              style: { color: hasVal ? c.onSurface : c.onSurfaceVariant },
            },
            [hasVal ? String(this.value) : String(this.placeholder)]
          ),
        ]
      )
    );

    children.push(
      h(
        "div",
        {
          staticClass: ["sendBtn"],
          style: {
            borderRadius: MdShape.full,
            backgroundColor: this.streaming ? c.errorContainer : c.primary,
          },
          on: { click: (e: any) => this.handleAction(e) },
        },
        [
          renderIconOrGlyph(
            h,
            this.streaming ? "md:stop" : "md:send",
            "18spx",
            this.streaming ? "light" : "dark",
            this.streaming ? c.onErrorContainer : c.onPrimary
          ),
        ]
      )
    );

    return h(
      "div",
      {
        staticClass: ["bar"],
        style: {
          borderRadius: MdShape.full,
          backgroundColor: c.surfaceContainerHigh,
          borderColor: c.outlineVariant,
          opacity: this.disabled ? 0.55 : 1,
        },
      },
      children
    );
  },
};

/**
 * Material 3 Strip Code Viewer (scrollable source card with optional line numbers & copy action).
 */
export const MdCodeView = {
  name: "MdCodeView",
  props: {
    code: { type: String, default: "" },
    language: { type: String, default: "" },
    filename: { type: String, default: "" },
    showLineNumbers: { type: Boolean, default: true },
    copyable: { type: Boolean, default: true },
    maxHeight: { type: String, default: "152spx" },
  },
  data() {
    return { copied: false };
  },
  methods: {
    async handleCopy(this: any) {
      await setClipboardText(String(this.code ?? ""));
      this.copied = true;
      this.$emit("copy", String(this.code ?? ""));
      setTimeout(() => {
        this.copied = false;
      }, 1500);
    },
  },
  style: {
    card: {
      width: "100%",
      flexDirection: "column",
      borderWidth: "1px",
      overflow: "hidden",
    },
    header: {
      width: "100%",
      height: "30spx",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: "10spx",
      borderBottomWidth: "1px",
    },
    title: {
      fontSize: "12spx",
      fontWeight: "600",
    },
    copyPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: "4spx",
      paddingHorizontal: "8spx",
      height: "22spx",
    },
    copyText: {
      fontSize: "11spx",
      fontWeight: "600",
    },
    scroller: {
      width: "100%",
      paddingHorizontal: "10spx",
      paddingVertical: "8spx",
      flexDirection: "column",
    },
    lineRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "flex-start",
      gap: "8spx",
      marginBottom: "2spx",
    },
    lineNo: {
      width: "26spx",
      fontSize: "12spx",
      textAlign: "right",
    },
    lineCode: {
      flex: 1,
      fontSize: "12spx",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const label = this.filename || this.language || "code";
    const lines = String(this.code ?? "").split("\n");

    const headerChildren: any[] = [
      h("text", { staticClass: ["title"], style: { color: c.onSurfaceVariant } }, [label]),
    ];
    if (this.copyable) {
      headerChildren.push(
        h(
          "div",
          {
            staticClass: ["copyPill"],
            style: {
              borderRadius: MdShape.small,
              backgroundColor: this.copied ? c.primaryContainer : c.surfaceContainerHigh,
            },
            on: { click: () => this.handleCopy() },
          },
          [
            renderIconOrGlyph(
              h,
              this.copied ? "md:check" : "md:content-copy",
              "13spx",
              "light",
              this.copied ? c.onPrimaryContainer : c.onSurface
            ),
            h(
              "text",
              {
                staticClass: ["copyText"],
                style: { color: this.copied ? c.onPrimaryContainer : c.onSurface },
              },
              [this.copied ? "已复制" : "复制"]
            ),
          ]
        )
      );
    }

    const rowNodes = lines.map((ln, idx) => {
      const cells: any[] = [];
      if (this.showLineNumbers) {
        cells.push(
          h("text", { staticClass: ["lineNo"], style: { color: c.onSurfaceVariant } }, [
            String(idx + 1),
          ])
        );
      }
      cells.push(
        h("text", { staticClass: ["lineCode"], style: { color: c.onSurface } }, [ln || " "])
      );
      return h("div", { staticClass: ["lineRow"], key: `ln_${idx}` }, cells);
    });

    return h(
      "div",
      {
        staticClass: ["card"],
        style: {
          borderRadius: MdShape.medium,
          backgroundColor: c.surfaceContainerLowest,
          borderColor: c.outlineVariant,
        },
      },
      [
        h(
          "div",
          {
            staticClass: ["header"],
            style: {
              backgroundColor: c.surfaceContainer,
              borderColor: c.outlineVariant,
            },
          },
          headerChildren
        ),
        h(
          "scroller",
          {
            staticClass: ["scroller"],
            style: { maxHeight: this.maxHeight },
            attrs: { scrollDirection: "vertical" },
          },
          rowNodes
        ),
      ]
    );
  },
};

/**
 * Material 3 Strip Modal Dialog (`<= 210spx` height so R3 640×172 & 240p strips never clip).
 */
export const MdDialog = {
  name: "MdDialog",
  props: {
    visible: { type: Boolean, default: false },
    title: { type: String, default: "" },
    message: { type: String, default: "" },
    confirmText: { type: String, default: "确定" },
    cancelText: { type: String, default: "取消" },
    showCancel: { type: Boolean, default: true },
    destructive: { type: Boolean, default: false },
    dismissOnBackdrop: { type: Boolean, default: true },
  },
  style: {
    backdrop: {
      position: "absolute",
      left: "0",
      top: "0",
      right: "0",
      bottom: "0",
      zIndex: 90,
      backgroundColor: "rgba(0,0,0,0.72)",
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: "16spx",
      paddingVertical: "12spx",
    },
    panel: {
      width: "460spx",
      maxWidth: "92%",
      maxHeight: "210spx",
      flexDirection: "column",
      justifyContent: "space-between",
      paddingHorizontal: "16spx",
      paddingVertical: "14spx",
      borderWidth: "1px",
      gap: "10spx",
    },
    title: {
      fontSize: "18spx",
      fontWeight: "bold",
    },
    bodyText: {
      fontSize: "14spx",
      lines: 3,
      textOverflow: "ellipsis",
    },
    actions: {
      width: "100%",
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
      gap: "10spx",
    },
    btn: {
      height: "36spx",
      paddingHorizontal: "16spx",
      justifyContent: "center",
      alignItems: "center",
    },
    btnLabel: {
      fontSize: "14spx",
      fontWeight: "600",
    },
  },
  render(this: any, h: CreateElementFn) {
    if (!this.visible) return null;
    const c = useMdColors();
    const contentNodes: any[] = [];
    if (this.title) {
      contentNodes.push(
        h("text", { staticClass: ["title"], style: { color: c.onSurface } }, [String(this.title)])
      );
    }
    const slotNodes = resolveSlotNodes(this, "default");
    if (slotNodes.length > 0) {
      contentNodes.push(...slotNodes);
    } else if (this.message) {
      contentNodes.push(
        h("text", { staticClass: ["bodyText"], style: { color: c.onSurfaceVariant } }, [
          String(this.message),
        ])
      );
    }

    const actionBtns: any[] = [];
    if (this.showCancel) {
      actionBtns.push(
        h(
          "div",
          {
            staticClass: ["btn"],
            style: { borderRadius: MdShape.full, backgroundColor: c.surfaceContainerHighest },
            on: {
              click: (e: any) => {
                if (e?.stopPropagation) e.stopPropagation();
                this.$emit("cancel");
                this.$emit("close");
              },
            },
          },
          [
            h("text", { staticClass: ["btnLabel"], style: { color: c.onSurface } }, [
              String(this.cancelText),
            ]),
          ]
        )
      );
    }
    actionBtns.push(
      h(
        "div",
        {
          staticClass: ["btn"],
          style: {
            borderRadius: MdShape.full,
            backgroundColor: this.destructive ? c.error : c.primary,
          },
          on: {
            click: (e: any) => {
              if (e?.stopPropagation) e.stopPropagation();
              this.$emit("confirm");
            },
          },
        },
        [
          h(
            "text",
            {
              staticClass: ["btnLabel"],
              style: { color: this.destructive ? c.onError : c.onPrimary },
            },
            [String(this.confirmText)]
          ),
        ]
      )
    );

    return h(
      "div",
      {
        staticClass: ["backdrop"],
        on: {
          click: () => {
            if (this.dismissOnBackdrop) {
              this.$emit("cancel");
              this.$emit("close");
            }
          },
        },
      },
      [
        h(
          "div",
          {
            staticClass: ["panel"],
            style: {
              borderRadius: MdShape.large,
              backgroundColor: c.surfaceContainerHigh,
              borderColor: c.outlineVariant,
            },
            on: {
              click: (e: any) => {
                if (e?.stopPropagation) e.stopPropagation();
              },
            },
          },
          [...contentNodes, h("div", { staticClass: ["actions"] }, actionBtns)]
        ),
      ]
    );
  },
};

/**
 * Material 3 Badge (compact numeric counter pill or dot).
 */
export const MdBadge = {
  name: "MdBadge",
  props: {
    label: { type: [String, Number], default: "" },
    count: { type: Number, default: -1 },
    max: { type: Number, default: 99 },
    dot: { type: Boolean, default: false },
    tone: { type: String, default: "error" }, // "primary" | "secondary" | "error" | "tonal"
  },
  style: {
    dot: {
      width: "8spx",
      height: "8spx",
    },
    pill: {
      height: "20spx",
      minWidth: "20spx",
      paddingHorizontal: "7spx",
      justifyContent: "center",
      alignItems: "center",
    },
    text: {
      fontSize: "11spx",
      fontWeight: "bold",
      textAlign: "center",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const bg =
      this.tone === "primary"
        ? c.primary
        : this.tone === "secondary"
        ? c.secondaryContainer
        : this.tone === "tonal"
        ? c.surfaceContainerHighest
        : c.error;
    const fg =
      this.tone === "primary"
        ? c.onPrimary
        : this.tone === "secondary"
        ? c.onSecondaryContainer
        : this.tone === "tonal"
        ? c.onSurface
        : c.onError;

    if (this.dot) {
      return h("div", {
        staticClass: ["dot"],
        style: { borderRadius: MdShape.full, backgroundColor: bg },
      });
    }

    let text = String(this.label ?? "");
    if (this.count >= 0) {
      text = this.count > this.max ? `${this.max}+` : String(this.count);
    }
    return h(
      "div",
      {
        staticClass: ["pill"],
        style: { borderRadius: MdShape.full, backgroundColor: bg },
      },
      [h("text", { staticClass: ["text"], style: { color: fg } }, [text])]
    );
  },
};

/**
 * Material 3 Empty / Error State (centered compact strip state with icon & optional CTA).
 */
export const MdEmptyState = {
  name: "MdEmptyState",
  props: {
    icon: { type: String, default: "md:inbox" },
    title: { type: String, default: "暂无内容" },
    subtitle: { type: String, default: "" },
    actionText: { type: String, default: "" },
    compact: { type: Boolean, default: false },
  },
  style: {
    root: {
      width: "100%",
      flex: 1,
      flexDirection: "column",
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: "16spx",
      paddingVertical: "10spx",
      gap: "6spx",
    },
    title: {
      fontSize: "16spx",
      fontWeight: "bold",
      textAlign: "center",
    },
    subtitle: {
      fontSize: "13spx",
      textAlign: "center",
      lines: 2,
      textOverflow: "ellipsis",
    },
    btn: {
      height: "34spx",
      paddingHorizontal: "14spx",
      justifyContent: "center",
      alignItems: "center",
      marginTop: "4spx",
    },
    btnText: {
      fontSize: "13spx",
      fontWeight: "600",
    },
  },
  render(this: any, h: CreateElementFn) {
    const c = useMdColors();
    const children: any[] = [];
    if (this.icon) {
      children.push(
        renderIconOrGlyph(
          h,
          String(this.icon),
          this.compact ? "24spx" : "32spx",
          "muted",
          c.onSurfaceVariant
        )
      );
    }
    if (this.title) {
      children.push(
        h("text", { staticClass: ["title"], style: { color: c.onSurface } }, [String(this.title)])
      );
    }
    if (this.subtitle) {
      children.push(
        h("text", { staticClass: ["subtitle"], style: { color: c.onSurfaceVariant } }, [
          String(this.subtitle),
        ])
      );
    }
    if (this.actionText) {
      children.push(
        h(
          "div",
          {
            staticClass: ["btn"],
            style: { borderRadius: MdShape.full, backgroundColor: c.secondaryContainer },
            on: { click: () => this.$emit("action") },
          },
          [
            h("text", { staticClass: ["btnText"], style: { color: c.onSecondaryContainer } }, [
              String(this.actionText),
            ]),
          ]
        )
      );
    }
    return h("div", { staticClass: ["root"] }, children);
  },
};

// Backwards-compatible Strip* aliases
export const StripPage = MdScaffold;
export const StripTopBar = MdTopAppBar;
export const StripCard = MdCard;
export const StripButton = MdButton;
export const StripPill = MdChip;
export const StripScroller = MdScroller;
