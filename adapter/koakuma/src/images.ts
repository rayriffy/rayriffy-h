import type { OrderedImage } from "@riffyh/commons";
import { load } from "cheerio";
import { origin, validateId } from "./api";

export interface DownloadOptions {
  session?: string;
  prefs?: string;
  anubisAuth?: string;
  userAgent?: string;
}

const cookieNames = {
  session: "__Host-session",
  prefs: "__Host-prefs",
  anubisAuth: "techaro.lol-anubis-auth-8702d140",
} as const;

export const createDownloadHeaders = (options: DownloadOptions) => {
  const keys = Object.keys(cookieNames) as (keyof typeof cookieNames)[];
  const { userAgent } = options;
  if (!userAgent && !keys.some((key) => options[key])) return;
  if (!userAgent?.trim() || /[\r\n]/.test(userAgent)) {
    throw new Error("Koakuma downloads require a userAgent without line breaks");
  }

  const cookies = keys.map((key) => {
    const value = options[key];
    if (!value || /[^!-~]|[;,"]/.test(value) || value.startsWith(cookieNames[key] + "=")) {
      throw new Error(`Set ${key} to the value of ${cookieNames[key]} only`);
    }
    return `${cookieNames[key]}=${value}`;
  });
  return { Accept: "text/html", Cookie: cookies.join("; "), "User-Agent": userAgent };
};

export const imageUrl = (src: string) => {
  const url = new URL(src, origin);
  const siteImage =
    url.origin === origin &&
    (url.pathname.startsWith("/covers/") || url.pathname === "/logo-96.webp");
  const cdnImage =
    /^https:\/\/s\d+\.ibarakasen\.org$/.test(url.origin) && url.pathname.startsWith("/data/");
  if (url.username || url.password || !(siteImage || cdnImage)) {
    throw new Error("Unexpected Koakuma image URL");
  }
  return url.href;
};

export const getImage = async ({ url }: { url: string }) => {
  const response = await fetch(imageUrl(url), {
    headers: { Referer: `${origin}/` },
    redirect: "error",
  });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) {
    throw new Error(`Koakuma image unavailable (HTTP ${response.status})`);
  }
  return Buffer.from(await response.arrayBuffer());
};

interface DownloadManifest {
  gallery: { id: number | string };
  pages: {
    n: number;
    width: number;
    height: number;
    original: { url: string };
  }[];
}

export const getOriginalPages = async (
  id: string,
  count: number,
  headers: Record<string, string>,
): Promise<OrderedImage[]> => {
  validateId(id);
  const response = await fetch(`${origin}/g/${id}/download`, {
    headers,
    redirect: "error",
  });
  if (!response.ok) {
    throw new Error(`Koakuma download HTTP ${response.status}. Check the browser session.`);
  }

  const $ = load(await response.text());
  const json = $("script#download-data").text();
  if (!json) {
    throw new Error("Koakuma download unavailable. Check the browser session and user agent.");
  }
  let manifest: DownloadManifest;
  try {
    manifest = JSON.parse(json);
  } catch {
    throw new Error("Invalid Koakuma download manifest");
  }
  if (String(manifest?.gallery?.id) !== id || !Array.isArray(manifest.pages)) {
    throw new Error("Unexpected Koakuma download manifest");
  }
  if (manifest.pages.length !== count) {
    throw new Error(`Incomplete Koakuma download for gallery ${id}`);
  }
  const pages = manifest.pages.map((page) => {
    const { n: order, width, height, original } = page ?? {};
    if (!original?.url || ![order, width, height].every((n) => Number.isSafeInteger(n) && n > 0)) {
      throw new Error(`Invalid Koakuma original for gallery ${id}`);
    }
    return { order, width, height, src: imageUrl(original.url) };
  });
  pages.sort((a, b) => a.order - b.order);
  if (pages.some((page, i) => page.order !== i + 1)) {
    throw new Error(`Incomplete Koakuma download for gallery ${id}`);
  }
  return pages;
};
