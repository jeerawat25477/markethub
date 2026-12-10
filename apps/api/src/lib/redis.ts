import type { ConnectionOptions } from "bullmq";
import { env } from "../env";

const url = new URL(env.redisUrl);

export const redisConnection: ConnectionOptions = {
  host: url.hostname,
  port: Number(url.port || 6379),
  username: url.username || undefined,
  password: url.password || undefined,
  maxRetriesPerRequest: null, // required by BullMQ workers
};
