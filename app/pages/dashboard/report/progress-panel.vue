<template>
  <div class="progress" :data-status="status">
    <div class="head">
      <span class="title">{{ title }}</span>
      <span class="tally">{{ settled }} / {{ stages.length }}</span>
      <button
        v-if="status === 'running'"
        type="button"
        class="stop"
        :disabled="stopping"
        @click="$emit('stop')"
      >{{ t(stopping ? 'progress.stopping' : 'progress.stop') }}</button>
    </div>
    <div class="track" aria-hidden="true"><i :style="{ width: `${percent}%` }" /></div>

    <ol class="stages">
      <li v-for="stage in rows" :key="stage.key" class="stage" :data-stage="stage.key" :data-state="stage.state">
        <span class="mark" aria-hidden="true"><i>{{ mark(stage.state) }}</i></span>
        <span class="label">{{ stage.label }}</span>
        <span class="state">{{ stateLabel(stage.state) }}</span>
        <span class="time" v-if="stage.duration">{{ stage.duration }}</span>
        <p v-if="stage.state === 'running' && activityFor(stage.key)" class="activity">
          {{ t('progress.activity', activityFor(stage.key)) }}
          <template v-if="activityFor(stage.key).action">
            {{ t('progress.now') }} <code>{{ activityFor(stage.key).action }}</code>
          </template>
        </p>
        <p v-else-if="detailOf(stage) && stage.state !== 'done'" class="detail">{{ detailOf(stage) }}</p>
      </li>
    </ol>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { errorText, formatDuration, t } from './i18n.js';

/**
 * The stages of an analysis and how far each one got. Shown while the
 * analysis runs, and afterwards when it did not finish.
 */
const props = defineProps({
  /** `running`, `failed` or `cancelled`. */
  status: { type: String, required: true },
  /** `{ key, state, startedAt, endedAt, detail }` for every stage, in order. */
  stages: { type: Array, default: () => [] },
  /** What the model run of the running stage has done so far. */
  activity: { type: Object, default: null },
  stopping: { type: Boolean, default: false },
  /** The report so far, with its texts in the language of the page. Null until the first parts exist. */
  report: { type: Object, default: null },
  /** Why the analysis failed, when it did: `{ code, message }`. */
  error: { type: Object, default: null },
});

defineEmits(['stop']);

/**
 * What a stage says about how it ended. The server writes it in the
 * language of the report; where the page knows the same thing in the
 * language it is shown in, it says it in that one.
 */
function detailOf(stage) {
  if (stage.key === 'architecture' || stage.key === 'flows') {
    return props.report?.sections?.[stage.key]?.reason || stage.detail || '';
  }
  if (stage.key === 'translate') {
    return stage.state === 'failed' ? t('progress.translate.partial') : '';
  }
  if (stage.state === 'failed' && props.error) {
    return errorText(props.error);
  }
  return stage.detail || '';
}

// Ticks once a second so that the running stage shows how long it has taken.
const now = ref(Date.now());
let ticker = null;
onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});
onBeforeUnmount(() => clearInterval(ticker));

const rows = computed(() =>
  props.stages.map((stage) => {
    // An analysis that is over has no running stage. A record that still says so was cut off at
    // that stage (the service stopped before it could write how the stage ended): it stopped there.
    const state = stage.state === 'running' && props.status !== 'running' ? 'stopped' : stage.state;
    let duration = '';
    if (stage.startedAt) {
      const end = stage.endedAt ? Date.parse(stage.endedAt) : state === 'running' ? now.value : NaN;
      if (!Number.isNaN(end)) {
        duration = formatDuration(end - Date.parse(stage.startedAt));
      }
    }
    return { ...stage, state, label: t(`progress.stage.${stage.key}`), duration };
  }),
);

// The stages that are over, however they ended.
const settled = computed(() => props.stages.filter((stage) => ['done', 'failed', 'skipped'].includes(stage.state)).length);
const percent = computed(() => (props.stages.length > 0 ? Math.round((settled.value / props.stages.length) * 100) : 0));

const title = computed(() => {
  if (props.status === 'running') {
    return t('progress.title', { current: Math.min(settled.value + 1, props.stages.length), total: props.stages.length });
  }
  if (props.status === 'cancelled') return t('progress.cancelled');
  return t('progress.unfinished');
});

function activityFor(key) {
  return props.activity?.stage === key ? props.activity : null;
}

/** What is written in the round mark of a stage. A running or waiting stage is drawn, not written. */
function mark(state) {
  if (state === 'done') return '✓';
  if (state === 'failed') return '✕';
  if (state === 'skipped') return '–';
  if (state === 'stopped') return '■';
  return '';
}

function stateLabel(state) {
  return t(`progress.state.${['done', 'running', 'failed', 'skipped', 'stopped'].includes(state) ? state : 'pending'}`);
}
</script>

<style lang="less" scoped>
.progress {
  box-sizing: border-box;
  max-width: 860px;
  margin-bottom: 28px;
  padding: 22px 24px 14px;
  border: 1px solid var(--ec-line);
  border-radius: 14px;
  background: var(--ec-surface);
  font-family: var(--ec-sans);
  color: var(--ec-ink);
}

.head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 30px;
}

.title {
  font-size: 15px;
  font-weight: 600;
}

.tally {
  font-family: var(--ec-mono);
  font-size: 12px;
  color: var(--ec-ink-4);
}

.stop {
  height: 30px;
  margin-left: auto;
  padding: 0 14px;
  border: 1px solid rgba(248, 113, 113, 0.4);
  border-radius: 8px;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: var(--ec-bad);
  cursor: pointer;
  transition: background 0.15s;

  &:hover:not(:disabled) {
    background: rgba(248, 113, 113, 0.1);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}

.track {
  height: 3px;
  margin: 14px 0 10px;
  border-radius: 2px;
  background: rgba(160, 186, 232, 0.12);
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: var(--ec-ink-4);
    transition: width 0.5s ease;
  }
}

.progress[data-status='running'] .track i {
  background: var(--ec-accent);
}

.stages {
  list-style: none;
  margin: 0;
  padding: 0;
}

.stage {
  position: relative;
  display: grid;
  grid-template-columns: 22px 1fr auto minmax(84px, auto);
  column-gap: 12px;
  align-items: center;
  padding: 9px 0;
  font-size: 13.5px;

  /* The line that joins a stage to the next one. */
  &:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 31px;
    bottom: -9px;
    left: 10.5px;
    width: 1px;
    background: var(--ec-line);
  }
}

.mark {
  display: flex;
  justify-content: center;

  i {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border: 1px solid var(--ec-line-2);
    border-radius: 50%;
    font-size: 10px;
    font-style: normal;
    line-height: 1;
    color: var(--ec-ink-3);
  }
}

.label {
  color: var(--ec-ink-2);
}

.state,
.time {
  font-size: 12px;
  color: var(--ec-ink-4);
}

.time {
  font-family: var(--ec-mono);
  font-size: 11.5px;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.stage[data-state='pending'] {
  .label {
    color: var(--ec-ink-4);
  }

  .mark i {
    border-style: dashed;
    border-color: rgba(160, 186, 232, 0.22);
  }
}

.stage[data-state='done'] .mark i {
  border-color: rgba(74, 222, 128, 0.45);
  background: rgba(74, 222, 128, 0.1);
  color: var(--ec-ok);
}

.stage[data-state='running'] {
  .mark i {
    border-color: var(--ec-accent);

    &::after {
      content: '';
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--ec-accent);
      animation: pulse 1.2s ease-in-out infinite;
    }
  }

  .label {
    font-weight: 600;
    color: var(--ec-ink);
  }

  .state {
    color: var(--ec-accent);
  }
}

.stage[data-state='failed'] {
  .mark i {
    border-color: rgba(248, 113, 113, 0.5);
    background: rgba(248, 113, 113, 0.1);
    color: var(--ec-bad);
  }

  .state {
    color: var(--ec-bad);
  }
}

.stage[data-state='stopped'] .mark i {
  font-size: 7px;
}

.activity,
.detail {
  grid-column: 2 / -1;
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--ec-ink-3);
  overflow-wrap: anywhere;

  code {
    font-family: var(--ec-mono);
    font-size: 11.5px;
    color: var(--ec-ink-2);
  }
}

@keyframes pulse {
  50% {
    opacity: 0.3;
    transform: scale(0.7);
  }
}

@media (max-width: 560px) {
  .stage {
    grid-template-columns: 22px 1fr auto;
  }

  .state {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .stage[data-state='running'] .mark i::after {
    animation: none;
  }
}
</style>
