import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/project-analyzer.prompt';

const projectAnalyzer: AgentDefinition = {
  name: 'project-analyzer',
  skills: ['static-facts', 'list-dir', 'read-file', 'search-code', 'submit-knowledge'],
  tools: [],
  prompt,
};

export default projectAnalyzer;