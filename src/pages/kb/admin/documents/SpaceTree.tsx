import { useMemo } from "react";
import { Tree } from "tdesign-react";
import type { SpaceNode } from "../../../../types";
import { COLOR_TEXT_MUTED, COLOR_TEXT_SECONDARY } from "../../../../theme";

export interface SpaceTreeProps {
  spaces: SpaceNode[];
  activeSpaceId: string;
  activeCategoryId: string | null;
  onSelectSpace: (spaceId: string) => void;
  onSelectCategory: (spaceId: string, categoryId: string | null) => void;
}

/** 树节点的原始数据：把空间的 id/名称/文档数、类别的父子关系一起带进 TDesign Tree 的 data。 */
interface SpaceTreeNode {
  value: string;
  label: string;
  kind: "space" | "category";
  spaceId: string;
  categoryId?: string;
  docCount: number;
  children?: SpaceTreeNode[];
}

/**
 * 左树两级：space > category。
 * 控件是 TDesign 的 Tree（不是 ul + 原生 button）：折叠/展开、层级缩进、行悬停都由组件负责，
 * 我们只提供数据与 label 渲染，并在 label 里挂 data-testid / data-space-id，供测试与截图脚本定位。
 */
export function SpaceTree({ spaces, activeSpaceId, activeCategoryId, onSelectSpace, onSelectCategory }: SpaceTreeProps) {
  const total = useMemo(() => spaces.reduce((sum, space) => sum + space.categories.length, 0), [spaces]);

  const data = useMemo<SpaceTreeNode[]>(() => {
    return spaces.map((space) => ({
      value: space.id,
      label: space.name,
      kind: "space" as const,
      spaceId: space.id,
      docCount: space.docCount,
      children: space.categories.map((category) => ({
        value: category.id,
        label: category.name,
        kind: "category" as const,
        spaceId: space.id,
        categoryId: category.id,
        docCount: category.docCount,
      })),
    }));
  }, [spaces]);

  const actived = activeCategoryId ? [activeCategoryId] : activeSpaceId ? [activeSpaceId] : [];

  return (
    <nav className="kb-tree" data-testid="space-tree" aria-label="知识空间与类别">
      <div className="kb-tree-head">
        <span className="kb-tree-title">知识空间</span>
        <span className="kb-tree-meta" data-testid="tree-meta">
          {spaces.length} 个空间 · {total} 个类别
        </span>
      </div>
      <Tree
        className="kb-tree-control"
        data-testid="space-tree-control"
        data={data}
        hover
        activable
        expandAll
        actived={actived}
        expandOnClickNode
        transition={false}
        label={(node) => {
          const item = node.data as unknown as SpaceTreeNode;
          if (item.kind === "category") {
            return (
              <span
                className="kb-tree-cat"
                data-testid={"category-node-" + item.value}
                data-category-id={item.categoryId}
                data-parent-space={item.spaceId}
              >
                <span className="kb-tree-cat-name">{item.label}</span>
                <span className="kb-tree-cat-count">{item.docCount}</span>
              </span>
            );
          }
          return (
            <span className="kb-tree-space" data-testid={"space-node-" + item.value} data-space-id={item.spaceId}>
              <span className="kb-tree-space-name">{item.label}</span>
              <span className="kb-tree-space-count">{item.docCount}</span>
            </span>
          );
        }}
        onClick={(context) => {
          const item = (context.node?.data ?? null) as unknown as SpaceTreeNode | null;
          if (!item) return;
          if (item.kind === "category" && item.categoryId) {
            onSelectCategory(item.spaceId, item.categoryId);
            return;
          }
          onSelectSpace(item.spaceId);
        }}
      />
      <div className="kb-tree-foot" style={{ color: COLOR_TEXT_MUTED }}>
        <span style={{ color: COLOR_TEXT_SECONDARY }}>提示</span>：类别归属由空间管理，切换空间会清空类别筛选并回到第 1 页。
      </div>
    </nav>
  );
}