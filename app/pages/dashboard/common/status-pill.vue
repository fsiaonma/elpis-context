<template>
  <span class="status-pill status-tag" :data-status="status">
    <i aria-hidden="true" />{{ tOr(`report.status.${status}`, status) }}
  </span>
</template>

<script setup>
import { tOr } from '../report/i18n.js';

/** How an analysis stands: `running`, `done`, `failed` or `cancelled`. */
defineProps({
  status: { type: String, required: true },
});
</script>

<style lang="less" scoped>
.status-pill {
  --tone: var(--ec-ink-3);

  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 24px;
  padding: 0 10px 0 9px;
  border: 1px solid color-mix(in srgb, var(--tone) 32%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--tone) 9%, transparent);
  font-family: var(--ec-sans);
  font-size: 12px;
  line-height: 1;
  color: var(--tone);
  white-space: nowrap;

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
  }
}

.status-pill[data-status='done'] {
  --tone: var(--ec-ok);
}

.status-pill[data-status='failed'] {
  --tone: var(--ec-bad);
}

.status-pill[data-status='running'] {
  --tone: var(--ec-accent);

  i {
    animation: status-pulse 1.4s ease-in-out infinite;
  }
}

@keyframes status-pulse {
  50% {
    opacity: 0.25;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-pill i {
    animation: none;
  }
}
</style>
