module.exports = {
  model: 'dashboard',
  name: 'Elpis Context',
  menu: [{
    key: 'analyses',
    name: 'Projects',
    menuType: 'module',
    moduleType: 'schema',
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
      tableConfig: {
        headerButtons: [{
          label: 'Analyze project',
          eventKey: 'showComponent',
          eventOption: { comName: 'newAnalysis' },
          type: 'primary',
          plain: true,
        }],
        rowButtons: [{
          label: 'Open report',
          eventKey: 'showComponent',
          eventOption: { comName: 'openReport' },
          type: 'primary',
        }],
      },
      componentConfig: {
        newAnalysis: { title: 'Analyze project' },
        openReport: {},
      },
    },
  }],
};