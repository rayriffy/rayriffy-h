import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { BlurredImage } from "modules/layout/BlurredImage";
import { useEden } from "modules/utils/useEden";
import { Fragment } from "react/jsx-runtime";
import { useParams } from "router";
import { BookOpenTextIcon } from "lucide-react";
import { TagsRenderer } from "modules/reader/TagsRenderer";
import { Favorite } from "modules/reader/Favorite";
import { CenterLayout } from "modules/layout/CenterLayout";
import { Loading } from "modules/listings/Loading";
import { Failure } from "modules/listings/Failure";
import { GalleryPages } from "modules/reader/GalleryPages";

const Page = () => {
  const { key, id } = useParams("/g/:key/:id");
  const eden = useEden();
  const { isLoading, data, error } = useQuery({
    queryKey: ["gallery", key, id],
    queryFn: async () => {
      const response = await eden!.gallery.initial.get({
        query: {
          id,
          dataSource: key,
        },
      });
      if (!response.data) throw new Error("unable to parse gallery");
      return response.data;
    },
  });
  const reader =
    data && "externalReaderUrl" in data && data.externalReaderUrl
      ? URL.parse(data.externalReaderUrl)
      : null;
  const externalReader = reader?.protocol === "https:" ? reader : null;
  const progressive = data !== undefined && !("pages" in data) && !externalReader;
  const pagesQuery = useInfiniteQuery({
    queryKey: ["gallery-pages", key, id],
    enabled: progressive,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const response = await eden!.gallery.pages.get({
        query: {
          id,
          dataSource: key,
          offset: pageParam,
          limit: 20,
        },
      });
      if (!response.data) throw new Error("unable to parse gallery pages");
      return response.data;
    },
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
  });

  if (isLoading)
    return (
      <CenterLayout className="min-h-[calc(100dvh-4rem)]">
        <Loading />
      </CenterLayout>
    );

  if (error || !data)
    return (
      <CenterLayout className="min-h-[calc(100dvh-4rem)]">
        <Failure error={!data ? new Error("unable to parse gallery") : error!} />
      </CenterLayout>
    );

  const pages =
    "pages" in data ? data.pages : (pagesQuery.data?.pages.flatMap((page) => page.pages) ?? []);
  const pageCount = "pages" in data ? data.pages.length : data.pageCount;
  const pageError = pagesQuery.error instanceof Error ? pagesQuery.error : null;

  return (
    <Fragment>
      <section className="flex flex-col items-center space-y-6 p-4 container-lg">
        <div className="overflow-hidden rounded-xl shadow-md">
          <BlurredImage
            dataSource={data.key}
            src={data.cover.src}
            width={data.cover.width}
            height={data.cover.height}
            className="w-80"
            type="cover"
          />
        </div>
        <article className="w-full">
          <span className="font-semibold text-gray-600 dark:text-gray-300">{data.id}</span>
          <h1 className="pt-2 text-2xl font-bold leading-tight text-gray-700 dark:text-white">
            {data.title.display}
          </h1>
          <h2 className="text-md font-bold text-gray-500 dark:text-gray-400">
            {data.title.original}{" "}
          </h2>
          <h3 className="text-sm font-bold text-gray-500 dark:text-gray-400">{pageCount} pages</h3>
          <div className="pt-2">
            <TagsRenderer tags={data.tags} />
          </div>
        </article>
        <div className="flex w-full flex-wrap items-center gap-3">
          <Favorite gallery={data} />
          {externalReader && (
            <a
              className="btn btn-primary"
              href={externalReader.href}
              target="_blank"
              rel="noreferrer"
            >
              Read on {externalReader.hostname}
            </a>
          )}
        </div>
      </section>
      {!externalReader && (
        <Fragment>
          <div className="divider-item divider mb-8 container-4xl">
            <BookOpenTextIcon className="w-12" />
          </div>
          {progressive && pagesQuery.isPending ? (
            <CenterLayout className="py-12">
              <Loading />
            </CenterLayout>
          ) : (
            <GalleryPages
              dataSource={data.key}
              error={pageError}
              hasNextPage={progressive && pagesQuery.hasNextPage}
              isFetchingNextPage={pagesQuery.isFetchingNextPage}
              onLoadMore={() => void pagesQuery.fetchNextPage()}
              pages={pages}
            />
          )}
        </Fragment>
      )}
    </Fragment>
  );
};

export default Page;
