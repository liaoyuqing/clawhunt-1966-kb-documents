import { useRef } from "react";
import { Button, DatePicker, Input, Select } from "tdesign-react";
import type { ButtonProps } from "tdesign-react";

/**
 * 四个极薄的封装：把 TDesign 控件包一层，目的只有两个——
 *   1) 给整块控件一个稳定的 data-testid（TDesign 的 Select/DatePicker 会把 testid 透到内层 div 上，位置不稳）；
 *   2) 用 popupProps.attach 把下拉面板挂到控件自己的宿主节点里，避免面板 portal 到 body 后
 *      多个 Select 的选项混在一起（测试与截图脚本都按宿主节点定位选项）。
 * 控件本身仍是 TDesign 的 Select / Input / DatePicker / Button，没有第二套手写控件。
 */

export interface SelectOption {
  label: string;
  value: string;
}

interface SelectFieldProps {
  testId: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  /** 控件宽度：TDesign 的 Select 默认撑满父级，筛选条里需要固定宽度。 */
  width?: number;
  onChange: (value: string) => void;
}

export function SelectField(props: SelectFieldProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  return (
    <span className="kb-control" ref={hostRef} data-testid={props.testId} style={props.width ? { width: props.width } : undefined}>
      <Select
        value={props.value}
        options={props.options}
        placeholder={props.placeholder ?? "请选择"}
        disabled={props.disabled}
        onChange={(value) => props.onChange(String(value ?? ""))}
        popupProps={{ attach: () => hostRef.current as HTMLElement }}
      />
    </span>
  );
}

interface TextFieldProps {
  testId: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function TextField(props: TextFieldProps) {
  return (
    <span className="kb-control" data-testid={props.testId}>
      <Input
        value={props.value}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onChange={(value) => props.onChange(String(value))}
      />
    </span>
  );
}

interface DateFieldProps {
  testId: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

export function DateField(props: DateFieldProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  return (
    <span className="kb-control" ref={hostRef} data-testid={props.testId}>
      <DatePicker
        value={props.value}
        format="YYYY-MM-DD"
        allowInput
        clearable
        placeholder="YYYY-MM-DD"
        disabled={props.disabled}
        onChange={(value) => props.onChange(String(value ?? ""))}
        popupProps={{ attach: () => hostRef.current as HTMLElement }}
      />
    </span>
  );
}

/** 按钮一律渲染成真 <button>：TDesign 的 Button 在 disabled/loading 时默认降级成 div，会失去原生语义。 */
export function ActionButton(props: ButtonProps) {
  return <Button tag="button" variant="outline" {...props} />;
}
