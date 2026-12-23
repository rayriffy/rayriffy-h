import { ehentai, exhentai } from "@riffyh/adapter-ehentai";
import { koakuma } from "@riffyh/adapter-koakuma";
import { nhentai } from "@riffyh/adapter-nhentai";
import { store } from "@riffyh/adapter-store";

import { nhentaiStore } from "./store/nhentai";

import type { Config } from "@riffyh/commons";

const koakumaKey = Bun.env.KOAKUMA_API_KEY;
const koakumaOptions = {
  session: Bun.env.KOAKUMA_SESSION,
  prefs: Bun.env.KOAKUMA_PREFS,
  anubisAuth: Bun.env.KOAKUMA_ANUBIS_AUTH,
  userAgent: Bun.env.KOAKUMA_USER_AGENT,
};

const exHentaiOptions = {
  ipb_member_id: Bun.env.EHENTAI_IPB_MEMBER_ID!,
  ipb_pass_hash: Bun.env.EHENTAI_IPB_PASS_HASH!,
  igneous: Bun.env.EHENTAI_IGNEOUS!,
};

const config: Config = {
  secretboxKey: Bun.env.SECRETBOX_KEY!,
  dataSources: [
    nhentai(),
    ...(koakumaKey ? [koakuma({ apiKey: koakumaKey, ...koakumaOptions })] : []),
    ehentai(),
    ...(Object.values(exHentaiOptions).some(Boolean) ? [exhentai(exHentaiOptions)] : []),
    store({
      mongoDBUri: Bun.env.MONGODB_URI!,
    }),
  ],
  store: [nhentaiStore],
};

export default config;
