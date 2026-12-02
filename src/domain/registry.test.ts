import '../fieldTypes';
import { describe, expect, it } from 'vitest';

import { createFieldDef, createTask, createTaskValues, getFieldType, listFieldTypes } from './registry';
import { makeTaskLabel } from './taskLabel';
import { seedFields } from '../data/seed';
import { FIELD_IDS } from './schema';

describe('字段类型注册表', () => {
  it('注册了全部内置类型，且类型 id 不重复', () => {
    const types = listFieldTypes();
    const ids = types.map((type) => type.type);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        'text',
        'longtext',
        'number',
        'date',
        'datetime',
        'checkbox',
        'select',
        'multiselect',
        'tags',
        'taskref',
        'url',
        'attachment',
      ]),
    );
  });

  it('每个类型都提供 Parser/Editor，并能生成默认值', () => {
    for (const type of listFieldTypes()) {
      expect(type.Parser).toBeTypeOf('function');
      expect(type.Editor).toBeTypeOf('function');
      expect(type.label.length).toBeGreaterThan(0);
      expect(() => type.createValue(type.defaultConfig)).not.toThrow();
    }
  });

  it('字段定义可以来自数据，任务值是 fieldId -> value', () => {
    const field = createFieldDef({ type: 'text', label: '临时字段', order: 999 });
    const values = createTaskValues([...seedFields, field]);
    expect(values).toHaveProperty(field.id);
    expect(values[FIELD_IDS.title]).toBe('');
  });

  it('select 的 normalize 会丢弃不存在的选项', () => {
    const type = getFieldType('select');
    const config = { options: [{ id: 'a', label: 'A' }] };
    expect(type.normalize?.('a', config)).toBe('a');
    expect(type.normalize?.('missing', config)).toBe('');
  });

  it('任务标题来自 primary 字段的 summarize', () => {
    const task = createTask('t_x', seedFields, { [FIELD_IDS.title]: '来自字段的标题' });
    const labelOf = makeTaskLabel(seedFields, [task]);
    expect(labelOf('t_x')).toBe('来自字段的标题');
  });
});
