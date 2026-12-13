import { test } from "node:test";
import assert from "node:assert/strict";
import { displayVersion, excerpt, buildEmbed, meaningfulNotes } from "../src/embed.js";

test("meaningfulNotes rejects bare --generate-notes boilerplate", () => {
  assert.equal(meaningfulNotes("**Full Changelog**: https://github.com/x/y/compare/v1.0.0...v1.1.0"), null);
  assert.equal(meaningfulNotes("## What's Changed\n\n**Full Changelog**: https://github.com/x/y/compare/a...b"), null);
  assert.equal(meaningfulNotes(null), null);
  assert.equal(meaningfulNotes("tiny"), null);
});

test("meaningfulNotes keeps real content and strips the boilerplate around it", () => {
  const body = "## What's Changed\n\n* feat: threat-model mode ships with attack-tree output\n* fix: gate exit code honest on partial failures\n\n**Full Changelog**: https://github.com/x/y/compare/a...b";
  const out = meaningfulNotes(body);
  assert.match(out, /threat-model mode/);
  assert.ok(!out.includes("Full Changelog"));
});

test("displayVersion strips a leading v and one trailing .0 from 4-part versions", () => {
  assert.equal(displayVersion("v1.2.0"), "1.2.0");
  assert.equal(displayVersion("1.8.0.0"), "1.8.0");
  assert.equal(displayVersion("2.0"), "2.0");
  assert.equal(displayVersion("v0.6.0-beta"), "0.6.0-beta");
});

test("displayVersion strips product-prefixed monorepo-style tags", () => {
  assert.equal(displayVersion("vibe-sec-v0.9.0"), "0.9.0");
  assert.equal(displayVersion("vibe-test-v0.3.0"), "0.3.0");
  assert.equal(displayVersion("release_2.1.0"), "2.1.0");
});

test("excerpt takes the first meaningful paragraph, skipping markdown headers", () => {
  const notes = "## What's new\n\nThreat-model mode ships. Also fixes the gate exit code.\n\n## Details\nMore.";
  assert.equal(excerpt(notes, 300), "Threat-model mode ships. Also fixes the gate exit code.");
});

test("excerpt truncates at maxChars with an ellipsis", () => {
  const out = excerpt("x".repeat(400), 300);
  assert.equal(out.length, 301); // 300 + ellipsis char
  assert.ok(out.endsWith("…"));
});

test("excerpt of empty/null notes is null", () => {
  assert.equal(excerpt(null, 300), null);
  assert.equal(excerpt("## Header only\n\n", 300), null);
});

test("buildEmbed: plugin family, blurb wins over notes excerpt", () => {
  const target = { id: "vibe-sec", family: "plugin" };
  const release = { version: "v0.6.0", url: "https://example.com/r", notes: "Some notes here." };
  const e = buildEmbed(target, release, "The in-voice blurb.");
  assert.equal(e.title, "🚀 vibe-sec 0.6.0");
  assert.equal(e.url, "https://example.com/r");
  assert.equal(e.description, "The in-voice blurb.");
  assert.equal(e.color, parseInt("17d4fa", 16));
  assert.match(e.footer.text, /6deux6 · the 626 Labs release feed · plugin/);
});

test("buildEmbed: iconUrl becomes the embed thumbnail; absent iconUrl means no thumbnail key", () => {
  const release = { version: "v1.0.0", url: "https://x", notes: null };
  const withIcon = buildEmbed({ id: "a", family: "plugin", iconUrl: "https://626labs.dev/i.png" }, release, null);
  assert.deepEqual(withIcon.thumbnail, { url: "https://626labs.dev/i.png" });
  const without = buildEmbed({ id: "b", family: "plugin" }, release, null);
  assert.equal("thumbnail" in without, false);
});

test("buildEmbed: store target without notes or blurb uses config blurb via release fallthrough", () => {
  const target = { id: "rororo-store", family: "rororo", blurb: "RORORO — the multi-launcher." };
  const release = { version: "1.8.0.0", url: "https://example.com/s", notes: null };
  const e = buildEmbed(target, release, null);
  assert.equal(e.title, "🚀 rororo-store 1.8.0");
  assert.equal(e.description, "RORORO — the multi-launcher.");
  assert.equal(e.color, parseInt("f22f89", 16));
});

test("a first post with no blurb falls back to the product line, not a notes excerpt", () => {
  const t = { id: "vibe-recall", family: "plugin", blurb: "vibe-recall — check your own repos first." };
  const e = buildEmbed(t, { version: "v0.1.3", url: "u", notes: "Adds a canary manifest and a LICENSE file to the package." }, null, { firstPost: true });
  assert.equal(e.description, t.blurb);
});

test("buildEmbed links to target.linkUrl when set (a private repo's release page is a 404 to readers)", () => {
  const embed = buildEmbed(
    { id: "wsyatm", family: "store", linkUrl: "https://wsyatm.626labs.dev" },
    { version: "web-2026.12.12", url: "https://github.com/o/private/releases/tag/web-2026.12.12", notes: null },
    "b",
  );
  assert.equal(embed.url, "https://wsyatm.626labs.dev");
});
