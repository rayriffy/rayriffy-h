import {
  TagType,
  type GalleryMetadata,
  type Language,
  type ListingResult,
  type Tag,
} from "@riffyh/commons";
import { type GalleryDocument, type GalleryResource, type TagResource, validateId } from "./api";
import { imageUrl } from "./images";

export const key = "ko";

const languages = new Map<string, Language>([
  ["en", "en"],
  ["us", "en"],
  ["gb", "en"],
  ["english", "en"],
  ["jp", "jp"],
  ["ja", "jp"],
  ["japanese", "jp"],
  ["cn", "cn"],
  ["zh", "cn"],
  ["chinese", "cn"],
  ["kr", "kr"],
  ["ko", "kr"],
  ["korean", "kr"],
  ["th", "th"],
  ["thai", "th"],
]);

const tagTypes = new Map<string, TagType>([
  ["artist", TagType.Artist],
  ["character", TagType.Character],
  ["group", TagType.Group],
  ["language", TagType.Language],
  ["parody", TagType.Parody],
]);

export const categories = new Map([
  ["manga", 1],
  ["doujinshi", 2],
  ["artistcg", 4],
  ["non-h", 8],
  ["cosplay", 16],
]);

export const toListingGallery = ({
  id,
  attributes,
}: GalleryResource): ListingResult["galleries"][number] => {
  validateId(id);
  const { title, language, cover } = attributes;
  return {
    key,
    id,
    title: { display: title, original: null },
    language: language
      ? (languages.get(language.code) ?? languages.get(language.name.toLowerCase()) ?? null)
      : null,
    cover: cover
      ? { src: imageUrl(cover.url), width: cover.width, height: cover.height }
      : { src: imageUrl("/logo-96.webp"), width: 96, height: 96 },
  };
};

export const toMetadata = ({ data, included = [] }: GalleryDocument): GalleryMetadata => {
  const { category, pages } = data.attributes;
  if (!Number.isSafeInteger(pages) || pages < 0) throw new Error("Invalid Koakuma page count");

  const tags: Tag[] = [];
  if (categories.has(category.slug)) {
    tags.push({
      key,
      id: `category:${category.slug}`,
      slug: category.slug,
      name: category.name,
      type: TagType.Category,
    });
  }

  const byId = new Map(included.map((tag) => [tag.id, tag.attributes]));
  for (const { id } of data.relationships?.tags?.data ?? []) {
    const tag = byId.get(id);
    if (!tag) continue;
    tags.push({
      key,
      id,
      slug: tag.name.toLowerCase().replaceAll(" ", "-"),
      name: tag.name,
      type: tagTypes.get(tag.namespace) ?? TagType.Tag,
    });
  }

  return { ...toListingGallery(data), pageCount: pages, tags };
};

export const tagQuery = ({ attributes: { namespace, name } }: TagResource) => {
  // Match Koakuma's autocomplete syntax for exact, multi-word tag names.
  const term = /["\\]/.test(name) ? JSON.stringify(name + "$") : name.replaceAll(" ", "_") + "$";
  return `${namespace}:${term}`;
};
