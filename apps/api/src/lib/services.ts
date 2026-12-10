import { createQueue, createRedis, QUEUES } from "@repo/queue";
import { createStorage } from "@repo/storage";
import { env } from "../env";

export const storage = createStorage(env);
export const redis = createRedis(env.REDIS_URL);
/** Used to see whether workers are online; producers enqueue through the outbox. */
export const emailQueue = createQueue(QUEUES.email, env.REDIS_URL);
