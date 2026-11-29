/**
 * Friends: profile summaries and the "Amis" database.
 */

import type { Client } from "@notionhq/client";
import { getPersonaStateLabel, getPlayerSummaries, type SteamFriend, type SteamPlayerSummary } from "@/lib/steam/api";
import { sleep } from "@/lib/infra/http";
import { isoDate, richText, textProperty, titleText, upsertPages } from "@/lib/notion/sync/upsert";

export type EnrichedFriend = SteamFriend & SteamPlayerSummary;

/** Adds the public profile (name, avatar, status...) to each friend, 100 per request. */
export async function enrichFriends(friends: SteamFriend[]): Promise<EnrichedFriend[]> {
  const BATCH_SIZE = 100;
  const result: EnrichedFriend[] = [];

  for (let i = 0; i < friends.length; i += BATCH_SIZE) {
    const batch = friends.slice(i, i + BATCH_SIZE);
    const summaries = new Map((await getPlayerSummaries(batch.map((f) => f.steamid))).map((s) => [s.steamid, s]));
    for (const friend of batch) {
      const summary = summaries.get(friend.steamid);
      if (summary) result.push({ ...friend, ...summary });
    }
    if (i + BATCH_SIZE < friends.length) await sleep(500);
  }
  return result;
}

export async function syncFriends(
  notion: Client,
  dbId: string,
  friends: EnrichedFriend[],
  onProgress: (msg: string) => void
): Promise<number> {
  const synced = await upsertPages({
    notion,
    dbId,
    items: friends,
    existingKey: (page) => textProperty(page, "Steam ID") || undefined,
    keyOf: (friend) => friend.steamid,
    build: (friend) => {
      const friendSince = isoDate(friend.friend_since);
      const lastLogoff = isoDate(friend.lastlogoff);
      const accountCreated = isoDate(friend.timecreated);
      return {
        properties: {
          Pseudo: titleText(friend.personaname ?? `Steam ${friend.steamid}`),
          "Steam ID": richText(friend.steamid),
          Profil: { url: friend.profileurl },
          Statut: { select: { name: getPersonaStateLabel(friend.personastate ?? 0) } },
          ...(friend.loccountrycode ? { Pays: richText(friend.loccountrycode) } : {}),
          ...(friend.realname ? { "Nom réel": richText(friend.realname) } : {}),
          ...(friendSince ? { "Ami depuis": { date: { start: friendSince } } } : {}),
          ...(lastLogoff ? { "Dernière connexion": { date: { start: lastLogoff } } } : {}),
          ...(accountCreated ? { "Compte créé le": { date: { start: accountCreated } } } : {}),
        },
        cover: friend.avatarfull || null,
        icon: friend.avatarfull || null,
      };
    },
  });

  onProgress(`${synced} amis synchronisés.`);
  return synced;
}
