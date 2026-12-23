import type { DataSource, GalleryMetadata, ListingResult, OrderedImage } from "@riffyh/commons";
import { createApi, origin, validatePage } from "./api";
import { categories, key, tagQuery, toListingGallery, toMetadata } from "./gallery";
import { createDownloadHeaders, getImage, getOriginalPages, type DownloadOptions } from "./images";

export interface Options extends DownloadOptions {
  apiKey: string;
}

interface CachedGallery {
  metadata: GalleryMetadata;
  expiresAt: number;
  pages?: Promise<OrderedImage[]>;
}

export const koakuma = (options: Options): DataSource => {
  const api = createApi(options.apiKey);
  const downloadHeaders = createDownloadHeaders(options);

  const list = async (
    page: number,
    query?: string | null,
    category?: number,
  ): Promise<ListingResult> => {
    const { data, meta } = await api.list(page, query, category);
    const { number, size, total } = meta.page;
    return {
      galleries: data.map(toListingGallery),
      currentPage: number,
      maximumPages: Math.min(10_000, Math.ceil(total / size)),
    };
  };

  // The download page describes all originals. Reuse it across progressive windows.
  const cache = new Map<string, CachedGallery>();
  const gallery = async (id: string): Promise<CachedGallery> => {
    const cached = cache.get(id);
    if (cached && cached.expiresAt > Date.now()) return cached;

    const metadata = toMetadata(await api.gallery(id));
    const entry = { metadata, expiresAt: Date.now() + 5 * 60_000 };
    if (cache.size >= 50) cache.delete(cache.keys().next().value!);
    cache.set(id, entry);
    return entry;
  };

  return {
    key,
    name: "Koakuma",
    iconUrl: `${origin}/favicon.ico`,
    getListing: ({ page, searchQuery }) => list(page, searchQuery),
    async getTagListing({ id, page }) {
      validatePage(page);
      if (id.startsWith("category:")) {
        const category = categories.get(id.slice("category:".length));
        if (!category) throw new Error("Unknown Koakuma category");
        return list(page, null, category);
      }
      const tag = await api.tag(id);
      return list(page, tagQuery(tag.data));
    },
    async getGallery({ id }) {
      const { metadata } = await gallery(id);
      if (downloadHeaders) return metadata;
      return { ...metadata, externalReaderUrl: `${origin}/g/${metadata.id}/read/1` };
    },
    async getGalleryPages({ id, offset, limit }) {
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
      ) {
        throw new Error("Invalid Koakuma page offset or limit");
      }
      const entry = await gallery(id);
      const { pageCount } = entry.metadata;
      if (offset >= pageCount) return { pages: [], nextOffset: null };
      if (!downloadHeaders) {
        throw new Error("Koakuma originals require session, prefs, anubisAuth and userAgent.");
      }

      entry.pages ??= getOriginalPages(entry.metadata.id, pageCount, downloadHeaders).catch(
        (error) => {
          entry.pages = undefined;
          throw error;
        },
      );
      const end = Math.min(offset + limit, pageCount);
      return {
        pages: (await entry.pages).slice(offset, end),
        nextOffset: end < pageCount ? end : null,
      };
    },
    getImage,
  };
};
