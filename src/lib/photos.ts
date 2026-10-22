import { supabase } from "./supabase";

export const MAX_PHOTOS = 5;
const MAX_SIDE = 1600; // 긴 변 기준 축소 크기(px)
const BUCKET = "uploads";

export type PhotoFolder = "submissions" | "trades";

export function photoUrl(path: string) {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// 큰 사진은 브라우저에서 줄여 올린다 (용량·업로드 시간 절약, 위치정보(EXIF)도 함께 제거됨)
async function shrink(file: File): Promise<{ blob: Blob; ext: "webp" | "jpg" }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82));
  const webp = await toBlob("image/webp");
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp" };
  const jpg = await toBlob("image/jpeg");
  if (!jpg) throw new Error("사진을 변환하지 못했어요.");
  return { blob: jpg, ext: "jpg" };
}

export async function uploadPhoto(file: File, folder: PhotoFolder) {
  if (!file.type.startsWith("image/")) throw new Error("사진 파일만 올릴 수 있어요.");
  const { blob, ext } = await shrink(file);
  if (blob.size > 5 * 1024 * 1024) throw new Error("사진 용량이 너무 커요 (최대 5MB).");
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: ext === "webp" ? "image/webp" : "image/jpeg", upsert: false });
  if (error) throw new Error(`사진을 올리지 못했어요: ${error.message}`);
  return path;
}
