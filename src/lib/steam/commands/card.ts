/**
 * Renders a command result as a small self-contained HTML card.
 * Designed for Notion's `/embed` block: paste `…/api/steam?q=gamename:hades info&format=card`.
 */

import type { CommandResult } from "@/lib/steam/commands";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeUrl(value?: string): string | undefined {
  return value && /^https?:\/\//i.test(value) ? value : undefined;
}

export function renderCommandCard(result: CommandResult): string {
  const image = safeUrl(result.imageUrl);
  const images = (result.imageUrls ?? []).map(safeUrl).filter((u): u is string => !!u);
  const link = safeUrl(result.url);

  const gallery =
    images.length > 1
      ? `<div class="grid">${images.map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join("")}</div>`
      : image
      ? `<img class="hero" src="${esc(image)}" alt="${esc(result.title)}">`
      : "";

  const fields = (result.fields ?? [])
    .map((f) => `<div class="row"><span>${esc(f.label)}</span><b>${esc(f.value)}</b></div>`)
    .join("");

  const items = (result.items ?? [])
    .map((item) => {
      const src = safeUrl(item.imageUrl);
      const meta = [item.group, ...(item.details ?? [])].filter((v): v is string => !!v).map(esc).join(" · ");
      return `<div class="item">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ""}<div><b>${esc(item.name)}</b>${item.description ? `<p>${esc(item.description)}</p>` : ""}<small>${meta}</small></div></div>`;
    })
    .join("");

  const body = result.ok
    ? `${result.text ? `<p>${esc(result.text).replace(/\n/g, "<br>")}</p>` : ""}${fields ? `<div class="rows">${fields}</div>` : ""}${items ? `<div class="items ${result.layout === "gallery" ? "gallery" : ""}">${items}</div>` : ""}`
    : `<p class="err">${esc(result.error ?? "Erreur")}</p>`;

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(result.title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:12px;background:#0f1923;color:#c7d5e0;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
.card{max-width:640px;margin:0 auto;background:#1b2838;border:1px solid #2a475e;border-radius:12px;overflow:hidden}
.hero{display:block;width:100%;height:auto}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:2px}.grid img{width:100%;display:block}
.content{padding:14px 16px}h1{margin:0 0 6px;font-size:18px;color:#fff}p{margin:6px 0}.err{color:#ff8a8a}
.rows{margin-top:10px;border-top:1px solid #2a475e}.row{display:flex;justify-content:space-between;gap:16px;padding:6px 0;border-bottom:1px solid #22384c}
.row span{color:#8f98a0;flex-shrink:0}.row b{font-weight:600;color:#e5eef6;text-align:right}
a{color:#66c0f4;text-decoration:none}a:hover{text-decoration:underline}.cmd{margin-top:10px;font:12px ui-monospace,monospace;color:#5c7e96}
.items{margin-top:12px;display:grid;gap:8px}.item{display:flex;gap:10px;align-items:center;background:#16202d;border-radius:8px;padding:8px}.item img{width:40px;height:40px;object-fit:cover;border-radius:6px;flex-shrink:0}.item p{margin:2px 0;font-size:12px;color:#aab6c0}.item small{color:#7d8b97}
.items.gallery{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}.gallery .item{flex-direction:column;text-align:center}.gallery .item img{width:100%;height:auto;max-height:200px;object-fit:contain}
</style></head><body><div class="card">${gallery}<div class="content"><h1>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(result.title)}</a>` : esc(result.title)}</h1>${body}<div class="cmd">/steam ${esc(result.command)}</div></div></div></body></html>`;
}
