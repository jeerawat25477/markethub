"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/** Toasts for success messages; errors stay inline next to the form that caused them. */
export function Toaster(props: ToasterProps) {
  return <Sonner position="top-center" richColors closeButton {...props} />;
}
