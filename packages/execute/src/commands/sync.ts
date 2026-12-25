import task from "tasuku";
import mongoose from "mongoose";
import { GalleryModel } from "@riffyh/database";

import { getFullGallery, type Config, type Store, type DataSource } from "@riffyh/commons";

export const getMissingGalleryIds = (
  ids: readonly (string | number)[],
  existing: readonly { id: string }[],
) => {
  // Configs loaded at runtime can contain numeric IDs even though Store specifies strings.
  const missing = new Set(ids.map(String));
  for (const { id } of existing) missing.delete(id);
  return [...missing];
};

export const sync = async (config: Config) => {
  if (process.env.MONGODB_URI === undefined) throw new Error("mongo url not provided");

  await mongoose.connect(process.env.MONGODB_URI);

  if (config.store) {
    for (const store of config.store) {
      await storeIterator(store, config.dataSources);
    }
  }

  await mongoose.disconnect();
};

const storeIterator = async (store: Store, dataSources: DataSource[]) =>
  task(store.key, async ({ setTitle, setError }) => {
    const dataSource = dataSources.find((d) => d.key === store.key);

    if (!dataSource) {
      setError("data source for " + store.key + " not found");
      return;
    }

    setTitle(dataSource.name);

    const existingDocs = await GalleryModel.find({ key: store.key }, "id").lean();
    const missingIds = getMissingGalleryIds(store.ids, existingDocs);

    let successCount = 0;
    let failedCount = 0;
    const totalCount = missingIds.length;

    const updateTitle = () =>
      setTitle(`${dataSource.name} ${successCount} / ${totalCount} (${failedCount} failed)`);
    updateTitle();

    for (const id of missingIds) {
      try {
        const { language, ...gallery } = await getFullGallery(dataSource, id);

        await GalleryModel.create({
          ...gallery,
          locale: language,
        });

        successCount++;
      } catch {
        failedCount++;
      }

      updateTitle();
    }
  });
