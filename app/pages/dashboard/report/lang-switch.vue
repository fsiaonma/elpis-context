<template>
  <div class="lang-switch" role="group" aria-label="Language / 语言">
    <button
      v-for="option in LANGUAGES"
      :key="option.value"
      type="button"
      class="option"
      :class="{ active: lang === option.value }"
      :aria-pressed="lang === option.value"
      :data-lang="option.value"
      :title="option.label"
      @click="setLang(option.value)"
    >{{ option.value === 'zh' ? '中文' : 'EN' }}</button>
  </div>
</template>

<script setup>
import { LANGUAGES, lang, setLang } from './i18n.js';

/** Picks the language the report is read in. The choice is kept in the browser. */
</script>

<style lang="less" scoped>
/* The same control as in the bar of the knowledge dossier. */
.lang-switch {
  display: inline-flex;
  flex: none;
  height: 30px;
  border: 1px solid var(--ec-line, var(--el-border-color));
  border-radius: 8px;
  overflow: hidden;
}

.option {
  padding: 0 11px;
  border: 0;
  background: transparent;
  color: var(--ec-ink-3, var(--el-text-color-secondary));
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s, background 0.15s;
}

.option + .option {
  border-left: 1px solid var(--ec-line, var(--el-border-color));
}

.option:hover {
  color: var(--ec-ink, var(--el-text-color-primary));
  background: rgba(160, 186, 232, 0.08);
}

.option.active {
  color: var(--ec-bg, #070b14);
  background: var(--ec-ink, #e8eefc);
}

.option:focus-visible {
  outline: 2px solid var(--ec-accent, var(--el-color-primary));
  outline-offset: -2px;
}
</style>
