import { useMemo, useState } from "react";
import type { SpaceNode } from "../../../../types";
import { COLOR_TEXT_MUTED, COLOR_TEXT_SECONDARY } from "../../../../theme";

export interface SpaceTreeProps {
  spaces: SpaceNode[];
  activeSpaceId: string;
  activeCategoryId: string | null;
  onSelectSpace: (spaceId: string) => void;
  onSelectCategory: (spaceId: string, categoryId: string | null) => void;
}

/**
 * 左树两级：space > category。空间节点可点（全空间文档），类别节点可点（仅该类别）。
 * 只有一级树不满足需求，这里两级都渲染，并在空间行显示类别数、类别行显示文档数。
 */
export function SpaceTree({ spaces, activeSpaceId, activeCategoryId, onSelectSpace, onSelectCategory }: SpaceTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const total = useMemo(() => spaces.reduce((sum, space) => sum + space.categories.length, 0), [spaces]);

  return (
    <nav className="kb-tree" data-testid="space-tree" aria-label="知识空间与类别">
      <div className="kb-tree-head">
        <span className="kb-tree-title">知识空间</span>
        <span className="kb-tree-meta" data-testid="tree-meta">
          {spaces.length} 个空间 · {total} 个类别
        </span>
      </div>
      <ul className="kb-tree-list" role="tree">
        {spaces.map((space) => {
          const isCollapsed = collapsed[space.id] === true;
          const spaceActive = space.id === activeSpaceId;
          return (
            <li key={space.id} role="treeitem" aria-expanded={!isCollapsed}>
              <div className={"kb-tree-space" + (spaceActive ? " is-active" : "")}>
                <button
                  type="button"
                  className="kb-tree-caret"
                  aria-label={(isCollapsed ? "展开" : "收起") + space.name}
                  onClick={() => setCollapsed((prev) => ({ ...prev, [space.id]: !isCollapsed }))}
                >
                  <span aria-hidden="true">{isCollapsed ? "+" : "−"}</span>
                </button>
                <button
                  type="button"
                  className="kb-tree-space-btn"
                  data-testid={"space-node-" + space.id}
                  data-space-id={space.id}
                  aria-current={spaceActive ? "true" : undefined}
                  onClick={() => onSelectSpace(space.id)}
                >
                  <span className="kb-tree-space-name">{space.name}</span>
                  <span className="kb-tree-space-count">{space.docCount}</span>
                </button>
              </div>
              {!isCollapsed && (
                <ul className="kb-tree-children" role="group">
                  {space.categories.map((category) => {
                    const catActive = activeCategoryId === category.id;
                    return (
                      <li key={category.id} role="treeitem">
                        <button
                          type="button"
                          className={"kb-tree-cat-btn" + (catActive ? " is-active" : "")}
                          data-testid={"category-node-" + category.id}
                          data-category-id={category.id}
                          data-parent-space={space.id}
                          aria-current={catActive ? "true" : undefined}
                          onClick={() => onSelectCategory(space.id, category.id)}
                        >
                          <span className="kb-tree-cat-name">{category.name}</span>
                          <span className="kb-tree-cat-count">{category.docCount}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="kb-tree-foot" style={{ color: COLOR_TEXT_MUTED }}>
        <span style={{ color: COLOR_TEXT_SECONDARY }}>提示</span>：类别归属由空间管理，切换空间会清空类别筛选并回到第 1 页。
      </div>
    </nav>
  );
}
