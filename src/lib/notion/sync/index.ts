/**
 * Steam to Notion synchronisation engine.
 *
 * Creates (or refreshes) the following structure in the user's Notion workspace:
 *
 *   Steam Sync Notion              main page
 *   |- Profil Steam                page with statistics blocks
 *   |- Bibliothèque Steam          database: one row per owned game
 *   |- Succès                      database: unlocked achievements
 *   |- Liste de souhaits           database: wishlist
 *   |- Amis                        database: friends
 *   |- Badges Steam                database: badges and trading cards
 *   |- Inventaire Steam            database: inventory items
 *   |- Workshop Steam              database: published Workshop items
 *   |- Groupes Steam               database: group memberships
 *   |- Statistiques                database: per-game statistics
 *   |- Objets de Communauté Steam  database: cards, backgrounds, emoticons...
 *   '- Commandes Steam             database: "gamename:cyberpunk header" style commands
 *
 * The run is split in three phases: collect (./steam-data.ts), scaffold (./scaffold.ts and
 * ./schemas.ts), then one writer module per database.
 */

import type { SteamProfile } from "@/lib/auth/steam-openid";
import { resolveSyncConfig, storeLocaleOf, type NotionSyncConfig } from "@/lib/config/sync-config";
import { priceNumberFormat } from "@/lib/config/store-locale";
import { ensureReleaseViews } from "@/lib/notion/sync/views";
import { closeSyncLog, initSyncLog, syncLog } from "@/lib/infra/logger";
import type { CommunityItem } from "@/lib/steam/api";
import { createNotionClient } from "@/lib/notion/client";
import {
  COMMANDS_DB_TITLE,
  buildCommandsDbSchema,
  runNotionCommands,
  seedExampleCommands,
} from "@/lib/notion/commands/database";
import { syncAchievements } from "@/lib/notion/sync/achievements";
import { syncBadges } from "@/lib/notion/sync/badges";
import { syncGroups, syncInventory, syncStats, syncWorkshop } from "@/lib/notion/sync/collections";
import { syncCommunityItems } from "@/lib/notion/sync/community";
import { syncFriends } from "@/lib/notion/sync/friends";
import { syncGames } from "@/lib/notion/sync/library";
import { updateProfilePage } from "@/lib/notion/sync/profile";
import {
  findOrCreateDatabase,
  findOrCreateMainPage,
  findOrCreateProfilePage,
} from "@/lib/notion/sync/scaffold";
import {
  buildAchievementsDbSchema,
  buildBadgesDbSchema,
  buildCommunityItemsDbSchema,
  buildFriendsDbSchema,
  buildGroupsDbSchema,
  buildInventoryDbSchema,
  buildLibraryDbSchema,
  buildStatsDbSchema,
  buildWishlistDbSchema,
  buildWorkshopDbSchema,
} from "@/lib/notion/sync/schemas";
import { collectSteamData } from "@/lib/notion/sync/steam-data";
import { syncWishlist } from "@/lib/notion/sync/wishlist";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface SyncOptions {
  notionToken: string;
  steamId: string;
  steamProfile: SteamProfile;
  /** Ids persisted from a previous sync (fast update path). */
  existingPageId?: string;
  existingLibraryDbId?: string;
  existingAchievementsDbId?: string;
  existingProfilePageId?: string;
  existingWishlistDbId?: string;
  existingFriendsDbId?: string;
  existingBadgesDbId?: string;
  existingInventoryDbId?: string;
  existingWorkshopDbId?: string;
  existingGroupsDbId?: string;
  existingStatsDbId?: string;
  existingCommunityItemsDbId?: string;
  existingCommandsDbId?: string;
  onProgress?: (message: string) => void;
  /** Per-user sync configuration; missing sections fall back to the defaults. */
  config?: NotionSyncConfig;
  /**
   * Time budget (epoch milliseconds) of a scheduled run. Once it has passed, no new game is
   * written and the remaining sections are skipped: the result is `partial` and the next run resumes.
   */
  deadline?: number;
}

export interface SyncResult {
  success: boolean;
  /** The time budget ran out before everything was written. */
  partial?: boolean;
  pageId?: string;
  pageUrl?: string;
  libraryDbId?: string;
  achievementsDbId?: string;
  wishlistDbId?: string;
  friendsDbId?: string;
  badgesDbId?: string;
  inventoryDbId?: string;
  workshopDbId?: string;
  groupsDbId?: string;
  statsDbId?: string;
  profilePageId?: string;
  gamesCount?: number;
  achievementsCount?: number;
  wishlistCount?: number;
  friendsCount?: number;
  badgesCount?: number;
  inventoryCount?: number;
  workshopCount?: number;
  groupsCount?: number;
  statsCount?: number;
  communityItemsCount?: number;
  communityItemsDbId?: string;
  commandsDbId?: string;
  commandsCount?: number;
  error?: string;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export async function syncSteamToNotion(options: SyncOptions): Promise<SyncResult> {
  const { notionToken, steamId, steamProfile, existingProfilePageId, existingCommandsDbId, onProgress } = options;
  const cfg = resolveSyncConfig(options.config);

  const notion = createNotionClient(notionToken);
  initSyncLog();
  syncLog(`Synchronisation démarrée (SteamID se terminant par ${steamId.slice(-4)})`);
  const report = (msg: string) => {
    syncLog(`[Progress] ${msg}`);
    onProgress?.(msg);
  };

  try {
    // Phase 1: everything Steam has to say, before touching Notion
    const data = await collectSteamData(steamId, cfg, report);
    const { ownedGames } = data;

    // Phase 2: Notion scaffolding
    report("Préparation de la structure Notion...");
    const priceFormat = priceNumberFormat(cfg.store.country);
    const mainPage = await findOrCreateMainPage(notion, options.existingPageId);

    const database = (enabled: boolean, existing: string | undefined, title: string, schema: Record<string, unknown>) =>
      enabled
        ? findOrCreateDatabase(notion, mainPage.id, existing, title, schema)
        : Promise.resolve(existing ?? "");

    const [
      libraryDbId,
      achievementsDbId,
      wishlistDbId,
      friendsDbId,
      badgesDbId,
      inventoryDbId,
      workshopDbId,
      groupsDbId,
      statsDbId,
      communityItemsDbId,
      commandsDbId,
    ] = await Promise.all([
      database(cfg.library.enabled, options.existingLibraryDbId, "Bibliothèque Steam", buildLibraryDbSchema(priceFormat)),
      database(cfg.achievements.enabled, options.existingAchievementsDbId, "Succès", buildAchievementsDbSchema()),
      database(cfg.wishlist.enabled, options.existingWishlistDbId, "Liste de souhaits", buildWishlistDbSchema(priceFormat)),
      database(cfg.friends.enabled, options.existingFriendsDbId, "Amis", buildFriendsDbSchema()),
      database(cfg.badges.enabled, options.existingBadgesDbId, "Badges Steam", buildBadgesDbSchema()),
      database(cfg.inventory.enabled, options.existingInventoryDbId, "Inventaire Steam", buildInventoryDbSchema()),
      database(cfg.workshop.enabled, options.existingWorkshopDbId, "Workshop Steam", buildWorkshopDbSchema()),
      database(cfg.groups.enabled, options.existingGroupsDbId, "Groupes Steam", buildGroupsDbSchema()),
      database(cfg.stats.enabled, options.existingStatsDbId, "Statistiques", buildStatsDbSchema()),
      database(
        cfg.communityItems.enabled,
        options.existingCommunityItemsDbId,
        "Objets de Communauté Steam",
        buildCommunityItemsDbSchema()
      ),
      database(cfg.commands.enabled, existingCommandsDbId, COMMANDS_DB_TITLE, buildCommandsDbSchema()),
    ]);

    // Release reminders: filtered views of the wishlist (Notion cannot set a reminder on a date)
    if (cfg.wishlist.enabled && cfg.wishlist.releaseViews) await ensureReleaseViews(notion, wishlistDbId);

    // Phase 3: write each database
    // A scheduled run has a time budget: when it is spent, what is left waits for the next run
    let partial = false;
    const outOfTime = () => {
      if (options.deadline !== undefined && Date.now() > options.deadline) partial = true;
      return partial;
    };

    let gamesCount = 0;
    if (cfg.library.enabled) {
      report("Synchronisation de la bibliothèque...");
      gamesCount = await syncGames(
        notion,
        libraryDbId,
        ownedGames,
        {
          recentByAppId: new Map(data.recentGames.map((g) => [g.appid, g])),
          achievements: data.achievements,
          storeDetails: data.storeDetails,
          storeExtras: data.storeExtras,
          playerCounts: data.playerCounts,
          steamapisDetails: data.steamapisDetails,
          dlcDetails: data.dlcDetails,
          community: cfg.library.includeCommunityItems ? data.community : new Map<number, CommunityItem[]>(),
        },
        {
          coverImageType: cfg.library.coverImageType,
          priceFormat,
          includeCommunityDb: cfg.library.communityInlineDatabase,
          includeDlcDb: cfg.library.includeDLC,
          achievementsInGamePages: cfg.achievements.enabled && cfg.achievements.inGamePages,
          deadline: options.deadline,
          onDeadline: () => {
            partial = true;
          },
        },
        report
      );
    }

    let achievementsCount = 0;
    if (cfg.achievements.enabled && !outOfTime()) {
      report("Synchronisation des succès...");
      achievementsCount = await syncAchievements(notion, achievementsDbId, data.achievements, report);
    }

    let wishlistCount = 0;
    if (cfg.wishlist.enabled && data.wishlist.length > 0 && !outOfTime()) {
      report(`Synchronisation de la liste de souhaits (${data.wishlist.length} jeux)...`);
      wishlistCount = await syncWishlist(notion, wishlistDbId, data.wishlist, data.storeDetails, data.storeExtras, report);
    }

    let friendsCount = 0;
    if (cfg.friends.enabled && data.friends.length > 0 && !outOfTime()) {
      report(`Synchronisation des amis (${data.friends.length})...`);
      friendsCount = await syncFriends(notion, friendsDbId, data.friends, report);
    }

    let badgesCount = 0;
    if (cfg.badges.enabled && data.playerBadges && data.playerBadges.badges.length > 0 && !outOfTime()) {
      report(`Synchronisation des badges (${data.playerBadges.badges.length})...`);
      const gameNames = new Map(ownedGames.map((g): [number, string] => [g.appid, g.name]));
      const gameIcons = new Map(ownedGames.filter((g) => !!g.img_icon_url).map((g): [number, string] => [g.appid, g.img_icon_url]));
      badgesCount = await syncBadges(
        notion,
        badgesDbId,
        data.playerBadges.badges,
        gameNames,
        gameIcons,
        data.inventoryItems,
        steamId,
        report
      );
    }

    let inventoryCount = 0;
    if (cfg.inventory.enabled && data.inventoryItems.length > 0 && !outOfTime()) {
      report(`Synchronisation de l'inventaire (${data.inventoryItems.length} objets)...`);
      inventoryCount = await syncInventory(notion, inventoryDbId, data.inventoryItems, report);
    }

    let workshopCount = 0;
    if (cfg.workshop.enabled && data.workshopItems.length > 0 && !outOfTime()) {
      report(`Synchronisation du Workshop (${data.workshopItems.length} éléments)...`);
      workshopCount = await syncWorkshop(notion, workshopDbId, data.workshopItems, report);
    }

    let groupsCount = 0;
    if (cfg.groups.enabled && data.groups.length > 0 && !outOfTime()) {
      report(`Synchronisation des groupes Steam (${data.groups.length})...`);
      groupsCount = await syncGroups(notion, groupsDbId, data.groups, report);
    }

    let statsCount = 0;
    if (cfg.stats.enabled && data.stats.length > 0 && !outOfTime()) {
      report(`Synchronisation des statistiques (${data.stats.length} jeux)...`);
      statsCount = await syncStats(notion, statsDbId, data.stats, report);
    }

    let communityItemsCount = 0;
    if (cfg.communityItems.enabled && data.community.size > 0 && !outOfTime()) {
      const totalItems = [...data.community.values()].reduce((sum, items) => sum + items.length, 0);
      report(`Synchronisation de ${totalItems} objets de communauté dans la base...`);
      communityItemsCount = await syncCommunityItems(
        notion,
        communityItemsDbId,
        data.community,
        new Map(ownedGames.map((g) => [g.appid, g.name])),
        report
      );
    }

    let profilePageId = existingProfilePageId;
    if (cfg.profile.enabled && !outOfTime()) {
      report("Mise à jour du profil...");
      profilePageId = await findOrCreateProfilePage(notion, mainPage.id, existingProfilePageId);
      await updateProfilePage(notion, profilePageId, {
        profile: steamProfile,
        steamLevel: data.steamLevel,
        friendCount: data.friendCount,
        bans: data.bans,
        ownedGames,
        recentGames: data.recentGames,
        playerBadges: data.playerBadges,
        wishlistCount: data.wishlist.length,
        workshopCount: data.workshopItems.length,
        groupsCount: data.groups.length,
      });
    }

    let commandsCount = 0;
    if (cfg.commands.enabled && commandsDbId && !outOfTime()) {
      if (!existingCommandsDbId) {
        report("Création de la base « Commandes Steam » avec des exemples...");
        await seedExampleCommands(notion, commandsDbId);
      }
      const { executed } = await runNotionCommands(notion, commandsDbId, { steamId, locale: storeLocaleOf(cfg) }, report);
      commandsCount = executed;
    }

    report(
      `${partial ? "Arrêt anticipé (temps imparti épuisé), la suite reprendra à la prochaine exécution : " : "Terminé : "}` +
        `${gamesCount} jeux · ${achievementsCount} succès · ${wishlistCount} souhaits · ${friendsCount} amis · ` +
        `${badgesCount} badges · ${inventoryCount} objets · ${workshopCount} workshop · ${groupsCount} groupes · ` +
        `${statsCount} stats · ${communityItemsCount} objets communauté · ${commandsCount} commandes`
    );

    closeSyncLog();
    return {
      success: true,
      partial,
      pageId: mainPage.id,
      pageUrl: mainPage.url,
      libraryDbId,
      achievementsDbId,
      wishlistDbId,
      friendsDbId,
      badgesDbId,
      inventoryDbId,
      workshopDbId,
      groupsDbId,
      statsDbId,
      communityItemsDbId,
      profilePageId,
      gamesCount,
      achievementsCount,
      wishlistCount,
      friendsCount,
      badgesCount,
      inventoryCount,
      workshopCount,
      groupsCount,
      statsCount,
      communityItemsCount,
      commandsDbId,
      commandsCount,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue lors du sync";
    syncLog(`[ERREUR] ${message}`);
    closeSyncLog();
    return { success: false, error: message };
  }
}
