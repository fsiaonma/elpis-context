<template>
  <article class="entry" :class="{ flash }" :style="{ '--c': color }" :data-knowledge="item.id">
    <div class="no">{{ String(index + 1).padStart(2, '0') }}</div>

    <div class="body">
      <h3>{{ item.title }}</h3>

      <div class="text" :class="{ clamped: long && !expanded }">
        <p v-for="(paragraph, p) in paragraphs" :key="p">
          <template v-for="(part, i) in paragraph" :key="i">
            <code v-if="part.code">{{ part.text }}</code>
            <template v-else>{{ part.text }}</template>
          </template>
        </p>
      </div>
      <button v-if="long" type="button" class="link" @click="expanded = !expanded">
        {{ expanded ? s('less') : s('more') }}
      </button>

      <div v-if="item.entities?.length" class="entities">
        <button v-for="entity in item.entities" :key="entity" type="button" class="entity" @click="emit('term', entity)">
          {{ entity }}
        </button>
      </div>

      <div v-if="relations.length" class="relations">
        <button
          v-for="(relation, i) in shownRelations"
          :key="i"
          type="button"
          class="relation"
          :title="relation.note || ''"
          @click="emit('goto', relation.other.id)"
        >
          <span class="rel-type"><i>{{ relation.dir === 'out' ? '→' : '←' }}</i>{{ s(`rel.${relation.type}`) }}</span>
          <span class="rel-title">{{ relation.other.title }}</span>
        </button>
        <button v-if="relations.length > RELATION_LIMIT" type="button" class="link small" @click="allRelations = !allRelations">
          {{ allRelations ? s('less') : s('moreRelations', { count: relations.length - RELATION_LIMIT }) }}
        </button>
      </div>

      <div v-if="item.evidence?.length" class="evidence">
        <button type="button" class="evidence-toggle" :aria-expanded="showEvidence" @click="showEvidence = !showEvidence">
          <svg viewBox="0 0 10 10" :class="{ turned: showEvidence }"><path d="M3 1.5 6.5 5 3 8.5" /></svg>
          {{ showEvidence ? s('hideEvidence') : s('showEvidence', { count: item.evidence.length }) }}
          <span class="files">
            <span v-for="name in fileNames" :key="name">{{ name }}</span>
          </span>
        </button>
        <ol v-if="showEvidence" class="evidence-list">
          <li v-for="(evidence, i) in item.evidence" :key="i">
            <div class="evidence-head">
              <span class="path">{{ evidence.file }}<em v-if="evidence.startLine">:{{ lineRange(evidence) }}</em></span>
              <a v-if="linkOf(evidence)" :href="linkOf(evidence)" target="_blank" rel="noopener noreferrer">{{ s('open') }} ↗</a>
            </div>
            <pre v-if="evidence.snippet">{{ evidence.snippet }}</pre>
          </li>
        </ol>
      </div>
    </div>

    <aside class="aside">
      <div class="ring" :title="`${s('confidence')} ${percent}%`">
        <svg viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15" class="track" />
          <circle cx="18" cy="18" r="15" class="value" :stroke-dasharray="`${(percent / 100) * 94.25} 94.25`" />
        </svg>
        <span>{{ percent }}</span>
      </div>
      <dl>
        <div>
          <dt><i :style="{ background: STATUS_COLORS[item.status] }" /></dt>
          <dd>{{ s(`status.${item.status}`) }}</dd>
        </div>
        <div>
          <dt><i class="square" :style="{ background: SOURCE_COLORS[item.sourceType] }" /></dt>
          <dd>{{ s(`source.${item.sourceType}`) }}</dd>
        </div>
        <div v-if="item.domain">
          <dt>#</dt>
          <dd class="domain">{{ item.domain }}</dd>
        </div>
      </dl>
      <router-link v-if="traceTo" class="replay" :to="traceTo">{{ s('replay') }} →</router-link>
    </aside>
  </article>
</template>

<script setup>
import { computed, ref } from 'vue';
import { sourceUrl } from '../source-link.js';
import { SOURCE_COLORS, STATUS_COLORS } from './model.js';
import { s } from './strings.js';

const props = defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
  color: { type: String, required: true },
  repo: { type: Object, default: null },
  relations: { type: Array, default: () => [] },
  traceTo: { type: Object, default: null },
  flash: { type: Boolean, default: false },
});
const emit = defineEmits(['goto', 'term']);

const RELATION_LIMIT = 3;
const expanded = ref(false);
const allRelations = ref(false);
// What this item points at first, then what points at it.
const ordered = computed(() => [...props.relations].sort((a, b) => (a.dir === b.dir ? 0 : a.dir === 'out' ? -1 : 1)));
const shownRelations = computed(() => (allRelations.value ? ordered.value : ordered.value.slice(0, RELATION_LIMIT)));
const showEvidence = ref(false);

const long = computed(() => String(props.item.description || '').length > 380);
const percent = computed(() => Math.round((props.item.confidence ?? 0) * 100));

// Paragraphs of the description; what stands between backticks is shown as code.
const paragraphs = computed(() =>
  String(props.item.description || '')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => paragraph.split('`').map((text, index) => ({ text, code: index % 2 === 1 })).filter((part) => part.text !== '')),
);

const fileNames = computed(() => {
  const names = [...new Set((props.item.evidence ?? []).map((evidence) => evidence.file.split('/').pop()))];
  return names.length > 3 ? [...names.slice(0, 3), `+${names.length - 3}`] : names;
});

function lineRange(evidence) {
  return evidence.endLine && evidence.endLine !== evidence.startLine ? `${evidence.startLine}–${evidence.endLine}` : `${evidence.startLine}`;
}

function linkOf(evidence) {
  return sourceUrl(props.repo, evidence.file, evidence.startLine, evidence.endLine);
}
</script>

<style lang="less" scoped>
@mono: 'SF Mono', ui-monospace, Menlo, Consolas, monospace;
@serif: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Songti SC', 'Noto Serif CJK SC', serif;

.entry {
  position: relative;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 168px;
  gap: 0 24px;
  padding: 28px 0 30px;
  border-top: 1px solid var(--line);
  scroll-margin-top: 90px;

  &::before {
    content: '';
    position: absolute;
    left: -20px;
    right: -20px;
    top: 0;
    bottom: 0;
    border-radius: 14px;
    background: var(--c);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.9s ease;
  }

  &.flash::before {
    opacity: 0.09;
    transition-duration: 0.15s;
  }
}

.no {
  padding-top: 5px;
  font-family: @mono;
  font-size: 12px;
  color: var(--c);
  letter-spacing: 0.04em;
}

h3 {
  margin: 0 0 12px;
  font-family: @serif;
  font-size: 23px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.005em;
  color: var(--ink);
  text-wrap: balance;
}

.text {
  max-width: 74ch;
  font-size: 15px;
  line-height: 1.75;
  color: var(--ink-2);

  p {
    margin: 0 0 10px;
  }

  p:last-child {
    margin-bottom: 0;
  }

  code {
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(236, 232, 225, 0.07);
    font-family: @mono;
    font-size: 12.5px;
    color: var(--ink);
  }

  &.clamped {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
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

.link {
  margin-top: 8px;
  font-size: 13px;
  color: var(--accent);

  &:hover {
    text-decoration: underline;
  }

  &.small {
    margin-top: 2px;
    font-size: 12px;
    color: var(--ink-4);
  }
}

.entities {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 16px;
}

.entity {
  padding: 2px 8px;
  border: 1px solid var(--line);
  border-radius: 5px;
  font-family: @mono;
  font-size: 11.5px;
  color: var(--ink-3);
  transition: color 0.15s, border-color 0.15s;

  &:hover {
    color: var(--ink);
    border-color: var(--line-2);
  }
}

.relations {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  margin-top: 16px;
}

.relation {
  display: flex;
  align-items: baseline;
  gap: 10px;
  max-width: 100%;
  font-size: 13px;
  text-align: left;

  .rel-type {
    flex: none;
    min-width: 104px;

    i {
      display: inline-block;
      width: 16px;
      font-style: normal;
      color: var(--c);
    }

    font-family: @mono;
    font-size: 10.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ink-4);
  }

  .rel-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ink-3);
    border-bottom: 1px solid transparent;
    transition: color 0.15s, border-color 0.15s;
  }

  &:hover .rel-title {
    color: var(--ink);
    border-color: var(--line-2);
  }
}

.evidence {
  margin-top: 18px;
}

.evidence-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  font-size: 12.5px;
  color: var(--ink-2);

  svg {
    flex: none;
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    transition: transform 0.2s ease;
  }

  svg.turned {
    transform: rotate(90deg);
  }

  .files {
    display: flex;
    gap: 6px;
    min-width: 0;
    margin-left: 6px;
    overflow: hidden;
    font-family: @mono;
    font-size: 11.5px;
    color: var(--ink-4);
    white-space: nowrap;
  }

  &:hover {
    color: var(--ink);
  }
}

.evidence-list {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 10px;

  li {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    overflow: hidden;
  }
}

.evidence-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--line);
  font-family: @mono;
  font-size: 11.5px;

  .path {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ink-2);
  }

  em {
    font-style: normal;
    color: var(--c);
  }

  a {
    flex: none;
    color: var(--ink-3);
    text-decoration: none;

    &:hover {
      color: var(--accent);
    }
  }
}

pre {
  margin: 0;
  padding: 12px 14px;
  max-height: 260px;
  overflow: auto;
  font-family: @mono;
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink-2);
  white-space: pre-wrap;
  word-break: break-word;
}

.aside {
  padding-top: 4px;
  font-size: 12.5px;
  color: var(--ink-3);
}

.ring {
  position: relative;
  width: 44px;
  height: 44px;
  margin-bottom: 14px;

  svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }

  circle {
    fill: none;
    stroke-width: 2.5;
  }

  .track {
    stroke: var(--line);
  }

  .value {
    stroke: var(--c);
    stroke-linecap: round;
  }

  span {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-family: @mono;
    font-size: 12px;
    color: var(--ink);
  }
}

dl {
  margin: 0;
  display: grid;
  gap: 6px;

  div {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  dt {
    flex: none;
    width: 10px;
    text-align: center;
    color: var(--ink-4);
    font-family: @mono;
    font-size: 11px;
  }

  dd {
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  i {
    display: block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  i.square {
    border-radius: 2px;
  }

  .domain {
    font-family: @mono;
    font-size: 11.5px;
  }
}

.replay {
  display: inline-block;
  margin-top: 14px;
  font-size: 12px;
  color: var(--ink-4);
  text-decoration: none;

  &:hover {
    color: var(--accent);
  }
}

@media (max-width: 860px) {
  .entry {
    grid-template-columns: 32px minmax(0, 1fr);
  }

  .aside {
    grid-column: 2;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: 18px;
  }

  .ring {
    margin: 0;
  }

  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
  }

  .replay {
    margin: 0;
  }

  h3 {
    font-size: 20px;
  }
}
</style>
