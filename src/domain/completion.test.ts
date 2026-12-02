import { describe, expect, it } from 'vitest';

import { seedFields } from '../data/seed';
import { isDoneStatusValue, isTaskCompleted, isTaskOverdue } from './completion';
import { createTask } from './registry';
import { FIELD_IDS } from './schema';

const now = new Date('2026-12-02T12:00:00');

describe('过期与完成', () => {
  it('截止时间已过且未完成才算过期', () => {
    const overdue = createTask('a', seedFields, {
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.due]: '2026-12-01T18:00',
    });
    expect(isTaskOverdue(overdue, seedFields, now)).toBe(true);

    const completed = createTask('b', seedFields, {
      [FIELD_IDS.status]: 'done',
      [FIELD_IDS.due]: '2026-12-01T18:00',
    });
    expect(isTaskCompleted(completed, seedFields)).toBe(true);
    expect(isTaskOverdue(completed, seedFields, now)).toBe(false);

    const future = createTask('c', seedFields, {
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.due]: '2026-12-10T18:00',
    });
    expect(isTaskOverdue(future, seedFields, now)).toBe(false);
  });

  it('状态选项里 done / 已完成 / success 都算完成', () => {
    expect(isDoneStatusValue(seedFields, 'done')).toBe(true);
    expect(isDoneStatusValue(seedFields, 'doing')).toBe(false);
    expect(isDoneStatusValue(seedFields, 'missing')).toBe(false);
  });
});
