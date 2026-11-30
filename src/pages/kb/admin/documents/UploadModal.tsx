import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "tdesign-react";
import type { OwnerRef, SpaceNode } from "../../../../types";
import { COLOR_INGEST_FAILED, COLOR_TEXT_MUTED, COLOR_TEXT_SECONDARY } from "../../../../theme";
import { MetaFields } from "./MetaFields";
import type { FilePayload, MetaErrors, UploadMeta } from "./metaForm";
import { EMPTY_META, MAX_FILE_BYTES, validateMeta, toFilePayload, FIELD_LABEL } from "./metaForm";

export interface UploadModalProps {
  visible: boolean;
  spaces: SpaceNode[];
  owners: OwnerRef[];
  defaultSpaceId: string;
  onClose: () => void;
  onSubmit: (payload: FilePayload) => void;
  /** 测试注入：记录提交次数；真实页面用 onSubmit。 */
  onSubmitMock?: (payload: FilePayload) => void;
}

interface PickedFile {
  name: string;
  size: number;
}

/**
 * 上传弹窗（拖拽文件 + 元数据表单）。提交闸门是「文件必填 + 六项元数据必填 + 截止不早于生效」，
 * 任何一项不满足时按钮 disabled，所以不可能发出半成品请求。文件一次只收一个。
 */
export function UploadModal(props: UploadModalProps) {
  const { visible, spaces, owners, defaultSpaceId, onClose, onSubmit, onSubmitMock } = props;
  const [meta, setMeta] = useState<UploadMeta>({ ...EMPTY_META, spaceId: defaultSpaceId });
  const [file, setFile] = useState<PickedFile | null>(null);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (visible) {
      setMeta({ ...EMPTY_META, spaceId: defaultSpaceId });
      setFile(null);
      setFileError("");
      setTouched(false);
    }
  }, [visible, defaultSpaceId]);

  const errors: MetaErrors = useMemo(() => {
    const base = validateMeta(meta);
    return touched ? base : base;
  }, [meta, touched]);

  const metaReady = Object.keys(validateMeta(meta)).length === 0;
  const fileReady = file !== null && fileError === "";
  const canSubmit = metaReady && fileReady;

  function acceptFile(candidate: PickedFile | null) {
    if (!candidate) {
      setFile(null);
      setFileError("");
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setFile(null);
      setFileError("文件超过 20 MB 上限，请压缩或拆分后再上传");
      return;
    }
    setFile(candidate);
    setFileError("");
  }

  function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) {
      acceptFile(null);
      return;
    }
    if (list.length > 1) {
      // 需求是「一次一个文件」，多选时只取第一个并明确提示，不静默丢弃。
      const first = list[0];
      acceptFile({ name: first.name, size: first.size });
      setFileError("一次只允许上传 1 个文件，已保留第一个：" + first.name);
      setFile({ name: first.name, size: first.size });
      return;
    }
    const only = list[0];
    acceptFile({ name: only.name, size: only.size });
  }

  function submit() {
    setTouched(true);
    if (!canSubmit || !file) return;
    const payload = toFilePayload(meta, file);
    onSubmit(payload);
    onSubmitMock?.(payload);
  }

  return (
    <Dialog
      visible={visible}
      header="上传文档"
      width={640}
      onClose={onClose}
      footer={
        <div className="kb-dialog-footer">
          <button type="button" className="kb-btn" data-testid="upload-cancel" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className={"kb-btn kb-btn-primary" + (canSubmit ? "" : " is-disabled")}
            data-testid="upload-submit"
            data-enabled={canSubmit ? "true" : "false"}
            disabled={!canSubmit}
            onClick={submit}
          >
            提交入库
          </button>
        </div>
      }
    >
      <div className="kb-dialog-body" data-testid="upload-modal">
        <div
          className={"kb-drop" + (dragging ? " is-dragging" : "") + (fileError ? " is-invalid" : "")}
          data-testid="drop-zone"
          data-file={file ? file.name : ""}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            handleFiles(event.dataTransfer?.files ?? null);
          }}
        >
          <div className="kb-drop-title" style={{ color: COLOR_TEXT_SECONDARY }}>
            {file ? "已选择：" + file.name : "把文件拖到这里，或点击选择"}
          </div>
          <div className="kb-drop-hint" style={{ color: COLOR_TEXT_MUTED }}>
            支持 PDF / Word / Markdown / TXT，单个文件不超过 20 MB
          </div>
          <input
            ref={inputRef}
            type="file"
            className="kb-file-input"
            data-testid="file-input"
            aria-label="选择要上传的文件"
            onChange={(event) => handleFiles(event.target.files)}
          />
        </div>
        {fileError ? (
          <div className="kb-file-error" data-testid="file-error" role="alert" style={{ color: COLOR_INGEST_FAILED }}>
            {fileError}
          </div>
        ) : null}

        <div className="kb-required-note" data-testid="required-note">
          带 <span style={{ color: "#E34D59" }}>*</span> 的 {FIELD_LABEL.spaceId}、{FIELD_LABEL.categoryId}、
          {FIELD_LABEL.ownerId}、{FIELD_LABEL.visibility}、{FIELD_LABEL.effectiveFrom}、{FIELD_LABEL.effectiveTo} 与文件本身均为必填。
        </div>

        <MetaFields
          meta={meta}
          errors={errors}
          spaces={spaces}
          owners={owners}
          onChange={(patch) => {
            setTouched(true);
            setMeta((prev) => ({ ...prev, ...patch }));
          }}
          mode="file"
        />
      </div>
    </Dialog>
  );
}
