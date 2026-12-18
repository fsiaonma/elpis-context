<template>
  <header class="page-bar">
    <button
      v-if="home"
      type="button"
      class="brand-link"
      :title="t('nav.home')"
      @click="goHome"
    >
      <brand-mark :label="t('home.brand')" />
    </button>
    <brand-mark v-else :label="t('home.brand')" />
    <breadcrumbs :items="crumbs" :label="t('nav.path')" />
    <span class="spacer" />
    <slot />
    <lang-switch />
  </header>
</template>

<script setup>
import { useRoute, useRouter } from 'vue-router';
import { t } from '../report/i18n.js';
import LangSwitch from '../report/lang-switch.vue';
import BrandMark from './brand-mark.vue';
import Breadcrumbs from './breadcrumbs.vue';

/**
 * The bar at the top of a page: the name of the product, the path of the
 * page, and the language. The product name returns to the list of analyses.
 * The knowledge dossier draws the same bar itself, so every page begins alike.
 */
defineProps({
  /** When true, the product name returns to the list of analyses. */
  home: { type: Boolean, default: false },
  /** The path of this page: `{ label, to? }`. The last step is the page itself. */
  crumbs: { type: Array, default: () => [] },
});

const route = useRoute();
const router = useRouter();

function goHome() {
  router.push({
    path: '/view/dashboard/schema',
    query: {
      proj_key: route.query.proj_key || 'workspace',
      key: 'analyses',
    },
  });
}
</script>

<style lang="less" scoped>
.page-bar {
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
  border-bottom: 1px solid var(--ec-line);
  font-family: var(--ec-sans);
  font-size: 13px;
  color: var(--ec-ink);
}

.brand-link {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  transition: opacity 0.15s;

  &:hover {
    opacity: 0.82;
  }

  &:focus-visible {
    outline: 2px solid var(--ec-accent);
    outline-offset: 4px;
    border-radius: 6px;
  }
}

.spacer {
  flex: 1;
}

@media (max-width: 640px) {
  .page-bar {
    padding: 0 18px;
    gap: 10px;
  }
}
</style>
