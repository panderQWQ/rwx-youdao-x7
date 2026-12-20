<template>
  <div class="root">
    <div class="topBar">
      <div class="leftMeta">
        <text class="clockTxt">{{ snap ? snap.timeStr : "--:--" }}</text>
        <text class="dateTxt">{{ snap ? snap.dateStr : "" }}</text>
        <MdChip
          v-if="snap && snap.mediaSession && snap.mediaSession.active"
          :label="(snap.mediaSession.playing ? '▶ ' : '⏸ ') + (snap.mediaSession.title || snap.mediaSession.appName)"
          tone="primary"
          @click="toggleMedia"
        />
      </div>
      <div class="rightMeta">
        <MdChip
          v-if="runningCount > 0"
          :label="'后台 ' + runningCount"
          tone="primary"
          @click="openTasks"
        />
        <MdChip
          :label="snap && snap.unreadNotifications > 0 ? '通知 ' + snap.unreadNotifications : '控制栏'"
          @click="openShade"
        />
        <MdChip
          :label="(snap && snap.battery ? snap.battery.level : 100) + '%'"
        />
        <MdChip
          v-if="snap && snap.stockShellAvailable"
          label="原厂桌面"
          @click="toStockDesktop"
        />
        <MdChip label="设置" @click="openSettings" />
      </div>
    </div>

    <MdScroller direction="horizontal" class="appRail">
      <MdCard
        v-for="app in apps"
        :key="app.appid"
        :variant="runningMap[app.appid] ? 'tonal' : 'elevated'"
        :active="Boolean(runningMap[app.appid])"
        width="176spx"
        class="appCard"
      >
        <div class="cardTop" @click="launch(app)">
          <div class="iconBox">
            <image
              v-if="app.icon && !imgError[app.appid]"
              :src="app.icon"
              resize="contain"
              class="iconImg"
              @error="onImgErr(app.appid)"
            />
            <text v-else class="iconGlyph">{{ (app.appName || "A").slice(0, 1) }}</text>
          </div>
          <div class="appMeta">
            <text class="appTitle">{{ app.appName }}</text>
            <text class="appSub">{{ runningMap[app.appid] ? "● 运行中" : "v" + app.version }}</text>
          </div>
        </div>
        <div class="cardActions">
          <MdButton label="打开" variant="filled" @click="launch(app)" />
          <MdButton
            v-if="runningMap[app.appid]"
            label="结束"
            variant="outlined"
            @click="stopBg(app)"
          />
        </div>
      </MdCard>
    </MdScroller>
  </div>
</template>

<script lang="ts">
import type { AppVisibilityEntry, SystemSnapshot } from "@openfalcon/types";
import {
  definePage,
  dispatchMediaControl,
  getRunningApps,
  getSystemSnapshot,
  launchMiniApp,
  listLauncherApps,
  onPackagesChanged,
  openControlShade,
  openMultitasking,
  openSystemSettings,
  stopApp,
  switchDesktop,
  toast,
} from "@openfalcon/sdk";
import { MdButton, MdCard, MdChip, MdScroller } from "@openfalcon/ui";

export default definePage({
  name: "StarterLauncherPage",
  components: { MdCard, MdButton, MdChip, MdScroller },
  data() {
    return {
      snap: null as SystemSnapshot | null,
      apps: [] as AppVisibilityEntry[],
      runningMap: {} as Record<string, boolean>,
      runningCount: 0,
      imgError: {} as Record<string, boolean>,
      offPkg: null as null | (() => void),
      timer: 0 as any,
    };
  },
  mounted() {
    this.refreshAll();
    this.offPkg = onPackagesChanged(() => this.refreshApps());
    this.timer = setInterval(() => this.refreshStatus(), 2500);
  },
  onShow() {
    this.refreshAll();
    if (!this.timer) {
      this.timer = setInterval(() => this.refreshStatus(), 2500);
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
    if (this.offPkg) this.offPkg();
  },
  methods: {
    refreshAll() {
      this.refreshStatus();
      this.refreshApps();
    },
    refreshApps() {
      this.apps = listLauncherApps();
    },
    refreshStatus() {
      this.snap = getSystemSnapshot();
      const running = getRunningApps();
      const map: Record<string, boolean> = {};
      for (const r of running) {
        if (r?.appid) map[r.appid] = true;
      }
      this.runningMap = map;
      this.runningCount = running.length;
    },
    onImgErr(appid: string) {
      this.imgError = { ...this.imgError, [appid]: true };
    },
    launch(app: AppVisibilityEntry) {
      launchMiniApp(app.appid, "index");
    },
    stopBg(app: AppVisibilityEntry) {
      if (stopApp(app.appid)) {
        toast("已结束 " + app.appName);
        this.refreshStatus();
      }
    },
    toggleMedia() {
      dispatchMediaControl("toggle", 0);
      setTimeout(() => this.refreshStatus(), 100);
    },
    openShade() {
      openControlShade();
    },
    openTasks() {
      openMultitasking();
    },
    openSettings() {
      openSystemSettings("");
    },
    toStockDesktop() {
      switchDesktop("stock");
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
  padding-top: 8spx;
  padding-bottom: 10spx;
  padding-left: 12spx;
  padding-right: 12spx;
}
.topBar {
  width: 100%;
  height: 36spx;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8spx;
}
.leftMeta {
  flex-direction: row;
  align-items: center;
  column-gap: 8spx;
}
.rightMeta {
  flex-direction: row;
  align-items: center;
  column-gap: 6spx;
}
.clockTxt {
  font-size: 20spx;
  font-weight: bold;
  color: #f2f4f8;
}
.dateTxt {
  font-size: 12spx;
  color: #8e95a8;
}
.appRail {
  flex: 1;
  width: 100%;
}
.appCard {
  justify-content: space-between;
  height: 168spx;
}
.cardTop {
  flex-direction: row;
  align-items: center;
  column-gap: 10spx;
}
.iconBox {
  width: 44spx;
  height: 44spx;
  border-radius: 12spx;
  background-color: #1f2533;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.iconImg {
  width: 34spx;
  height: 34spx;
  border-radius: 8spx;
}
.iconGlyph {
  font-size: 18spx;
  font-weight: bold;
  color: #a8c7fa;
}
.appMeta {
  flex: 1;
  flex-direction: column;
}
.appTitle {
  font-size: 14spx;
  font-weight: bold;
  color: #f2f4f8;
  max-lines: 1;
}
.appSub {
  font-size: 11spx;
  color: #8e95a8;
  margin-top: 2spx;
  max-lines: 1;
}
.cardActions {
  flex-direction: row;
  align-items: center;
  column-gap: 6spx;
}
</style>
