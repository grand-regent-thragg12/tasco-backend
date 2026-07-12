import { canTransitionTask } from '../../src/models/task.model';

describe('task state machine', () => {
  it('allows a draft task to move to open', () => {
    expect(canTransitionTask('draft', 'open')).toBe(true);
  });

  it('does not allow a completed task to reopen', () => {
    expect(canTransitionTask('completed', 'open')).toBe(false);
  });

  it('allows an in_progress task to be disputed', () => {
    expect(canTransitionTask('in_progress', 'disputed')).toBe(true);
  });
});
