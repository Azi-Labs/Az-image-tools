import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftRight, Download, Maximize, Minus, Plus, X } from "lucide-react";
import { observer } from "mobx-react-lite";
import { homeState } from "@/states/home";
import { createDownload, formatSize } from "@/functions";
import style from "./index.module.scss";

export const Compare = observer(() => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [split, setSplit] = useState(50);
  const [failed, setFailed] = useState(false);
  const item = homeState.list.get(homeState.compareId!);
  const file = item?.status === "done" ? item.compress : undefined;
  const ready = Boolean(item && file);
  const close = () => { homeState.compareId = null; };

  useEffect(() => {
    const element = dialog.current;
    if (!element || !ready) {
      homeState.compareId = null;
      return;
    }
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    element.showModal();
    element.querySelector("input")?.focus();
    return () => {
      element.close();
      document.documentElement.style.overflow = previous;
    };
  }, [ready]);

  // 用原图的像素尺寸算倍率。滚动的是两张图共用的画布，分隔线始终留在可见区域。
  const stage = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState<number | null>(null);
  const w = item?.width || file?.width || 1;
  const h = item?.height || file?.height || 1;
  const fit = Math.min(bounds.width / w, bounds.height / h) || 1;
  const zoom = scale ?? fit;
  const canvasWidth = Math.max(1, Math.round(w * zoom));
  const canvasHeight = Math.max(1, Math.round(h * zoom));
  const canPan = canvasWidth > bounds.width || canvasHeight > bounds.height;
  const max = Math.max(8, fit);
  const min = Math.min(.1, fit);
  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setBounds({ width: Math.floor(width), height: Math.floor(height) });
    });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  // 重新缩放时保持观察中心，方便连续检查同一块细节。
  const center = useRef({ x: .5, y: .5 });
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.scrollLeft = canvasWidth * center.current.x - el.clientWidth / 2;
    el.scrollTop = canvasHeight * center.current.y - el.clientHeight / 2;
    el.style.setProperty("--offset", el.scrollLeft + "px");
  }, [bounds, canvasWidth, canvasHeight]);

  if (!item || !file) return null;
  const reset = (value: number | null) => {
    center.current = { x: .5, y: .5 };
    setScale(value);
  };
  return (
    <dialog ref={dialog} className={style.compare} aria-label="压缩效果对比" onCancel={close}>
      <header>
        <strong title={item.name}>{item.name}</strong>
        <button type="button" className="button buttonPrimary" onClick={() =>
          createDownload(homeState.getOutputNames().get(item.key) ?? item.name, file.blob)
        }><Download size={17} />保存图片</button>
        <button type="button" aria-label="关闭对比" onClick={close}><X size={21} /></button>
      </header>
      <section ref={stage}>
        {failed ? <p role="alert">浏览器无法显示这张图，仍可保存处理结果。</p> : (
          <div className={style.frame} style={{
            width: Math.min(bounds.width, canvasWidth), height: Math.min(bounds.height, canvasHeight),
          }}>
            <div
              ref={viewport}
              className={style.viewport}
              role="group"
              aria-label={canPan ? "拖动或用方向键平移图片" : "原图与处理后图片"}
              tabIndex={canPan ? 0 : -1}
              onScroll={({ currentTarget: el }) => {
                el.style.setProperty("--offset", el.scrollLeft + "px");
                center.current = {
                  x: (el.scrollLeft + el.clientWidth / 2) / canvasWidth,
                  y: (el.scrollTop + el.clientHeight / 2) / canvasHeight,
                };
              }}
              onPointerDown={event => {
                if (!canPan || event.pointerType === "touch" || event.button !== 0) return;
                const el = event.currentTarget;
                el.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX + el.scrollLeft, y: event.clientY + el.scrollTop };
              }}
              onPointerMove={event => {
                const el = event.currentTarget;
                if (!drag.current || !el.hasPointerCapture(event.pointerId)) return;
                el.scrollLeft = drag.current.x - event.clientX;
                el.scrollTop = drag.current.y - event.clientY;
              }}
              onLostPointerCapture={() => { drag.current = null; }}
            >
              <div style={{ width: canvasWidth, height: canvasHeight }}>
                <img src={file.src} alt="处理后" draggable={false} onError={() => setFailed(true)} />
                <img src={item.src} alt="原图" draggable={false} onError={() => setFailed(true)}
                  style={{ clipPath: `inset(0 calc(100% - var(--offset, 0px) - ${Math.min(bounds.width, canvasWidth) * split / 100}px) 0 0)` }} />
              </div>
            </div>
            <input type="range" min="0" max="100" value={split} aria-label="原图显示比例" aria-valuetext={`原图占 ${split}%`}
              style={{ clipPath: canPan ? `inset(0 calc(${100 - split}% - 24px) 0 calc(${split}% - 24px))` : undefined }}
              onChange={event => setSplit(Number(event.currentTarget.value))} />
            <span style={{ left: split + "%" }} aria-hidden="true"><ArrowLeftRight size={21} /></span>
          </div>
        )}
      </section>
      <footer>
        <span>原图 <b>{formatSize(item.blob.size)}</b></span>
        <div>
          <button aria-label="缩小" disabled={zoom <= min} onClick={() => setScale(Math.max(min, zoom / 1.5))}><Minus size={16} /></button>
          <button aria-label="按原始尺寸查看" title="原图尺寸 1:1" onClick={() => reset(1)}>{Math.round(zoom * 100)}%</button>
          <button aria-label="放大" disabled={zoom >= max} onClick={() => setScale(Math.min(max, zoom * 1.5))}><Plus size={16} /></button>
          <button aria-label="适应窗口" title="适应窗口" onClick={() => reset(null)}><Maximize size={16} /></button>
        </div>
        <span>处理后 <b>{formatSize(file.blob.size)}</b></span>
      </footer>
    </dialog>
  );
});
