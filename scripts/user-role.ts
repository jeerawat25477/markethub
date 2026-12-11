/**
 * `bun run user:role <email> <customer|seller|admin>`: sets a user's role in the dev
 * database (e.g. the first admin). Same code as the production command (apps/api/src/ops).
 */
import "../apps/api/src/ops/user-role";
