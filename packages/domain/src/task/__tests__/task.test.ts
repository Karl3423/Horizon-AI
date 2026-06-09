import { newUserId } from '@horizon/shared-utils';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../errors.js';
import { Task } from '../task.js';

describe('Task aggregate', () => {
  it('rejects empty goals', () => {
    expect(() => Task.create({ userId: newUserId(), goal: '   ' })).toThrow(DomainError);
  });

  it('starts in pending and allows planning → running → completed', () => {
    const t = Task.create({ userId: newUserId(), goal: 'do something' });
    expect(t.status).toBe('pending');
    t.transitionTo('planning');
    t.setPlan({ rationale: 'plan', steps: [{ description: 'step 1' }] });
    t.transitionTo('running');
    expect(t.status).toBe('running');
    expect(t.plan.steps).toHaveLength(1);
    t.complete({ ok: true });
    expect(t.status).toBe('completed');
  });

  it('forbids invalid transitions', () => {
    const t = Task.create({ userId: newUserId(), goal: 'x' });
    expect(() => t.transitionTo('completed')).toThrow(DomainError);
  });

  it('emits domain events that can be pulled', () => {
    const t = Task.create({ userId: newUserId(), goal: 'g' });
    t.transitionTo('planning');
    const events = t.pullEvents();
    expect(events.find((e) => e.type === 'task.created')).toBeDefined();
    expect(events.find((e) => e.type === 'task.status_changed')).toBeDefined();
    expect(t.pullEvents()).toHaveLength(0);
  });
});
