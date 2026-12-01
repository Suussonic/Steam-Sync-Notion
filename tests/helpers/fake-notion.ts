/**
 * In-memory stand-in for the Notion client: just enough of the pages, data sources and blocks
 * endpoints for the sync helpers, with counters to assert how many writes were made.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Client } from "@notionhq/client";

type Props = Record<string, any>;

/** Turns the value sent in a request into the shape Notion returns when reading the page back. */
function stored(props: Props): Props {
  const result: Props = {};
  for (const [name, value] of Object.entries(props)) {
    const type = Object.keys(value)[0];
    const content = value[type];
    if (type === "title" || type === "rich_text") {
      result[name] = { type, [type]: content.map((t: any) => ({ plain_text: t.text.content })) };
    } else {
      result[name] = { type, [type]: content };
    }
  }
  return result;
}

export interface FakeNotion {
  notion: Client;
  pages: any[];
  blocks: Map<string, any[]>;
  counts: { create: number; update: number; append: number; remove: number };
}

export function createFakeNotion(): FakeNotion {
  const pages: any[] = [];
  const blocks = new Map<string, any[]>();
  const counts = { create: 0, update: 0, append: 0, remove: 0 };
  let nextId = 1;

  const notion = {
    dataSources: {
      query: async () => ({ results: pages, has_more: false, next_cursor: null }),
    },
    pages: {
      create: async ({ properties, cover, icon }: any) => {
        counts.create++;
        const page = {
          object: "page",
          id: `page-${nextId++}`,
          properties: stored(properties),
          cover: cover ?? null,
          icon: icon ?? null,
        };
        pages.push(page);
        return page;
      },
      update: async ({ page_id, properties, cover }: any) => {
        counts.update++;
        const page = pages.find((p) => p.id === page_id);
        Object.assign(page.properties, stored(properties ?? {}));
        if (cover) page.cover = cover;
        return page;
      },
    },
    blocks: {
      children: {
        list: async ({ block_id }: any) => ({ results: blocks.get(block_id) ?? [], has_more: false, next_cursor: null }),
        append: async ({ block_id, children }: any) => {
          counts.append++;
          const list = blocks.get(block_id) ?? [];
          list.push(...children.map((child: any) => ({ id: `block-${nextId++}`, ...child })));
          blocks.set(block_id, list);
          return { results: [] };
        },
      },
      delete: async ({ block_id }: any) => {
        counts.remove++;
        for (const [parent, list] of blocks) blocks.set(parent, list.filter((b) => b.id !== block_id));
        return {};
      },
    },
  } as unknown as Client;

  return { notion, pages, blocks, counts };
}
