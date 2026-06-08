export type ChatMode = 'chat' | 'task';

export interface ModeRouterDecision {
  readonly mode: ChatMode;
  readonly reason: string;
  readonly via: 'heuristic' | 'llm';
}

/**
 * Optional conversation-level signals that bias the router beyond the
 * latest user text. Most importantly: when the previous assistant turn
 * produced an image, follow-up messages like "make it more realistic"
 * or "different colors" must trigger task-mode (image refinement) and
 * not be routed to chat.
 */
export interface ModeRouterPriorContext {
  /**
   * The last assistant turn included an image part (i.e. the previous
   * task generated an image deliverable). If true, the router treats
   * short refinement-style follow-ups as task-mode.
   */
  readonly previousResponseHadImage?: boolean;
  /**
   * Optional: the prompt that produced the previous image. Used only
   * for logging / reasoning strings; not consumed by the heuristic.
   */
  readonly previousImagePrompt?: string;
  /**
   * The last assistant turn produced a code project (python/node/web
   * scaffold). If present, the router treats follow-ups like
   * "run it", "execute", "open it" or edit-style instructions
   * ("add a button", "change colors") as task-mode so the worker can
   * rehydrate the prior workspace and run / edit / preview the project.
   */
  readonly previousResponseCodeProject?: {
    readonly kind: 'python' | 'node' | 'web' | 'shell';
    readonly entrypoint: string;
    readonly priorTaskId: string;
  };
}

export interface ModeRouterPort {
  route(input: {
    text: string;
    prior?: ModeRouterPriorContext;
  }): Promise<ModeRouterDecision>;
}
