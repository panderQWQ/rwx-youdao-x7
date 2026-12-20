<template>
  <div class="root">
    <div class="header">
      <text class="title">后台任务 ({{ items.length }})</text>
      <div class="actions">
        <MdButton
          v-if="items.length > 0"
          label="全部清理"
          variant="outlined"
          @click="clearAll"
        />
        <MdButton label="返回" variant="tonal" @click="goBack" />
      </div>
    </div>

    <MdScroller v-if="items.length > 0" direction="horizontal" class="list">
      <MdCard
        v-for="item in items"
        :key="item.appid"
        :variant="item.playingAudio ? 'tonal' : 'elevated'"
        :active="item.playingAudio"
        width="188spx"
        class="taskCard"
      >
        <text class="appName">{{ item.appName }}</text>
        <text class="appSub">{{ item.playingAudio ? "正在播放音频" : item.appid }}</text>
        <div class="cardBtns">
          <MdButton label="切换" variant="filled" @click="openItem(item.appid)" />
          <MdButton label="结束" variant="outlined" @click="stopItem(item.appid)" />
        </div>
      </MdCard>
    </MdScroller>
    <div v-else class="emptyBox">
      <text class="emptyTxt">暂无后台运行中的应用</text>
    </div>
  </div>
</template>

<script lang="ts">
import type { AppVisibilityEntry, RunningAppSummary } from "@openfalcon/types";
import {
  definePage,
  getRunningApps,
  launchMiniApp,
  listLauncherApps,
  navigateBack,
  stopAllBackgroundApps,
  stopApp,
  toast,
} from "@openfalcon/sdk";
import { MdButton, MdCard, MdScroller } from "@openfalcon/ui";

interface TaskItemView extends RunningAppSummary {
  appName: string;
}

export default definePage({
  name: "StarterSysUiTasksPage",
  components: { MdButton, MdCard, MdScroller },
  data() {
    return {
      items: [] as TaskItemView[],
      timer: 0 as any,
    };
  },
  mounted() {
    this.reload();
    this.timer = setInterval(() => this.reload(), 2000);
  },
  onShow() {
    this.reload();
  },
  beforeDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = 0;
    }
  },
  methods: {
    reload() {
      const running = getRunningApps();
      const apps = listLauncherApps({ includeHidden: true });
      const nameById = new Map<string, string>();
      apps.forEach((a: AppVisibilityEntry) => nameById.set(a.appid, a.appName));
      this.items = running.map((r) => ({
        ...r,
        appName: nameById.get(r.appid) || r.appid,
      }));
    },
    openItem(appid: string) {
      launchMiniApp(appid, "index");
    },
    stopItem(appid: string) {
      if (stopApp(appid)) {
        toast("已结束 " + appid);
        this.reload();
      }
    },
    clearAll() {
      const count = stopAllBackgroundApps();
      toast(`已清理 ${count} 个任务`);
      this.reload();
      if (!this.items.length) this.goBack();
    },
    goBack() {
      navigateBack();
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
  padding: 8spx 12spx;
}
.header {
  height: 36spx;
  flex-shrink: 0;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8spx;
}
.title {
  font-size: 16spx;
  font-weight: bold;
  color: #f2f4f8;
}
.actions {
  flex-direction: row;
  column-gap: 8spx;
}
.list {
  flex: 1;
  width: 100%;
}
.taskCard {
  height: 168spx;
  justify-content: space-between;
}
.appName {
  font-size: 15spx;
  font-weight: bold;
  color: #f2f4f8;
  max-lines: 1;
}
.appSub {
  font-size: 11spx;
  color: #8e95a8;
  max-lines: 1;
}
.cardBtns {
  flex-direction: row;
  column-gap: 6spx;
}
.emptyBox {
  flex: 1;
  align-items: center;
  justify-content: center;
}
.emptyTxt {
  font-size: 14spx;
  color: #8e95a8;
}
</style>
