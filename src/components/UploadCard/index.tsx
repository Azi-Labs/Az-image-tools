import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowUpRight, ImagePlus, Pause, Play, ShieldCheck } from "lucide-react";
import { ImageInput } from "../ImageInput";
import { FolderButton } from "../FolderButton";
import { Mimes } from "@/mimes";
import { createImageList } from "@/engines/transform";
import { homeState } from "@/states/home";
import style from "./index.module.scss";

const sample = "/alpenglow.svg";

const formats = Object.keys(Mimes)
  .filter((format) => format !== "jpeg")
  .map((format) => format === "webp" ? "WebP" : format.toUpperCase())
  .join(" / ");

// 示例取自当前画面。按需在本机转成 PNG，和用户选取的文件共用预设、队列和编解码器。
async function renderExample() {
  // 试压始终用同一张静帧，避免风景动画影响各次压缩的体积对比。
  const image = new Image();
  image.src = sample;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
}

export function UploadCard({ dragActive, children }: {
  dragActive: boolean;
  children: ReactNode;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const sampleRef = useRef<HTMLImageElement>(null);
  const [preparing, setPreparing] = useState(false);

  const [paused, setPaused] = useState(false);
  const toggleLabel = paused ? "播放风景动画" : "暂停风景动画";

  // 只移动插画图层，文字和文件选择按钮始终保持原位。
  const pan = (event: PointerEvent<HTMLDivElement>) => {
    const image = sampleRef.current;
    if (!image || event.pointerType !== "mouse" || paused || image.currentSrc === image.src) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - left) / width - .5) * -2.6;
    const y = ((event.clientY - top) / height - .5) * -2.6;
    image.style.translate = `${x}% ${y}%`;
  };

  const tryExample = async () => {
    const image = sampleRef.current;
    if (!image || preparing) return;
    setPreparing(true);
    try {
      const blob = await renderExample();
      // 期间切换工具或拖入了自己的照片，不再把示例混入队列。
      if (sampleRef.current !== image || homeState.list.size) return;
      if (!blob) throw new Error("Cannot render sample");
      await createImageList([new File([blob], "湖畔晚霞.png", { type: blob.type })]);
    } catch {
      if (sampleRef.current === image) homeState.showNotice("示例图加载失败，请选择本机图片。");
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div
      className={style.container}
      data-active={dragActive}
      data-paused={paused}
      onPointerMove={pan}
      onPointerLeave={() => sampleRef.current?.style.removeProperty("translate")}
    >
      <picture key={paused ? "still" : "motion"}>
        {!paused && <source media="(prefers-reduced-motion: no-preference)" srcSet={sample + "?animated#motion"} />}
        <img ref={sampleRef} className={style.scene} src={sample} width="1600" height="1040" alt="" draggable={false} />
      </picture>
      <div className={style.scanner} aria-hidden="true" />
      <div className={style.corners} aria-hidden="true" />
      <div className={style.top}>
        <span><ShieldCheck aria-hidden="true" size={17} />本机处理，图片不上传</span>
        <button
          type="button"
          className={style.motion}
          aria-label={toggleLabel}
          title={toggleLabel}
          disabled={preparing}
          onClick={() => setPaused(!paused)}
        >
          <small>1600 × 1040</small>
          {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
        </button>
        {children}
      </div>
      <div className={style.intro}>
        <h1>{dragActive ? "松开即可处理" : "批量压缩图片"}</h1>
        <p>拖入或粘贴图片，批量压缩、裁剪或转格式。</p>
        <div className={style.actions}>
          <ImageInput ref={fileRef} />
          <button className="button" type="button" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={19} />选择图片
          </button>
          <FolderButton />
        </div>
      </div>
      <div className={style.bottom}>
        <span>{formats}</span>
        <button type="button" onClick={tryExample} disabled={preparing}>
          {preparing ? "准备示例图…" : "试压这张风景图"} <ArrowUpRight aria-hidden="true" size={17} />
        </button>
      </div>
    </div>
  );
}
