import pThrottle from "p-throttle";

export const origin = "https://koakuma.moe";
const mediaType = "application/vnd.api+json";

export interface GalleryResource {
  id: string;
  attributes: {
    title: string;
    cover: { url: string; width: number; height: number } | null;
    category: { slug: string; name: string };
    language: { code: string; name: string } | null;
    pages: number;
  };
  relationships?: { tags?: { data: { id: string }[] } };
}

export interface TagResource {
  id: string;
  attributes: { namespace: string; name: string };
}

export interface GalleryDocument {
  data: GalleryResource;
  included?: TagResource[];
}

interface ListDocument {
  data: GalleryResource[];
  meta: { page: { number: number; size: number; total: number } };
}

export const validateId = (id: string) => {
  if (!/^[1-9]\d*$/.test(id)) throw new Error("Invalid Koakuma ID");
};

export const validatePage = (page: number) => {
  if (!Number.isInteger(page) || page < 1 || page > 10_000) {
    throw new Error("Koakuma page must be between 1 and 10000");
  }
};

interface ErrorDocument {
  errors?: { code?: string; detail?: string; meta?: { retry?: number } }[];
}

export const createApi = (apiKey: string) => {
  if (!apiKey || /\s/.test(apiKey)) throw new Error("Koakuma requires a valid API key");

  let retryAt = 0;
  const request = pThrottle({ limit: 240, interval: 60_000, strict: true })((url: URL) => {
    const remaining = Math.ceil((retryAt - Date.now()) / 1000);
    if (remaining > 0) throw new Error(`Koakuma API unavailable (retry after ${remaining}s)`);
    return fetch(url, {
      headers: { Accept: mediaType, Authorization: `Bearer ${apiKey}` },
      redirect: "manual",
    });
  });

  const get = async <T>(path: string, params: Record<string, string> = {}): Promise<T> => {
    const url = new URL(`/api/v1/${path}`, origin);
    url.search = new URLSearchParams(params).toString();
    let response = await request(url);

    // Merged galleries redirect to the current revision. Keep the key on the API.
    if (response.status === 301 && path.startsWith("galleries/")) {
      const location = response.headers.get("location");
      const next = location && new URL(location, url);
      if (!next || next.origin !== origin || !/^\/api\/v1\/galleries\/\d+$/.test(next.pathname)) {
        throw new Error("Unexpected Koakuma gallery redirect");
      }
      response = await request(next);
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as ErrorDocument | null;
      const error = body?.errors?.[0];
      const retry = Number(response.headers.get("retry-after") ?? error?.meta?.retry);
      if (
        (response.status === 429 || response.status === 503) &&
        Number.isFinite(retry) &&
        retry > 0
      ) {
        retryAt = Math.max(retryAt, Date.now() + retry * 1000);
      }
      const message = error?.detail || error?.code || response.statusText;
      throw new Error(
        `Koakuma API ${response.status}: ${message}${retry ? ` (retry after ${retry}s)` : ""}`,
      );
    }
    if (!response.headers.get("content-type")?.includes("json")) {
      throw new Error("Expected a Koakuma JSON:API response");
    }
    return response.json() as Promise<T>;
  };

  let searchQueue = Promise.resolve();
  let lastSearch: string | undefined;
  let nextSearchAt = 0;

  return {
    list(page: number, query?: string | null, category?: number) {
      validatePage(page);
      const list = () =>
        get<ListDocument>("galleries", {
          "page[number]": String(page),
          "page[size]": "48",
          include: "",
          ...(query && { "filter[q]": query }),
          ...(category && { "filter[cat]": String(category) }),
        });
      if (!query) return list();

      const result = searchQueue.then(async () => {
        // Koakuma exempts pagination. Start the next search window after the
        // response so network latency can't put two arrivals under 3s apart.
        if (query === lastSearch) return list();
        const delay = nextSearchAt - Date.now();
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
        const document = await list();
        lastSearch = query;
        nextSearchAt = Date.now() + 3_000;
        return document;
      });
      searchQueue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    gallery(id: string) {
      validateId(id);
      return get<GalleryDocument>(`galleries/${id}`, { include: "tags" });
    },
    tag(id: string) {
      validateId(id);
      return get<{ data: TagResource }>(`tags/${id}`);
    },
  };
};
