import Decimal from "decimal.js";

export type GroupNode = {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  ownershipPct: string;
  method: "full" | "proportional" | "equity";
  functionalCurrency: string;
  country: string;
  active: boolean;
};

export type GroupTreeNode<T extends GroupNode = GroupNode> = T & {
  depth: number;
  /** Group's effective ownership, as a percentage (0-100), multiplied down the chain */
  effectivePct: Decimal;
  children: GroupTreeNode<T>[];
};

/** Builds the ownership tree and computes effective % for every entity. Throws on cycles. */
export function buildGroupTree<T extends GroupNode>(nodes: T[]): GroupTreeNode<T>[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenOf = new Map<string | null, T[]>();
  for (const n of nodes) {
    const key = n.parentId && byId.has(n.parentId) ? n.parentId : null;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), n]);
  }

  const visited = new Set<string>();
  const build = (n: T, depth: number, parentEffective: Decimal): GroupTreeNode<T> => {
    if (visited.has(n.id)) throw new Error(`Ownership cycle detected at ${n.code}`);
    visited.add(n.id);
    const effectivePct =
      depth === 0 ? new Decimal(100) : parentEffective.mul(new Decimal(n.ownershipPct)).div(100);
    const kids = (childrenOf.get(n.id) ?? []).sort((a, b) => a.code.localeCompare(b.code));
    return {
      ...n,
      depth,
      effectivePct,
      children: kids.map((k) => build(k, depth + 1, effectivePct)),
    };
  };

  const roots = (childrenOf.get(null) ?? []).sort((a, b) => a.code.localeCompare(b.code));
  const tree = roots.map((r) => build(r, 0, new Decimal(100)));
  if (visited.size !== nodes.length) throw new Error("Ownership cycle detected");
  return tree;
}

export function flattenTree<T extends GroupNode>(tree: GroupTreeNode<T>[]): GroupTreeNode<T>[] {
  return tree.flatMap((n) => [n, ...flattenTree(n.children)]);
}

/** True if `candidateParentId` is `entityId` itself or one of its descendants. */
export function wouldCreateCycle(nodes: GroupNode[], entityId: string, candidateParentId: string) {
  let cursor: string | null = candidateParentId;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  while (cursor) {
    if (cursor === entityId) return true;
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}
