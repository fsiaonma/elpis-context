<template>
  <div ref="root" class="dossier" :class="{ 'is-scrolling': scrolling }">
    <!-- top bar -->
    <header class="bar">
      <a v-if="staticMode && indexUrl" class="brand-link" :href="indexUrl" :title="s('gallery')">
        <brand-mark :label="s('brand')" />
      </a>
      <button v-else-if="!staticMode" type="button" class="brand-link" :title="s('home')" @click="emit('back')">
        <brand-mark :label="s('brand')" />
      </button>
      <brand-mark v-else :label="s('brand')" />
      <breadcrumbs class="bar-crumbs" :items="path" :label="s('path')" />
      <span class="spacer" />
      <label class="search">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5" /></svg>
        <input v-model.trim="query" type="search" :placeholder="s('search')" data-dossier-search />
      </label>
      <div class="seg" role="group" aria-label="Language / 语言">
        <button
          v-for="option in LANGUAGES"
          :key="option.value"
          type="button"
          :class="{ on: lang === option.value }"
          :data-lang="option.value"
          @click="setLang(option.value)"
        >{{ option.value === 'zh' ? '中文' : 'EN' }}</button>
      </div>
      <div class="seg">
        <button type="button" @click="exportJson">↓ {{ s('exportJson') }}</button>
        <button type="button" @click="exportMarkdown">↓ {{ s('exportMd') }}</button>
        <button type="button" :disabled="exportingPdf" :title="s('exportPdfHint')" @click="exportPdf">↓ {{ exportingPdf ? s('exportingPdf') : s('exportPdf') }}</button>
      </div>
      <div class="progress" :style="{ transform: `scaleX(${progress})` }" />
    </header>

    <!-- hero -->
    <section class="hero">
      <div class="hero-text">
        <p class="eyebrow">{{ s('eyebrow') }}</p>
        <h1>
          <span v-if="owner" class="owner">{{ owner }} /</span>
          <span class="name">{{ repoName }}</span>
        </h1>
        <p v-if="model.lede" class="lede">{{ model.lede }}</p>
        <p class="meta">
          <a v-if="view.repo?.url" :href="view.repo.url" target="_blank" rel="noopener noreferrer">{{ view.repo.url.replace(/^https?:\/\//, '') }} ↗</a>
          <span v-else>{{ s('local') }}</span>
          <a v-if="view.repo?.url && view.repo?.commit" :href="`${view.repo.url}/tree/${view.repo.commit}`" target="_blank" rel="noopener noreferrer">@{{ view.repo.commit.slice(0, 7) }}</a>
          <span v-else-if="view.repo?.commit">@{{ view.repo.commit.slice(0, 7) }}</span>
          <span v-if="view.repo?.branch">{{ view.repo.branch }}</span>
          <span v-if="view.repo?.dirty">{{ s('dirty') }}</span>
          <span>{{ s('analysed') }} {{ analysedOn }}</span>
          <span v-if="duration">{{ s('took') }} {{ duration }}</span>
        </p>
      </div>

      <figure class="hero-map">
        <constellation v-if="model.knowledge.length > 0" :nodes="graphNodes" :links="graphLinks" @select="goto" />
        <figcaption>
          <span class="cap-title">{{ s('map.title') }}</span>
          <span class="cap-hint">{{ model.links.length > 0 ? s('map.hint') : s('map.empty') }}</span>
        </figcaption>
        <ul class="legend">
          <li v-for="section in covered" :key="section.key"><i :style="{ background: section.color }" />{{ s(`sec.${section.key}`) }}</li>
        </ul>
      </figure>
    </section>

    <!-- the language of the texts -->
    <p v-if="localized.state === 'missing' || localized.state === 'partial'" class="language-note" data-language-note>
      <span>{{ s(localized.state === 'partial' ? 'lang.partial' : 'lang.missing', { written: s(`lang.${report.language}`), wanted: s(`lang.${lang}`) }) }}</span>
      <button v-if="!staticMode" type="button" :disabled="translating" @click="emit('translate')">
        {{ translating ? s('lang.translating') : s('lang.translate', { wanted: s(`lang.${lang}`) }) }}
      </button>
      <em v-if="translateError">{{ translateError }}</em>
    </p>

    <!-- the project in a minute -->
    <section v-if="glance.length > 0" class="glance" v-reveal>
      <header class="block-head">
        <h2>{{ s('glance.title') }}</h2>
        <p>{{ s('glance.sub') }}</p>
      </header>
      <ol>
        <li v-for="(point, index) in glance" :key="point.id">
          <button type="button" @click="goto(point.id)">
            <span class="glance-no">{{ index + 1 }}</span>
            <span class="glance-title">{{ point.title }}</span>
            <span class="glance-text">{{ point.text }}</span>
          </button>
        </li>
      </ol>
    </section>

    <!-- coverage -->
    <section class="coverage" v-reveal>
      <header>
        <h2 class="label">{{ s('coverage.title') }}</h2>
        <span>{{ s('coverage.sub', { ready: covered.length, total: model.sections.length }) }}</span>
      </header>
      <div class="tiles">
        <button
          v-for="section in model.sections"
          :key="section.key"
          type="button"
          class="tile"
          :class="{ empty: section.items.length === 0 }"
          :style="{ '--c': section.color }"
          :data-coverage="section.key"
          @click="jump(section.items.length > 0 ? `sec-${section.key}` : 'uncovered')"
        >
          <span class="tile-no">{{ section.no }}</span>
          <span class="tile-count">{{ section.items.length > 0 ? section.items.length : '—' }}</span>
          <span class="tile-name">{{ s(`sec.${section.key}`) }}</span>
        </button>
      </div>
    </section>

    <!-- the knowledge itself -->
    <div ref="reading" class="reading">
      <nav class="toc">
        <button
          v-for="section in shown"
          :key="section.key"
          type="button"
          :class="{ on: active === section.key }"
          :style="{ '--c': section.color }"
          @click="jump(`sec-${section.key}`)"
        >
          <span class="toc-no">{{ section.no }}</span>
          <span class="toc-name">{{ s(`sec.${section.key}`) }}</span>
          <span class="toc-count">{{ section.visible.length }}</span>
        </button>
        <button type="button" class="toc-extra" :class="{ on: active === 'pack' }" @click="jump('pack')">
          <span class="toc-no">✦</span>
          <span class="toc-name">{{ s('pack.title') }}</span>
        </button>
      </nav>

      <main>
        <p v-if="matched" class="filter-note">
          <span>{{ s('matches', { count: matched.size, total: model.knowledge.length }) }}</span>
          <button type="button" @click="query = ''">{{ s('clear') }} ✕</button>
        </p>
        <p v-if="matched && matched.size === 0" class="nothing">{{ s('noMatch', { query }) }}</p>

        <section
          v-for="section in shown"
          :id="`sec-${section.key}`"
          :key="section.key"
          class="section"
          :style="{ '--c': section.color }"
          :data-section="section.key"
        >
          <header class="section-head" v-reveal>
            <span class="section-no">{{ section.no }}</span>
            <div>
              <h2>{{ s(`sec.${section.key}`) }}</h2>
              <p>{{ s(`sec.${section.key}.q`) }}</p>
            </div>
            <span class="section-count">{{ countLabel(section.visible.length) }}</span>
          </header>
          <entry-row
            v-for="(item, index) in section.visible"
            :key="item.id"
            :item="item"
            :index="index"
            :color="section.color"
            :repo="view.repo"
            :relations="model.relationsOf.get(item.id) ?? []"
            :trace-to="item.runId && traceLink ? traceLink(item.runId, item.id) : null"
            :flash="flashing === item.id"
            @goto="goto"
            @term="setQuery"
          />
        </section>

        <section v-if="uncovered.length > 0 && !matched" id="uncovered" class="uncovered" v-reveal>
          <header class="block-head">
            <h2>{{ s('uncovered.title') }}</h2>
            <p>{{ s('uncovered.sub') }}</p>
          </header>
          <ul>
            <li v-for="section in uncovered" :key="section.key" :data-uncovered="section.key">
              <span class="un-no">{{ section.no }}</span>
              <span class="un-name">{{ s(`sec.${section.key}`) }}</span>
              <span v-if="reasonOf(section)" class="un-reason">{{ reasonOf(section) }}</span>
            </li>
          </ul>
        </section>

        <section id="pack" class="pack" data-section="pack" v-reveal>
          <header class="block-head">
            <h2>{{ s('pack.title') }}</h2>
            <p>{{ s('pack.sub') }}</p>
          </header>
          <input v-model="task" class="pack-input" type="text" :placeholder="s('pack.placeholder')" data-pack-task />
          <p v-if="task.trim() === ''" class="pack-note">{{ s('pack.empty') }}</p>
          <p v-else-if="packed.length === 0" class="pack-note">{{ s('pack.none') }}</p>
          <div v-else class="pack-result">
            <div class="pack-items">
              <p class="label">{{ s('pack.picked', { count: packed.length }) }}</p>
              <button v-for="item in packed" :key="item.id" type="button" :style="{ '--c': model.sectionOf.get(item.id)?.color }" @click="goto(item.id)">
                <i />{{ item.title }}
              </button>
            </div>
            <div class="pack-preview">
              <div class="pack-actions">
                <button type="button" @click="copyPack">{{ copied ? s('pack.copied') : s('pack.copy') }}</button>
                <button type="button" @click="downloadPack">↓ {{ s('pack.download') }}</button>
              </div>
              <pre>{{ packText }}</pre>
            </div>
          </div>
        </section>
      </main>
    </div>

    <!-- about the report itself: where its knowledge comes from and how far it can be trusted -->
    <section v-if="model.knowledge.length > 0" class="atlas">
      <header class="block-head" v-reveal>
        <h2>{{ s('atlas.title') }}</h2>
        <p>{{ s('atlas.sub') }}</p>
      </header>
      <section class="stats">
        <div class="stat">
          <b>{{ counted(model.knowledge.length) }}</b>
          <span>{{ s('stat.items') }}</span>
        </div>
        <div class="stat">
          <b>{{ counted(model.evidenceCount) }}</b>
          <span>{{ s('stat.evidence') }}</span>
        </div>
        <div class="stat">
          <b>{{ counted(model.files.size) }}</b>
          <span>{{ s('stat.files') }}</span>
        </div>
        <div class="stat">
          <b>{{ counted(model.links.length) }}</b>
          <span>{{ s('stat.relations') }}</span>
        </div>
        <div class="stat">
          <b>{{ counted(Math.round(model.verifiedShare * 100)) }}<small>%</small></b>
          <span>{{ s('stat.verified') }}</span>
        </div>
        <div v-if="view.stats?.rejected > 0" class="stat warn">
          <b>{{ counted(view.stats.rejected) }}</b>
          <span>{{ s('stat.rejected') }}</span>
        </div>
      </section>

      <div class="atlas-grid">
        <div class="panel flow" v-reveal>
          <h3>{{ s('flow.title') }}</h3>
          <p class="panel-sub">{{ s('flow.sub') }}</p>
          <chart v-if="flow" :option="flow" :height="flowHeight" />
        </div>

        <div class="panel trust" v-reveal>
          <h3>{{ s('trust.title') }}</h3>
          <p class="trust-figure">
            <b>{{ Math.round(model.verifiedShare * 100) }}<small>%</small></b>
            <span>{{ s('trust.sub') }}</span>
          </p>
          <div class="trust-bar">
            <i
              v-for="status in statuses"
              :key="status.key"
              :style="{ flexGrow: status.count, background: status.color }"
              :title="`${s(`status.${status.key}`)} ${status.count}`"
            />
          </div>
          <ul class="trust-legend">
            <li v-for="status in statuses" :key="status.key">
              <i :style="{ background: status.color }" />{{ s(`status.${status.key}`) }}<b>{{ status.count }}</b>
            </li>
          </ul>
          <p class="panel-sub strip-title">{{ s('trust.confidence') }}</p>
          <div class="strip-dots">
            <button
              v-for="dot in dots"
              :key="dot.id"
              type="button"
              :style="{ left: `${dot.x}%`, bottom: `${dot.y}px`, background: dot.color }"
              :title="`${dot.title} · ${dot.percent}%`"
              @click="goto(dot.id)"
            />
            <span class="strip-min">{{ stripMin }}%</span>
            <span class="strip-max">100%</span>
          </div>
        </div>

        <div class="panel files" v-reveal>
          <h3>{{ s('files.title') }}</h3>
          <p class="panel-sub">{{ s('files.sub') }}</p>
          <chart v-if="filesChart" :option="filesChart" :height="340" />
        </div>

        <div class="panel terms" v-reveal>
          <h3>{{ s('terms.title') }}</h3>
          <p class="panel-sub">{{ s('terms.sub') }}</p>
          <div class="cloud">
            <button
              v-for="term in model.terms"
              :key="term.text"
              type="button"
              :style="{ '--c': term.color, fontSize: `${12 + Math.min(term.count - 1, 4) * 3.5}px` }"
              :class="{ strong: term.count > 1 }"
              @click="setQuery(term.text)"
            >{{ term.text }}<sup v-if="term.count > 1">{{ term.count }}</sup></button>
          </div>
        </div>
      </div>
    </section>

    <footer class="foot">
      <p>{{ s('foot.method') }}</p>
      <p class="foot-meta">
        <span>{{ s('foot.generated') }}</span>
        <span>{{ view.id }}</span>
        <span>schema v{{ view.schemaVersion }}</span>
      </p>
    </footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { LANGUAGES, lang, setLang } from '../i18n.js';
import BrandMark from '../../common/brand-mark.vue';
import Breadcrumbs from '../../common/breadcrumbs.vue';
import Chart from './chart.vue';
import Constellation from './constellation.vue';
import EntryRow from './entry-row.vue';
import {
  STATUS_COLORS,
  STATUS_ORDER,
  buildModel,
  displayRepoTitle,
  localizeReport,
  opening,
  contextPack,
  download,
  fileSlug,
  filesOption,
  filterIds,
  flowOption,
  formatSpan,
  packMarkdown,
  reportMarkdown,
} from './model.js';
import { fetchRun } from '../data-source.js';
import { buildKnowledgePdfHtml, collectRunIds, printHtmlAsPdf } from './pdf.js';
import { countLabel, s } from './strings.js';

const props = defineProps({
  /** A report of schema v2, as the analysis wrote it. */
  report: { type: Object, required: true },
  /** True on an exported page: no way back to a list of analyses. */
  staticMode: { type: Boolean, default: false },
  /** Address of the gallery, on an exported page that is part of one. */
  indexUrl: { type: String, default: '' },
  /** True while the server is translating this report. */
  translating: { type: Boolean, default: false },
  /** Why the last translation did not happen, as the server said it. */
  translateError: { type: String, default: '' },
  /** `(runId, knowledgeId) => route` of the replay page; without it no replay links are shown. */
  traceLink: { type: Function, default: null },
});
const emit = defineEmits(['back', 'translate']);

const root = ref(null);
const reading = ref(null);
const query = ref('');
const task = ref('');
const copied = ref(false);
const active = ref('');
const flashing = ref('');
const progress = ref(0);
const grown = ref(0);
// True while the page is being scrolled: charts under the pointer then stay as they are.
const scrolling = ref(false);
let scrollTimer = null;

const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The report in the language of the page, when it has that language.
const localized = computed(() => localizeReport(props.report, lang.value));
const view = computed(() => localized.value.report);
const path = computed(() => (view.value.repo?.name ? [{ label: view.value.repo.name }] : []));
const model = computed(() => buildModel(view.value));

const owner = computed(() => {
  const name = view.value.repo?.name ?? '';
  return name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
});
const repoName = computed(() => displayRepoTitle(view.value.repo?.name ?? ''));
const analysedOn = computed(() => {
  const date = new Date(view.value.createdAt);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(lang.value === 'zh' ? 'zh-CN' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
});
const duration = computed(() => formatSpan(view.value.stats?.durationMs));

// What to read first: the items of the overview, each cut to its opening.
const glance = computed(() =>
  (model.value.sections[0]?.items ?? []).slice(0, 8).map((item) => ({ id: item.id, title: item.title, text: opening(item.description, 190) })),
);

const covered = computed(() => model.value.sections.filter((section) => section.items.length > 0));
const uncovered = computed(() => model.value.sections.filter((section) => section.items.length === 0));

const matched = computed(() => filterIds(model.value, query.value));
const shown = computed(() =>
  covered.value
    .map((section) => ({
      ...section,
      visible: matched.value ? section.items.filter((item) => matched.value.has(item.id)) : section.items,
    }))
    .filter((section) => section.visible.length > 0),
);

const graphNodes = computed(() =>
  model.value.knowledge.map((item) => {
    const section = model.value.sectionOf.get(item.id);
    return { id: item.id, name: item.title, color: section?.color ?? '#8b9bb8', section: section ? s(`sec.${section.key}`) : item.category };
  }),
);
const graphLinks = computed(() => model.value.links.map((relation) => ({ source: relation.fromId, target: relation.toId })));

const chartLabels = computed(() => ({
  source: (key) => s(`source.${key}`),
  section: (key) => s(`sec.${key}`),
  general: s('general'),
}));
const flow = computed(() => flowOption(model.value, chartLabels.value));
const flowHeight = computed(() => {
  const domains = new Set(model.value.knowledge.map((item) => item.domain || ''));
  return Math.max(320, Math.min(560, Math.max(domains.size, covered.value.length) * 40 + 40));
});
const filesChart = computed(() => filesOption(model.value));

const statuses = computed(() =>
  STATUS_ORDER.map((key) => ({ key, count: model.value.byStatus[key], color: STATUS_COLORS[key] })).filter((status) => status.count > 0),
);

// One dot per item, placed by its confidence; items of equal confidence are stacked.
const stripMin = computed(() => {
  const lowest = Math.min(1, ...model.value.knowledge.map((item) => item.confidence ?? 0));
  return Math.max(0, Math.floor((lowest * 100 - 2) / 10) * 10);
});
const dots = computed(() => {
  const min = stripMin.value;
  const stacks = new Map();
  return [...model.value.knowledge]
    .sort((a, b) => (a.confidence ?? 0) - (b.confidence ?? 0))
    .map((item) => {
      const percent = Math.round((item.confidence ?? 0) * 100);
      const slot = Math.round(((percent - min) / (100 - min)) * 30);
      const level = stacks.get(slot) ?? 0;
      stacks.set(slot, level + 1);
      return {
        id: item.id,
        title: item.title,
        percent,
        x: 2 + (slot / 30) * 96,
        y: 20 + Math.min(level, 6) * 9,
        color: model.value.sectionOf.get(item.id)?.color ?? '#8b9bb8',
      };
    });
});

const packed = computed(() => contextPack(model.value, task.value));
const packText = computed(() => packMarkdown(view.value, task.value, packed.value));

function counted(value) {
  return Math.round(value * grown.value);
}

function reasonOf(section) {
  // The pipeline writes one fixed sentence when a section stayed empty; the heading above already says that.
  const reason = section.reason || '';
  return reason.startsWith('No knowledge was extracted') ? '' : reason;
}

function jump(id) {
  const target = root.value?.querySelector(`#${CSS.escape(id)}`);
  target?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
}

let flashTimer = null;
async function goto(id) {
  if (matched.value && !matched.value.has(id)) {
    query.value = '';
  }
  await nextTick();
  const target = root.value?.querySelector(`[data-knowledge="${CSS.escape(id)}"]`);
  if (!target) return;
  target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  flashing.value = id;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashing.value = '';
  }, 1300);
}

function setQuery(text) {
  query.value = query.value === text ? '' : text;
}

watch(query, async (next, previous) => {
  if (next !== '' && previous === '') {
    await nextTick();
    const top = reading.value?.getBoundingClientRect().top ?? 0;
    if (top > window.innerHeight * 0.6 || top < -200) {
      reading.value?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    }
  }
});

const exportingPdf = ref(false);

async function exportPdf() {
  if (exportingPdf.value) return;
  exportingPdf.value = true;
  try {
    const runIds = collectRunIds(props.report);
    const loaded = await Promise.all(
      runIds.map((runId) =>
        fetchRun(props.report.id, runId)
          .then((res) => (res?.success && res.data ? res.data : null))
          .catch(() => null),
      ),
    );
    const html = buildKnowledgePdfHtml({
      report: props.report,
      runs: loaded.filter(Boolean),
      language: lang.value,
      sectionTitle: (key) => s(`sec.${key}`),
    });
    printHtmlAsPdf(html, `${fileSlug(props.report.repo?.name)}.knowledge-base`);
  } finally {
    exportingPdf.value = false;
  }
}

function exportJson() {
  download(`${fileSlug(props.report.repo?.name)}.knowledge.json`, `${JSON.stringify(props.report, null, 2)}\n`, 'application/json');
}

function exportMarkdown() {
  download(
    `${fileSlug(props.report.repo?.name)}.knowledge.md`,
    reportMarkdown(view.value, model.value, (key) => s(`sec.${key}`)),
    'text/markdown',
  );
}

async function copyPack() {
  try {
    await navigator.clipboard.writeText(packText.value);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1600);
  } catch {
    // No clipboard (insecure origin): the text is on the page and can be selected.
  }
}

function downloadPack() {
  download(`${fileSlug(props.report.repo?.name)}.context-pack.md`, packText.value, 'text/markdown');
}

// ---- scrolling: progress line, the section in view, things that appear ----

let scroller = null;
let spy = null;
let revealer = null;
const pending = new Set();

function findScroller(element) {
  for (let node = element?.parentElement; node && node !== document.body; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return window;
}

function onScroll() {
  scrolling.value = true;
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    scrolling.value = false;
  }, 220);
  const el = scroller === window ? document.documentElement : scroller;
  const range = el.scrollHeight - el.clientHeight;
  progress.value = range > 0 ? Math.min(1, el.scrollTop / range) : 0;
}

const vReveal = {
  mounted(element) {
    if (still) return;
    element.classList.add('reveal');
    if (revealer) revealer.observe(element);
    else pending.add(element);
  },
  unmounted(element) {
    revealer?.unobserve(element);
    pending.delete(element);
  },
};

function watchSections() {
  spy?.disconnect();
  spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) active.value = entry.target.dataset.section;
      }
    },
    { rootMargin: '-25% 0px -65% 0px' },
  );
  root.value?.querySelectorAll('[data-section]').forEach((element) => spy.observe(element));
}

watch(shown, () => nextTick(watchSections));

onMounted(() => {
  scroller = findScroller(root.value);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  revealer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          revealer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  pending.forEach((element) => revealer.observe(element));
  pending.clear();
  watchSections();

  if (still) {
    grown.value = 1;
  } else {
    const start = performance.now();
    const tick = (now) => {
      const x = Math.min(1, (now - start) / 1100);
      grown.value = 1 - (1 - x) ** 3;
      if (x < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
});

onBeforeUnmount(() => {
  scroller?.removeEventListener('scroll', onScroll);
  spy?.disconnect();
  revealer?.disconnect();
  clearTimeout(flashTimer);
  clearTimeout(scrollTimer);
});
</script>

<style lang="less" scoped>
@mono: 'SF Mono', ui-monospace, Menlo, Consolas, monospace;
@serif: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Songti SC', 'Noto Serif CJK SC', serif;
@sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
@wide: 1320px;

.dossier {
  --bg: #070b14;
  --surface: #0d1422;
  --surface-2: #121a2b;
  --line: rgba(160, 186, 232, 0.14);
  --line-2: rgba(160, 186, 232, 0.3);
  --ink: #e8eefc;
  --ink-2: #c3cee3;
  --ink-3: #8b9bb8;
  --ink-4: #5f6f8c;
  --accent: #68a5fc;
  --accent-strong: #3574e2;

  position: relative;
  min-height: 100vh;
  overflow-x: clip;
  background: var(--bg);
  color: var(--ink);
  font-family: @sans;
  font-size: 14px;
  line-height: 1.5;
  text-align: left;
  -webkit-font-smoothing: antialiased;

  :deep(*),
  * {
    box-sizing: border-box;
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

a {
  color: inherit;
}

.reveal {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity 0.7s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.7s cubic-bezier(0.2, 0.7, 0.2, 1);

  &.in {
    opacity: 1;
    transform: none;
  }
}

.label {
  margin: 0;
  font-family: @mono;
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-3);
}

.is-scrolling {
  .hero-map,
  .panel :deep(.chart),
  .strip-dots {
    pointer-events: none;
  }
}

.language-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 18px;
  width: calc(100% - 64px);
  max-width: @wide - 64px;
  margin: 0 auto 28px;
  padding: 12px 18px;
  border: 1px solid rgba(104, 165, 252, 0.35);
  border-radius: 12px;
  background: rgba(104, 165, 252, 0.08);
  font-size: 13.5px;
  color: var(--ink-2);

  button {
    padding: 5px 14px;
    border-radius: 8px;
    background: var(--accent-strong);
    color: #fff;
    font-size: 13px;
    font-weight: 600;

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }

  em {
    flex-basis: 100%;
    font-style: normal;
    font-size: 12.5px;
    color: #f87171;
  }
}

/* ---- top bar ---- */

.bar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 52px;
  padding: 0 32px;
  background: rgba(7, 11, 20, 0.82);
  backdrop-filter: saturate(160%) blur(14px);
  -webkit-backdrop-filter: saturate(160%) blur(14px);
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}

.brand-link {
  display: inline-flex;
  align-items: center;
  flex: none;
  text-decoration: none;
  transition: opacity 0.15s;

  &:hover {
    opacity: 0.82;
  }

  &:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
    border-radius: 6px;
  }
}

.bar-crumbs {
  flex: none;
  max-width: 42%;
}

.spacer {
  flex: 1;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 220px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--ink-3);
  transition: border-color 0.15s, width 0.25s ease;

  &:focus-within {
    width: 280px;
    border-color: var(--line-2);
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
    color: var(--ink);

    &::placeholder {
      color: var(--ink-4);
    }
  }
}

.seg {
  display: inline-flex;
  flex: none;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;

  button {
    padding: 0 11px;
    font-size: 12px;
    color: var(--ink-3);
    white-space: nowrap;
    transition: color 0.15s, background 0.15s;

    & + button {
      border-left: 1px solid var(--line);
    }

    &:hover {
      color: var(--ink);
      background: rgba(160, 186, 232, 0.08);
    }

    &.on {
      color: var(--bg);
      background: var(--ink);
    }

    &:disabled {
      opacity: 0.55;
      cursor: wait;
    }
  }
}

.progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 1px;
  background: var(--accent);
  transform-origin: 0 50%;
}

/* ---- hero ---- */

.hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  gap: 40px;
  align-items: center;
  max-width: @wide;
  margin: 0 auto;
  padding: 56px 32px 44px;

  &::before {
    content: '';
    position: absolute;
    inset: 0 -200px;
    pointer-events: none;
    background:
      radial-gradient(520px 380px at 76% 46%, rgba(104, 165, 252, 0.14), transparent 70%),
      radial-gradient(460px 340px at 30% 24%, rgba(139, 123, 255, 0.09), transparent 70%),
      radial-gradient(rgba(160, 186, 232, 0.16) 1px, transparent 1.2px) 0 0 / 26px 26px;
    -webkit-mask-image: radial-gradient(900px 520px at 70% 45%, #000 20%, transparent 78%);
    mask-image: radial-gradient(900px 520px at 70% 45%, #000 20%, transparent 78%);
  }
}

.hero-text {
  position: relative;
  animation: rise 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}

.eyebrow {
  margin: 0 0 22px;
  font-family: @mono;
  font-size: 11px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--accent);
}

h1 {
  margin: 0 0 26px;
  font-family: @serif;
  font-weight: 400;
  line-height: 0.98;
  letter-spacing: -0.02em;

  .owner {
    display: block;
    margin-bottom: 10px;
    font-family: @mono;
    font-size: 15px;
    letter-spacing: 0;
    color: var(--ink-3);
  }

  .name {
    display: block;
    font-size: clamp(56px, 8.4vw, 124px);
    overflow-wrap: anywhere;
  }
}

.lede {
  max-width: 54ch;
  margin: 0 0 26px;
  font-family: @serif;
  font-size: 19px;
  line-height: 1.6;
  color: var(--ink-2);
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 0;
  margin: 0;
  font-family: @mono;
  font-size: 12px;
  color: var(--ink-3);

  > * + *::before {
    content: '·';
    margin: 0 10px;
    color: var(--ink-4);
  }

  a {
    text-decoration: none;
    transition: color 0.15s;

    &:hover {
      color: var(--accent);
    }
  }
}

.hero-map {
  position: relative;
  height: 500px;
  margin: 0;
  animation: fade 1.4s ease 0.2s both;

  figcaption {
    position: absolute;
    top: 0;
    right: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
    pointer-events: none;
  }

  .cap-title {
    font-family: @mono;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ink-3);
  }

  .cap-hint {
    font-size: 12px;
    color: var(--ink-4);
  }
}

.legend {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: var(--ink-3);
  pointer-events: none;

  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }
}

@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(22px);
  }
}

@keyframes fade {
  from {
    opacity: 0;
  }
}

/* ---- numbers ---- */

.stats {
  display: flex;
  margin: 0 0 28px;

  .stat {
    flex: 1;
    padding: 26px 24px 28px 0;
    border-top: 1px solid var(--line);

    & + .stat {
      padding-left: 24px;
      border-left: 1px solid var(--line);
    }

    b {
      display: block;
      font-family: @serif;
      font-size: 54px;
      font-weight: 400;
      line-height: 1;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }

    small {
      margin-left: 2px;
      font-size: 0.45em;
      color: var(--ink-3);
    }

    span {
      display: block;
      margin-top: 10px;
      font-size: 12.5px;
      color: var(--ink-3);
    }

    &.warn b {
      color: #f87171;
    }
  }
}

/* ---- the project in a minute ---- */

.glance {
  max-width: @wide;
  margin: 0 auto;
  padding: 24px 32px 0;

  ol {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 56px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    border-top: 1px solid var(--line);
  }

  button {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    gap: 6px 0;
    width: 100%;
    padding: 22px 0 24px;
    text-align: left;
  }

  .glance-no {
    grid-row: span 2;
    padding-top: 4px;
    font-family: @mono;
    font-size: 12px;
    color: var(--accent);
  }

  .glance-title {
    font-family: @serif;
    font-size: 20px;
    line-height: 1.35;
    color: var(--ink);
    transition: color 0.15s;
  }

  .glance-text {
    font-size: 14px;
    line-height: 1.7;
    color: var(--ink-3);
  }

  button:hover .glance-title {
    color: var(--accent);
  }
}

/* ---- coverage ---- */

.coverage {
  max-width: @wide;
  margin: 0 auto;
  padding: 72px 32px 0;

  header {
    display: flex;
    align-items: baseline;
    gap: 16px;
    margin-bottom: 14px;
    font-size: 12.5px;
    color: var(--ink-4);
  }
}

.tiles {
  display: grid;
  grid-template-columns: repeat(11, minmax(0, 1fr));
  gap: 8px;
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  height: 118px;
  padding: 12px 12px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  text-align: left;
  overflow: hidden;
  transition: transform 0.2s ease, border-color 0.2s ease, background 0.2s ease;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: 2px;
    background: var(--c);
  }

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, var(--c), transparent 70%);
    opacity: 0.07;
    pointer-events: none;
    transition: opacity 0.2s ease;
  }

  &:hover {
    transform: translateY(-3px);
    border-color: var(--line-2);

    &::after {
      opacity: 0.14;
    }
  }

  .tile-no {
    font-family: @mono;
    font-size: 10.5px;
    color: var(--c);
  }

  .tile-count {
    font-family: @serif;
    font-size: 34px;
    line-height: 1.1;
  }

  .tile-name {
    margin-top: auto;
    font-size: 11.5px;
    line-height: 1.3;
    color: var(--ink-2);
  }

  &.empty {
    background: none;
    border-style: dashed;

    &::before,
    &::after {
      display: none;
    }

    .tile-no,
    .tile-count {
      color: var(--ink-4);
    }

    .tile-name {
      color: var(--ink-4);
    }

    &:hover {
      transform: none;
    }
  }
}

/* ---- blocks ---- */

.block-head {
  margin-bottom: 28px;

  h2 {
    margin: 0 0 8px;
    font-family: @serif;
    font-size: 38px;
    font-weight: 400;
    line-height: 1.15;
    letter-spacing: -0.015em;
  }

  p {
    max-width: 68ch;
    margin: 0;
    font-size: 15px;
    color: var(--ink-3);
  }
}

.atlas {
  max-width: @wide;
  margin: 0 auto;
  padding: 96px 32px 0;
}

.atlas-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 16px;
}

.panel {
  min-width: 0;
  padding: 24px 24px 22px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: linear-gradient(180deg, var(--surface-2), var(--surface));

  h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }

  .panel-sub {
    margin: 4px 0 14px;
    font-size: 12.5px;
    color: var(--ink-4);
  }

  &.flow {
    grid-column: span 8;
  }

  &.trust {
    grid-column: span 4;
    display: flex;
    flex-direction: column;
  }

  &.files {
    grid-column: span 5;
  }

  &.terms {
    grid-column: span 7;
  }
}

.trust-figure {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  margin: 18px 0 20px;

  b {
    font-family: @serif;
    font-size: 84px;
    font-weight: 400;
    line-height: 0.86;
    letter-spacing: -0.03em;
    color: #4ade80;
  }

  small {
    font-size: 0.4em;
    margin-left: 2px;
  }

  span {
    max-width: 16ch;
    font-size: 12.5px;
    line-height: 1.45;
    color: var(--ink-3);
  }
}

.trust-bar {
  display: flex;
  gap: 3px;
  height: 8px;

  i {
    min-width: 6px;
    border-radius: 4px;
  }
}

.trust-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12.5px;
  color: var(--ink-3);

  li {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  b {
    font-weight: 500;
    color: var(--ink);
  }
}

.strip-title {
  margin-top: auto !important;
  padding-top: 26px;
  margin-bottom: 0 !important;
}

.strip-dots {
  position: relative;
  height: 96px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 20px;

  button {
    position: absolute;
    width: 8px;
    height: 8px;
    margin-left: -4px;
    border-radius: 50%;
    transition: box-shadow 0.15s ease;

    &:hover {
      box-shadow: 0 0 0 3px rgba(160, 186, 232, 0.3);
    }
  }

  span {
    position: absolute;
    bottom: -20px;
    font-family: @mono;
    font-size: 10.5px;
    color: var(--ink-4);
  }

  .strip-min {
    left: 0;
  }

  .strip-max {
    right: 0;
  }
}

.cloud {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 16px;
  padding-top: 6px;

  button {
    font-family: @mono;
    line-height: 1.5;
    color: var(--ink-3);
    transition: color 0.15s;

    &.strong {
      color: var(--c);
    }

    &:hover {
      color: var(--ink);
    }
  }

  sup {
    margin-left: 3px;
    font-size: 10px;
    color: var(--ink-4);
  }
}

/* ---- reading ---- */

.reading {
  display: grid;
  grid-template-columns: 208px minmax(0, 1fr);
  gap: 56px;
  max-width: @wide;
  margin: 0 auto;
  padding: 110px 32px 0;
  scroll-margin-top: 20px;

  main {
    min-width: 0;
    max-width: 980px;
  }
}

.toc {
  position: sticky;
  top: 84px;
  align-self: start;
  display: grid;
  gap: 2px;

  button {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 7px 10px 7px 12px;
    border-left: 1px solid var(--line);
    font-size: 13px;
    color: var(--ink-3);
    text-align: left;
    transition: color 0.15s, border-color 0.15s;

    &:hover {
      color: var(--ink);
    }

    &.on {
      color: var(--ink);
      border-left-color: var(--c, var(--accent));
    }
  }

  .toc-no {
    flex: none;
    width: 18px;
    font-family: @mono;
    font-size: 10.5px;
    color: var(--c, var(--accent));
  }

  .toc-name {
    flex: 1;
  }

  .toc-count {
    font-family: @mono;
    font-size: 10.5px;
    color: var(--ink-4);
  }

  .toc-extra {
    margin-top: 12px;
  }
}

.filter-note {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 0 0 36px;
  padding: 10px 16px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  font-size: 13px;
  color: var(--ink-2);

  button {
    margin-left: auto;
    color: var(--accent);
  }
}

.nothing {
  margin: 0 0 80px;
  font-family: @serif;
  font-size: 22px;
  color: var(--ink-3);
}

.section {
  margin-bottom: 96px;
  scroll-margin-top: 76px;
}

.section-head {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 0 24px;
  align-items: start;
  padding-bottom: 30px;

  .section-no {
    padding-top: 15px;
    font-family: @mono;
    font-size: 12px;
    color: var(--c);
  }

  h2 {
    margin: 0 0 6px;
    font-family: @serif;
    font-size: 44px;
    font-weight: 400;
    line-height: 1.1;
    letter-spacing: -0.02em;
  }

  p {
    margin: 0;
    font-size: 15px;
    color: var(--ink-3);
  }

  .section-count {
    padding-top: 18px;
    font-family: @mono;
    font-size: 11.5px;
    color: var(--ink-4);
    white-space: nowrap;
  }
}

.uncovered {
  margin-bottom: 96px;
  scroll-margin-top: 76px;

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 12px;
    padding: 14px 16px;
    border: 1px dashed var(--line-2);
    border-radius: 12px;
    opacity: 0.8;
  }

  .un-no {
    font-family: @mono;
    font-size: 11px;
    color: var(--ink-4);
    padding-top: 2px;
  }

  .un-name {
    font-size: 14px;
    color: var(--ink-2);
  }

  .un-reason {
    grid-column: 2;
    font-size: 12.5px;
    color: var(--ink-4);
  }
}

.pack {
  padding: 36px 36px 36px;
  border: 1px solid var(--line);
  border-radius: 22px;
  background:
    radial-gradient(500px 240px at 100% 0%, rgba(104, 165, 252, 0.12), transparent 70%),
    linear-gradient(180deg, var(--surface-2), var(--surface));
  scroll-margin-top: 76px;
}

.pack-input {
  width: 100%;
  height: 56px;
  padding: 0 20px;
  border: 1px solid var(--line-2);
  border-radius: 14px;
  outline: 0;
  background: var(--bg);
  font-family: @serif;
  font-size: 19px;
  color: var(--ink);
  transition: border-color 0.15s, box-shadow 0.15s;

  &::placeholder {
    color: var(--ink-4);
    font-style: italic;
  }

  &:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 4px rgba(104, 165, 252, 0.16);
  }
}

.pack-note {
  margin: 16px 2px 0;
  font-size: 13px;
  color: var(--ink-4);
}

.pack-result {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  gap: 24px;
  margin-top: 24px;
}

.pack-items {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;

  .label {
    margin-bottom: 4px;
  }

  button {
    display: flex;
    align-items: baseline;
    gap: 10px;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--ink-2);
    text-align: left;

    &:hover {
      color: var(--ink);
    }
  }

  i {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c, var(--ink-4));
    transform: translateY(-1px);
  }
}

.pack-preview {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
  overflow: hidden;

  pre {
    margin: 0;
    padding: 16px 18px;
    max-height: 380px;
    overflow: auto;
    font-family: @mono;
    font-size: 12px;
    line-height: 1.7;
    color: var(--ink-2);
    white-space: pre-wrap;
    word-break: break-word;
  }
}

.pack-actions {
  display: flex;
  justify-content: flex-end;
  gap: 18px;
  padding: 9px 16px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
  color: var(--ink-3);

  button:hover {
    color: var(--accent);
  }
}

/* ---- foot ---- */

.foot {
  max-width: @wide;
  margin: 96px auto 0;
  padding: 28px 32px 56px;
  border-top: 1px solid var(--line);
  font-size: 12.5px;
  color: var(--ink-4);

  p {
    max-width: 80ch;
    margin: 0 0 8px;
  }

  .foot-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    font-family: @mono;
    font-size: 11px;
  }
}

/* ---- narrower screens ---- */

@media (max-width: 1180px) {
  .tiles {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .reading {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .toc {
    display: none;
  }

  .panel.flow,
  .panel.trust,
  .panel.files,
  .panel.terms {
    grid-column: span 12;
  }
}

@media (max-width: 900px) {
  .glance ol {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero {
    grid-template-columns: minmax(0, 1fr);
    padding-top: 40px;
  }

  .hero-map {
    height: 380px;
  }

  .stats {
    flex-wrap: wrap;

    .stat {
      flex: 1 1 33%;
      padding-left: 0 !important;
      border-left: 0 !important;
    }

    .stat b {
      font-size: 40px;
    }
  }

  .bar-crumbs {
    display: none;
  }

  .pack-result {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .bar,
  .hero,
  .glance,
  .coverage,
  .atlas,
  .reading,
  .foot {
    padding-left: 18px;
    padding-right: 18px;
  }

  .tiles {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .search {
    width: 120px;

    &:focus-within {
      width: 150px;
    }
  }

  .section-head {
    grid-template-columns: 32px minmax(0, 1fr);

    h2 {
      font-size: 32px;
    }

    .section-count {
      display: none;
    }
  }

  .pack {
    padding: 22px 18px;
  }
}
</style>
