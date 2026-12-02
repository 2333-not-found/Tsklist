const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** 解析 date 字段的 YYYY-MM-DD（按本地时区，避免 UTC 偏移） */
export function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 解析 datetime 字段的 YYYY-MM-DDTHH:mm（本地时间，无时区） */
export function parseDateTime(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return parseDate(value);
  const date = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toDateTimeInput(date: Date): string {
  return `${toDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function dayDiff(date: Date, base = new Date()): number {
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const b = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

function relativeDayPrefix(date: Date): string {
  const diff = dayDiff(date);
  if (diff === 0) return '今天 ';
  if (diff === 1) return '明天 ';
  if (diff === -1) return '昨天 ';
  if (diff > 1 && diff <= 7) return `${diff} 天后 `;
  return '';
}

export function formatDate(value: unknown): string {
  const date = parseDate(value);
  if (!date) return '';
  const base = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  const prefix = relativeDayPrefix(date);
  return `${prefix}${base} 周${WEEKDAYS[date.getDay()]}`;
}

export function formatDateTime(value: unknown): string {
  const date = parseDateTime(value);
  if (!date) return '';
  const prefix = relativeDayPrefix(date);
  return `${prefix}${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${i === 0 ? value : value.toFixed(1)} ${units[i]}`;
}

export function timeAgo(iso: string): string {
  const date = new Date(iso);
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (Number.isNaN(seconds)) return '';
  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} 小时前`;
  if (seconds < 2_592_000) return `${Math.floor(seconds / 86_400)} 天前`;
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

export function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}

export function shortDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
