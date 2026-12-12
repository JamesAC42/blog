import type { MediaUploadResponse, MediaAssetDTO } from "@/lib/admin/api-types";
import { api } from "./api";

export const MAX_UPLOAD = 10 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];
export const UPLOAD_ACCEPT = UPLOAD_TYPES.join(",");

/** Width and height of an image file, measured in the browser; null when it cannot be decoded. */
export function measure(file: File): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      resolve(im.naturalWidth && im.naturalHeight ? { w: im.naturalWidth, h: im.naturalHeight } : null);
      URL.revokeObjectURL(url);
    };
    im.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    im.src = url;
  });
}

/** Checks done before sending, so the owner gets the reason at once; the server checks again. */
export function precheck(file: File): string | null {
  if (file.type && !UPLOAD_TYPES.includes(file.type)) return `${file.name}: only png, jpeg, webp, gif or avif`;
  if (file.size > MAX_UPLOAD) return `${file.name}: larger than 10 MB`;
  return null;
}

export async function uploadImage(file: File, alt = ""): Promise<MediaAssetDTO> {
  const bad = precheck(file);
  if (bad) throw new Error(bad);
  const dim = await measure(file);
  const fd = new FormData();
  fd.append("file", file, file.name);
  if (alt) fd.append("alt", alt);
  if (dim) {
    fd.append("width", String(dim.w));
    fd.append("height", String(dim.h));
  }
  const res = await api<MediaUploadResponse>("/api/admin/media", { method: "POST", body: fd });
  return res.asset;
}
