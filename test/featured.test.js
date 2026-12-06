import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EPOCH, featuredOrder, pickFeatured, buildFeaturedMessage, isFeaturedPost, runFeatured,
} from "../src/featured.js";

const game = (featured, id, extra = {}) => ({
  id, name: id.toUpperCase(), tier: "engine-curated", engine: "bethesda", modPath: "Data", featured, ...extra,
});
const manifest = {
  counts: { total: 159, engineCurated: 120, nexusOnly: 39 },
  games: [game(2, "fallout-4"), game(null, "not-featured"), game(1, "skyrim-se"), game(3, "elden-ring", { engine: "fromsoft", modPath: "mods" })],
};
const day = (iso) => new Date(`${iso}T17:07:00Z`);

test("featured order follows the manifest's rank and drops unranked games", () => {
  assert.deepEqual(featuredOrder(manifest.games).map((g) => g.id), ["skyrim-se", "fallout-4", "elden-ring"]);
});

test("week 0 is the hand-posted Skyrim, so the first scheduled run is rank 2", () => {
  assert.equal(EPOCH, "2026-12-05");
  assert.equal(pickFeatured(manifest.games, day("2026-12-05")).id, "skyrim-se");
  assert.equal(pickFeatured(manifest.games, day("2026-12-12")).id, "fallout-4");
  assert.equal(pickFeatured(manifest.games, day("2026-12-19")).id, "elden-ring");
});

test("the rotation wraps around after the last ranked game", () => {
  assert.equal(pickFeatured(manifest.games, day("2026-12-26")).id, "skyrim-se");
});

test("a run late in the week still picks that week's game", () => {
  assert.equal(pickFeatured(manifest.games, new Date("2026-12-18T23:59:00Z")).id, "fallout-4");
});

test("no ranked games is an error, never a silent skip", () => {
  assert.throws(() => pickFeatured([game(null, "x")], day("2026-12-12")), /no featured games/);
});

test("message carries the game, engine, mod folder, live counts and both links", () => {
  const msg = buildFeaturedMessage(manifest.games[0], manifest.counts);
  assert.match(msg, /^🕹️ \*\*Featured moddable game: FALLOUT-4\*\*/);
  assert.match(msg, /Bethesda engine, mods go into `Data`\./);
  assert.match(msg, /\*\*159 supported games now\*\*: 120 engine-curated, 39 more via Nexus\./);
  assert.match(msg, /https:\/\/626labs\.dev\/mod-launcher-games\.html/);
  assert.match(msg, /https:\/\/apps\.microsoft\.com\/detail\/9N53V6RRJK95\?cid=discord-featured/);
  assert.ok(msg.length <= 2000);
});

test("an engine with no friendly name just names the mod folder", () => {
  const msg = buildFeaturedMessage(game(4, "rimworld", { engine: "custom", modPath: "Mods" }), manifest.counts);
  assert.match(msg, /\n\nMods go into `Mods`\./);
});

test("copy stays inside the voice rules", () => {
  for (const g of featuredOrder(manifest.games)) {
    const msg = buildFeaturedMessage(g, manifest.counts);
    assert.doesNotMatch(msg, /—|empower|leverage|seamless|unlock|unleash|robust|delightful/i);
    assert.doesNotMatch(msg, /626 Labs/);
  }
});

test("only the bot's own featured posts count as previous features", () => {
  const me = "bot1";
  assert.equal(isFeaturedPost({ author: { id: me }, content: "🕹️ **Featured moddable game: X**" }, me), true);
  assert.equal(isFeaturedPost({ author: { id: "someone" }, content: "🕹️ **Featured moddable game: X**" }, me), false);
  assert.equal(isFeaturedPost({ author: { id: me }, content: "Welcome!" }, me), false);
});

function fakeDiscord({ pins = [], failPost = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, req = {}) => {
    const method = req.method ?? "GET";
    calls.push(`${method} ${url.replace("https://discord.com/api/v10", "").replace("https://raw.githubusercontent.com", "RAW")}`);
    if (url.startsWith("https://raw.githubusercontent.com")) return new Response(JSON.stringify(manifest));
    if (url.endsWith("/users/@me")) return new Response(JSON.stringify({ id: "bot1" }));
    if (method === "GET" && url.includes("/pins")) return new Response(JSON.stringify({ items: pins.map((message) => ({ message })) }));
    if (method === "POST") return failPost ? new Response("nope", { status: 403 }) : new Response(JSON.stringify({ id: "new1" }));
    return new Response(null, { status: 204 });
  };
  return { calls, fetchImpl };
}

test("a run posts the week's game, pins it, then unpins the old feature", async () => {
  const old = { id: "old1", author: { id: "bot1" }, content: "🕹️ **Featured moddable game: Lethal Company**" };
  const welcome = { id: "w1", author: { id: "bot1" }, content: "Welcome" };
  const { calls, fetchImpl } = fakeDiscord({ pins: [old, welcome] });
  const out = await runFeatured({ token: "t", fetchImpl, now: () => day("2026-12-12") });
  assert.equal(out.game, "fallout-4");
  const posted = calls.indexOf("POST /channels/1522773197626409131/messages");
  const pinned = calls.indexOf("PUT /channels/1522773197626409131/messages/pins/new1");
  const unpinned = calls.indexOf("DELETE /channels/1522773197626409131/messages/pins/old1");
  assert.ok(posted >= 0 && pinned > posted && unpinned > pinned, calls.join("\n"));
  assert.ok(!calls.some((c) => c.includes("pins/w1")), "never unpins a non-feature pin");
});

test("a failed post touches no pins", async () => {
  const old = { id: "old1", author: { id: "bot1" }, content: "🕹️ **Featured moddable game: X**" };
  const { calls, fetchImpl } = fakeDiscord({ pins: [old], failPost: true });
  await assert.rejects(() => runFeatured({ token: "t", fetchImpl, now: () => day("2026-12-12") }), /403/);
  assert.ok(!calls.some((c) => c.startsWith("PUT") || c.startsWith("DELETE")), calls.join("\n"));
});

test("dry run posts nothing", async () => {
  const { calls, fetchImpl } = fakeDiscord();
  const out = await runFeatured({ dryRun: true, fetchImpl, now: () => day("2026-12-12") });
  assert.match(out.message, /FALLOUT-4/);
  assert.ok(calls.every((c) => c.startsWith("GET")), calls.join("\n"));
});
