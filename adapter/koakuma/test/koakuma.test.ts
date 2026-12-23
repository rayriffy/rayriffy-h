import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { getFullGallery, getGalleryPage, TagType } from "@riffyh/commons";
import { koakuma } from "../src";

const apiKey = "test-key";
const browser = {
  session: "session-value",
  prefs: "prefs-value==",
  anubisAuth: "auth-value",
  userAgent: "Test Browser (Macintosh; ARM)",
};
const site = "https://koakuma.moe";
const cdn = "https://s1.ibarakasen.org/data";
const gallery = {
  type: "galleries",
  id: "7",
  attributes: {
    title: "Sample Gallery",
    url: "/g/7",
    language: { code: "jp", name: "Japanese" },
    category: { slug: "manga", name: "Manga" },
    pages: 2,
    cover: { url: "/covers/7.webp", width: 250, height: 350 },
  },
  relationships: {
    tags: {
      data: [
        { type: "tags", id: "12" },
        { type: "tags", id: "11" },
      ],
    },
  },
};
const tag = { type: "tags", id: "12", attributes: { namespace: "artist", name: "example name" } };
const listing = {
  data: [gallery],
  meta: { page: { number: 2, size: 48, total: 97 } },
};
const json = (body: unknown) =>
  Response.json(body, { headers: { "Content-Type": "application/vnd.api+json" } });

const page = (n: number) => ({
  n,
  width: 2243,
  height: 3200,
  thumb: { url: `${cdn}/thumbnails/${n}.webp` },
  optimized: { url: `${cdn}/optimized/${n}.webp` },
  original: { url: `${cdn}/54/aa/${n}.png` },
});
const download = (pages: unknown[], id = 7) =>
  new Response(
    `<script id="download-data" type="application/json">${JSON.stringify({ gallery: { id }, pages })}</script>`,
  );

const respond = (...responses: Response[]) => {
  const fetch = spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected fetch"));
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  const requests = () => fetch.mock.calls.map(([url, init]) => new Request(String(url), init));
  return requests;
};

afterEach(() => mock.restore());

test("browses and searches the JSON:API with one request per result page", async () => {
  const requests = respond(json(listing), json(listing));
  const source = koakuma({ apiKey, ...browser });
  const result = await source.getListing({ searchQuery: null, page: 2 });
  expect(result).toEqual({
    currentPage: 2,
    maximumPages: 3,
    galleries: [
      {
        key: "ko",
        id: "7",
        title: { display: "Sample Gallery", original: null },
        language: "jp",
        cover: { src: site + "/covers/7.webp", width: 250, height: 350 },
      },
    ],
  });
  const searchQuery = 'title:"A & B" language:english';
  await source.getListing({ searchQuery, page: 2 });
  const calls = requests();
  expect(calls).toHaveLength(2);
  for (const req of calls) {
    const url = new URL(req.url);
    expect(url.origin + url.pathname).toBe(site + "/api/v1/galleries");
    expect(url.searchParams.get("page[number]")).toBe("2");
    expect(url.searchParams.get("page[size]")).toBe("48");
    expect(req.headers.get("authorization")).toBe("Bearer test-key");
    expect(req.headers.get("accept")).toBe("application/vnd.api+json");
    expect(req.headers.has("cookie")).toBe(false);
    expect(req.redirect).toBe("manual");
  }
  expect(new URL(calls[0]!.url).searchParams.has("filter[q]")).toBe(false);
  expect(new URL(calls[1]!.url).searchParams.get("filter[q]")).toBe(searchQuery);
});

test("spaces new searches from the previous response while allowing pagination", async () => {
  const started: number[] = [];
  let firstResponse = 0;
  const fetchListing = async () => {
    started.push(Date.now());
    if (started.length === 1) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      firstResponse = Date.now();
    }
    return json(listing);
  };
  spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(fetchListing, { preconnect: globalThis.fetch.preconnect }),
  );
  const source = koakuma({ apiKey });
  await Promise.all([
    source.getListing({ searchQuery: "english", page: 1 }),
    source.getListing({ searchQuery: "english", page: 2 }),
    source.getListing({ searchQuery: "japanese", page: 1 }),
  ]);
  expect(started).toHaveLength(3);
  expect(started[1]! - firstResponse).toBeLessThan(3000);
  expect(started[2]! - firstResponse).toBeGreaterThanOrEqual(3000);
});

test("resolves numeric tags to exact searches and categories to bitmasks", async () => {
  const requests = respond(json({ data: tag }), json(listing), json(listing));
  const source = koakuma({ apiKey });
  await source.getTagListing({ id: "12", page: 2 });
  await source.getTagListing({ id: "category:artistcg", page: 2 });
  const urls = requests().map((req) => new URL(req.url));
  expect(urls[0]!.pathname).toBe("/api/v1/tags/12");
  expect(urls[1]!.searchParams.get("filter[q]")).toBe("artist:example_name$");
  expect(urls[2]!.searchParams.get("filter[cat]")).toBe("4");
  expect(urls[2]!.searchParams.has("filter[q]")).toBe(false);
});

test("joins included tags in relationship order, handles a missing cover, and stays API-only by default", async () => {
  const requests = respond(
    json({
      data: { ...gallery, attributes: { ...gallery.attributes, language: null, cover: null } },
      included: [
        { type: "tags", id: "11", attributes: { name: "landscape", namespace: "other" } },
        tag,
        { ...tag, id: "13" },
      ],
    }),
  );
  const source = koakuma({ apiKey });
  const result = await source.getGallery({ id: "7" });
  expect(result).toMatchObject({
    pageCount: 2,
    externalReaderUrl: site + "/g/7/read/1",
    language: null,
    cover: { src: site + "/logo-96.webp" },
    tags: [
      { id: "category:manga", type: TagType.Category },
      { id: "12", type: TagType.Artist, slug: "example-name" },
      { id: "11", type: TagType.Tag },
    ],
  });
  await expect(getFullGallery(source, "7")).rejects.toThrow("originals require");
  expect(requests().map((req) => req.url)).toEqual([site + "/api/v1/galleries/7?include=tags"]);
});

test("uses the merged gallery's originals and reuses one download across page windows", async () => {
  const requests = respond(
    new Response(null, { status: 301, headers: { Location: "/api/v1/galleries/7?include=tags" } }),
    json({ data: gallery }),
    download([page(2), page(1)]),
    new Response("image", { headers: { "Content-Type": "image/png" } }),
  );
  const source = koakuma({ apiKey, ...browser });
  const metadata = await source.getGallery({ id: "6" });
  expect(metadata.id).toBe("7");
  expect("externalReaderUrl" in metadata).toBe(false);
  expect(requests()).toHaveLength(2);
  const first = await getGalleryPage(source, { id: "6", offset: 0, limit: 1 });
  expect(first).toEqual({
    pages: [{ order: 1, src: page(1).original.url, width: 2243, height: 3200 }],
    nextOffset: 1,
  });
  const last = await getGalleryPage(source, { id: "6", offset: 1, limit: 10 });
  expect(last.nextOffset).toBeNull();
  expect(last.pages[0]?.order).toBe(2);
  expect((await getFullGallery(source, "6")).pages).toHaveLength(2);
  expect(await source.getImage({ url: first.pages[0]!.src })).toEqual(Buffer.from("image"));
  const calls = requests();
  expect(calls).toHaveLength(4);
  expect(calls[1]!.headers.get("authorization")).toBe("Bearer test-key");
  expect(calls[1]!.headers.has("cookie")).toBe(false);
  expect(calls[2]!.url).toBe(site + "/g/7/download");
  expect(calls[2]!.method).toBe("GET");
  expect(calls[2]!.redirect).toBe("error");
  expect(calls[2]!.headers.get("cookie")).toBe(
    "__Host-session=session-value; __Host-prefs=prefs-value==; techaro.lol-anubis-auth-8702d140=auth-value",
  );
  expect(calls[2]!.headers.get("user-agent")).toBe(browser.userAgent);
  expect(calls[2]!.headers.has("authorization")).toBe(false);
  expect(calls[3]!.headers.has("authorization")).toBe(false);
  expect(calls[3]!.headers.has("cookie")).toBe(false);
  expect(calls[3]!.url).toBe(page(1).original.url);
  expect(calls[3]!.redirect).toBe("error");
});

test("rejects challenge pages and incomplete downloads without caching failed results", async () => {
  respond(
    json({ data: gallery }),
    new Response("<html>Verify</html>"),
    download([page(1), page(1)]),
    download([page(1)]),
    download([page(1), page(2)]),
  );
  const source = koakuma({ apiKey, ...browser });
  await expect(getFullGallery(source, "7")).rejects.toThrow("browser session");
  await expect(getFullGallery(source, "7")).rejects.toThrow("Incomplete");
  await expect(getFullGallery(source, "7")).rejects.toThrow("Incomplete");
  expect((await getFullGallery(source, "7")).pages).toHaveLength(2);
});

test("rejects mismatched manifests, missing originals, invalid dimensions and foreign hosts", async () => {
  respond(
    json({ data: gallery }),
    download([page(1), page(2)], 8),
    download([page(1), { ...page(2), original: null }]),
    download([page(1), { ...page(2), width: 0 }]),
    download([page(1), { ...page(2), original: { url: "https://example.org/image.png" } }]),
    new Response('<script id="download-data">{</script>'),
  );
  const source = koakuma({ apiKey, ...browser });
  await expect(getFullGallery(source, "7")).rejects.toThrow("Unexpected Koakuma download");
  await expect(getFullGallery(source, "7")).rejects.toThrow("Invalid Koakuma original");
  await expect(getFullGallery(source, "7")).rejects.toThrow("Invalid Koakuma original");
  await expect(getFullGallery(source, "7")).rejects.toThrow("image URL");
  await expect(getFullGallery(source, "7")).rejects.toThrow("Invalid Koakuma download manifest");
});

test("requires only individual cookie values and a matching user agent when configured", () => {
  expect(() => koakuma({ apiKey, userAgent: browser.userAgent })).toThrow("session");
  expect(() => koakuma({ apiKey, ...browser, prefs: "" })).toThrow("prefs");
  expect(() => koakuma({ apiKey, ...browser, anubisAuth: "" })).toThrow("anubisAuth");
  expect(() => koakuma({ apiKey, ...browser, userAgent: "" })).toThrow("userAgent");
  expect(() => koakuma({ apiKey, ...browser, userAgent: "a\nb" })).toThrow("userAgent");
  for (const session of ["__Host-session=value", "a;b=c", "a\nb"]) {
    expect(() => koakuma({ apiKey, ...browser, session })).toThrow("session");
  }
});

test("rejects invalid options, input, redirects and untrusted image URLs", async () => {
  expect(() => koakuma({ apiKey: "" })).toThrow("API key");
  const requests = respond(
    new Response(null, {
      status: 301,
      headers: { Location: "https://example.org/api/v1/galleries/7" },
    }),
  );
  const source = koakuma({ apiKey });
  await expect(source.getGallery({ id: "../me" })).rejects.toThrow("ID");
  await expect(source.getListing({ page: 10001, searchQuery: null })).rejects.toThrow("page");
  await expect(source.getTagListing({ id: "1", page: 0 })).rejects.toThrow("page");
  await expect(getGalleryPage(source, { id: "7", offset: -1, limit: 1 })).rejects.toThrow("offset");
  for (const url of [
    "https://s1.ibarakasen.org.example.org/data/test",
    "http://localhost/",
    site + "/api/v1/me",
  ]) {
    await expect(source.getImage({ url })).rejects.toThrow("image URL");
  }
  await expect(source.getGallery({ id: "7" })).rejects.toThrow("redirect");
  expect(requests()).toHaveLength(1);
});

test("honors Retry-After on the API and rejects non-image responses", async () => {
  const requests = respond(
    Response.json(
      { errors: [{ code: "rate-limit", detail: "Slow down" }] },
      { status: 429, headers: { "Retry-After": "3" } },
    ),
    new Response("challenge"),
  );
  const source = koakuma({ apiKey });
  await expect(source.getListing({ page: 1, searchQuery: null })).rejects.toThrow(
    "429: Slow down (retry after 3s)",
  );
  await expect(source.getGallery({ id: "7" })).rejects.toThrow("retry after");
  expect(requests()).toHaveLength(1);
  await expect(source.getImage({ url: cdn + "/thumbnails/1.webp" })).rejects.toThrow(
    "image unavailable",
  );
});
