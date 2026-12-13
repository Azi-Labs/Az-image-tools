import type { ImageItem } from "@/states/home";

/** 下载只取完成的结果。失败项有时也带一份原文件，不能计入成功。 */
export function downloadPlan(items: Iterable<ImageItem>, names: Map<number, string>) {
  const all: Array<{ name: string; blob: Blob }> = [];
  const smaller: typeof all = [];
  for (const item of items) {
    if (item.status !== "done" || !item.compress?.blob.size) continue;
    const file = { name: names.get(item.key) ?? item.name, blob: item.compress.blob };
    all.push(file);
    if (file.blob.size < item.blob.size) smaller.push(file);
  }
  return { all, smaller };
}
