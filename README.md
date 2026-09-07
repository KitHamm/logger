# @kithamm/logger

A small, dependency-free structured logger. Console output only by default — drop
it into any project as-is. Optionally ships `warn`/`error` calls to a
kmt_eco-compatible log receiver (the dashboard app at
[kitmakesthings.com](https://kitmakesthings.com)) so they can be reviewed in one
place across every project that uses it.

## Install

```bash
npm install @kithamm/logger
```

This registry is private (GitHub Packages). Add to your project's `.npmrc`:

```
@kithamm:registry=https://npm.pkg.github.com
```

and authenticate with a GitHub personal access token that has `read:packages`
scope (`//npm.pkg.github.com/:_authToken=<token>` in `.npmrc` or `~/.npmrc`).

If you'd rather not deal with registry auth in a given project, this package
has zero runtime dependencies — copying `node_modules/@kithamm/logger/index.ts`
(or the published `dist/index.js`) directly into your project works too.

## Usage

```ts
import { createLogger } from "@kithamm/logger";

const log = createLogger("myModule");

log.info("Starting sync", { userId: "123" });
log.warn("Retrying after transient failure", { attempt: 2 });
log.error("Sync failed", { userId: "123" }, error);
```

`logger.debug/info/warn/error` (unscoped) is also exported for one-off use
outside a module-scoped logger.

## Remote log shipping (optional)

Unset by default — every call site above keeps working with console-only
output until you configure all three of these environment variables:

```
KMT_LOG_ENDPOINT=https://dashboard.kitmakesthings.com
KMT_LOG_SOURCE_ID=<uuid from the dashboard's Log Sources page>
KMT_LOG_API_KEY=<key shown once when the source was created>
```

Once set, `warn` and `error` calls are additionally POSTed (fire-and-forget,
never blocking or throwing) to
`${KMT_LOG_ENDPOINT}/api/logs/${KMT_LOG_SOURCE_ID}`. Get a source's UUID and
API key from the dashboard's Log Sources page — each project/deployment
should have its own source, since the API key is what identifies where a
given log entry came from.

`debug`/`info` are never shipped remotely, only ever printed locally.
