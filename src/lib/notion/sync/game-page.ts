/**
 * Body blocks of a game page: the image gallery, and the clean-up of the DLC list that older
 * versions wrote there (the inline DLC table replaces it).
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest } from "@notionhq/client/build/src/api-endpoints";
import type { AppDetails } from "@/lib/steam/api";
import type { ImageKind } from "@/lib/steam/images";
import { notionRetry } from "@/lib/notion/client";

const GALLERY_HEADING = "Galerie";
/** Heading older versions wrote above their DLC bullet list, e.g. "DLC (0 possédé / 6 au total)". */
const LEGACY_DLC_HEADING = /^DLC \(\d+ possédés? \/ \d+ au total\)$/;
const STEAM_APP_LINK = "https://store.steampowered.com/app/";
/** Image kinds shown in the gallery, in display order (only the ones that exist for the game). */
const GALLERY_KINDS: ImageKind[] = ["hero", "portrait", "header", "capsule", "capsule-small", "logo", "icon", "background"];
const MAX_SCREENSHOTS = 8;

const heading = (content: string): BlockObjectRequest => ({
  type: "heading_3",
  heading_3: { rich_text: [{ type: "text", text: { content } }], color: "default", is_toggleable: false },
});

const imageBlock = (url: string): BlockObjectRequest => ({
  type: "image",
  image: { type: "external", external: { url } },
});

/** Gallery of a game: the verified images, then the store screenshots. */
export function buildGameImageBlocks(
  images: Partial<Record<ImageKind, string>>,
  store?: AppDetails
): BlockObjectRequest[] {
  const blocks: BlockObjectRequest[] = [heading(GALLERY_HEADING)];

  const seen = new Set<string>();
  for (const kind of GALLERY_KINDS) {
    const url = images[kind];
    if (!url || seen.has(url)) continue;
    seen.add(url);
    blocks.push(imageBlock(url));
  }

  for (const screenshot of store?.screenshots?.slice(0, MAX_SCREENSHOTS) ?? []) {
    blocks.push(imageBlock(screenshot.path_full));
  }
  return blocks;
}

/** Replaces the gallery section of an existing game page by the current asset set. */
export async function replaceGalleryBlocks(
  notion: Client,
  pageId: string,
  images: Partial<Record<ImageKind, string>>,
  store: AppDetails | undefined
): Promise<void> {
  const { results } = await notionRetry(() =>
    notion.blocks.children.list({ block_id: pageId, page_size: 100 })
  );

  // The gallery is the "Galerie" heading followed by its images
  let inGallery = false;
  const toDelete: string[] = [];
  for (const block of results) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = block as any;
    if (b.type === "heading_3") {
      const text: string = b.heading_3?.rich_text?.[0]?.plain_text ?? "";
      if (text === GALLERY_HEADING) {
        inGallery = true;
        toDelete.push(b.id);
        continue;
      }
      if (inGallery) break;
    }
    if (inGallery) {
      if (b.type === "image") toDelete.push(b.id);
      else break;
    }
  }

  for (const blockId of toDelete) {
    await notionRetry(() => notion.blocks.delete({ block_id: blockId })).catch(() => undefined);
  }

  await notionRetry(
    () => notion.blocks.children.append({ block_id: pageId, children: buildGameImageBlocks(images, store) }),
    { write: true }
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const richTextOf = (block: any): any[] => block[block.type]?.rich_text ?? [];
const plainText = (block: any): string => richTextOf(block).map((t) => t.plain_text).join("");
const linksToSteamApp = (block: any): boolean =>
  richTextOf(block).some((t) => String(t.href ?? t.text?.link?.url ?? "").startsWith(STEAM_APP_LINK));
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Deletes the DLC list that older versions wrote in the page body: the heading
 * "DLC (x possédés / y au total)" and the bullets under it that link to the Steam store.
 * Nothing else is touched. Returns true when blocks were deleted.
 */
export async function removeLegacyDlcList(notion: Client, pageId: string): Promise<boolean> {
  const doomed: string[] = [];
  let inList = false;
  let cursor: string | undefined;

  scan: do {
    const res = await notionRetry(() =>
      notion.blocks.children.list({ block_id: pageId, page_size: 100, start_cursor: cursor })
    );
    for (const block of res.results) {
      if (!("type" in block)) continue;
      if (!inList) {
        if (block.type === "heading_3" && LEGACY_DLC_HEADING.test(plainText(block))) {
          inList = true;
          doomed.push(block.id);
        }
      } else if (block.type === "bulleted_list_item" && linksToSteamApp(block)) {
        doomed.push(block.id);
      } else {
        break scan;
      }
    }
    cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
  } while (cursor);

  for (const id of doomed) {
    await notionRetry(() => notion.blocks.delete({ block_id: id })).catch(() => undefined);
  }
  return doomed.length > 0;
}
