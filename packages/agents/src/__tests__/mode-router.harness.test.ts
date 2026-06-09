import { describe, expect, it } from 'vitest';
import { ModeRouter } from '../router.agent.js';
import { MockProvider, makeMockRouter } from './harness/mock-provider.js';

function router(responder?: () => string) {
  const provider = new MockProvider(responder ? { responder } : {});
  const mr = new ModeRouter(makeMockRouter(provider));
  return { mr, provider };
}

describe('ModeRouter — heuristic chat classification', () => {
  it('classifies a bare greeting as chat without calling the LLM', async () => {
    const { mr, provider } = router();
    const d = await mr.route({ text: 'hallo' });
    expect(d.mode).toBe('chat');
    expect(d.via).toBe('heuristic');
    expect(provider.calls.length).toBe(0);
  });

  it('classifies thanks as chat', async () => {
    const { mr } = router();
    expect((await mr.route({ text: 'danke!' })).mode).toBe('chat');
  });

  it('classifies empty input as chat', async () => {
    const { mr } = router();
    const d = await mr.route({ text: '' });
    expect(d.mode).toBe('chat');
    expect(d.reason).toBe('empty input');
  });
});

describe('ModeRouter — heuristic task classification', () => {
  it('classifies a German "erstelle …" request as task', async () => {
    const { mr, provider } = router();
    const d = await mr.route({
      text: 'Erstelle einen Bericht über den Frankfurter Flughafen',
    });
    expect(d.mode).toBe('task');
    expect(d.via).toBe('heuristic');
    expect(provider.calls.length).toBe(0);
  });

  it('classifies an English "write …" request as task', async () => {
    const { mr } = router();
    expect((await mr.route({ text: 'Write a Python script to sort a list' })).mode).toBe('task');
  });
});

describe('ModeRouter — image-refinement follow-up', () => {
  it('routes a refinement keyword to task when the prior turn had an image', async () => {
    const { mr } = router();
    const d = await mr.route({
      text: 'make it more realistic',
      prior: { previousResponseHadImage: true },
    });
    expect(d.mode).toBe('task');
    expect(d.reason).toContain('refinement');
  });

  it('does NOT force refinement when there was no prior image', async () => {
    const { mr } = router(() => '{"mode":"chat","reason":"opinion"}');
    const d = await mr.route({ text: 'make it more realistic' });
    // No prior image → not a forced refinement; long-enough neutral text falls
    // through the heuristic to the LLM, which here returns chat.
    expect(d.via).toBe('llm');
  });
});

describe('ModeRouter — code-project follow-up', () => {
  const codePrior = {
    previousResponseCodeProject: {
      kind: 'python' as const,
      entrypoint: 'main.py',
      priorTaskId: 'tsk_prev',
    },
  };

  it('routes "run it" to task (run follow-up)', async () => {
    const { mr } = router();
    const d = await mr.route({ text: 'run it', prior: codePrior });
    expect(d.mode).toBe('task');
    expect(d.reason).toContain('run');
  });

  it('routes an edit instruction to task', async () => {
    const { mr } = router();
    const d = await mr.route({ text: 'add a dark mode toggle', prior: codePrior });
    expect(d.mode).toBe('task');
    expect(d.reason).toContain('edit');
  });

  it('treats an explicit topic switch as a fresh task, not a follow-up', async () => {
    const { mr } = router();
    const d = await mr.route({ text: 'now create a logo instead', prior: codePrior });
    expect(d.mode).toBe('task');
    expect(d.reason).not.toContain('follow-up');
  });
});

describe('ModeRouter — LLM fallback path (mock provider)', () => {
  const neutral = 'What do you personally think about modern jazz music styles';

  it('uses the LLM when no heuristic matches and honours its verdict', async () => {
    const { mr, provider } = router(() => '{"mode":"chat","reason":"opinion question"}');
    const d = await mr.route({ text: neutral });
    expect(d.via).toBe('llm');
    expect(d.mode).toBe('chat');
    expect(provider.calls.length).toBe(1);
  });

  it('falls back to task when the LLM output is unparseable', async () => {
    const { mr } = router(() => 'definitely not json');
    const d = await mr.route({ text: neutral });
    expect(d.mode).toBe('task');
    expect(d.reason).toContain('fallback');
  });

  it('recovers a near-JSON LLM verdict via json-repair', async () => {
    const { mr } = router(() => "{mode:'chat', reason:'casual',}");
    const d = await mr.route({ text: neutral });
    expect(d.mode).toBe('chat');
    expect(d.via).toBe('llm');
  });
});
