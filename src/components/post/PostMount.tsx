"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { init } from "@/client/post";

/* Mounts the article behaviours on the server-rendered #post and releases them on unmount. */
export function PostMount({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    const root = document.getElementById(id);
    if (!root) return;
    return init(root, { navigate: href => router.push(href) });
  }, [id, router]);
  return null;
}
