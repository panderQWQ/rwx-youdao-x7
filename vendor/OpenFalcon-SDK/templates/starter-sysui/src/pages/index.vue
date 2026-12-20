<template>
  <div class="root">
    <div class="header">
      <div class="hdrLeft">
        <text class="clock">{{ snap ? snap.timeStr : "--:--" }}</text>
        <text class="date">{{ snap ? snap.dateStr : "" }}</text>
      </div>
      <div class="hdrRight">
        <MdChip label="回桌面" @click="backHome" />
        <MdChip :label="'任务 ' + runningCount" @click="toTasks" />
        <MdChip label="设置" @click="toSettings" />
        <MdChip label="收起" tone="primary" @click="closeMe" />
      </div>
    </div>

    <div class="columns">
      <!-- Column 1: Quick Toggles -->
      <div class="colToggles">
        <div class="toggleRow">
          <MdChip
            :label="wifiLabel"
            :selected="wifiOn"
            @click="toggleWifi"
          />
          <MdChip
            :label="btLabel"
            :selected="btOn"
            @click="toggleBt"
          />
        </div>
        <div class="toggleRow">
          <MdChip
            v-if="snap && snap.supportsLeftHandMode"
            :label="snap.gripHand === 'left' ? '左手握持' : '右手握持'"
            :selected="snap.screenRotation === 180"
            @click="toggleGrip"
          />
          <MdChip
            v-if="snap && snap.stockShellAvailable"
            :label="snap.shellMode === 'stock' ? '切三方桌面' : '切原厂桌面'"
            :selected="snap.shellMode === 'stock'"
            @click="toggleDesktop"
          />
        </div>
        <div class="sliderRow">
          <text class="sliderLbl">音量 {{ volume }}%</text>
          <div class="stepBtns">
            <MdButton label="-" variant="outlined" @click="stepVolume(-10)" />
            <MdButton label="+" variant="outlined" @click="stepVolume(10)" />
          </div>
        </div>
        <div class="sliderRow">
          <text class="sliderLbl">亮度 {{ brightness }}%</text>
          <div class="stepBtns">
            <MdButton label="-" variant="outlined" @click="stepBrightness(-10)" />
            <MdButton label="+" variant="outlined" @click="stepBrightness(10)" />
          </div>
        </div>
      </div>

      <!-- Column 2: Media & Notifications -->
      <div class="colRight">
        <MdCard variant="elevated" class="mediaCard">
          <div class="mediaRow">
            <text class="mediaTitle">
              {{ ms && ms.active ? (ms.title || ms.appName || "媒体会话") : "无媒体播放" }}
            </text>
            <div class="mediaBtns">
              <MdButton label="上一曲" variant="outlined" @click="mediaCmd('previous')" />
              <MdButton :label="ms && ms.playing ? '暂停' : '播放'" variant="filled" @click="mediaCmd('toggle')" />
              <MdButton label="下一曲" variant="outlined" @click="mediaCmd('next')" />
            </div>
          </div>
        </MdCard>

        <div class="notifHeader">
          <text class="notifCount">通知 ({{ notifications.length }})</text>
          <MdChip v-if="notifications.length > 0" label="清空" @click="clearAll" />
        </div>
        <MdScroller direction="vertical" class="notifList">
          <div
            v-for="n in notifications"
            :key="String(n.id)"
            class="notifItem"
            @click="tapNotif(n)"
          >
            <div class="notifText">
              <text class="notifTitle">{{ (n.appName ? n.appName + " · " : "") + n.title }}</text>
              <text v-if="n.body" class="notifBody">{{ n.body }}</text>
            </div>
            <MdChip label="×" @click="dismissOne(n.id, $event)" />
          </div>
          <text v-if="!notifications.length" class="emptyTxt">暂无通知</text>
        </MdScroller>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import type { MediaSessionState, NotificationItem, SystemSnapshot } from "@openfalcon/types";
import {
  clearNotifications,
  closeControlShade,
  definePage,
  dismissNotification,
  dispatchMediaControl,
  getMediaSession,
  getRunningApps,
  getSystemSnapshot,
  goHome,
  listNotifications,
  markNotificationsRead,
  openMultitasking,
  openNotification,
  openSystemSettings,
  setBluetoothEnabled,
  setBrightness,
  setGripHand,
  setVolume,
  setWifiEnabled,
  switchDesktop,
  toast,
} from "@openfalcon/sdk";
import { MdButton, MdCard, MdChip, MdScroller } from "@openfalcon/ui";

export default definePage({
  name: "StarterSysUiShadePage",
  components: { MdButton, MdCard, MdChip, MdScroller },
  data() {
    return {
      snap: null as SystemSnapshot | null,
      ms: null as MediaSessionState | null,
      notifications: [] as NotificationItem[],
      runningCount: 0,
      timer: 0 as any,
    };
  },
  computed: {
    wifiOn(): boolean {
      const w = this.snap?.wifi;
      return Boolean(w?.connected || w?.enabled);
    },
    wifiLabel(): string {
      const w = this.snap?.wifi;
      return w?.connected && w.ssid ? w.ssid : "Wi-Fi";
    },
    btOn(): boolean {
      const b = this.snap?.bluetooth;
      const r = this.snap?.audioRoute;
      return Boolean(r?.btConnected || b?.enabled);
    },
    btLabel(): string {
      const r = this.snap?.audioRoute;
      return r?.btConnected && r.deviceName ? r.deviceName : "蓝牙";
    },
    volume(): number {
      return this.snap?.volume ?? 60;
    },
    brightness(): number {
      return this.snap?.brightness ?? 80;
    },
  },
  mounted() {
    this.refresh();
    markNotificationsRead();
    this.timer = setInterval(() => this.refresh(), 1200);
  },
  onShow() {
    this.refresh();
    markNotificationsRead();
    if (!this.timer) {
      this.timer = setInterval(() => this.refresh(), 1200);
    }
  },
  onHide() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = 0;
    }
  },
  beforeDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = 0;
    }
  },
  methods: {
    refresh() {
      this.snap = getSystemSnapshot();
      this.ms = getMediaSession();
      this.notifications = listNotifications();
      this.runningCount = getRunningApps().length;
    },
    toggleWifi() {
      const next = !(this.snap?.wifi?.enabled ?? false);
      setWifiEnabled(next);
      toast(next ? "已开启 Wi-Fi" : "已关闭 Wi-Fi");
      this.refresh();
    },
    toggleBt() {
      const next = !(this.snap?.bluetooth?.enabled ?? false);
      setBluetoothEnabled(next);
      toast(next ? "已开启蓝牙" : "已关闭蓝牙");
      this.refresh();
    },
    toggleGrip() {
      const next = this.snap?.gripHand === "left" ? "right" : "left";
      setGripHand(next);
      this.refresh();
    },
    toggleDesktop() {
      switchDesktop("toggle");
    },
    stepVolume(delta: number) {
      const next = Math.max(0, Math.min(100, (this.snap?.volume ?? 60) + delta));
      setVolume(next);
      this.refresh();
    },
    stepBrightness(delta: number) {
      const next = Math.max(5, Math.min(100, (this.snap?.brightness ?? 80) + delta));
      setBrightness(next);
      this.refresh();
    },
    mediaCmd(act: "previous" | "toggle" | "next") {
      dispatchMediaControl(act, 0);
      setTimeout(() => this.refresh(), 80);
    },
    tapNotif(n: NotificationItem) {
      openNotification(n);
    },
    dismissOne(id: number, e: any) {
      if (e?.stopPropagation) e.stopPropagation();
      dismissNotification(id);
      this.refresh();
    },
    clearAll() {
      clearNotifications(false);
      this.refresh();
    },
    backHome() {
      goHome();
    },
    toTasks() {
      openMultitasking();
    },
    toSettings() {
      openSystemSettings("desktop");
    },
    closeMe() {
      if (!closeControlShade()) {
        globalThis.$falcon?.finish?.();
      }
    },
  },
});
</script>

<style>
.root {
  width: 100vw;
  height: 100vh;
  background-color: #000000;
  flex-direction: column;
  padding: 6spx 10spx;
}
.header {
  height: 30spx;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6spx;
}
.hdrLeft {
  flex-direction: row;
  align-items: center;
  column-gap: 8spx;
}
.hdrRight {
  flex-direction: row;
  align-items: center;
  column-gap: 6spx;
}
.clock {
  font-size: 16spx;
  font-weight: bold;
  color: #f2f4f8;
}
.date {
  font-size: 11spx;
  color: #8e95a8;
}
.columns {
  flex: 1;
  flex-direction: row;
  column-gap: 10spx;
}
.colToggles {
  flex: 1;
  flex-direction: column;
  row-gap: 6spx;
}
.toggleRow {
  flex-direction: row;
  flex-wrap: wrap;
  column-gap: 6spx;
  row-gap: 6spx;
}
.sliderRow {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: #151820;
  border-radius: 12spx;
  padding: 4spx 10spx;
}
.sliderLbl {
  font-size: 12spx;
  color: #e6ebf5;
}
.stepBtns {
  flex-direction: row;
  column-gap: 6spx;
}
.colRight {
  flex: 1.25;
  flex-direction: column;
  row-gap: 6spx;
}
.mediaCard {
  flex-shrink: 0;
  padding: 8spx 10spx;
}
.mediaRow {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  column-gap: 8spx;
}
.mediaTitle {
  flex: 1;
  font-size: 12spx;
  font-weight: bold;
  color: #f2f4f8;
  max-lines: 1;
}
.mediaBtns {
  flex-direction: row;
  column-gap: 4spx;
}
.notifHeader {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.notifCount {
  font-size: 11spx;
  color: #8e95a8;
}
.notifList {
  flex: 1;
  width: 100%;
}
.notifItem {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: #151820;
  border-radius: 12spx;
  padding: 6spx 10spx;
  margin-bottom: 5spx;
}
.notifText {
  flex: 1;
  flex-direction: column;
  margin-right: 6spx;
}
.notifTitle {
  font-size: 12spx;
  font-weight: bold;
  color: #f2f4f8;
  max-lines: 1;
}
.notifBody {
  font-size: 10spx;
  color: #8e95a8;
  max-lines: 1;
}
.emptyTxt {
  font-size: 12spx;
  color: #6b7280;
}
</style>
