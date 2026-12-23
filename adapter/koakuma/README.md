# Riffy H Koakuma adapter

Browse and search [Koakuma](https://koakuma.moe/) with its [JSON:API v1](https://koakuma.moe/api/docs). Koakuma uses numeric gallery revision IDs and the Riffy H source key `ko`. Niyaniya bookmarks and `crt` tokens are specific to the old source.

## Setup

Install with `bun add @riffyh/adapter-koakuma`. Create an API key in Koakuma under **Settings → API keys**. The adapter only makes read requests. Put the raw key in the server's `KOAKUMA_API_KEY` environment variable and keep it out of the web client and Git.

```ts
import { koakuma } from "@riffyh/adapter-koakuma";
import type { Config } from "@riffyh/commons";

export default {
  secretboxKey: Bun.env.SECRETBOX_KEY!,
  dataSources: [koakuma({ apiKey: Bun.env.KOAKUMA_API_KEY! })],
} satisfies Config;
```

The [example server](../../example/riffyh.config.ts) enables Koakuma when `KOAKUMA_API_KEY` is set in `example/.env`.

## Reading original images

With an API key alone, the client shows gallery details and a **Read on koakuma.moe** link. The [gallery API](https://koakuma.moe/api/docs#tag/galleries/GET/galleries/%7Bid%7D) supplies the cover and page count. Inline reading and full-gallery exports also need a browser session for the website's download page.

Open **Download** on a Koakuma gallery in your browser. In DevTools, select the successful `GET /g/{id}/download` request. Copy these four values from the same request. For each cookie, use only its value, omitting the name and separator. Keep any trailing `=` characters.

| Adapter option | Server environment variable | Source                                    |
| -------------- | --------------------------- | ----------------------------------------- |
| `session`      | `KOAKUMA_SESSION`           | `__Host-session` cookie                   |
| `prefs`        | `KOAKUMA_PREFS`             | `__Host-prefs` cookie                     |
| `anubisAuth`   | `KOAKUMA_ANUBIS_AUTH`       | `techaro.lol-anubis-auth-8702d140` cookie |
| `userAgent`    | `KOAKUMA_USER_AGENT`        | `User-Agent` request header               |

```ts
koakuma({
  apiKey: Bun.env.KOAKUMA_API_KEY!,
  session: Bun.env.KOAKUMA_SESSION,
  prefs: Bun.env.KOAKUMA_PREFS,
  anubisAuth: Bun.env.KOAKUMA_ANUBIS_AUTH,
  userAgent: Bun.env.KOAKUMA_USER_AGENT,
});
```

The adapter fetches `/g/{id}/download` on the first page request. It reads each `original.url`, width and height from `#download-data`, checks the gallery ID and page count against the API, and reuses the ordered list for up to five minutes. The server's image proxy may resize or convert images for display.

Treat these values as passwords. Enable inline reading only on a trusted server whose users may access the session's galleries. The API key goes only to the API and the cookies only to the download page. Image hosts receive neither. If verification or expiry interrupts reading, refresh the values from a working browser session and restart the server.

## Search and limits

- Browse and search use `GET /api/v1/galleries` with one-based pagination. Searches accept Koakuma syntax, such as `language:english pages:>20`.
- Gallery details use `GET /api/v1/galleries/{id}?include=tags`. Koakuma controls tag visibility through **Settings → Display**. A numeric tag opens an exact search using `GET /api/v1/tags/{id}`. Categories use `filter[cat]`.
- Each adapter instance limits API calls to 240 per minute and spaces new searches three seconds apart. Koakuma shares limits across keys on the same account. When the server returns a retry delay for rate limiting or maintenance, the adapter rejects further API requests locally until that delay expires.
