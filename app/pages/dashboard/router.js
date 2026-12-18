import './theme.css';

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%233574e2'/%3E%3Cg fill='none' stroke='%23fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 7 24.5 11.5 16 16 7.5 11.5Z'/%3E%3Cpath d='M7.5 16 16 20.5 24.5 16'/%3E%3Cpath d='M7.5 20.5 16 25 24.5 20.5'/%3E%3C/g%3E%3C/svg%3E";

if (typeof document !== 'undefined') {
  const icon = document.querySelector('link[rel~="icon"]');
  if (icon) {
    icon.href = FAVICON;
    icon.type = 'image/svg+xml';
  }
}

export default ({ routes }) => {
  // The first page. elpis would draw the list of analyses as a plain table
  // from the model; the page written for it takes that place, at the same
  // address, so that links to the list keep working.
  const list = routes.find((item) => item.path === '/view/dashboard/schema');
  if (list) {
    list.component = () => import('./home/home.vue');
  }

  routes.push({
    path: '/view/dashboard/report',
    component: () => import('./report/report.vue'),
  });
  routes.push({
    path: '/view/dashboard/trace',
    component: () => import('./trace/trace.vue'),
  });
};
