import { useEffect, useState } from "react";
import { Dialog } from "tdesign-react";
import type { OwnerRef, SpaceNode } from "../../../../types";
import { COLOR_INGEST_FAILED, COLOR_TEXT_MUTED } from "../../../../theme";
import { MetaFields } from "./MetaFields";
import type { MetaErrors, UploadMeta, UrlPayload } from "./metaForm";
import { EMPTY_META, isValidUrl, validateMeta, toUrlPayload } from "./metaForm";

export interface UrlImportModalProps {
  visible: boolean;
  spaces: SpaceNode[];
  owners: OwnerRef[];
  defaultSpaceId: string;
  onClose: () => void;
  onSubmit: (payload: UrlPayload) => void;
  onSubmitMock?: (payload: UrlPayload) => void;
}

/**
 * URL 导入弹窗：与文件上传共用元数据字段与校验（同一套 FIELD_LABEL / validateMeta），
 * 差别只有一个——没有文件必填项，多一个 http(s) 地址格式校验；ftp:// 等协议直接报错且不可提交。
 */
export function UrlImportModal(props: UrlImportModalProps) {
  const { visible, spaces, owners, defaultSpaceId, onClose, onSubmit, onSubmitMock } = props;
  const [meta, setMeta] = useState<UploadMeta>({ ...EMPTY_META, spaceId: defaultSpaceId });
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (visible) {
      setMeta({ ...EMPTY_META, spaceId: defaultSpaceId });
      setUrl("");
      setUrlError("");
      setTouched(false);
    }
  }, [visible, defaultSpaceId]);

  const errors: MetaErrors = validateMeta(meta);
  const metaReady = Object.keys(errors).length === 0;
  const urlReady = isValidUrl(url);
  const canSubmit = metaReady && urlReady;

  function submit() {
    setTouched(true);
    if (!urlReady) {
      setUrlError(url.trim() === "" ? "请填写文档来源地址" : "仅支持 http / https 地址");
      return;
    }
    if (!canSubmit) return;
    const payload = toUrlPayload(meta, url);
    onSubmit(payload);
    onSubmitMock?.(payload);
  }

  return (
    <Dialog
      visible={visible}
      header="从 URL 导入"
      width={640}
      onClose={onClose}
      footer={
        <div className="kb-dialog-footer">
          <button type="button" className="kb-btn" data-testid="url-cancel" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className={"kb-btn kb-btn-primary" + (canSubmit ? "" : " is-disabled")}
            data-testid="url-submit"
            data-enabled={canSubmit ? "true" : "false"}
            disabled={!canSubmit}
            onClick={submit}
          >
            抓取并入库
          </button>
        </div>
      }
    >
      <div className="kb-dialog-body" data-testid="url-modal">
        <div className="kb-field" data-field="url" data-invalid={urlError || (touched && !urlReady) ? "true" : "false"}>
          <label className="kb-field-label" htmlFor="f-url">
            <span className="kb-field-name">来源地址</span>
            <span className="kb-field-req" style={{ color: "#E34D59" }}>*</span>
          </label>
          <input
            id="f-url"
            type="url"
            className="kb-input"
            placeholder="https://example.com/docs/guide"
            data-testid="field-url"
            value={url}
            onChange={(event) => {
              setTouched(true);
              setUrl(event.target.value);
              setUrlError("");
            }}
          />
          {(urlError || (touched && !urlReady)) && (
            <div className="kb-field-error" data-testid="error-url" role="alert" style={{ color: COLOR_INGEST_FAILED }}>
              {urlError || "仅支持 http / https 地址"}
            </div>
          )}
        </div>
        <div className="kb-field-note" style={{ color: COLOR_TEXT_MUTED }}>
          抓取结果按下方元数据落库；正文与下方字段与「上传文档」完全一致，只是少了文件。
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
          mode="url"
        />
      </div>
    </Dialog>
  );
}
