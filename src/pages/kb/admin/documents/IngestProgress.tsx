import type { IngestStatus } from "../../../../types";
import { INGEST_LABEL } from "../../../../types";
import { COLOR_INGEST_FAILED, COLOR_TEXT_MUTED, COLOR_TEXT_SECONDARY } from "../../../../theme";

const STEPS: IngestStatus[] = ["uploaded", "parsing", "chunking", "embedding", "ready"];

export interface IngestProgressProps {
  status: IngestStatus;
  polling: boolean;
}

/** 行内入库阶段：uploaded → parsing → chunking → embedding → ready / failed。 */
export function IngestProgress({ status, polling }: IngestProgressProps) {
  if (status === "failed") {
    return (
      <span className="kb-progress-failed" style={{ color: COLOR_INGEST_FAILED }} data-testid="ingest-progress" data-stage="failed">
        {INGEST_LABEL.failed}
      </span>
    );
  }
  const index = Math.max(0, STEPS.indexOf(status));
  const percent = Math.round(((index + 1) / STEPS.length) * 100);
  return (
    <span className="kb-progress" data-testid="ingest-progress" data-stage={status} data-percent={percent}>
      <span className="kb-progress-bar" aria-hidden="true">
        <span className="kb-progress-fill" style={{ width: percent + "%" }} data-fill={percent} />
      </span>
      <span className="kb-progress-label" style={{ color: COLOR_TEXT_SECONDARY }}>
        {INGEST_LABEL[status]}
        {polling && status !== "ready" ? <i className="kb-progress-dot" style={{ color: COLOR_TEXT_MUTED }}>·轮询中</i> : null}
      </span>
    </span>
  );
}
