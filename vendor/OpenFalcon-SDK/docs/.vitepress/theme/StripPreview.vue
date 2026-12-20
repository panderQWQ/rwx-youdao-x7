<template>
  <div class="strip-preview-wrap">
    <div class="strip-meta">
      <span class="strip-pill">{{ label }} ({{ width }}×{{ height }})</span>
      <span class="strip-scale">240spx · 1spx = {{ (height / 240).toFixed(2) }}px</span>
    </div>
    <div class="strip-bezel">
      <div
        class="strip-screen"
        :style="{ aspectRatio: width + ' / ' + height }"
      >
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label?: string;
    width?: number;
    height?: number;
  }>(),
  {
    label: "Youdao P5 / X3S",
    width: 960,
    height: 266,
  }
);
</script>

<style scoped>
.strip-preview-wrap {
  margin: 16px 0;
  padding: 14px;
  background: #0d1017;
  border: 1px solid #242938;
  border-radius: 14px;
}
.strip-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  font-size: 12px;
}
.strip-pill {
  color: #8ab4f8;
  font-weight: 600;
}
.strip-scale {
  color: #8e96a8;
}
.strip-bezel {
  background: linear-gradient(145deg, #1b1e26, #0d0f14);
  border: 2px solid #2b3140;
  border-radius: 20px;
  padding: 12px 22px;
}
.strip-screen {
  width: 100%;
  max-height: 220px;
  background: #000000;
  color: #e6e8ee;
  border-radius: 8px;
  border: 1px solid #222630;
  overflow: hidden;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
</style>
