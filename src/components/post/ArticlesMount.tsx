"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { init, type ArticlesData } from "@/client/articles";

/* Mounts the articles index on the server-rendered #articles with the data embedded beside it. */
export function ArticlesMount({ id, dataId }: { id: string; dataId: string }) {
  const router = useRouter();
  useEffect(() => {
    const root = document.getElementById(id);
    const json = document.getElementById(dataId);
    if (!root || !json) return;
    let data: ArticlesData;
    try {
      data = JSON.parse(json.textContent || "") as ArticlesData;
    } catch {
      return;
    }
    return init(root, data, { navigate: href => router.push(href) });
  }, [id, dataId, router]);
  return null;
}
