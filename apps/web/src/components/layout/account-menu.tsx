"use client";

import { ChevronDown, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link, usePathname } from "@/i18n/navigation";
import { authClient, useSession } from "@/lib/auth-client";

const linkClass =
  "flex items-center gap-1.5 rounded-sm px-1 py-1 text-sm leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta";

/**
 * Header account entry. Reads the session in the browser, so pages stay the same HTML
 * for every visitor (cacheable) and only this button differs.
 */
export function AccountMenu() {
  const t = useTranslations("Header");
  const pathname = usePathname();
  const router = useRouter();
  const { data, isPending } = useSession();

  if (isPending) return <span className="block h-9 w-24" aria-hidden />;
  if (!data) {
    const next = pathname === "/" ? undefined : pathname;
    return (
      <Link href={{ pathname: "/sign-in", query: next ? { next } : {} }} className={linkClass} data-testid="sign-in-link">
        <UserRound className="size-5" aria-hidden />
        {t("signIn")}
      </Link>
    );
  }

  const role = (data.user as { role?: string | null }).role;

  async function signOut() {
    await authClient.signOut();
    toast.success(t("signedOut"));
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={linkClass} aria-label={t("accountMenu")} data-testid="account-menu">
        <span className="flex flex-col items-start">
          <span className="max-w-32 truncate text-xs text-header-foreground/80">{t("hello", { name: data.user.name })}</span>
          <span className="font-semibold">{t("account")}</span>
        </span>
        <ChevronDown className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem render={<Link href="/account" />}>{t("myAccount")}</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/profile" />}>{t("profile")}</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/orders" />}>{t("orders")}</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/addresses" />}>{t("addresses")}</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/wishlist" />}>{t("wishlist")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        {role === "seller" || role === "admin" ? (
          <DropdownMenuItem render={<Link href="/seller" data-testid="seller-center-link" />}>{t("sellerCenter")}</DropdownMenuItem>
        ) : (
          <DropdownMenuItem render={<Link href="/sell" />}>{t("sell")}</DropdownMenuItem>
        )}
        {role === "admin" ? <DropdownMenuItem render={<Link href="/admin" data-testid="admin-link" />}>{t("admin")}</DropdownMenuItem> : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>{t("signOut")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
