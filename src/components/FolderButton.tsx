import { useRef } from "react";
import { FolderOpen } from "lucide-react";
import { createImageList } from "@/engines/transform";
import { getFilesFromHandle } from "@/functions";
import { homeState } from "@/states/home";

export function FolderButton({ disabled = false }: { disabled?: boolean }) {
  const fallback = useRef<HTMLInputElement>(null);

  const add = async (files: File[]) => {
    if (files.length) await createImageList(files);
    else homeState.showNotice("文件夹里没有可处理的图片");
  };
  const open = async () => {
    if (!window.showDirectoryPicker) {
      fallback.current?.click();
      return;
    }
    try {
      await add(await getFilesFromHandle(await window.showDirectoryPicker()));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        homeState.showNotice("无法打开这个文件夹，请拖入图片重试");
      }
    }
  };

  return (
    <>
      <input hidden multiple type="file" aria-label="选择文件夹" ref={input => {
        fallback.current = input;
        input?.setAttribute("webkitdirectory", "");
      }} onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        if (files.length) void add(files);
        event.currentTarget.value = "";
      }} />
      <button type="button" className="button" disabled={disabled} onClick={open}>
        <FolderOpen size={18} />添加文件夹
      </button>
    </>
  );
}
