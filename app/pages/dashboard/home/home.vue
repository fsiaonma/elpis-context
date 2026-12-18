<template>
  <div class="home">
    <page-bar />

    <section class="hero">
      <p class="eyebrow">{{ t('home.eyebrow') }}</p>
      <h1>{{ t('home.title') }}</h1>
      <p class="lede">{{ t('home.lede') }}</p>

      <form class="ask" :class="{ busy: starting }" @submit.prevent="start">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h4l1.5 2h5.5v6h-11z" /></svg>
        <input
          ref="inputRef"
          v-model.trim="input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          :aria-label="t('home.inputLabel')"
          :placeholder="t('home.placeholder')"
          :disabled="starting"
          data-home-input
          @input="startError = ''"
        />
        <button type="submit" :disabled="starting || input === ''" data-home-start>
          {{ t(starting ? 'home.starting' : 'home.start') }}<span v-if="!starting" aria-hidden="true"> →</span>
        </button>
      </form>
      <p v-if="startError" class="ask-note error" role="alert">{{ startError }}</p>
      <p v-else class="ask-note">
        <span>{{ t('home.hint.github') }}</span>
        <span>{{ t('home.hint.local') }}</span>
      </p>
    </section>

    <section class="list" :aria-busy="loading">
      <header class="list-head">
        <h2>{{ t('home.list') }}</h2>
        <span v-if="total > 0" class="count">{{ total }}</span>
        <div v-if="rows.length > 0" class="tabs" role="group">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            type="button"
            :class="{ on: filter === tab.key }"
            :aria-pressed="filter === tab.key"
            :data-tab="tab.key"
            @click="filter = tab.key"
          >{{ t(`home.tab.${tab.key}`) }}<em>{{ tab.count }}</em></button>
        </div>
        <span class="spacer" />
        <label v-if="rows.length > 0" class="search">
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></svg>
          <input v-model.trim="query" type="search" :placeholder="t('home.filter')" data-home-filter />
        </label>
      </header>

      <ul v-if="shown.length > 0" class="rows">
        <li v-for="row in shown" :key="row.id">
          <router-link class="row" :to="reportLink(row.id)" :data-status="row.status" :data-analysis="row.id">
            <div class="who">
              <p class="name">
                <span v-if="row.owner" class="owner">{{ row.owner }} /</span>
                <span class="repo">{{ row.name }}</span>
              </p>
              <p class="meta">
                <span>{{ row.source === 'local' ? t('home.local') : 'GitHub' }}</span>
                <span v-if="row.commit">@{{ row.commit }}</span>
                <span v-if="row.dirty">{{ t('home.dirty') }}</span>
              </p>
            </div>

            <div class="what">
              <template v-if="row.status === 'done'">
                <p class="main">{{ t('home.knowledge', { count: row.knowledgeCount }) }}</p>
                <p v-if="row.duration" class="sub">{{ t('home.took', { duration: row.duration }) }}</p>
              </template>
              <template v-else-if="row.status === 'failed'">
                <p class="main bad" :title="row.error">{{ row.error }}</p>
              </template>
              <template v-else-if="row.stages.total > 0">
                <p class="main">{{ row.stages.label }}</p>
                <p class="sub steps">
                  <span class="track" aria-hidden="true"><i :style="{ width: `${row.stages.percent}%` }" /></span>
                  {{ t('home.stage', { current: row.stages.current, total: row.stages.total }) }}
                </p>
              </template>
            </div>

            <status-pill :status="row.status" />
            <time class="when" :datetime="row.createdAt" :title="row.createdFull">{{ row.createdAgo }}</time>
            <span class="go" aria-hidden="true">→</span>
          </router-link>
        </li>
      </ul>

      <p v-else-if="loading" class="blank quiet">…</p>
      <div v-else-if="loadFailed" class="blank">
        <p>{{ t('home.loadFailed') }}</p>
        <button type="button" class="ghost" @click="load()">{{ t('home.retry') }}</button>
      </div>
      <div v-else-if="rows.length === 0" class="blank" data-home-empty>
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 7 24.5 11.5 16 16 7.5 11.5Z" />
          <path d="M7.5 16 16 20.5 24.5 16" />
          <path d="M7.5 20.5 16 25 24.5 20.5" />
        </svg>
        <p class="blank-title">{{ t('home.empty.title') }}</p>
        <p>{{ t('home.empty.text') }}</p>
      </div>
      <p v-else class="blank">{{ t('home.noMatch') }}</p>

      <button v-if="rows.length < total && !query && filter === 'all'" type="button" class="ghost more" @click="showMore">
        {{ t('home.more') }}
      </button>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import $curl from '$elpisCommon/curl.js';
import PageBar from '../common/page-bar.vue';
import StatusPill from '../common/status-pill.vue';
import { errorText, formatDuration, lang, t } from '../report/i18n.js';

/**
 * The first page: start an analysis, and the analyses there are.
 * It takes the place of the table that elpis draws from the model (see ../router.js).
 */

const API = '/api/proj/analysis';
const PAGE = 50;
/** How often the list is read again while an analysis in it is running. */
const POLL_MS = 3000;

const route = useRoute();
const router = useRouter();

const inputRef = ref(null);
const input = ref('');
const starting = ref(false);
const startError = ref('');

const metas = ref([]);
const total = ref(0);
const limit = ref(PAGE);
const loading = ref(true);
const loadFailed = ref(false);
const filter = ref('all');
const query = ref('');

// Ticks so that "3 minutes ago" stays true while the page is open.
const now = ref(Date.now());
let ticker = null;
let pollTimer = null;
let alive = true;

function reportLink(id) {
  return { path: '/view/dashboard/report', query: { proj_key: route.query.proj_key || 'workspace', id } };
}

async function start() {
  if (starting.value || input.value === '') {
    return;
  }
  starting.value = true;
  startError.value = '';
  // The address is all an analysis needs. The language is picked on the report, where both are available.
  const res = await $curl({ method: 'post', url: API, data: { input: input.value } });
  starting.value = false;
  if (!res?.success || !res.data?.id) {
    startError.value = res?.message || t('home.startFailed');
    inputRef.value?.focus();
    return;
  }
  router.push(reportLink(res.data.id));
}

/** Reads the list. `quiet` leaves the page as it is while the answer is on its way. */
async function load(quiet = false) {
  clearTimeout(pollTimer);
  if (!quiet) {
    loading.value = true;
  }
  const res = await $curl({ method: 'get', url: `${API}/list`, query: { page: 1, size: limit.value } });
  if (!alive) {
    return;
  }
  loading.value = false;
  if (res?.success && Array.isArray(res.data)) {
    metas.value = res.data;
    total.value = res.metadata?.total ?? res.data.length;
    loadFailed.value = false;
  } else if (!quiet) {
    loadFailed.value = true;
  }
  if (metas.value.some((meta) => meta.status === 'running')) {
    pollTimer = setTimeout(() => load(true), POLL_MS);
  }
}

function showMore() {
  limit.value += PAGE;
  load(true);
}

function ago(iso) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) {
    return '';
  }
  const format = new Intl.RelativeTimeFormat(lang.value === 'zh' ? 'zh-CN' : 'en', { numeric: 'auto' });
  const seconds = Math.round((then - now.value) / 1000);
  const steps = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) {
      return format.format(Math.round(seconds / size), unit);
    }
  }
  return format.format(0, 'minute');
}

/** How far the stages of an analysis got, and the one it is at (or stopped at). */
function stagesOf(meta) {
  const stages = meta.progress ?? [];
  if (stages.length === 0) {
    return { total: 0 };
  }
  // A stopped analysis marks what it did not get to as stopped: those stages are not behind it.
  const settled = stages.filter((stage) => ['done', 'failed', 'skipped'].includes(stage.state)).length;
  const at = stages.find((stage) => ['running', 'failed', 'stopped'].includes(stage.state))
    ?? stages[Math.min(settled, stages.length - 1)];
  return {
    total: stages.length,
    current: Math.min(settled + 1, stages.length),
    percent: Math.round((settled / stages.length) * 100),
    label: t(`progress.stage.${at.key}`),
  };
}

const rows = computed(() =>
  metas.value.map((meta) => {
    const repoName = String(meta.repoName ?? '');
    const slash = meta.source === 'github' ? repoName.indexOf('/') : -1;
    const created = new Date(meta.createdAt);
    const took = Date.parse(meta.updatedAt) - Date.parse(meta.createdAt);
    return {
      id: meta.id,
      status: meta.status,
      source: meta.source,
      owner: slash > 0 ? repoName.slice(0, slash) : '',
      name: slash > 0 ? repoName.slice(slash + 1) : repoName,
      search: repoName.toLowerCase(),
      commit: meta.commit ? meta.commit.slice(0, 7) : '',
      dirty: meta.dirty === true,
      knowledgeCount: meta.knowledgeCount ?? 0,
      duration: meta.status === 'done' && took > 0 ? formatDuration(took) : '',
      error: meta.status === 'failed' ? errorText(meta.error) : '',
      stages: stagesOf(meta),
      createdAt: meta.createdAt,
      createdAgo: ago(meta.createdAt),
      createdFull: Number.isNaN(created.getTime()) ? '' : created.toLocaleString(lang.value === 'zh' ? 'zh-CN' : 'en'),
    };
  }),
);

const GROUPS = {
  all: () => true,
  done: (row) => row.status === 'done',
  running: (row) => row.status === 'running',
  unfinished: (row) => row.status === 'failed' || row.status === 'cancelled',
};

// A group with nothing in it is not offered, except the one that is picked.
const tabs = computed(() =>
  Object.keys(GROUPS)
    .map((key) => ({ key, count: rows.value.filter(GROUPS[key]).length }))
    .filter((tab) => tab.key === 'all' || tab.count > 0 || tab.key === filter.value),
);

const shown = computed(() => {
  const words = query.value.toLowerCase();
  return rows.value.filter((row) => GROUPS[filter.value](row) && (words === '' || row.search.includes(words)));
});

onMounted(() => {
  load();
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 30000);
});

onBeforeUnmount(() => {
  alive = false;
  clearTimeout(pollTimer);
  clearInterval(ticker);
});
</script>

<style lang="less" scoped>
@wide: 1080px;

.home {
  position: relative;
  min-height: 100vh;
  overflow-x: clip;
  background: var(--ec-bg);
  color: var(--ec-ink);
  font-family: var(--ec-sans);
  font-size: 14px;
  line-height: 1.5;
  text-align: left;

  * {
    box-sizing: border-box;
  }

  /* A little light behind the title, as on the first screen of a dossier. */
  &::before {
    content: '';
    position: absolute;
    top: -220px;
    left: 50%;
    width: 1100px;
    height: 620px;
    transform: translateX(-50%);
    background:
      radial-gradient(600px 420px at 66% 30%, rgba(139, 123, 255, 0.13), transparent 70%),
      radial-gradient(closest-side, rgba(104, 165, 252, 0.14), transparent);
    pointer-events: none;
  }
}

button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}

p {
  margin: 0;
}

/* ---- start an analysis ---- */

.hero {
  position: relative;
  width: 100%;
  max-width: @wide;
  margin: 0 auto;
  padding: 84px 32px 64px;
  animation: rise 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

.eyebrow {
  font-family: var(--ec-mono);
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ec-accent);
}

h1 {
  margin: 18px 0 0;
  max-width: 15em;
  font-family: var(--ec-serif);
  font-size: clamp(34px, 5vw, 56px);
  font-weight: 400;
  line-height: 1.08;
  letter-spacing: -0.015em;
  text-wrap: balance;
}

.lede {
  max-width: 40em;
  margin-top: 22px;
  font-size: 16px;
  line-height: 1.65;
  color: var(--ec-ink-2);
  text-wrap: pretty;
}

.ask {
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 760px;
  height: 58px;
  margin-top: 40px;
  padding: 0 8px 0 18px;
  border: 1px solid var(--ec-line-2);
  border-radius: 14px;
  background: var(--ec-surface);
  box-shadow: 0 18px 50px -24px rgba(0, 0, 0, 0.9);
  transition: border-color 0.2s, box-shadow 0.2s;

  &:focus-within {
    border-color: var(--ec-accent);
    box-shadow: 0 0 0 4px rgba(104, 165, 252, 0.16), 0 18px 50px -24px rgba(0, 0, 0, 0.9);
  }

  &.busy {
    opacity: 0.75;
  }

  svg {
    flex: none;
    width: 17px;
    height: 17px;
    fill: none;
    stroke: var(--ec-ink-3);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: 0;
    background: none;
    font-family: var(--ec-mono);
    font-size: 14px;
    color: var(--ec-ink);

    &::placeholder {
      color: var(--ec-ink-4);
    }
  }

  button {
    flex: none;
    height: 42px;
    padding: 0 20px;
    border-radius: 9px;
    background: var(--ec-accent-strong);
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    box-shadow: 0 6px 18px rgba(53, 116, 226, 0.28);
    transition: background-color 0.15s, opacity 0.15s, transform 0.15s, box-shadow 0.15s;

    &:hover:not(:disabled) {
      background: #4a86ec;
      box-shadow: 0 8px 22px rgba(74, 134, 236, 0.36);
    }

    &:active:not(:disabled) {
      transform: translateY(1px);
    }

    &:focus-visible {
      outline: 2px solid var(--ec-ink);
      outline-offset: 2px;
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }
}

.ask-note {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 14px;
  padding-left: 2px;
  font-size: 12.5px;
  color: var(--ec-ink-4);

  span + span::before {
    content: '·';
    margin-right: 8px;
  }

  &.error {
    color: var(--ec-bad);
  }
}

/* ---- the analyses ---- */

.list {
  position: relative;
  width: 100%;
  max-width: @wide;
  margin: 0 auto;
  padding: 0 32px 96px;
  animation: rise 0.7s 0.08s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

.list-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  min-height: 30px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--ec-line-2);

  h2 {
    margin: 0;
    font-family: var(--ec-mono);
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ec-ink-3);
  }

  .count {
    font-family: var(--ec-mono);
    font-size: 11px;
    color: var(--ec-ink-4);
  }

  .spacer {
    flex: 1;
  }
}

.tabs {
  display: inline-flex;
  gap: 2px;
  margin-left: 10px;

  button {
    height: 28px;
    padding: 0 10px;
    border-radius: 7px;
    font-size: 12.5px;
    color: var(--ec-ink-3);
    transition: color 0.15s, background 0.15s;

    em {
      margin-left: 6px;
      font-family: var(--ec-mono);
      font-size: 11px;
      font-style: normal;
      color: var(--ec-ink-4);
    }

    &:hover {
      color: var(--ec-ink);
    }

    &.on {
      color: var(--ec-ink);
      background: rgba(160, 186, 232, 0.12);
    }

    &:focus-visible {
      outline: 1px solid var(--ec-line-2);
    }
  }
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 200px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--ec-line);
  border-radius: 8px;
  color: var(--ec-ink-3);
  transition: border-color 0.15s;

  &:focus-within {
    border-color: var(--ec-line-2);
  }

  svg {
    flex: none;
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    font: inherit;
    font-size: 13px;
    color: var(--ec-ink);

    &::placeholder {
      color: var(--ec-ink-4);
    }
  }
}

.rows {
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    border-bottom: 1px solid var(--ec-line);
  }
}

.row {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) 96px 104px 18px;
  align-items: center;
  column-gap: 24px;
  margin: 0 -16px;
  padding: 20px 16px;
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  transition: background 0.18s;

  &:hover,
  &:focus-visible {
    background: rgba(104, 165, 252, 0.06);
    outline: 0;

    .go {
      color: var(--ec-accent);
      transform: translateX(3px);
    }

    .repo {
      color: #fff;
    }
  }

  &:focus-visible {
    box-shadow: inset 0 0 0 1px var(--ec-line-2);
  }
}

.name {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-family: var(--ec-serif);
  font-size: 22px;
  line-height: 1.25;
  white-space: nowrap;

  .owner {
    flex: none;
    font-family: var(--ec-mono);
    font-size: 13px;
    color: var(--ec-ink-3);
  }

  .repo {
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 0.18s;
  }
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  margin-top: 5px;
  font-family: var(--ec-mono);
  font-size: 11.5px;
  color: var(--ec-ink-4);

  span + span::before {
    content: '·';
    margin-right: 8px;
  }
}

.what {
  min-width: 0;
  font-size: 13.5px;

  .main {
    color: var(--ec-ink-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &.bad {
      color: var(--ec-bad);
    }
  }

  .sub {
    margin-top: 4px;
    font-size: 12px;
    color: var(--ec-ink-4);
  }

  .steps {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .track {
    flex: none;
    width: 72px;
    height: 3px;
    border-radius: 2px;
    background: rgba(160, 186, 232, 0.14);
    overflow: hidden;

    i {
      display: block;
      height: 100%;
      border-radius: 2px;
      background: var(--ec-ink-4);
      transition: width 0.4s ease;
    }
  }
}

.row[data-status='running'] .track i {
  background: var(--ec-accent);
}

.status-pill {
  justify-self: start;
}

.when {
  font-size: 12.5px;
  color: var(--ec-ink-3);
  text-align: right;
  white-space: nowrap;
}

.go {
  color: var(--ec-ink-4);
  transition: color 0.18s, transform 0.18s;
}

.blank {
  padding: 72px 0 40px;
  text-align: center;
  font-size: 13.5px;
  color: var(--ec-ink-3);

  svg {
    width: 40px;
    height: 40px;
    margin-bottom: 18px;
    fill: none;
    stroke: var(--ec-accent);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.72;
  }

  .blank-title {
    margin-bottom: 6px;
    font-family: var(--ec-serif);
    font-size: 22px;
    color: var(--ec-ink);
  }

  &.quiet {
    color: var(--ec-ink-4);
  }
}

.ghost {
  height: 32px;
  margin-top: 16px;
  padding: 0 16px;
  border: 1px solid var(--ec-line-2);
  border-radius: 8px;
  font-size: 13px;
  color: var(--ec-ink-2);
  transition: color 0.15s, border-color 0.15s;

  &:hover {
    color: var(--ec-ink);
    border-color: var(--ec-ink-3);
  }

  &.more {
    display: block;
    margin: 28px auto 0;
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}

@media (max-width: 820px) {
  .hero {
    padding: 56px 20px 44px;
  }

  .list {
    padding: 0 20px 72px;
  }

  .row {
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: 10px;
    column-gap: 16px;
  }

  .what {
    grid-column: 1;
    grid-row: 2;
  }

  .status-pill {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }

  .when {
    grid-column: 2;
    grid-row: 2;
  }

  .go {
    display: none;
  }

  .search {
    width: 100%;
  }

  .list-head .spacer {
    display: none;
  }
}

@media (max-width: 560px) {
  .ask {
    height: auto;
    flex-wrap: wrap;
    padding: 6px 8px 8px 14px;

    input {
      height: 44px;
    }

    button {
      width: 100%;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero,
  .list {
    animation: none;
  }

  .row .go {
    transition: none;
  }
}
</style>
