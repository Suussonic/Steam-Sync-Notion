import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { runCommand, COMMANDS, type CommandResult } from "@/lib/steam/commands";
import { renderCommandCard } from "@/lib/steam/commands/card";

/**
 * Public Steam command endpoint, usable straight from Notion.
 *
 *   /api/steam?q=gameid:1091500 header          -> the image itself (works in Notion /image)
 *   /api/steam/gamename:cyberpunk/icon          -> same, path style
 *   /api/steam?gamename=hades&cmd=price         -> JSON
 *   /api/steam?q=gamename:hades info&format=card -> HTML card (Notion /embed)
 *
 * Options: format = image | redirect | json | text | card  (default: image for image commands, json otherwise)
 * Game commands only read public store data. "me ..." commands read the account of the signed-in
 * visitor (session cookie) and nothing else: no endpoint accepts an arbitrary SteamID.
 */

const CORS = { "Access-Control-Allow-Origin": "*" };
const ALLOWED_IMAGE_HOSTS = [
  "steamstatic.com",
  "steampowered.com",
  "steamcommunity.com",
  "akamaihd.net",
];

function buildCommandLine(request: NextRequest, segments: string[] = []): string {
  const p = request.nextUrl.searchParams;
  const parts = segments.map((s) => decodeURIComponent(s));
  const q = p.get("q") ?? p.get("command");
  if (q) parts.push(q);
  const gameId = p.get("gameid") ?? p.get("appid") ?? p.get("id");
  if (gameId) parts.push(`gameid:${gameId}`);
  const gameName = p.get("gamename") ?? p.get("game") ?? p.get("name");
  if (gameName) parts.push(`gamename:"${gameName.replace(/"/g, "")}"`);
  const cmd = p.get("cmd") ?? p.get("action");
  if (cmd) parts.push(cmd);
  const n = p.get("n") ?? p.get("count");
  if (n) parts.push(n);
  return parts.join(" ");
}

function isAllowedImage(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && ALLOWED_IMAGE_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function textOf(result: CommandResult): string {
  if (!result.ok) return result.error ?? "Erreur";
  const lines = [
    result.text,
    ...(result.fields ?? []).map((f) => `${f.label} : ${f.value}`),
    ...(result.items ?? []).map((i) => [i.group, i.name, ...(i.details ?? [])].filter(Boolean).join(" · ")),
    ...(result.imageUrls ?? (result.kind === "image" && result.imageUrl ? [result.imageUrl] : [])),
  ];
  return lines.filter(Boolean).join("\n");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ command?: string[] }> }
) {
  const { command: segments } = await context.params;
  const line = buildCommandLine(request, segments);

  // No command at all → self-describing JSON catalogue
  if (!line.trim()) {
    return NextResponse.json(
      {
        usage: "/api/steam?q=gameid:1091500 header  ·  /api/steam?q=gamename:hades info&format=card",
        formats: ["image", "redirect", "json", "text", "card"],
        commands: COMMANDS.map(({ name, aliases, group, description, example }) => ({ name, aliases, group, description, example })),
      },
      { headers: CORS }
    );
  }

  const session = await getSession();
  const result = await runCommand(line, { steamId: session.steamId });
  // Anything that depends on the visitor's Steam session must not be shared between users
  const personal = !!session.steamId && /\b(me|moi|playtime|temps|heures|achievements|succes)\b/i.test(line);
  const cacheControl = personal
    ? "private, no-store"
    : "public, max-age=300, s-maxage=600, stale-while-revalidate=3600";

  const format = request.nextUrl.searchParams.get("format")?.toLowerCase()
    ?? (result.ok && result.kind === "image" ? "image" : "json");
  const headers = { ...CORS, "Cache-Control": cacheControl };

  if (!result.ok) {
    const status = /introuvable|Aucun|n'a pas|Pas |indisponible/i.test(result.error ?? "") ? 404 : 400;
    if (format === "card" || format === "html") {
      return new Response(renderCommandCard(result), { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
    }
    return NextResponse.json(result, { status, headers });
  }

  if ((format === "image" || format === "redirect") && result.imageUrl) {
    if (!isAllowedImage(result.imageUrl)) {
      return NextResponse.json({ ...result, ok: false, error: "Image non autorisée." }, { status: 400, headers });
    }
    if (format === "redirect") {
      return NextResponse.redirect(result.imageUrl, { status: 302, headers });
    }
    // Serve the bytes ourselves so Notion gets a real image response at a stable URL
    const upstream = await fetch(result.imageUrl, { cache: "no-store" }).catch(() => null);
    if (!upstream?.ok || !upstream.body) {
      return NextResponse.redirect(result.imageUrl, { status: 302, headers });
    }
    return new Response(upstream.body, {
      headers: {
        ...headers,
        "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
      },
    });
  }

  if (format === "card" || format === "html") {
    return new Response(renderCommandCard(result), { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
  }
  if (format === "text") {
    return new Response(textOf(result), { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
  return NextResponse.json(result, { headers });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}
