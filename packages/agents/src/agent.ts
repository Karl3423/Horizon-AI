import type { AgentType } from '@horizon/shared-types';

export interface AgentMetadata {
  readonly type: AgentType;
  readonly name: string;
  readonly description: string;
  readonly capabilities: readonly string[];
}

export const AGENT_REGISTRY: Record<AgentType, AgentMetadata> = {
  planner: {
    type: 'planner',
    name: 'Planner Agent',
    description: 'Decomposes user goals into executable steps with tool selections.',
    capabilities: ['planning', 'tool-selection', 'replanning'],
  },
  research: {
    type: 'research',
    name: 'Research Agent',
    description: 'Gathers information from the web and internal knowledge.',
    capabilities: ['web-search', 'browsing', 'summarization', 'fact-checking'],
  },
  coding: {
    type: 'coding',
    name: 'Coding Agent',
    description: 'Generates and executes code in multiple languages.',
    capabilities: ['typescript', 'javascript', 'python', 'rust', 'go', 'execution'],
  },
  file: {
    type: 'file',
    name: 'File Agent',
    description: 'Reads, writes, transforms, packages files.',
    capabilities: ['read', 'write', 'zip', 'unzip', 'transform'],
  },
  audio: {
    type: 'audio',
    name: 'Audio Agent',
    description: 'Analyzes, transcribes, converts and separates audio.',
    capabilities: ['transcription', 'separation', 'conversion', 'metadata'],
  },
  video: {
    type: 'video',
    name: 'Video Agent',
    description: 'Analyzes, transcribes, edits videos.',
    capabilities: ['subtitle', 'conversion', 'clip', 'analysis'],
  },
  image: {
    type: 'image',
    name: 'Image Agent',
    description: 'Analyzes, OCRs, transforms images.',
    capabilities: ['vision', 'ocr', 'conversion'],
  },
  memory: {
    type: 'memory',
    name: 'Memory Agent',
    description: 'Manages persistent knowledge & retrieves relevant context.',
    capabilities: ['store', 'retrieve', 'classify', 'forget'],
  },
  validation: {
    type: 'validation',
    name: 'Validation Agent',
    description: 'Verifies that step outputs satisfy the original goal.',
    capabilities: ['fact-check', 'goal-alignment', 'self-critique'],
  },
};
