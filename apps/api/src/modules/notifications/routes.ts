import { Elysia } from "elysia";
import { sql } from "drizzle-orm";
import { db } from "@repo/db";
import { MarkReadBody, NotificationList, NotificationListQuery, UnreadCount } from "@repo/contracts";
import { authPlugin } from "../../lib/session";
import { rows } from "../cart/queries";

const PAGE = 20;
const unread = async (userId: string) =>
  (await rows<{ n: number }>(sql`select count(*)::int as n from notifications where user_id = ${userId} and read_at is null`))[0]!.n;

/** The signed-in user's own notices; never anyone else's. */
export const notificationRoutes = new Elysia({ prefix: "/api/notifications" })
  .use(authPlugin)
  .onBeforeHandle(({ set }) => {
    set.headers["cache-control"] = "private, no-store";
  })
  .guard({ auth: true }, (app) =>
    app
      .get(
        "/",
        async ({ user, query }) => {
          const page = Math.floor(query.page ?? 1);
          const [{ total }] = (await rows<{ total: number }>(sql`select count(*)::int as total from notifications where user_id = ${user.id}`)) as [{ total: number }];
          const items = await rows<{ id: string; type: "order.new" | "stock.low"; data: Record<string, string | number>; link: string | null; readAt: Date | null; createdAt: Date }>(sql`
            select id, type, data, link, read_at as "readAt", created_at as "createdAt" from notifications
            where user_id = ${user.id} order by created_at desc, id limit ${PAGE} offset ${(page - 1) * PAGE}`);
          return {
            items: items.map((n) => ({ id: n.id, type: n.type, data: n.data, link: n.link, read: n.readAt !== null, createdAt: new Date(n.createdAt).toISOString() })),
            page,
            pageCount: Math.max(1, Math.ceil(total / PAGE)),
            unread: await unread(user.id),
          };
        },
        { query: NotificationListQuery, response: NotificationList },
      )
      .get("/unread-count", async ({ user }) => ({ unread: await unread(user.id) }), { response: UnreadCount })
      .post(
        "/read",
        async ({ user, body }) => {
          await db.execute(
            "all" in body
              ? sql`update notifications set read_at = now() where user_id = ${user.id} and read_at is null`
              : sql`update notifications set read_at = now() where user_id = ${user.id} and read_at is null
                    and id in (${sql.join(body.ids.map((id) => sql`${id}::uuid`), sql`, `)})`,
          );
          return { unread: await unread(user.id) };
        },
        { body: MarkReadBody, response: UnreadCount },
      ),
  );
