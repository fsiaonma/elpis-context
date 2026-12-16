import type { SkillDefinition } from '@fsiaonma/elpis';
import { sessionOf, SkillRunContext } from '../inference/session';
import { RAW_RESULT } from './result-options';

const submitKnowledge: SkillDefinition = {
  name: 'submit-knowledge',
  description:
    'Submit structured engineering knowledge with evidence. Each item is validated: files must exist, line ranges must be valid, and snippets must match cited code. Relations link knowledge items (belongs_to, implements, constrains, related_to, derived_from, supersedes, depends_on). Mark inferred conclusions as status inferred, never verified.',
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            category: {
              type: 'string',
              enum: [
                'overview',
                'domain',
                'module',
                'business_rule',
                'business_scenario',
                'data_entity',
                'api',
                'decision',
                'convention',
                'evolution',
                'onboarding',
                'gap',
              ],
            },
            description: { type: 'string' },
            domain: { type: 'string' },
            entities: { type: 'array', items: { type: 'string' } },
            sourceType: { type: 'string', enum: ['documented', 'static', 'inferred'] },
            status: { type: 'string', enum: ['verified', 'inferred', 'needs_review', 'stale', 'contradicted'] },
            confidence: { type: 'number' },
            evidence: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  file: { type: 'string' },
                  startLine: { type: 'number' },
                  endLine: { type: 'number' },
                  snippet: { type: 'string' },
                  commit: { type: 'string' },
                  sourceType: { type: 'string', enum: ['documented', 'static', 'inferred'] },
                },
                required: ['file'],
              },
            },
          },
          required: ['title', 'category', 'description', 'evidence'],
        },
      },
      relations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            type: {
              type: 'string',
              enum: ['belongs_to', 'implements', 'constrains', 'related_to', 'derived_from', 'supersedes', 'depends_on'],
            },
            fromId: { type: 'string' },
            toId: { type: 'string' },
            note: { type: 'string' },
          },
          required: ['type', 'fromId', 'toId'],
        },
      },
    },
  },
  result: RAW_RESULT,
  async execute(input: unknown, ctx: SkillRunContext) {
    const submissions = sessionOf(ctx).knowledgeOf(ctx.agentName);
    if (!submissions) {
      return { error: 'This agent does not submit knowledge.' };
    }
    return submissions.submit(input, ctx.runId);
  },
};

export default submitKnowledge;