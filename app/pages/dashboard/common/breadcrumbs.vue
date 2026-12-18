<template>
  <nav v-if="items.length" class="crumbs" data-crumbs :aria-label="label">
    <ol>
      <li v-for="(item, index) in items" :key="`${index}-${item.label}`">
        <router-link v-if="item.to" :to="item.to" :title="item.label">{{ item.label }}</router-link>
        <span v-else :title="item.label" aria-current="page">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>

<script setup>
/**
 * The path of the page, drawn beside the product name. A step with `to`
 * is a page you can open; the last step is the page you are on.
 */
defineProps({
  /** `{ label, to? }`. `to` is a route location. */
  items: { type: Array, default: () => [] },
  /** Name of the navigation, for assistive technology. */
  label: { type: String, default: '' },
});
</script>

<style scoped>
.crumbs {
  min-width: 0;
  padding-left: 14px;
  border-left: 1px solid var(--ec-line, var(--line));
  font-family: var(--ec-mono, ui-monospace, Menlo, Consolas, monospace);
  font-size: 12px;
  color: var(--ec-ink-3, var(--ink-3));
}

ol {
  display: flex;
  align-items: center;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  align-items: center;
  min-width: 0;
}

li + li::before {
  content: '/';
  flex: none;
  margin: 0 8px;
  color: var(--ec-ink-4, var(--ink-4));
}

a,
span {
  min-width: 0;
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

a {
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  transition: color 0.15s;
}

a:hover {
  color: var(--ec-ink, var(--ink));
}

span {
  color: var(--ec-ink-2, var(--ink-2));
}

a:focus-visible {
  outline: 1px solid var(--ec-line-2, var(--line-2));
  outline-offset: 4px;
  border-radius: 4px;
}
</style>
