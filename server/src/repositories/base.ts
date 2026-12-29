import {
  Db,
  Filter,
  UpdateFilter,
  WithId,
  OptionalUnlessRequiredId,
  Document,
} from "mongodb";

type LooseFilter = Record<string, unknown>;
type LooseUpdate = Record<string, unknown>;

export class BaseRepository<T extends Document> {
  protected collectionName: string;

  constructor(
    protected db: Db,
    collectionName: string,
  ) {
    this.collectionName = collectionName;
  }

  protected get collection() {
    return this.db.collection<T>(this.collectionName);
  }

  async insertOne(doc: OptionalUnlessRequiredId<T>): Promise<void> {
    const record = doc as unknown as Record<string, unknown>;
    if (record["id"] !== undefined) {
      record["_id"] = record["id"];
    }

    await this.collection.insertOne(
      record as unknown as OptionalUnlessRequiredId<T>,
    );
  }

  async findOne(filter: LooseFilter): Promise<WithId<T> | null> {
    return this.collection.findOne(filter as Filter<T>);
  }

  async find(
    filter: LooseFilter,
    options?: { limit?: number; sort?: Record<string, 1 | -1> },
  ): Promise<WithId<T>[]> {
    let cursor = this.collection.find(filter as Filter<T>);
    if (options?.sort) cursor = cursor.sort(options.sort);
    if (options?.limit) cursor = cursor.limit(options.limit);
    return cursor.toArray();
  }

  async updateOne(
    filter: LooseFilter,
    update: LooseUpdate,
    options?: Record<string, unknown>,
  ): Promise<void> {
    await this.collection.updateOne(
      filter as Filter<T>,
      update as UpdateFilter<T>,
      options,
    );
  }

  async updateMany(filter: LooseFilter, update: LooseUpdate): Promise<void> {
    await this.collection.updateMany(
      filter as Filter<T>,
      update as UpdateFilter<T>,
    );
  }

  async deleteOne(filter: LooseFilter): Promise<void> {
    await this.collection.deleteOne(filter as Filter<T>);
  }

  async count(filter: LooseFilter): Promise<number> {
    return this.collection.countDocuments(filter as Filter<T>);
  }

}
