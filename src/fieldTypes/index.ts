import { hasFieldType, registerFieldType as register } from '../domain/registry';

import { attachmentFieldType } from './attachment';
import { booleanFieldType } from './boolean';
import { multiSelectFieldType, selectFieldType } from './choice';
import { colorFieldType } from './color';
import { dateFieldType, dateTimeFieldType } from './date';
import { numberFieldType } from './number';
import { repeatFieldType } from './repeat';
import { tagsFieldType } from './tags';
import { stepsFieldType } from './steps';
import { taskRefFieldType } from './taskRef';
import { longTextFieldType, textFieldType } from './text';
import { urlFieldType } from './url';

/**
 * 字段类型注册入口：新增类型时只需在这里登记一次。
 * 任务模型、属性面板、新增字段对话框全部从注册表读取，不认识具体类型。
 */
export function registerBuiltinFieldTypes(): void {
  [
    textFieldType,
    longTextFieldType,
    numberFieldType,
    repeatFieldType,
    dateFieldType,
    dateTimeFieldType,
    booleanFieldType,
    selectFieldType,
    multiSelectFieldType,
    colorFieldType,
    tagsFieldType,
    stepsFieldType,
    taskRefFieldType,
    urlFieldType,
    attachmentFieldType,
  ].forEach((type) => {
    // 幂等：HMR 或测试里重复执行模块不会报“重复注册”
    if (!hasFieldType(type.type)) register(type);
  });
}

registerBuiltinFieldTypes();

export { registerFieldType } from '../domain/registry';
