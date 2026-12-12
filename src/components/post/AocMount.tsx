"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { init } from "@/client/aoc";

/* Star strips anywhere on the page: one delegated set of handlers. Render once per page. */
export function AocMount() {
  const router = useRouter();
  useEffect(() => init(document, { navigate: href => router.push(href) }), [router]);
  return null;
}
