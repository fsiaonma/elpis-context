import type { AgentDefinition } from '@fsiaonma/elpis';
import prompt from '../prompts/decision-analyzer.prompt';

const decisionAnalyzer: AgentDefinition = {
  name: 'decision-analyzer',
  skills: ['static-facts', 'list-dir', 'read-file', 'search-code', 'submit-knowledge'],
  tools: [],
  prompt,
};

export default decisionAnalyzer;