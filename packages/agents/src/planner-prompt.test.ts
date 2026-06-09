import { describe, expect, it } from 'vitest';
import { buildPlannerPrompt, selectPlannerExamples } from './planner-prompt.js';
import { PLANNER_CORE, PLANNER_EXAMPLES, PLANNER_FOOTER, PROMPTS } from './prompts.js';

describe('selectPlannerExamples — representative goals', () => {
  it('picks the report example for "erstelle einen Report"', () => {
    expect(selectPlannerExamples('erstelle einen Report')[0]).toBe('report');
  });

  it('picks the web example for "programiere mir einen Taschenrechner"', () => {
    expect(selectPlannerExamples('programiere mir einen Taschenrechner')[0]).toBe('code-web');
  });

  it('picks the image example for "create a logo"', () => {
    expect(selectPlannerExamples('create a logo')[0]).toBe('image');
  });

  it('picks a python example for an explicit Python script goal', () => {
    expect(selectPlannerExamples('Write a Python script to parse CSV')).toContain('code-python');
  });

  it('picks pptx for pitch deck goals', () => {
    expect(selectPlannerExamples('Create a pitch deck for my startup')[0]).toBe('pptx');
  });

  it('picks xlsx for budget goals', () => {
    expect(selectPlannerExamples('create a 12-month budget')[0]).toBe('xlsx');
  });
});

describe('selectPlannerExamples — context flags', () => {
  it('returns only the image-refinement example in refinement context', () => {
    expect(selectPlannerExamples('make it realistic', { imageRefinement: true })).toEqual([
      'image-refinement',
    ]);
  });

  it('returns the run follow-up example for code-project run intent', () => {
    expect(
      selectPlannerExamples('run it', {
        codeProject: { kind: 'python', intent: 'run' },
      }),
    ).toEqual(['code-followup-run']);
  });

  it('returns the edit follow-up example for code-project edit intent', () => {
    expect(
      selectPlannerExamples('add a button', {
        codeProject: { kind: 'web', intent: 'edit' },
      }),
    ).toEqual(['code-followup-edit']);
  });

  it('returns the preview follow-up example for code-project preview intent', () => {
    expect(
      selectPlannerExamples('open it', {
        codeProject: { kind: 'web', intent: 'preview' },
      }),
    ).toEqual(['code-followup-preview']);
  });

  it('defaults code follow-up to edit when intent is unknown', () => {
    expect(selectPlannerExamples('do something', { codeProject: { kind: 'web' } })).toEqual([
      'code-followup-edit',
    ]);
  });
});

describe('selectPlannerExamples — fallback and bounds', () => {
  it('uses the fallback set when nothing matches', () => {
    expect(selectPlannerExamples('xyzzy qwerty')).toEqual(['report', 'code-web', 'image']);
  });

  it('never returns more than 3 examples', () => {
    const keys = selectPlannerExamples(
      'write a python report with a budget spreadsheet and a logo and a pitch deck',
    );
    expect(keys.length).toBeLessThanOrEqual(3);
  });
});

describe('buildPlannerPrompt', () => {
  it('always includes the CORE and FOOTER', () => {
    const prompt = buildPlannerPrompt('create a logo');
    expect(prompt).toContain(PLANNER_CORE);
    expect(prompt).toContain(PLANNER_FOOTER);
  });

  it('includes the selected example and excludes unrelated ones', () => {
    const prompt = buildPlannerPrompt('create a logo for a bakery');
    expect(prompt).toContain(PLANNER_EXAMPLES.image);
    expect(prompt).not.toContain(PLANNER_EXAMPLES.xlsx);
  });

  it('is dramatically smaller than the full monolith for a typical goal', () => {
    const dynamic = buildPlannerPrompt('create a logo');
    expect(dynamic.length).toBeLessThan(PROMPTS.planner.length * 0.6);
  });
});

describe('PROMPTS.planner monolith (backward-compat)', () => {
  it('still contains the core and every example', () => {
    expect(PROMPTS.planner).toContain(PLANNER_CORE);
    for (const ex of Object.values(PLANNER_EXAMPLES)) {
      expect(PROMPTS.planner).toContain(ex);
    }
  });
});
