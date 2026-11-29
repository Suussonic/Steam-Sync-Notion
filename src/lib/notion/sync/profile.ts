/**
 * The "Profil Steam" page: level, library statistics, bans and recent activity.
 */

import type { Client } from "@notionhq/client";
import type { BlockObjectRequest, RichTextItemRequest } from "@notionhq/client/build/src/api-endpoints";
import type { SteamProfile } from "@/lib/auth/steam-openid";
import {
  minutesToHours,
  type OwnedGame,
  type PlayerBans,
  type PlayerBadgesData,
  type RecentlyPlayedGame,
} from "@/lib/steam/api";
import { batchProcess, notionRetry } from "@/lib/notion/client";

export interface ProfileData {
  profile: SteamProfile;
  steamLevel: number;
  friendCount: number;
  bans: PlayerBans | null;
  ownedGames: OwnedGame[];
  recentGames: RecentlyPlayedGame[];
  playerBadges: PlayerBadgesData | null;
  wishlistCount?: number;
  workshopCount?: number;
  groupsCount?: number;
}

type RichText = RichTextItemRequest[];

const run = (content: string, options: { bold?: boolean; link?: string } = {}): RichTextItemRequest => ({
  type: "text",
  text: { content, ...(options.link ? { link: { url: options.link } } : {}) },
  ...(options.bold ? { annotations: { bold: true } } : {}),
});

const paragraph = (...rich_text: RichText): BlockObjectRequest => ({ type: "paragraph", paragraph: { rich_text } });
const bullet = (...rich_text: RichText): BlockObjectRequest => ({
  type: "bulleted_list_item",
  bulleted_list_item: { rich_text },
});
const heading = (content: string): BlockObjectRequest => ({
  type: "heading_2",
  heading_2: { rich_text: [run(content)], color: "default", is_toggleable: false },
});
const callout = (content: string, color: "blue_background" | "red_background"): BlockObjectRequest => ({
  type: "callout",
  callout: { rich_text: [run(content)], color },
});
const divider = (): BlockObjectRequest => ({ type: "divider", divider: {} });

function buildProfileBlocks(data: ProfileData): BlockObjectRequest[] {
  const { profile, steamLevel, friendCount, bans, ownedGames, recentGames, playerBadges, wishlistCount, workshopCount, groupsCount } = data;

  const totalHours = Math.round(ownedGames.reduce((sum, g) => sum + g.playtime_forever, 0) / 60);
  const neverPlayed = ownedGames.filter((g) => g.playtime_forever === 0).length;
  const syncDate = new Date().toLocaleString("fr-FR", {
    day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  const blocks: BlockObjectRequest[] = [
    callout(`Dernière synchronisation : ${syncDate}`, "blue_background"),
    divider(),
    heading("Profil"),
    paragraph(
      run(profile.personaname, { bold: true }),
      run(` · Niveau ${steamLevel}`),
      ...(friendCount >= 0 ? [run(` · ${friendCount} amis`)] : [])
    ),
    paragraph(run("Voir le profil Steam", { link: profile.profileurl })),
  ];

  if (playerBadges) {
    blocks.push(
      bullet(run(`${playerBadges.player_xp.toLocaleString("fr-FR")} XP · ${playerBadges.badges.length} badges`)),
      bullet(run(`${playerBadges.player_xp_needed_to_level_up.toLocaleString("fr-FR")} XP pour le niveau ${playerBadges.player_level + 1}`))
    );
  }

  blocks.push(
    divider(),
    heading("Bibliothèque"),
    bullet(run(`${ownedGames.length} jeux possédés`)),
    bullet(run(`${totalHours}h de jeu total`)),
    bullet(run(`${neverPlayed} jeux jamais lancés (${Math.round((neverPlayed / Math.max(ownedGames.length, 1)) * 100)}%)`))
  );
  if (wishlistCount) blocks.push(bullet(run(`${wishlistCount} jeux dans la liste de souhaits`)));
  if (workshopCount) blocks.push(bullet(run(`${workshopCount} élément(s) publiés sur le Workshop`)));
  if (groupsCount) blocks.push(bullet(run(`Membre de ${groupsCount} groupe(s) Steam`)));

  if (bans && (bans.VACBanned || bans.NumberOfGameBans > 0)) {
    blocks.push(
      divider(),
      callout(
        [
          bans.VACBanned ? `VAC Ban (${bans.NumberOfVACBans} ban(s), il y a ${bans.DaysSinceLastBan} jours)` : null,
          bans.NumberOfGameBans > 0 ? `${bans.NumberOfGameBans} Game Ban(s)` : null,
        ].filter(Boolean).join(" · "),
        "red_background"
      )
    );
  }

  if (recentGames.length > 0) {
    blocks.push(divider(), heading("Activité récente (14 derniers jours)"));
    for (const game of recentGames) {
      blocks.push(
        bullet(
          run(game.name, { link: `https://store.steampowered.com/app/${game.appid}` }),
          run(` — ${minutesToHours(game.playtime_2weeks)}h`)
        )
      );
    }
  }

  return blocks;
}

/** Replaces the content of the profile page (databases and sub-pages are kept). */
export async function updateProfilePage(notion: Client, pageId: string, data: ProfileData): Promise<void> {
  const children = await notionRetry(() => notion.blocks.children.list({ block_id: pageId, page_size: 100 }));
  const stale = children.results.filter((b) => {
    const type = (b as { type?: string }).type;
    return type !== "child_database" && type !== "child_page";
  });
  await batchProcess(stale, 5, 1200, async (block) => {
    await notionRetry(() => notion.blocks.delete({ block_id: block.id }));
  });

  // Notion accepts at most 100 blocks per request
  const blocks = buildProfileBlocks(data);
  for (let i = 0; i < blocks.length; i += 100) {
    await notionRetry(
      () => notion.blocks.children.append({ block_id: pageId, children: blocks.slice(i, i + 100) }),
      { write: true }
    );
  }
}
