import { Elysia } from "elysia";
import { authPlugin } from "./lib/session";
import { accountRoutes } from "./modules/account/routes";
import { cartRoutes } from "./modules/cart/routes";
import { catalogRoutes } from "./modules/catalog/routes";
import { geoRoutes } from "./modules/geo/routes";
import { systemRoutes } from "./modules/system/routes";
import { uploadRoutes } from "./modules/uploads/routes";
import { wishlistRoutes } from "./modules/wishlist/routes";
import { checkoutRoutes } from "./modules/checkout/routes";
import { orderRoutes } from "./modules/orders/routes";
import { paymentRoutes } from "./modules/payments/routes";
import { adminApplicationRoutes, applicationRoutes } from "./modules/sellers/routes";
import { sellerRoutes } from "./modules/seller/routes";
import { internalRoutes } from "./modules/internal/routes";
import { returnRoutes } from "./modules/returns/routes";
import { adminRoutes } from "./modules/admin/routes";
import { adminSetupRoutes } from "./modules/admin/setup-routes";
import { reviewRoutes } from "./modules/reviews/routes";
import { notificationRoutes } from "./modules/notifications/routes";

// Every route lives under /api: in the browser the API shares the site's origin
// (Next rewrites /api/* here), so cookies need no CORS.
// Built here without listen() so integration tests can call app.handle().
export const app = new Elysia()
  // JSON and CSV only: never let a browser sniff them into something runnable
  .onRequest(({ set }) => {
    set.headers["x-content-type-options"] = "nosniff";
  })
  .use(authPlugin).use(systemRoutes).use(uploadRoutes).use(catalogRoutes)
  .use(geoRoutes)
  .use(accountRoutes)
  .use(cartRoutes)
  .use(wishlistRoutes)
  .use(checkoutRoutes)
  .use(orderRoutes)
  .use(paymentRoutes)
  .use(applicationRoutes)
  .use(adminApplicationRoutes)
  .use(adminRoutes)
  .use(adminSetupRoutes)
  .use(sellerRoutes)
  .use(returnRoutes)
  .use(reviewRoutes)
  .use(notificationRoutes)
  .use(internalRoutes);

export type App = typeof app;
