import { fireEvent, screen, waitFor } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";

/**
 * TDesign 控件在 jsdom 里的操作助手。
 * 原生 <select> 有 user.selectOptions（直接按键值选中），TDesign 的 Select 是「只读输入框 + 面板」，
 * 只能点开面板再点选项；日期控件要 change 之后回车才把文本提交成值。
 * 这些差异属于控件实现细节，统一收在这里；用例仍按业务语义（选中「SOP 标准作业」）表达意图，
 * 值域本身由各用例对查询串 / payload 的断言钉住。
 */
type User = ReturnType<typeof userEvent.setup>;

/** 控件宿主（我们用一层 span 包住 TDesign 控件，data-testid 挂在宿主上）。 */
export function controlHost(testId: string): HTMLElement {
  return screen.getByTestId(testId);
}

/** 点开 TDesign Select，并点中文字完全等于 label 的那一项。 */
export async function chooseOption(user: User, testId: string, label: string): Promise<void> {
  const host = controlHost(testId);
  const trigger = host.querySelector(".t-select .t-input__inner") as HTMLElement | null;
  if (!trigger) throw new Error(testId + " 不是 TDesign Select（找不到 .t-select .t-input__inner）");
  await user.click(trigger);
  const option = await waitFor(() => {
    const nodes = Array.from(host.querySelectorAll(".t-select-option")) as HTMLElement[];
    const hit = nodes.find((node) => (node.textContent ?? "").trim() === label);
    if (!hit) throw new Error(testId + " 面板里没有文字为「" + label + "」的选项");
    return hit;
  });
  await user.click(option);
}

/** 往 TDesign DatePicker 里输入 YYYY-MM-DD：change 之后必须回车，组件才把文本提交成值。 */
export function setDate(testId: string, iso: string): void {
  const host = controlHost(testId);
  const input = host.querySelector(".t-date-picker .t-input__inner") as HTMLInputElement | null;
  if (!input) throw new Error(testId + " 不是 TDesign DatePicker（找不到 .t-date-picker .t-input__inner）");
  fireEvent.change(input, { target: { value: iso } });
  fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });
}

/** 清空 TDesign DatePicker（提交空串，代表未填）。 */
export function clearDate(testId: string): void {
  setDate(testId, "");
}

/** 选中 TDesign Radio.Group 里文字匹配的一项。 */
export async function chooseRadio(user: User, label: string): Promise<void> {
  const radio = await waitFor(() => {
    const nodes = Array.from(document.querySelectorAll(".t-radio")) as HTMLElement[];
    const hit = nodes.find((node) => (node.textContent ?? "").trim() === label);
    if (!hit) throw new Error("找不到文字为「" + label + "」的 TDesign Radio");
    return hit;
  });
  await user.click(radio);
}
