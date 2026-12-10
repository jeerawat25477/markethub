"use client";

import { Menu } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { CategoryNode } from "@repo/contracts";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Link } from "@/i18n/navigation";
import { pickName } from "@/lib/catalog";

/** Desktop: a bar of top-level categories, each opening a panel of sub-categories. */
export function CategoryBar({ categories }: { categories: CategoryNode[] }) {
  const t = useTranslations("Header");
  const locale = useLocale();
  return (
    <NavigationMenu aria-label={t("categoriesNav")} className="hidden max-w-none justify-start md:flex">
      <NavigationMenuList className="justify-start">
        {categories.map((c) => (
          <NavigationMenuItem key={c.id}>
            <NavigationMenuTrigger className="h-9 bg-transparent text-header-foreground hover:bg-header hover:text-header-foreground focus:bg-header data-popup-open:bg-header data-open:bg-header">
              {pickName(c.name, locale)}
            </NavigationMenuTrigger>
            <NavigationMenuContent className="w-[min(32rem,90vw)] p-3">
              <ul className="grid grid-cols-2 gap-1">
                {c.children.map((child) => (
                  <li key={child.id}>
                    <NavigationMenuLink render={<Link href={`/c/${child.slug}`} />}>{pickName(child.name, locale)}</NavigationMenuLink>
                  </li>
                ))}
                <li className="col-span-2 border-t pt-1">
                  <NavigationMenuLink render={<Link href={`/c/${c.slug}`} />} className="font-medium">
                    {t("viewAll", { name: pickName(c.name, locale) })}
                  </NavigationMenuLink>
                </li>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

/** Mobile: a drawer with every category. */
export function CategoryDrawer({ categories }: { categories: CategoryNode[] }) {
  const t = useTranslations("Header");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t("menu")}
        className="flex size-10 items-center justify-center rounded-md hover:bg-header-muted focus-visible:outline-2 focus-visible:outline-cta md:hidden"
      >
        <Menu className="size-6" aria-hidden />
      </SheetTrigger>
      <SheetContent side="left" className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t("allCategories")}</SheetTitle>
        </SheetHeader>
        <nav aria-label={t("categoriesNav")} className="px-4 pb-6">
          <ul className="space-y-4">
            {categories.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.slug}`} onClick={() => setOpen(false)} className="font-semibold hover:underline">
                  {pickName(c.name, locale)}
                </Link>
                <ul className="mt-1 space-y-0.5 border-l pl-3">
                  {c.children.map((child) => (
                    <li key={child.id}>
                      <Link
                        href={`/c/${child.slug}`}
                        onClick={() => setOpen(false)}
                        className="block py-1.5 text-sm text-muted-foreground hover:text-foreground"
                      >
                        {pickName(child.name, locale)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
