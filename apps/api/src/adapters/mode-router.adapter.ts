import type { ModeRouter, RouterPriorContext } from '@horizon/agents';
import type {
  ModeRouterDecision,
  ModeRouterPort,
  ModeRouterPriorContext,
} from '@horizon/application';

export class ModeRouterAdapter implements ModeRouterPort {
  constructor(private readonly inner: ModeRouter) {}
  async route(input: {
    text: string;
    prior?: ModeRouterPriorContext;
  }): Promise<ModeRouterDecision> {
    const prior: RouterPriorContext | undefined = input.prior
      ? {
          ...(input.prior.previousResponseHadImage !== undefined && {
            previousResponseHadImage: input.prior.previousResponseHadImage,
          }),
          ...(input.prior.previousImagePrompt !== undefined && {
            previousImagePrompt: input.prior.previousImagePrompt,
          }),
          ...(input.prior.previousResponseCodeProject !== undefined && {
            previousResponseCodeProject: input.prior.previousResponseCodeProject,
          }),
        }
      : undefined;
    const r = await this.inner.route({
      text: input.text,
      ...(prior && { prior }),
    });
    return { mode: r.mode, reason: r.reason, via: r.via };
  }
}
