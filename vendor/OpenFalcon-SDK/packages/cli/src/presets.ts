// SPDX-License-Identifier: MIT

export interface SimulatorDevicePreset {
  id: string;
  boardId: string;
  platformId: string;
  shortModel: string;
  deviceModel: string;
  width: number;
  height: number;
  tier: "lite" | "pro";
  supportsLeftHandMode: boolean;
  jsHeapLimitMB: number;
  maxIdleBackgroundApps: number;
  imageCacheMaxMB: number;
}

export const DEVICE_PRESETS: Record<string, SimulatorDevicePreset> = {
  r3: {
    id: "r3",
    boardId: "youdao-r3",
    platformId: "y11_platform",
    shortModel: "Youdao R3",
    deviceModel: "Youdao Dictionary Pen R3 (128MB RV1106)",
    width: 640,
    height: 172,
    tier: "lite",
    supportsLeftHandMode: false,
    jsHeapLimitMB: 24,
    maxIdleBackgroundApps: 0,
    imageCacheMaxMB: 4,
  },
  x3s: {
    id: "x3s",
    boardId: "youdao-x3s",
    platformId: "x3s_platform",
    shortModel: "Youdao X3S",
    deviceModel: "Youdao Dictionary Pen X3S (RK3566)",
    width: 800,
    height: 254,
    tier: "pro",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 96,
    maxIdleBackgroundApps: 2,
    imageCacheMaxMB: 32,
  },
  x7pro: {
    id: "x7pro",
    boardId: "youdao-x7pro",
    platformId: "popcorn_platform",
    shortModel: "Youdao X7 Pro",
    deviceModel: "Youdao Dictionary Pen X7 Pro",
    width: 936,
    height: 280,
    tier: "pro",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 96,
    maxIdleBackgroundApps: 12,
    imageCacheMaxMB: 40,
  },
  p5: {
    id: "p5",
    boardId: "youdao-p5",
    platformId: "almond_platform",
    shortModel: "Youdao P5",
    deviceModel: "Youdao Dictionary Pen P5 (1GB RK3566)",
    width: 960,
    height: 266,
    tier: "pro",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 96,
    maxIdleBackgroundApps: 4,
    imageCacheMaxMB: 32,
  },
  x6pro: {
    id: "x6pro",
    boardId: "youdao-x6pro",
    platformId: "melon_platform",
    shortModel: "Youdao X6 Pro",
    deviceModel: "Youdao Dictionary Pen X6 Pro (1GB RK3562)",
    width: 960,
    height: 266,
    tier: "pro",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 96,
    maxIdleBackgroundApps: 4,
    imageCacheMaxMB: 32,
  },
  x5: {
    id: "x5",
    boardId: "youdao-x5",
    platformId: "coco_platform",
    shortModel: "Youdao X5",
    deviceModel: "Youdao Dictionary Pen X5 (CV1826 CPU SW)",
    width: 800,
    height: 254,
    tier: "lite",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 24,
    maxIdleBackgroundApps: 0,
    imageCacheMaxMB: 4,
  },
  x6pro_cv1826: {
    id: "x6pro_cv1826",
    boardId: "youdao-x6pro",
    platformId: "melon_platform",
    shortModel: "Youdao X6 Pro Gen1",
    deviceModel: "Youdao Dictionary Pen X6 Pro Gen1 (CV1826 CPU SW)",
    width: 960,
    height: 266,
    tier: "lite",
    supportsLeftHandMode: true,
    jsHeapLimitMB: 24,
    maxIdleBackgroundApps: 0,
    imageCacheMaxMB: 4,
  },
};
