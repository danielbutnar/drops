"use client";

import clsx from "clsx";
import Link from "next/link";
import { Avatar, formatCount } from "@/components/ui/Bits";
import { Stamp } from "@/components/ui/Stamp";
import { EmptyState, SkeletonRows } from "@/components/ui/States";
import { entryText } from "@/drops/registry";
import { useRemixTree } from "@/lib/api/feed";
import type { DropWithOwner, EntryWithAuthor } from "@/lib/types";

const MAX_INDENT = 3;
const MAX_NODES = 40;

/**
 * The whole remix tree this entry belongs to: root first, each remix indented under its parent
 * (20 px per generation, three levels, deeper ones keep their "gen N" label). The path from the
 * root to this entry is marked; this entry is highlighted.
 */
export function RemixTree({ drop, entry, canRemix }: { drop: DropWithOwner; entry: EntryWithAuthor; canRemix: boolean }) {
  const rootId = entry.root_id ?? entry.id;
  const tree = useRemixTree(rootId);
  const nodes = tree.data ?? [];
  const byParent = new Map<string, EntryWithAuthor[]>();
  for (const node of nodes) {
    if (!node.parent_id) continue;
    const list = byParent.get(node.parent_id) ?? [];
    list.push(node);
    byParent.set(node.parent_id, list);
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const path = new Set<string>();
  for (let cursor: EntryWithAuthor | undefined = entry; cursor; cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined) {
    path.add(cursor.id);
    if (path.size > 64) break;
  }
  const generations = nodes.reduce((max, n) => Math.max(max, n.generation), 0) + 1;
  const root = byId.get(rootId);
  const direct = byParent.get(entry.id)?.length ?? 0;

  const rows: { node: EntryWithAuthor; depth: number }[] = [];
  const walk = (node: EntryWithAuthor, depth: number) => {
    if (rows.length >= MAX_NODES) return;
    rows.push({ node, depth });
    for (const child of byParent.get(node.id) ?? []) walk(child, depth + 1);
  };
  if (root) walk(root, 0);
  const hidden = Math.max(nodes.length - rows.length, 0);

  return (
    <section aria-label="Remix tree" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-title">{generations >= 3 ? "Remix tree" : "Remixes"}</h2>
        {nodes.length > 1 ? <span className="nums text-caption text-ink-2">{generations} generations &middot; {nodes.length} entries</span> : null}
      </div>
      {tree.isLoading ? <SkeletonRows rows={2} /> : nodes.length <= 1 ? (
        <EmptyState title="No remixes yet" body={canRemix ? "Take it somewhere new. The original author stays in the credits." : "Remixing is closed for this Drop."} />
      ) : (
        <>
          <ol data-testid="remix-tree" className="flex flex-col gap-1.5 rounded-card bg-surface p-3 shadow-1">
            {rows.map(({ node, depth }) => {
              const self = node.id === entry.id;
              const onPath = path.has(node.id);
              const indent = Math.min(depth, MAX_INDENT);
              const winner = drop.winner_entry_id === node.id;
              return (
                <li key={node.id} style={{ paddingLeft: indent * 20 }} className="relative">
                  {depth > 0 ? <span aria-hidden className={clsx("absolute top-0 h-1/2 w-3 rounded-bl-well border-b-[1.5px] border-l-[1.5px]", onPath ? "border-ink" : "border-ink-3")} style={{ left: indent * 20 - 12 }} /> : null}
                  <Link href={`/e/${node.id}`} aria-current={self ? "page" : undefined} data-testid="remix-tree-node"
                    className={clsx("flex min-h-12 items-center gap-2.5 rounded-field px-2 py-1.5", self ? "bg-ink text-surface" : onPath ? "bg-sunken" : "active:bg-sunken")}>
                    <Avatar name={node.author.display_name} avatar={node.author.avatar} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className={clsx("block truncate text-caption", self ? "text-surface" : "text-ink-2")}>
                        @{node.author.handle} &middot; {node.generation === 0 ? "original" : `gen ${node.generation}`}{self ? " · this one" : ""}
                      </span>
                      <span className="block truncate font-serif text-[1rem] leading-5">{entryText(drop.type, node.payload)}</span>
                    </span>
                    {winner && drop.status === "made_real" ? <Stamp size={28} className={self ? "text-surface" : undefined} /> : null}
                    <span className="nums shrink-0 text-chip">{formatCount(node.votes_count)} <span className="font-medium opacity-80">{node.votes_count === 1 ? "vote" : "votes"}</span></span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <p className="text-caption text-ink-2">
            {direct > 0 ? `${direct} direct ${direct === 1 ? "remix" : "remixes"} of this one. ` : ""}
            {hidden > 0 ? `+ ${hidden} more in this tree.` : ""}
          </p>
        </>
      )}
    </section>
  );
}
