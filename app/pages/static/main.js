// Entry of an exported report (scripts/export.js): the knowledge dossier and
// the replay page, without the dashboard around them and without a server.
//
// It is built on its own (scripts/lib/build-static.js), with relative
// addresses, so that an export works from any directory of any static host.
// The address of a page is kept after the `#` for the same reason.

import { createApp, h } from 'vue';
import { RouterView, createRouter, createWebHashHistory } from 'vue-router';
import '../dashboard/theme.css';
import StaticReport from './static-report.vue';

const REPORT = '/view/dashboard/report';
const exported = window.__CONTEXT_STATIC__ || {};

const app = createApp({ render: () => h(RouterView) });

// The replay page is written with Element Plus. It is loaded with that page, not before.
let elementReady = null;
function withElement() {
  elementReady ??= Promise.all([
    import('element-plus'),
    import('element-plus/theme-chalk/index.css'),
    import('element-plus/theme-chalk/dark/css-vars.css'),
  ]).then(([element]) => {
    app.use(element.default);
  });
  return elementReady;
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: REPORT, component: StaticReport },
    {
      path: '/view/dashboard/trace',
      component: async () => {
        await withElement();
        return import('../dashboard/trace/trace.vue');
      },
    },
    { path: '/:rest(.*)*', redirect: { path: REPORT, query: { id: exported.id } } },
  ],
  scrollBehavior: () => ({ top: 0 }),
});

// The page shows one report. Whatever the address says, that is the one.
router.beforeEach((to) => {
  if (to.path === REPORT && to.query.id !== exported.id) {
    return { path: REPORT, query: { id: exported.id } };
  }
  return true;
});

app.use(router);
router.isReady().then(() => app.mount('#root'));
