module.exports = {
  model: 'dashboard',
  name: 'Elpis Context',
  menu: [{
    key: 'analyses',
    name: 'Projects',
    menuType: 'module',
    moduleType: 'schema',
    // The page of this entry is app/pages/dashboard/home/home.vue: it reads the
    // same interface and takes the place of the table elpis would draw from this schema.
    schemaConfig: {
      api: '/api/proj/analysis',
      schema: {
        type: 'object',
        properties: {
          id: { type: 'string', label: 'ID', tableOption: { visible: false } },
          repoName: { type: 'string', label: 'Project', tableOption: { minWidth: 200, 'show-overflow-tooltip': true } },
          source: { type: 'string', label: 'Source', tableOption: { width: 100 } },
          commitShort: { type: 'string', label: 'Commit', tableOption: { width: 200 } },
          status: { type: 'string', label: 'Status', tableOption: { width: 100 } },
          knowledgeCount: { type: 'number', label: 'Knowledge', tableOption: { width: 100 } },
          detail: { type: 'string', label: 'Detail', tableOption: { minWidth: 280, 'show-overflow-tooltip': true } },
          createdAt: { type: 'string', label: 'Created', tableOption: { width: 220 } },
        },
      },
    },
  }],
};