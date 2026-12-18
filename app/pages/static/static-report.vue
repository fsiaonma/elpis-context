<template>
  <context-dossier
    v-if="report"
    :report="report"
    static-mode
    :index-url="indexUrl"
    :trace-link="hasRuns ? traceLink : null"
  />
  <p v-else-if="failed" class="static-failed">This report could not be loaded. · 报告加载失败。</p>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import ContextDossier from '../dashboard/report/dossier/dossier.vue';
import { fetchAnalysis, staticInfo } from '../dashboard/report/data-source.js';

/** The page of an exported report: the dossier, read from the files next to it. */
const report = ref(null);
const failed = ref(false);
const indexUrl = staticInfo?.indexUrl || '';
const runs = new Set(staticInfo?.runs ?? []);
const hasRuns = runs.size > 0;

function traceLink(runId) {
  return runs.has(runId) ? { path: '/view/dashboard/trace', query: { runId, analysis: staticInfo?.id } } : null;
}

onMounted(async () => {
  const res = await fetchAnalysis(staticInfo?.id);
  if (res?.success && res.data.report?.schemaVersion === 2) {
    report.value = res.data.report;
    document.title = `${res.data.report.repo?.name ?? ''} · Elpis Context`;
  } else {
    failed.value = true;
  }
});
</script>

<style scoped>
.static-failed {
  margin: 0;
  padding: 120px 24px;
  text-align: center;
  font: 15px/1.6 -apple-system, 'Segoe UI', 'PingFang SC', sans-serif;
  color: #8b9bb8;
}
</style>
