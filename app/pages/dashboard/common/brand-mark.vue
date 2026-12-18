<template>
  <span class="brand-mark">
    <svg :width="size" :height="size" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--ec-accent, var(--accent, #68a5fc))" />
      <g
        fill="none"
        stroke="var(--ec-on-accent, var(--bg, #070b14))"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M16 7 24.5 11.5 16 16 7.5 11.5Z" />
        <path d="M7.5 16 16 20.5 24.5 16" />
        <path d="M7.5 20.5 16 25 24.5 20.5" />
      </g>
    </svg>
    <span v-if="!iconOnly" class="name">{{ label }}</span>
  </span>
</template>

<script setup>
defineProps({
  label: { type: String, default: 'Elpis Context' },
  size: { type: Number, default: 22 },
  iconOnly: { type: Boolean, default: false },
});
</script>

<style scoped>
.brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ec-ink, var(--ink, #e8eefc));
  white-space: nowrap;
}

.brand-mark svg {
  flex: none;
  display: block;
}

.name {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
</style>
