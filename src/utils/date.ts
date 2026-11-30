/**
 * 日期工具：全部使用 yyyy-mm-dd 纯日期字符串（无时区漂移），
 * 便于在测试与截图中把「今天」固定成一个基准日，从而得到可复现的逾期判定。
 */
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseDate(value: string): Date {
  const parts = value.split("-").map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

export function formatDate(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

/** 两个纯日期相差的天数（b - a），同一天为 0。 */
export function diffDays(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

/** 逾期 = 下次复审日期严格早于今天；今天到期不算逾期。 */
export function isOverdue(nextReviewAt: string | null, today: string): boolean {
  if (!nextReviewAt) return false;
  return nextReviewAt < today;
}

/** 即将到期 = 今天之后 7 天内（含当天）。 */
export function isDueSoon(nextReviewAt: string | null, today: string, windowDays = 7): boolean {
  if (!nextReviewAt) return false;
  const days = diffDays(today, nextReviewAt);
  return days >= 0 && days <= windowDays;
}

export function reviewBadge(nextReviewAt: string | null, today: string): "overdue" | "soon" | "normal" | "none" {
  if (!nextReviewAt) return "none";
  if (isOverdue(nextReviewAt, today)) return "overdue";
  if (isDueSoon(nextReviewAt, today)) return "soon";
  return "normal";
}
