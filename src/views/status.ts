import type { Theme } from '@mui/material/styles';

import { FIELD_IDS, findField } from '../domain/schema';
import type { FieldDef } from '../domain/types';
import type { OptionColor, SelectOption } from '../fieldTypes/choice';

/** 视图从 status 字段的配置里读选项（标签 + 颜色） */
export function statusOptionsOf(fields: FieldDef[]): SelectOption[] {
  const field = findField(fields, FIELD_IDS.status);
  return (field?.config as { options?: SelectOption[] })?.options ?? [];
}

/** 把字段选项上的颜色映射成实际可用的底色/前景色 */
export function colorForStatus(
  theme: Theme,
  color?: OptionColor,
): { bg: string; fg: string; accent: string } {
  if (!color || color === 'default') {
    return {
      bg: theme.palette.md.surfaceContainerHighest,
      fg: theme.palette.text.primary,
      accent: theme.palette.text.secondary,
    };
  }
  const main = theme.palette[color].main;
  return { bg: main, fg: theme.palette.getContrastText(main), accent: main };
}
