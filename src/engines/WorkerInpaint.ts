/**
 * 去水印的修复 worker。
 *
 * OpenCV 的 Telea 修复是一次同步的 wasm 调用。放在主线程上，一张
 * 2400px 的图能把页面整整冻住半秒以上——涂抹没反应、进度条不动、
 * 按钮点不动，界面上那句「这一步会占用页面几秒」就是这么来的。
 * 现在整段搬进 worker，主线程只负责取像素和贴回去。
 *
 * 这个文件必须以经典 worker 的形式加载：opencv.js 是 Emscripten 的
 * 传统脚本，只能靠 importScripts 引进来。
 */

type OpenCvMat = {
  data: Uint8Array;
  delete: () => void;
};

type OpenCv = {
  Mat: new () => OpenCvMat;
  matFromImageData: (data: ImageData) => OpenCvMat;
  cvtColor: (src: OpenCvMat, dst: OpenCvMat, code: number) => void;
  inpaint: (
    src: OpenCvMat,
    mask: OpenCvMat,
    dst: OpenCvMat,
    radius: number,
    flags: number,
  ) => void;
  COLOR_RGBA2RGB: number;
  COLOR_RGBA2GRAY: number;
  INPAINT_TELEA: number;
};

/** 传进来的是裸 ArrayBuffer：ImageData 结构化克隆会复制，几十 MB 白搬一趟 */
export type InpaintRequest = {
  jobId: number;
  width: number;
  height: number;
  /** 原图 RGBA */
  image: ArrayBuffer;
  /** 蒙版 RGBA，alpha > 0 的地方就是要修的区域 */
  mask: ArrayBuffer;
  radius: number;
};

export type InpaintResponse =
  /** 引擎就绪、开始真正修复，界面靠它换文案，不用再拿定时器猜 */
  | { jobId: number; kind: "running" }
  | { jobId: number; kind: "done"; image: ArrayBuffer }
  | { jobId: number; kind: "error"; message: string };

type CvGlobal = (OpenCv & { onRuntimeInitialized?: () => void }) | Promise<OpenCv>;

function isThenable(value: unknown): value is Promise<OpenCv> {
  return Boolean(value) && typeof (value as { then?: unknown }).then === "function";
}

// Lazy with retry: 加载失败不留死缓存，下次还能再试
let cvReady: Promise<OpenCv> | null = null;

function loadOpenCv(): Promise<OpenCv> {
  if (!cvReady) {
    cvReady = new Promise<OpenCv>((resolve, reject) => {
      try {
        (globalThis as unknown as { importScripts: (url: string) => void })
          .importScripts("/opencv/opencv.js");
      } catch (error) {
        reject(
          error instanceof Error ? error : new Error("Failed to load OpenCV script"),
        );
        return;
      }

      // 不同构建形态不一：可能是就绪对象、带 onRuntimeInitialized 的
      // 半成品，也可能是 resolve 出真身的 Promise（@techstark 构建）
      const cv = (globalThis as { cv?: CvGlobal }).cv;
      if (!cv) {
        reject(new Error("OpenCV failed to attach"));
      } else if (isThenable(cv)) {
        cv.then((real) => {
          (globalThis as { cv?: CvGlobal }).cv = real;
          resolve(real);
        }, reject);
      } else if (cv.Mat) {
        resolve(cv);
      } else {
        cv.onRuntimeInitialized = () => resolve(cv);
      }
    }).catch((error) => {
      cvReady = null;
      throw error;
    });
  }
  return cvReady;
}

function post(response: InpaintResponse, transfer: Array<Transferable> = []) {
  globalThis.postMessage(response, { transfer });
}

async function inpaint(request: InpaintRequest): Promise<ArrayBuffer> {
  const cv = await loadOpenCv();
  post({ jobId: request.jobId, kind: "running" });

  const { width, height } = request;
  const area = width * height;

  const image = new ImageData(
    new Uint8ClampedArray(request.image),
    width,
    height,
  );

  // 蒙版取 alpha 铺成灰度：涂过的地方非零即修复区
  const maskRgba = new Uint8ClampedArray(request.mask);
  const maskGray = new Uint8ClampedArray(area * 4);
  for (let i = 0; i < area; i++) {
    const alpha = maskRgba[i * 4 + 3];
    maskGray[i * 4] = alpha;
    maskGray[i * 4 + 1] = alpha;
    maskGray[i * 4 + 2] = alpha;
    maskGray[i * 4 + 3] = 255;
  }

  const src = cv.matFromImageData(image);
  const maskSrc = cv.matFromImageData(new ImageData(maskGray, width, height));
  const rgb = new cv.Mat();
  const mask = new cv.Mat();
  const dst = new cv.Mat();
  try {
    cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    cv.cvtColor(maskSrc, mask, cv.COLOR_RGBA2GRAY);
    cv.inpaint(rgb, mask, dst, request.radius, cv.INPAINT_TELEA);

    // dst 是 RGB，补回 alpha 交给主线程贴画布
    const output = new Uint8ClampedArray(area * 4);
    const pixels = dst.data;
    for (let i = 0; i < area; i++) {
      output[i * 4] = pixels[i * 3];
      output[i * 4 + 1] = pixels[i * 3 + 1];
      output[i * 4 + 2] = pixels[i * 3 + 2];
      output[i * 4 + 3] = 255;
    }
    return output.buffer;
  } finally {
    for (const mat of [src, maskSrc, rgb, mask, dst]) mat.delete();
  }
}

globalThis.addEventListener(
  "message",
  async (event: MessageEvent<InpaintRequest>) => {
    const request = event.data;
    try {
      const image = await inpaint(request);
      post({ jobId: request.jobId, kind: "done", image }, [image]);
    } catch (error) {
      post({
        jobId: request.jobId,
        kind: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  },
);
