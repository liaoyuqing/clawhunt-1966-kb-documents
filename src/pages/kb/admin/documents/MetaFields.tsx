import { Radio } from "tdesign-react";
import type { SpaceNode, OwnerRef, Visibility } from "../../../../types";
import type { MetaErrors, UploadMeta } from "./metaForm";
import { FIELD_LABEL } from "./metaForm";
import { COLOR_TEXT_MUTED } from "../../../../theme";
import { DateField, SelectField } from "./controls";

export interface MetaFieldsProps {
  meta: UploadMeta;
  errors: MetaErrors;
  spaces: SpaceNode[];
  owners: OwnerRef[];
  disabled?: boolean;
  onChange: (patch: Partial<UploadMeta>) => void;
  /** 上传弹窗有文件必填项，URL 弹窗没有，靠这个决定是否渲染「空间 -> 类别」联动提示。 */
  mode: "file" | "url";
}

const VISIBILITY_OPTIONS: Array<{ value: Visibility; label: string; hint: string }> = [
  { value: "internal", label: "内部", hint: "仅知识库管理员与文档负责人" },
  { value: "member", label: "会员可见", hint: "会员端可检索到该文档" },
  { value: "manager", label: "主管以上", hint: "仅主管及以上角色可读" },
];

function FieldShell(props: { field: keyof MetaErrors & string; label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="kb-field" data-field={props.field} data-invalid={props.error ? "true" : "false"}>
      <label className="kb-field-label" htmlFor={"f-" + props.field}>
        <span className="kb-field-name">{props.label}</span>
        {props.required ? <span className="kb-field-req" style={{ color: "#E34D59" }}>*</span> : null}
      </label>
      {props.children}
      {props.error ? (
        <div className="kb-field-error" data-testid={"error-" + props.field} role="alert" style={{ color: "#E34D59" }}>
          {props.error}
        </div>
      ) : null}
    </div>
  );
}

/** 两个弹窗共用的元数据字段区：空间 / 类别 / 负责人 / 可见范围 / 生效日期 / 截止日期。 */
export function MetaFields({ meta, errors, spaces, owners, disabled, onChange, mode }: MetaFieldsProps) {
  const activeSpace = spaces.find((space) => space.id === meta.spaceId);
  const categories = activeSpace ? activeSpace.categories : [];
  return (
    <div className="kb-fields" data-testid="meta-fields" data-mode={mode}>
      <div className="kb-fields-grid">
        <FieldShell field="spaceId" label={FIELD_LABEL.spaceId} required error={errors.spaceId}>
          <SelectField
            testId="field-space"
            value={meta.spaceId}
            disabled={disabled}
            placeholder="请选择空间"
            options={[{ label: "请选择空间", value: "" }, ...spaces.map((space) => ({ label: space.name, value: space.id }))]}
            onChange={(value) => onChange({ spaceId: value, categoryId: "" })}
          />
        </FieldShell>

        <FieldShell field="categoryId" label={FIELD_LABEL.categoryId} required error={errors.categoryId}>
          <SelectField
            testId="field-category"
            value={meta.categoryId}
            disabled={disabled || !activeSpace}
            placeholder={activeSpace ? "请选择类别" : "先选择空间"}
            options={[
              { label: activeSpace ? "请选择类别" : "先选择空间", value: "" },
              ...categories.map((category) => ({ label: category.name, value: category.id })),
            ]}
            onChange={(value) => onChange({ categoryId: value })}
          />
        </FieldShell>

        <FieldShell field="ownerId" label={FIELD_LABEL.ownerId} required error={errors.ownerId}>
          <SelectField
            testId="field-owner"
            value={meta.ownerId}
            disabled={disabled}
            placeholder="请选择负责人"
            options={[{ label: "请选择负责人", value: "" }, ...owners.map((owner) => ({ label: owner.name, value: owner.id }))]}
            onChange={(value) => onChange({ ownerId: value })}
          />
        </FieldShell>

        <FieldShell field="visibility" label={FIELD_LABEL.visibility} required error={errors.visibility}>
          <span data-testid="field-visibility">
            <Radio.Group
              name={mode + "-visibility"}
              value={meta.visibility}
              disabled={disabled}
              onChange={(value) => onChange({ visibility: value as Visibility })}
              options={VISIBILITY_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
            />
          </span>
        </FieldShell>

        <FieldShell field="effectiveFrom" label={FIELD_LABEL.effectiveFrom} required error={errors.effectiveFrom}>
          <DateField
            testId="field-from"
            value={meta.effectiveFrom}
            disabled={disabled}
            onChange={(value) => onChange({ effectiveFrom: value })}
          />
        </FieldShell>

        <FieldShell field="effectiveTo" label={FIELD_LABEL.effectiveTo} required error={errors.effectiveTo}>
          <DateField
            testId="field-to"
            value={meta.effectiveTo}
            disabled={disabled}
            onChange={(value) => onChange({ effectiveTo: value })}
          />
        </FieldShell>
      </div>
      <div className="kb-field-note" style={{ color: COLOR_TEXT_MUTED }}>
        可见范围决定会员端能否检索到该文档；截止日期到期后文档自动转入「待复审」。
      </div>
    </div>
  );
}
