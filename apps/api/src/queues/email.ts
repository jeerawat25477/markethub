import { Queue } from "bullmq";
import { redisConnection } from "../lib/redis";

export type EmailJob = { to: string; subject: string; body: string };

export const EMAIL_QUEUE = "email";
export const emailQueue = new Queue<EmailJob>(EMAIL_QUEUE, { connection: redisConnection });
