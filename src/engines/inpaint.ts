/**
 * 浏览器本地去水印引擎（主线程入口）。
 *
 * 真正的修复跑在 WorkerInpaint 里：OpenCV 的 Telea 修复是一次同步的
 * wasm 调用，摆在主线程上会把整页冻住。这里只做两件轻活——把像素取
 * 出来交给 worker，再把结果贴回画布。
 *
 * 经典算法零模型下载（运行时约 12MB，同样本地执行），对小面积水印、
 * logo、文字效果好；后续可升级 LaMa 类模型做大面积修复。
 */

import type { InpaintRequest, InpaintResponse } from "./WorkerInpaint";

/** Telea 的邻域半径，越大越糊但接缝越少 */
const INPAINT_RADIUS = 4;

type Job = {
  resolve: (image: ArrayBuffer) => void;
  reject: (error: Error) => void;
  onRunning?: () => void;
};

let worker: Worker | null = null;
const jobs = new Map<number, Job>();
let nextJobId = 1;

function handleMessage(event: MessageEvent<InpaintResponse>) {
  const response = event.data;
  const job = jobs.get(response.jobId);
  if (!job) return;

  if (response.kind === "running") {
    job.onRunning?.();
    return;
  }

  jobs.delete(response.jobId);
  if (response.kind === "done") {
    job.resolve(response.image);
  } else {
    job.reject(new Error(response.message));
  }
}

/** worker 整个挂了：在途任务全部如实失败，并丢弃它，下次调用重建 */
function handleError(event: ErrorEvent) {
  console.error("[Az-im] inpaint worker error:", event.message);
  const error = new Error(event.message || "inpaint worker crashed");
  jobs.forEach((job) => job.reject(error));
  jobs.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./WorkerInpaint.ts", import.meta.url));
    worker.addEventListener("message", handleMessage);
    worker.addEventListener("error", handleError);
  }
  return worker;
}

function run(
  request: Omit<InpaintRequest, "jobId">,
  onRunning?: () => void,
): Promise<ArrayBuffer> {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const jobId = nextJobId++;
    jobs.set(jobId, { resolve, reject, onRunning });
    getWorker().postMessage({ ...request, jobId } satisfies InpaintRequest, [
      request.image,
      request.mask,
    ]);
  });
}

/**
 * 修复涂抹区域：image 为原图，maskCanvas 为同尺寸蒙版
 * （涂抹处不透明，其余透明），返回修复后的像素。
 *
 * 给的是 ImageData 而不是 Blob：调用方拿到就 putImageData 贴回画布，
 * 中间不必编码成 PNG 再解码回来——那一来一回在 2400px 的图上要一百
 * 多毫秒，纯属白跑。
 *
 * onRunning 在修复引擎加载完、真正开始算的那一刻回调，界面用它换文案。
 */
export async function inpaintImage(
  image: CanvasImageSource & { width: number; height: number },
  maskCanvas: HTMLCanvasElement,
  onRunning?: () => void,
): Promise<ImageData> {
  const width = maskCanvas.width;
  const height = maskCanvas.height;

  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceContext = sourceCanvas.getContext("2d")!;
  sourceContext.drawImage(image, 0, 0, width, height);

  const sourceData = sourceContext.getImageData(0, 0, width, height);
  const maskData = maskCanvas
    .getContext("2d")!
    .getImageData(0, 0, width, height);

  const output = await run(
    {
      width,
      height,
      // 两块像素都是刚取出来的副本，直接转移所有权，省掉几十 MB 的复制
      image: sourceData.data.buffer as ArrayBuffer,
      mask: maskData.data.buffer as ArrayBuffer,
      radius: INPAINT_RADIUS,
    },
    onRunning,
  );

  return new ImageData(new Uint8ClampedArray(output), width, height);
}
