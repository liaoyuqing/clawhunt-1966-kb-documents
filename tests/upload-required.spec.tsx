import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DocumentsPage from "../src/pages/kb/admin/documents/index";
import { UploadModal } from "../src/pages/kb/admin/documents/UploadModal";
import { UrlImportModal } from "../src/pages/kb/admin/documents/UrlImportModal";
import { ALL_OWNERS, ALL_SPACES } from "../src/services/mockService";
import { EMPTY_META, MAX_FILE_BYTES, validateMeta } from "../src/pages/kb/admin/documents/metaForm";
import { chooseOption, chooseRadio, setDate } from "./tdcontrol";

const TODAY = "2026-11-21";

/** 六项元数据逐项填全：空间 / 类别 / 负责人（TDesign Select）、可见范围（Radio）、生效与截止（DatePicker）。 */
async function fillAllMeta(user: ReturnType<typeof userEvent.setup>) {
  await chooseOption(user, "field-space", "SOP 标准作业");
  await chooseOption(user, "field-category", "场地运营");
  await chooseOption(user, "field-owner", "周慕白");
  await chooseRadio(user, "会员可见");
  setDate("field-from", "2026-11-21");
  setDate("field-to", "2026-12-31");
  await waitFor(() => expect(screen.getByTestId("field-visibility").querySelector(".t-radio.t-is-checked")).toBeTruthy());
}

function pickFile(name = "巡检记录.pdf", size = 1024 * 200) {
  const input = screen.getByTestId("file-input") as HTMLInputElement;
  const file = new File(["x".repeat(10)], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  return { input, file };
}

describe("AC4 上传弹窗必填闸门（逐字段矩阵 + 提交调用次数）", () => {
  it("全空：提交按钮 disabled，点击也不会产生任何提交调用", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UploadModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    const submit = screen.getByTestId("upload-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(submit.getAttribute("data-enabled")).toBe("false");
    await user.click(submit);
    expect(onSubmit).toHaveBeenCalledTimes(0);
  });

  it("逐项缺一不可：文件 + 六项元数据任意少一项都不许提交（至少覆盖 4 个字段各缺一次）", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UploadModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    const submit = () => screen.getByTestId("upload-submit") as HTMLButtonElement;

    // 1) 元数据填全但缺文件
    await fillAllMeta(user);
    expect(submit().disabled).toBe(true);
    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(0);

    // 2) 补上文件后可用
    const { input, file } = pickFile();
    await user.upload(input, file);
    await waitFor(() => expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(false));
    expect(submit().getAttribute("data-enabled")).toBe("true");

    // 3) 把负责人改回占位项（等于清空）-> 回到 disabled（单项缺失即拦截）
    await chooseOption(user, "field-owner", "请选择负责人");
    expect(submit().disabled).toBe(true);

    // 4) 复位负责人，再把类别改回占位项 -> 仍 disabled
    await chooseOption(user, "field-owner", "周慕白");
    expect(submit().disabled).toBe(false);
    await chooseOption(user, "field-category", "请选择类别");
    expect(submit().disabled).toBe(true);

    // 5) 可见范围缺失：取消单选无原生 reset，这里直接对同一套规则断言等价性
    const errors = validateMeta({ ...EMPTY_META, spaceId: "sp-sop", categoryId: "cat-ops", ownerId: "u-2", effectiveFrom: "2026-11-21", effectiveTo: "2026-12-31" });
    expect(Object.keys(errors)).toEqual(["visibility"]);
  });

  it("填全（文件 + 六项 + 截止晚于生效）：提交 1 次且 payload 字段齐全", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UploadModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    await fillAllMeta(user);
    const { input, file } = pickFile("场地巡检清单.docx");
    await user.upload(input, file);
    await waitFor(() => expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByTestId("upload-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: "场地巡检清单.docx",
      sizeBytes: 1024 * 200,
      spaceId: "sp-sop",
      categoryId: "cat-ops",
      ownerId: "u-2",
      visibility: "member",
      effectiveFrom: "2026-11-21",
      effectiveTo: "2026-12-31",
      note: "",
    });
  });

  it("日期倒挂（截止 11-01 < 生效 11-21）：行内报错且按钮 disabled，提交 0 次", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UploadModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    await fillAllMeta(user);
    setDate("field-from", "2026-11-21");
    setDate("field-to", "2026-11-01");
    const { input, file } = pickFile();
    await user.upload(input, file);
    await waitFor(() => expect(screen.getByTestId("error-effectiveTo").textContent).toContain("截止日期不能早于生效日期"));
    expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByTestId("upload-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(0);
    // 反向对照：把截止改回合法值后必须恢复可提交
    setDate("field-to", "2026-12-01");
    await waitFor(() => expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(false));
  });

  it("文件规则：超过 20 MB 拒绝并维持 disabled；多选只收第一个并显式提示", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UploadModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    await fillAllMeta(user);
    const oversized = pickFile("大文件.pdf", MAX_FILE_BYTES + 1);
    await user.upload(oversized.input, oversized.file);
    await waitFor(() => expect(screen.getByTestId("file-error")).toBeInTheDocument());
    expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("file-error").textContent).toContain("20 MB");

    // 多文件走拖拽（浏览器多选/多拖都是这条 dataTransfer.files 路径）
    const first = new File(["a"], "第一份.pdf", { type: "application/pdf" });
    const second = new File(["b"], "第二份.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByTestId("drop-zone"), { dataTransfer: { files: [first, second] } });
    await waitFor(() => expect(screen.getByTestId("file-error").textContent).toContain("一次只允许上传 1 个文件"));
    expect(screen.getByTestId("drop-zone").getAttribute("data-file")).toBe("第一份.pdf");
  });

  it("页面集成：弹窗内提交只触发一次，提交后关弹窗并在表格首行出现新文档", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await user.click(screen.getByTestId("open-upload"));
    await waitFor(() => expect(screen.getByTestId("upload-modal")).toBeInTheDocument());
    await fillAllMeta(user);
    const { input, file } = pickFile("新上传的制度.pdf");
    await user.upload(input, file);
    await waitFor(() => expect((screen.getByTestId("upload-submit") as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByTestId("upload-submit"));
    await waitFor(() => expect(screen.getByTestId("kb-toast")).toBeInTheDocument());
    expect(screen.getByTestId("kb-toast").textContent).toContain("新上传的制度.pdf");
    expect(screen.getByTestId("row-title-doc-new-1")).toBeInTheDocument();
  });
});

describe("AC4 补充：URL 导入弹窗共用同一套元数据校验（来源地址只收 https）", () => {
  const BAD_URLS: Array<[string, string]> = [
    ["空地址", ""],
    ["ftp 协议", "ftp://example.com/doc"],
    ["明文 http", "http://docs.example.com/guide"],
    ["内嵌账号密码", "https://user:pass@evil.example.com/x"],
    ["非 URL 串", "example.com/guide"],
    ["javascript 伪协议", "javascript:alert(1)"],
  ];

  it("六种非法来源地址逐一被拦：按钮 disabled 且提交 0 次", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UrlImportModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    await fillAllMeta(user);
    const urlInput = screen.getByTestId("field-url").querySelector("input") as HTMLInputElement;
    const submit = () => screen.getByTestId("url-submit") as HTMLButtonElement;

    expect(submit().disabled).toBe(true); // 空地址起点即不可提交
    for (const [label, value] of BAD_URLS) {
      fireEvent.change(urlInput, { target: { value } });
      await waitFor(() => expect(submit().disabled, label + " 应被拦截").toBe(true));
      expect(submit().getAttribute("data-enabled"), label + " 应被拦截").toBe("false");
    }
    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(0);
  });

  it("正向对照：同一表单只把地址换成合法 https 就立刻可提交，payload 带 url 与全部元数据", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<UrlImportModal visible spaces={ALL_SPACES} owners={ALL_OWNERS} defaultSpaceId="sp-sop" onClose={() => {}} onSubmit={onSubmit} />);
    await fillAllMeta(user);
    const urlInput = screen.getByTestId("field-url").querySelector("input") as HTMLInputElement;
    const submit = () => screen.getByTestId("url-submit") as HTMLButtonElement;

    fireEvent.change(urlInput, { target: { value: "http://docs.example.com/guide" } });
    await waitFor(() => expect(submit().disabled).toBe(true));
    fireEvent.change(urlInput, { target: { value: "https://docs.example.com/guide/onboarding" } });
    await waitFor(() => expect(submit().disabled).toBe(false));

    await user.click(submit());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      url: "https://docs.example.com/guide/onboarding",
      spaceId: "sp-sop",
      categoryId: "cat-ops",
      ownerId: "u-2",
      visibility: "member",
    });
  });

  it("页面集成：URL 导入成功后关弹窗，表格首行出现新文档并提示标题", async () => {
    const user = userEvent.setup();
    render(<DocumentsPage scenario="ready" today={TODAY} />);
    await waitFor(() => expect(screen.getByTestId("doc-table").getAttribute("data-state")).toBe("ready"));
    await user.click(screen.getByTestId("open-url-import"));
    await waitFor(() => expect(screen.getByTestId("url-modal")).toBeInTheDocument());
    await fillAllMeta(user);
    const urlInput = screen.getByTestId("field-url").querySelector("input") as HTMLInputElement;
    fireEvent.change(urlInput, { target: { value: "https://docs.example.com/guide/onboarding" } });
    await waitFor(() => expect((screen.getByTestId("url-submit") as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByTestId("url-submit"));
    await waitFor(() => expect(screen.getByTestId("kb-toast")).toBeInTheDocument());
    expect(screen.getByTestId("kb-toast").textContent).toContain("onboarding");
    expect(screen.getByTestId("row-title-doc-new-1")).toBeInTheDocument();
  });
});
