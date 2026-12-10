import { Worker } from "bullmq";
import nodemailer from "nodemailer";
import { assertPayload, EmailJob, QUEUES, redisConnection } from "@repo/queue";
import { env } from "../env";

const transport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
});

export function startEmailWorker() {
  const worker = new Worker(
    QUEUES.email,
    async (job) => {
      const data = assertPayload(EmailJob, job.data);
      const info = await transport.sendMail({ from: env.MAIL_FROM, ...data });
      return { messageId: info.messageId };
    },
    { connection: redisConnection(env.REDIS_URL), concurrency: 5 },
  );
  worker.on("completed", (job) => console.log(`[email] sent job=${job.id} to=${job.data.to}`));
  worker.on("failed", (job, err) => console.error(`[email] failed job=${job?.id} attempt=${job?.attemptsMade}`, err.message));
  return worker;
}
