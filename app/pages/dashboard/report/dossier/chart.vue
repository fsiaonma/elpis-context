<template>
  <div ref="host" class="chart" :style="{ height: `${height}px` }" />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts/core';
import { SankeyChart, SunburstChart } from 'echarts/charts';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([SankeyChart, SunburstChart, TooltipComponent, CanvasRenderer]);

const props = defineProps({
  option: { type: Object, required: true },
  height: { type: Number, default: 320 },
});

const host = ref(null);
let chart = null;
let observer = null;

const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function draw() {
  chart?.setOption({ animation: !still, animationDuration: 900, animationEasing: 'cubicOut', ...props.option }, true);
}

onMounted(() => {
  chart = echarts.init(host.value, null, { renderer: 'canvas' });
  draw();
  observer = new ResizeObserver(() => chart?.resize());
  observer.observe(host.value);
});

watch(() => props.option, draw);

onBeforeUnmount(() => {
  observer?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>

<style scoped>
.chart {
  width: 100%;
}
</style>
