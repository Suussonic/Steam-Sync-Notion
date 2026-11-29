/**
 * Notion blocks for list results (cards, badges, achievements, Points Shop items…),
 * shared by the inline `/steam` lines and the "Commandes Steam" database rows.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest } from "@notionhq/client/build/src/api-endpoints";
import type { CommandItem, CommandResult } from "@/lib/steam/commands";
import { notionRetry } from "@/lib/notion/client";

const GALLERY_COLUMNS = 3;
const MAX_BLOCKS_PER_REQUEST = 100;

const richText = (content: string, bold = false) => ({
  type: "text" as const,
  text: { content: content.slice(0, 1900) },
  ...(bold ? { annotations: { bold: true } } : {}),
});

function caption(item: CommandItem): string {
  return [item.name, ...(item.details ?? [])].join(" · ");
}

/** Large images in rows of three, each with its name and facts as caption. */
function galleryBlocks(items: CommandItem[]): BlockObjectRequest[] {
  const blocks: BlockObjectRequest[] = [];
  for (let i = 0; i < items.length; i += GALLERY_COLUMNS) {
    const row = items.slice(i, i + GALLERY_COLUMNS);
    const columns = row.map((item) => ({
      type: "column" as const,
      column: {
        children: [
          item.imageUrl
            ? {
                type: "image" as const,
                image: {
                  type: "external" as const,
                  external: { url: item.imageUrl },
                  caption: [richText(caption(item))],
                },
              }
            : { type: "paragraph" as const, paragraph: { rich_text: [richText(caption(item), true)] } },
        ],
      },
    }));
    // A column list needs at least two columns: pad a lone last item with an empty column
    while (columns.length < 2) {
      columns.push({ type: "column" as const, column: { children: [{ type: "paragraph" as const, paragraph: { rich_text: [] } } as never] } });
    }
    blocks.push({ type: "column_list", column_list: { children: columns as never } });
  }
  return blocks;
}

/** One block per entry: a callout with the entry image as icon, or a plain quote when it has none. */
function listBlocks(items: CommandItem[]): BlockObjectRequest[] {
  return items.map((item): BlockObjectRequest => {
    const lines = [item.description, (item.details ?? []).join(" · ")].filter(Boolean).join("\n");
    const rich_text = [richText(item.name, true), ...(lines ? [richText(`\n${lines}`)] : [])];
    return item.imageUrl
      ? {
          type: "callout",
          callout: { icon: { type: "external", external: { url: item.imageUrl } }, color: "gray_background", rich_text },
        }
      : { type: "quote", quote: { color: "gray_background", rich_text } };
  });
}

/** Items grouped under a heading per group, laid out as gallery or list. */
export function buildItemBlocks(result: CommandResult): BlockObjectRequest[] {
  const items = result.items ?? [];
  if (items.length === 0) return [];

  const groups = new Map<string, CommandItem[]>();
  for (const item of items) {
    const key = item.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  const blocks: BlockObjectRequest[] = [];
  for (const [group, groupItems] of groups) {
    if (group) {
      blocks.push({
        type: "heading_3",
        heading_3: { rich_text: [richText(`${group} (${groupItems.length})`)] },
      });
    }
    blocks.push(...(result.layout === "gallery" ? galleryBlocks(groupItems) : listBlocks(groupItems)));
  }
  return blocks;
}

/**
 * Inserts blocks right after `afterBlockId` (or at the end of the parent), 100 per request.
 * Chunks are inserted last-to-first at the same anchor so the final order is correct.
 */
export async function insertBlocks(
  notion: Client,
  parentId: string,
  blocks: BlockObjectRequest[],
  afterBlockId?: string
): Promise<void> {
  const chunks: BlockObjectRequest[][] = [];
  for (let i = 0; i < blocks.length; i += MAX_BLOCKS_PER_REQUEST) chunks.push(blocks.slice(i, i + MAX_BLOCKS_PER_REQUEST));

  const ordered = afterBlockId ? chunks.reverse() : chunks;
  for (const children of ordered) {
    await notionRetry(() =>
      notion.blocks.children.append({
        block_id: parentId,
        children,
        ...(afterBlockId ? { position: { type: "after_block" as const, after_block: { id: afterBlockId } } } : {}),
      })
    );
  }
}
