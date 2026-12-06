# 6deux6

The 626 Labs release feed for Discord. Watches GitHub Releases and the
Microsoft Store, and posts one branded, in-voice announcement per new
version. REST-only: no gateway, no intents, no message reading, no stored
user data — its whole memory is public version numbers in [state.json](state.json).

Pronounced *six-deux-six*. Yes, that spells 626.

## How it works

An hourly GitHub Action runs one small Node program (zero dependencies):

1. Fetch the latest version per watch target — GitHub `releases/latest`
   or the Microsoft Store display catalog.
2. Diff against `state.json` (committed back after each run).
3. New version → build a branded embed. If the workflow can authenticate to
   the Claude API, Claude writes the announcement from the release notes,
   guided by [voice.md](voice.md); otherwise a template excerpt carries it.
4. Post to the configured channel. State advances only after Discord
   accepts the message — a failed run retries next hour, and nothing ever
   posts twice.

New targets (and brand-new installs) seed silently: announcements start
with the first release *after* adoption.

### The Store version log

[store-versions.json](store-versions.json) is an append-only record of every
Microsoft Store version the feed has seen, one row per line:

| Field | Meaning |
| --- | --- |
| `id`, `productId`, `version` | The watch target, its Store product id and the version. |
| `firstSeenAt` | When a poll first saw the version in the catalog. The poll is hourly, so it went live at some point in the hour before. |
| `previousPollAt` | When the last successful scheduled poll run before that one finished. With `firstSeenAt` it bounds when the version went live. |
| `baseline` | The version was already live when the feed started watching the product. It says nothing about when it shipped. |
| `twinRepo` | The GitHub repo that releases the same product, when the target has a `sameAs` twin. |

A version is logged once, the first time it is seen, and only if it is higher
than every version logged for that product before. It is logged whether or not
its post went out. The 626 Labs daily brief reads this file to count the days a
Store update shipped. Rows before the log existed were rebuilt from the git
history of `state.json` by `scripts/backfill-store-versions.js`.

The log never holds up the feed. If the file cannot be read as a version log,
the run still posts, leaves the file exactly as it was, and ends red so the
problem is seen.

## The weekly featured game

`featured.yml` posts one moddable game to the 626Labs Discord's #mod-launcher every Saturday at 17:07 UTC, pins it, and unpins the previous one. The game comes from the `featured` rank in the [626-game-manifest](https://github.com/estevanhernandez-stack-ed/626-game-manifest) `supported-games.json`, picked by the number of weeks since 2026-12-05, so nothing is stored and a missed run skips a week rather than stalling. Counts are read live at post time. Run it by hand from the Actions tab: `dry_run` (on by default) prints the post without sending it. Locally: `node src/featured.js --dry-run`.

## Run it for your own projects

1. Fork this repo.
2. Create a Discord application + bot (discord.com/developers), invite it
   to your server with View Channel / Send Messages / Embed Links / Read
   Message History.
3. Edit `config.json`: your channel id, your targets. `github` targets
   need `repo`; `displaycatalog` targets need `productId` (from the app's
   apps.microsoft.com URL).
4. Reset `state.json` to `{}` and delete `store-versions.json`; the first
   run starts a new one.
5. Repo secrets: `DISCORD_TOKEN` (required). For the Claude voice
   (optional; without it you get template copy), either:
   - an `ANTHROPIC_API_KEY` secret, or
   - no stored key: [Workload Identity Federation](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions).
     In the Claude Console, Workload identity → Connect workload → GitHub
     Actions, matching `repo:<you>/<repo>:ref:refs/heads/main` with audience
     `https://api.anthropic.com`. Then set repo variables
     `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID`,
     `ANTHROPIC_SERVICE_ACCOUNT_ID` and `ANTHROPIC_WORKSPACE_ID`. An API key
     secret, if present, wins.

   Run the workflow manually with **auth_check** ticked to test the
   credential without polling or posting.
6. Replace `voice.md` with your own voice, or keep ours.
7. Enable the workflow (Actions tab). Done.

Local test: `npm run dry-run` prints what would post without posting.

## License

MIT © 626Labs LLC · [Terms](https://626labs.dev/legal/terms.html) ·
[Privacy](https://626labs.dev/legal/privacy.html)

*Imagine Something Else.*
