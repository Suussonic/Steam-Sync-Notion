/**
 * Steam Store tags: the table that turns a tag id into its name in the user's language.
 * `IStoreService/GetTagList` needs neither an API key nor a Steam login; the ids of each
 * game come with the batch store request (see `StoreItem.tagIds`).
 */

import { cached, DAY } from "@/lib/infra/cache";
import { fetchJson } from "@/lib/infra/http";

const TAG_LIST_URL = "https://api.steampowered.com/IStoreService/GetTagList/v1/";
const TAG_LIST_TTL = 7 * DAY;

interface TagListResponse {
  response?: { tags?: Array<{ tagid: number; name: string }> };
}

/** Tag id to display name for a Steam language. Empty when Steam cannot be reached (tags are then skipped). */
export async function getTagNames(language: string): Promise<Map<number, string>> {
  const tags = await cached<Array<{ tagid: number; name: string }> | null>(
    `tag-list:${language}`,
    TAG_LIST_TTL,
    async () => {
      const data = await fetchJson<TagListResponse>(`${TAG_LIST_URL}?language=${encodeURIComponent(language)}`);
      return data?.response?.tags?.length ? data.response.tags : null;
    }
  );
  return new Map((tags ?? []).map((tag) => [tag.tagid, tag.name]));
}
