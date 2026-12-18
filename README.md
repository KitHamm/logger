# @kithamm/logger

[![CI](https://github.com/KitHamm/logger/actions/workflows/ci.yml/badge.svg)](https://github.com/KitHamm/logger/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)

A small, dependency-free structured logger. Console output only by default — drop
it into any project as-is. Optionally ships `warn`/`error` calls to a
kmt_eco-compatible log receiver (the dashboard app at
[kitmakesthings.com](https://kitmakesthings.com)) so they can be reviewed in one
place across every project that uses it.

## Why this exists

I wanted the same logging behaviour in every Next.js project without pulling in a
heavyweight library: readable colourised output while developing, one JSON line per
entry in production for PM2 or any log aggregator, level filtering via `LOG_LEVEL`,
and a way to see `warn`/`error` from all my deployments in one place. It is a
single file with no runtime dependencies, so it can also just be copied into a
project.

Part of a small set of Next.js utilities I use in my own projects. See also
[`@kithamm/action-response`](https://github.com/KitHamm/action-response), typed
Server Action responses.

## Status

This repo is published as an example of my code, not as a package for general use. It isn't on npm, and I don't offer support or versioning guarantees. The whole implementation is a single file, [`index.ts`](index.ts), with no runtime dependencies, so you're welcome to read it or copy it into your own project.

## Usage

```ts
import { createLogger } from "./index";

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

`debug`/`info` are never shipped remotely, only ever printed locally. If the
request fails or times out (5s), the failure is printed to the console and
otherwise ignored; logging never throws.

## Configuration

| Variable | Effect |
| --- | --- |
| `LOG_LEVEL` | Minimum level: `debug`, `info`, `warn`, `error`. Defaults to `debug`, or `info` when `NODE_ENV=production`. Invalid values warn and fall back to the default. |
| `NODE_ENV` | `production` switches output to one JSON object per line. |
| `KMT_LOG_ENDPOINT`, `KMT_LOG_SOURCE_ID`, `KMT_LOG_API_KEY` | Enable remote shipping (all three required). |

Level and environment are read once, when the module is first imported.

## Development

```bash
npm test          # Vitest
npm run typecheck
npm run build
```

## License

[MIT](LICENSE)
