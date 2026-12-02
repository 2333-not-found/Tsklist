import { describe, expect, it } from 'vitest';

import { scheduleTask } from './ganttSchedule';
import { toDateTimeInput } from '../utils/format';

const DROP = new Date(2026, 11, 10);

describe('甘特图拖入排期', () => {
  it('没有日期时给 5 天跨度', () => {
    const result = scheduleTask('', '', DROP);
    expect(toDateTimeInput(result.start)).toBe('2026-12-10T09:00');
    expect(toDateTimeInput(result.due)).toBe('2026-12-14T18:00');
  });

  it('已有开始时间时保留它，结束时间至少再往后 4 天', () => {
    const early = scheduleTask('2026-12-01T09:00', '', DROP);
    expect(toDateTimeInput(early.start)).toBe('2026-12-01T09:00');
    expect(toDateTimeInput(early.due)).toBe('2026-12-10T18:00');

    const near = scheduleTask('2026-12-01T09:00', '', new Date(2026, 11, 2));
    expect(toDateTimeInput(near.due)).toBe('2026-12-05T18:00');
  });

  it('已有截止时间时保留它，开始时间至少再往前 4 天', () => {
    const late = scheduleTask('', '2026-12-20T18:00', DROP);
    expect(toDateTimeInput(late.start)).toBe('2026-12-10T09:00');
    expect(toDateTimeInput(late.due)).toBe('2026-12-20T18:00');

    const near = scheduleTask('', '2026-12-20T18:00', new Date(2026, 11, 19));
    expect(toDateTimeInput(near.start)).toBe('2026-12-16T09:00');
  });

  it('两端都有时保持原跨度并整体平移', () => {
    const result = scheduleTask('2026-11-01T09:00', '2026-11-06T18:00', DROP);
    expect(toDateTimeInput(result.start)).toBe('2026-12-10T09:00');
    expect(toDateTimeInput(result.due)).toBe('2026-12-15T18:00');
  });
});
