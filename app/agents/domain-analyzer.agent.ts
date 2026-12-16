import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/domain-analyzer.prompt';

const domainAnalyzer: AgentDefinition = {
  name: 'domain-analyzer',
  skills: ['static-facts', 'list-dir', 'read-file', 'search-code', 'submit-knowledge'],
  tools: [],
  prompt,
};

export default domainAnalyzer;