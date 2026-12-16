<template>
  <div class="constellation">
    <div ref="host" class="canvas" @wheel.capture.stop @gesturestart.capture.prevent.stop />
    <div class="tip" :class="{ on: hovered }">
      <template v-if="hovered">
        <i :style="{ background: hovered.color }" />
        <span class="tip-section">{{ hovered.section }}</span>
        <span class="tip-title">{{ hovered.name }}</span>
      </template>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ForceGraph from 'force-graph';
import { forceCollide, forceX, forceY } from 'd3-force-3d';

/** The items of a report as a graph: one node per item, one link per relation. */
const props = defineProps({
  /** `[{ id, name, section, color }]` */
  nodes: { type: Array, required: true },
  /** `[{ source, target }]`, by node id */
  links: { type: Array, required: true },
});
const emit = defineEmits(['select']);

const host = ref(null);
const hovered = ref(null);
let graph = null;
let observer = null;
let neighbours = new Set();
let fitted = false;
/** In a large graph only the hubs carry their name; the rest say it on hover. */
let named = new Set();

const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const idOf = (end) => (typeof end === 'object' && end !== null ? end.id : end);
const isHot = (link) => hovered.value !== null && (idOf(link.source) === hovered.value.id || idOf(link.target) === hovered.value.id);

function rgba(hex, alpha) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255},${(value >> 8) & 255},${value & 255},${alpha})`;
}

function shorten(text, max) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function radius(node) {
  return 3.2 + Math.min(Math.sqrt(node.degree) * 1.9, 9);
}

function drawNode(node, ctx, scale) {
  if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || !Number.isFinite(scale)) return;
  const r = radius(node);
  const dim = hovered.value !== null && !neighbours.has(node.id);
  const focus = hovered.value?.id === node.id;
  ctx.save();
  ctx.globalAlpha = dim ? 0.18 : 1;

  const halo = ctx.createRadialGradient(node.x, node.y, r * 0.4, node.x, node.y, r * (focus ? 4.4 : 3.2));
  halo.addColorStop(0, rgba(node.color, focus ? 0.55 : 0.32));
  halo.addColorStop(1, rgba(node.color, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(node.x, node.y, r * (focus ? 4.4 : 3.2), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = node.color;
  ctx.beginPath();
  ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.4 / scale;
  ctx.strokeStyle = 'rgba(13,14,17,0.9)';
  ctx.stroke();

  const labelled = hovered.value !== null ? neighbours.has(node.id) : named.has(node.id);
  if (labelled) {
    const size = (focus ? 12 : 10.5) / scale;
    ctx.font = `${focus ? 600 : 400} ${size}px -apple-system, "Segoe UI", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = focus ? '#ffffff' : 'rgba(236,232,225,0.72)';
    ctx.fillText(shorten(node.name, focus ? 46 : props.nodes.length > 28 ? 14 : 24), node.x, node.y + r + 4 / scale);
  }
  ctx.restore();
}

function size() {
  if (!graph || !host.value) return;
  graph.width(host.value.clientWidth).height(host.value.clientHeight);
}

/**
 * Bring the whole graph into view. Done here rather than left to the library: before the first frame the
 * nodes have no position yet, and fitting to that leaves a view that never shows anything again.
 */
function fit(duration = 600) {
  if (!graph || !host.value) return;
  const width = host.value.clientWidth;
  const height = host.value.clientHeight;
  if (width < 80 || height < 80) return;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const node of graph.graphData().nodes) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
    left = Math.min(left, node.x);
    right = Math.max(right, node.x);
    top = Math.min(top, node.y);
    bottom = Math.max(bottom, node.y);
  }
  if (left > right) return;
  // Room for the labels under and beside the outer nodes.
  const scale = Math.min((width - 170) / Math.max(right - left, 60), (height - 110) / Math.max(bottom - top, 60));
  const zoom = Math.max(0.3, Math.min(2.2, scale));
  const sane = Number.isFinite(graph.zoom());
  graph.centerAt((left + right) / 2, (top + bottom) / 2, sane ? duration : 0);
  graph.zoom(zoom, sane ? duration : 0);
}

function render() {
  if (!host.value) return;
  const degree = new Map();
  for (const link of props.links) {
    degree.set(link.source, (degree.get(link.source) ?? 0) + 1);
    degree.set(link.target, (degree.get(link.target) ?? 0) + 1);
  }
  const nodes = props.nodes.map((node) => ({ ...node, degree: degree.get(node.id) ?? 0 }));
  const links = props.links.map((link) => ({ ...link }));
  named = new Set(
    nodes.length <= 28
      ? nodes.map((node) => node.id)
      : [...nodes].sort((a, b) => b.degree - a.degree).slice(0, 6).map((node) => node.id),
  );

  if (!graph) {
    graph = ForceGraph()(host.value)
      .backgroundColor('rgba(0,0,0,0)')
      .nodeLabel(() => '')
      .nodeCanvasObject(drawNode)
      .nodePointerAreaPaint((node, color, ctx) => {
        if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius(node) + 6, 0, Math.PI * 2);
        ctx.fill();
      })
      .linkCurvature(0.14)
      .linkColor((link) => (isHot(link) ? 'rgba(233,184,114,0.95)' : hovered.value ? 'rgba(236,232,225,0.05)' : 'rgba(236,232,225,0.16)'))
      .linkWidth((link) => (isHot(link) ? 1.6 : 0.8))
      .linkDirectionalParticles((link) => (still ? 0 : isHot(link) ? 3 : 1))
      .linkDirectionalParticleSpeed(0.0045)
      .linkDirectionalParticleWidth((link) => (isHot(link) ? 2.6 : 1.3))
      .linkDirectionalParticleColor((link) => (isHot(link) ? '#e9b872' : 'rgba(236,232,225,0.5)'))
      .enableZoomInteraction(false)
      .enablePanInteraction(false)
      .onNodeHover((node) => {
        hovered.value = node ?? null;
        neighbours = new Set();
        if (node) {
          neighbours.add(node.id);
          for (const link of graph.graphData().links) {
            if (idOf(link.source) === node.id) neighbours.add(idOf(link.target));
            if (idOf(link.target) === node.id) neighbours.add(idOf(link.source));
          }
        }
        host.value.style.cursor = node ? 'pointer' : '';
      })
      .onNodeClick((node) => emit('select', node.id))
      .onNodeDragEnd(() => fit(400))
      .warmupTicks(still ? 200 : 40)
      .cooldownTime(still ? 0 : 5000)
      .onEngineStop(() => {
        fitted = true;
        fit();
      });
    // Items without relations are held near the rest, so that the fit does not shrink the graph to a dot.
    graph.d3Force('charge').strength(nodes.length > 40 ? -340 : -260).distanceMax(360);
    graph.d3Force('link').distance(84);
    graph.d3Force('x', forceX(0).strength(0.09));
    graph.d3Force('y', forceY(0).strength(0.13));
    graph.d3Force('collide', forceCollide((node) => radius(node) + 22));
  }
  size();
  fitted = false;
  graph.graphData({ nodes, links });
  // Fits while the layout still moves, so that the graph is never a dot in the corner.
  for (const delay of [400, 1200, 2600]) {
    setTimeout(() => fit(700), delay);
  }
}

watch(() => [props.nodes, props.links], render);

onMounted(() => {
  render();
  observer = new ResizeObserver(() => {
    size();
    fit(0);
  });
  observer.observe(host.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  graph?.pauseAnimation();
  graph?._destructor?.();
  graph = null;
});
</script>

<style scoped>
.constellation {
  position: relative;
  width: 100%;
  height: 100%;
}

.canvas {
  position: absolute;
  inset: 0;
}

.canvas :deep(canvas) {
  /* A finger moving up or down over the graph scrolls the page. */
  touch-action: pan-y !important;
}

.tip {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 20px;
  font-size: 12px;
  color: #ece8e1;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.tip.on {
  opacity: 1;
}

.tip i {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.tip-section {
  flex: none;
  color: #8f8b84;
  font-family: 'SF Mono', ui-monospace, Menlo, Consolas, monospace;
  font-size: 10.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.tip-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
