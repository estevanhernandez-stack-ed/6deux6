// Weekly featured moddable game for the 626Labs Discord's #mod-launcher.
//
// Stateless on purpose: the week's game is the number of whole weeks since
// EPOCH, counted through the manifest's own `featured` rank. Nothing is
// written back, so this job never races poll.yml's state.json pushes, and a
// dropped cron run skips one week instead of stalling the rotation.
// Week 0 (2026-12-05) was Skyrim SE, posted by hand.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://discord.com/api/v10";
const UA = "6deux6 (https://github.com/estevanhernandez-stack-ed/6deux6, 0.1)";

export const EPOCH = "2026-12-05";
export const CHANNEL_ID = "1522773197626409131"; // #mod-launcher
export const MANIFEST_URL =
  "https://raw.githubusercontent.com/estevanhernandez-stack-ed/626-game-manifest/main/supported-games.json";
const MARKER = "🕹️ **Featured moddable game: ";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const ENGINE_LABEL = {
  bethesda: "Bethesda engine",
  bepinex: "BepInEx loader",
  "ue-pak": "Unreal Engine",
  fromsoft: "FromSoftware engine",
  smapi: "SMAPI loader",
};

export function featuredOrder(games) {
  return games.filter((g) => Number.isFinite(g.featured)).sort((a, b) => a.featured - b.featured);
}

export function pickFeatured(games, now, epoch = EPOCH) {
  const order = featuredOrder(games);
  if (order.length === 0) throw new Error("manifest has no featured games");
  const weeks = Math.floor((now.getTime() - Date.parse(`${epoch}T00:00:00Z`)) / WEEK_MS);
  return order[((weeks % order.length) + order.length) % order.length];
}

export function buildFeaturedMessage(game, counts) {
  const label = ENGINE_LABEL[game.engine];
  const where = label ? `${label}, mods go into \`${game.modPath}\`.` : `Mods go into \`${game.modPath}\`.`;
  return [
    `${MARKER}${game.name}**`,
    "",
    `${where} Pick it in the launcher's Add Game list and the engine, mod folder and Steam App ID fill themselves in. Got a mod as a zip? Drag it onto the window: the launcher works out what it is and installs it where the game expects.`,
    "",
    `**${counts.total} supported games now**: ${counts.engineCurated} engine-curated, ${counts.nexusOnly} more via Nexus. Anything else moddable can be added by hand.`,
    "",
    "🎮 Every supported game: https://626labs.dev/mod-launcher-games.html",
    "⬇️ Free on the Microsoft Store: https://apps.microsoft.com/detail/9N53V6RRJK95?cid=discord-featured",
  ].join("\n");
}

export function isFeaturedPost(message, botId) {
  return message?.author?.id === botId && typeof message.content === "string" && message.content.startsWith(MARKER);
}

async function call(fetchImpl, token, method, path, body) {
  const req = () =>
    fetchImpl(`${API}${path}`, {
      method,
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json", "User-Agent": UA },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  let res = await req();
  if (res.status === 429) {
    const wait = await res.json().catch(() => ({}));
    await new Promise((r) => setTimeout(r, Math.ceil((wait.retry_after ?? 1) * 1000)));
    res = await req();
  }
  if (!res.ok) throw new Error(`Discord ${method} ${path} failed: ${res.status} ${await res.text().catch(() => "")}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

export async function runFeatured({ token, dryRun = false, fetchImpl = fetch, now = () => new Date() } = {}) {
  const res = await fetchImpl(MANIFEST_URL, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`manifest fetch failed: ${res.status}`);
  const manifest = await res.json();
  const game = pickFeatured(manifest.games ?? [], now());
  const message = buildFeaturedMessage(game, manifest.counts);
  if (dryRun) return { game: game.id, message };
  if (!token) throw new Error("DISCORD_TOKEN is not set");

  // Post first; pins only move once Discord has accepted the new post.
  const posted = await call(fetchImpl, token, "POST", `/channels/${CHANNEL_ID}/messages`, { content: message, flags: 4 });
  const me = await call(fetchImpl, token, "GET", "/users/@me");
  const pins = await call(fetchImpl, token, "GET", `/channels/${CHANNEL_ID}/messages/pins`);
  await call(fetchImpl, token, "PUT", `/channels/${CHANNEL_ID}/messages/pins/${posted.id}`);
  for (const { message: m } of pins?.items ?? []) {
    if (m.id !== posted.id && isFeaturedPost(m, me.id)) {
      await call(fetchImpl, token, "DELETE", `/channels/${CHANNEL_ID}/messages/pins/${m.id}`);
    }
  }
  return { game: game.id, message, messageId: posted.id };
}

// CLI: node src/featured.js [--dry-run]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dryRun = process.argv.includes("--dry-run");
  runFeatured({ token: process.env.DISCORD_TOKEN, dryRun })
    .then((out) => console.log(dryRun ? out.message : `posted ${out.game} (${out.messageId})`))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
