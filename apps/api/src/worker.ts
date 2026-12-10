import { Worker } from "bullmq";
import { redisConnection } from "./lib/redis";
import { EMAIL_QUEUE, type EmailJob } from "./queues/email";

const worker = new Worker<EmailJob>(
  EMAIL_QUEUE,
  async (job) => {
    // TODO: plug in a real mail provider
    console.log(`[email] to=${job.data.to} subject=${job.data.subject}`);
  },
  { connection: redisConnection },
);

worker.on("failed", (job, err) => console.error(`[email] job ${job?.id} failed`, err));
console.log("Worker listening on queue:", EMAIL_QUEUE);
