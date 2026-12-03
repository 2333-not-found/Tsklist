import { describe, expect, it } from 'vitest';

import { toDateTimeInput } from '../utils/format';
import { scheduleTask } from './ganttSchedule';

const DROP = new Date(2026, 11, 10);

describe('甘特图拖入排期', () => {
  it('两端都没有日期：只设置开始时间，截止留空', () => {
    const result = scheduleTask('', '', DROP);
    expect(result.start && toDateTimeInput(result.start)).toBe('2026-12-10T09:00');
    expect(result.due).toBeNull();
  });

  it('只有开始时间：把开始移到落点，截止继续留空', () => {
    const result = scheduleTask('2026-12-01T09:00', '', DROP);
    expect(result.start && toDateTimeInput(result.start)).toBe('2026-12-10T09:00');
    expect(result.due).toBeNull();
  });

  it('只有截止时间：把截止移到落点，开始留空', () => {
    const result = scheduleTask('', '2026-12-20T18:00', DROP);
    expect(result.start).toBeNull();
    expect(result.due && toDateTimeInput(result.due)).toBe('2026-12-10T18:00');
  });

  it('两端都有时间：保持原跨度并整体平移', () => {
    const result = scheduleTask('2026-11-01T09:00', '2026-11-06T18:00', DROP);
    expect(result.start && toDateTimeInput(result.start)).toBe('2026-12-10T09:00');
    expect(result.due && toDateTimeInput(result.due)).toBe('2026-12-15T18:00');
  });
});
