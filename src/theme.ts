/**
 * 逾期 / 即将到期 / 入库失败的取色。
 * 断言直接取 getComputedStyle 的颜色值，所以颜色只能来自这里，不允许组件内另写硬编码。
 */
export const COLOR_OVERDUE_TEXT = "#E34D59"; // rgb(227, 77, 89) —— 逾期复审日期
export const COLOR_OVERDUE_ROW = "#FDECEC"; // 逾期整行底色
export const COLOR_DUE_SOON_TEXT = "#E37318"; // rgb(227, 115, 24) —— 7 天内到期
export const COLOR_DUE_SOON_ROW = "#FFF4E8";
export const COLOR_INGEST_FAILED = "#D54941";
export const COLOR_TEXT_PRIMARY = "#0F172A";
export const COLOR_TEXT_SECONDARY = "#64748B";
export const COLOR_TEXT_MUTED = "#94A3B8";
export const COLOR_BORDER = "#E5E7EB";
export const COLOR_SURFACE = "#FFFFFF";
export const COLOR_CANVAS = "#F5F7FA";
