import { Mimes } from "@/mimes";

export interface ImageInfo {
  key: number;
  name: string;
  width: number;
  height: number;
  blob: Blob;
  bitmap?: ImageBitmap;
}

export const PREVIEW_MAX_SIZE = 256;
export const OXI_PNG_LEVEL = 2;
export const OXI_PNG_EXTREME_LEVEL = 6;
export const MAX_CONCURRENCY = 3;
export const MAX_CANVAS_DIMENSION = 16384;
export const MAX_FILE_SIZE_WARNING = 50 * 1024 * 1024;

export interface CompressOption {
  preview: {
    maxSize: number;
  };
  resize: {
    method?:
      | "fitWidth"
      | "fitHeight"
      | "scalePercent"
      | "setShort"
      | "setLong"
      | "setCropRatio"
      | "setCropSize"
      | "presetCrop";
    width?: number;
    height?: number;
    percent?: number;
    short?: number;
    long?: number;
    cropWidthRatio?: number;
    cropHeightRatio?: number;
    cropWidthSize?: number;
    cropHeightSize?: number;
    presetCrop?: {
      paperSize: string;
      orientation: "portrait" | "landscape";
      reference: "width" | "height";
      cropPx?: number;
      offsetPx?: number;
    };
  };
  format: {
    target?: "jpg" | "jpeg" | "png" | "webp" | "avif";
    transparentFill: string;
  };
  jpeg: {
    quality: number; // 0-1
    extreme: boolean;
  };
  png: {
    colors: number; // 2-256
    dithering: number; // 0-1
    extreme: boolean;
  };
  gif: {
    colors: number; // 2-256
    dithering: boolean; // boolean
  };
  avif: {
    quality: number; // 1 - 100
    speed: number; //  1 - 10
  };
}

export interface ProcessOutput {
  width: number;
  height: number;
  blob: Blob;
  src: string;
}

export interface Dimension {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 这几档是「从原图里挖一块」，其余都是「把整张缩放」 */
const CROP_METHODS = ["setCropRatio", "setCropSize", "presetCrop"];

export const PAPER_SIZES: Record<
  string,
  { label: string; width: number; height: number }
> = {
  a3: { label: "A3", width: 297, height: 420 },
  a4: { label: "A4", width: 210, height: 297 },
  a5: { label: "A5", width: 148, height: 210 },
  letter: { label: "US Letter", width: 216, height: 279 },
  legal: { label: "US Legal", width: 216, height: 356 },
  b4: { label: "B4", width: 257, height: 364 },
  b5: { label: "B5", width: 182, height: 257 },
};

export abstract class ImageBase {
  constructor(
    public info: ImageInfo,
    public option: CompressOption,
  ) {}

  abstract compress(): Promise<ProcessOutput>;

  setBitmap(bitmap: ImageBitmap) {
    this.info.bitmap = bitmap;
  }

  /**
   * Get output image dimension, based on resize param
   * @returns Dimension
   */
  getOutputDimension(): Dimension {
    const {
      method,
      width,
      height,
      percent,
      short,
      long,
      cropWidthRatio,
      cropHeightRatio,
      cropWidthSize,
      cropHeightSize,
    } = this.option.resize;

    const originDimension = {
      x: 0,
      y: 0,
      width: this.info.width,
      height: this.info.height,
    };

    if (method === "fitWidth") {
      if (!width) {
        return originDimension;
      }
      const rate = width / this.info.width;
      const newHeight = rate * this.info.height;
      return {
        x: 0,
        y: 0,
        width: Math.ceil(width),
        height: Math.ceil(newHeight),
      };
    }

    if (method === "fitHeight") {
      if (!height) {
        return originDimension;
      }
      const rate = height / this.info.height;
      const newWidth = rate * this.info.width;
      return {
        x: 0,
        y: 0,
        width: Math.ceil(newWidth),
        height: Math.ceil(height),
      };
    }

    // Scale both edges by a percentage of the original size
    if (method === "scalePercent") {
      if (!percent || percent >= 100) {
        return originDimension;
      }
      return {
        x: 0,
        y: 0,
        width: Math.max(1, Math.ceil((this.info.width * percent) / 100)),
        height: Math.max(1, Math.ceil((this.info.height * percent) / 100)),
      };
    }

    if (method === "setShort") {
      if (!short) {
        return originDimension;
      }

      let newWidth: number;
      let newHeight: number;
      if (this.info.width <= this.info.height) {
        newWidth = short;
        const rate = newWidth / this.info.width;
        newHeight = rate * this.info.height;
      } else {
        newHeight = short;
        const rate = newHeight / this.info.height;
        newWidth = rate * this.info.width;
      }
      return {
        x: 0,
        y: 0,
        width: Math.ceil(newWidth),
        height: Math.ceil(newHeight),
      };
    }

    if (method === "setLong") {
      if (!long) {
        return originDimension;
      }

      let newWidth: number;
      let newHeight: number;
      if (this.info.width >= this.info.height) {
        newWidth = long;
        const rate = newWidth / this.info.width;
        newHeight = rate * this.info.height;
      } else {
        newHeight = long;
        const rate = newHeight / this.info.height;
        newWidth = rate * this.info.width;
      }
      return {
        x: 0,
        y: 0,
        width: Math.ceil(newWidth),
        height: Math.ceil(newHeight),
      };
    }

    // Crop via ratio
    if (method === "setCropRatio") {
      if (!cropWidthRatio || !cropHeightRatio) {
        return originDimension;
      }

      let x: number;
      let y: number;
      let newWidth: number;
      let newHeight: number;

      if (
        cropWidthRatio / cropHeightRatio >=
        this.info.width / this.info.height
      ) {
        x = 0;
        newWidth = this.info.width;
        newHeight = (this.info.width * cropHeightRatio) / cropWidthRatio;
        y = (this.info.height - newHeight) / 2;
      } else {
        y = 0;
        newHeight = this.info.height;
        newWidth = (this.info.height * cropWidthRatio) / cropHeightRatio;
        x = (this.info.width - newWidth) / 2;
      }

      return {
        x: Math.ceil(x),
        y: Math.ceil(y),
        width: Math.ceil(newWidth),
        height: Math.ceil(newHeight),
      };
    }

    // Crop via special width and height
    if (method === "setCropSize") {
      if (!cropWidthSize || !cropHeightSize) {
        return originDimension;
      }

      let newWidth = cropWidthSize;
      let newHeight = cropHeightSize;

      if (cropWidthSize >= this.info.width) {
        newWidth = this.info.width;
      }

      if (cropHeightSize >= this.info.height) {
        newHeight = this.info.height;
      }

      const x = (this.info.width - newWidth) / 2;
      const y = (this.info.height - newHeight) / 2;

      return {
        x: Math.ceil(x),
        y: Math.ceil(y),
        width: Math.ceil(newWidth),
        height: Math.ceil(newHeight),
      };
    }

    // Crop via preset paper size
    if (method === "presetCrop") {
      if (!this.option.resize.presetCrop) {
        return originDimension;
      }

      const { paperSize, orientation, reference, cropPx, offsetPx } =
        this.option.resize.presetCrop;
      const paper = PAPER_SIZES[paperSize];
      if (!paper || cropPx == null || offsetPx == null) {
        return originDimension;
      }

      let ratioW = paper.width;
      let ratioH = paper.height;
      if (orientation === "landscape") {
        ratioW = paper.height;
        ratioH = paper.width;
      }

      const refIsWidth = reference === "width";
      const refDim = refIsWidth ? this.info.width : this.info.height;
      const otherDim = refIsWidth ? this.info.height : this.info.width;
      const ratioRef = refIsWidth ? ratioW : ratioH;
      const ratioOther = refIsWidth ? ratioH : ratioW;

      const cropStart = Math.max(0, cropPx + offsetPx);
      const cropEnd = Math.max(0, cropPx - offsetPx);
      const newRefDim = refDim - cropStart - cropEnd;

      if (newRefDim <= 0) {
        return originDimension;
      }

      const newOtherDim = Math.round(newRefDim * (ratioOther / ratioRef));

      if (newOtherDim > otherDim) {
        return originDimension;
      }

      const refOffset = cropStart;
      const otherOffset = Math.round((otherDim - newOtherDim) / 2);

      if (refIsWidth) {
        return {
          x: refOffset,
          y: otherOffset,
          width: Math.ceil(newRefDim),
          height: Math.ceil(newOtherDim),
        };
      } else {
        return {
          x: otherOffset,
          y: refOffset,
          width: Math.ceil(newOtherDim),
          height: Math.ceil(newRefDim),
        };
      }
    }

    return originDimension;
  }

  isCropMethod(): boolean {
    const method = this.option.resize.method;
    return Boolean(method && CROP_METHODS.includes(method));
  }

  /**
   * 输出画面对应到原图上的取样区域。
   *
   * 裁剪是从原图里挖一块（取样区 = 裁剪框），缩放是把整张画小
   * （取样区 = 整图）。这两件事以前混在 createCanvas 里，导致
   * 缩略图在裁剪模式下按 1:1 取了左上角一块。
   */
  getSourceDimension(): Dimension {
    if (this.isCropMethod()) return this.getOutputDimension();
    return { x: 0, y: 0, width: this.info.width, height: this.info.height };
  }

  /**
   * Return original info when process fails
   * @returns
   */
  failResult(): ProcessOutput {
    return {
      width: this.info.width,
      height: this.info.height,
      blob: this.info.blob,
      src: URL.createObjectURL(this.info.blob),
    };
  }

  /**
   * 缩略图尺寸：按取样区等比缩到 maxSize 以内。
   *
   * 跟的是取样区而不是原图，裁剪模式下缩略图才会是「裁完的样子」，
   * 长宽比也才对得上。
   */
  getPreviewDimension(): Dimension {
    const maxSize = this.option.preview.maxSize;
    const source = this.getSourceDimension();
    if (Math.max(source.width, source.height) <= maxSize) {
      return {
        x: 0,
        y: 0,
        width: source.width,
        height: source.height,
      };
    }

    let width, height: number;
    if (source.width >= source.height) {
      const rate = maxSize / source.width;
      width = maxSize;
      height = rate * source.height;
    } else {
      const rate = maxSize / source.height;
      width = rate * source.width;
      height = maxSize;
    }

    return {
      x: 0,
      y: 0,
      width: Math.max(1, Math.ceil(width)),
      height: Math.max(1, Math.ceil(height)),
    };
  }

  /**
   * Get preview from native browser method
   * @returns
   */
  async preview(): Promise<ProcessOutput> {
    const { width, height } = this.getPreviewDimension();
    const blob = await this.createBlob(width, height, 1);
    return {
      width,
      height,
      blob,
      src: URL.createObjectURL(blob),
    };
  }

  /**
   * 把取样区画进一张 width×height 的画布。
   * 裁剪和缩放的区别全在取样区里，这里只做一次 drawImage。
   */
  async createCanvas(
    width: number,
    height: number,
    source: Dimension = this.getSourceDimension(),
  ): Promise<{
    canvas: OffscreenCanvas;
    context: OffscreenCanvasRenderingContext2D;
  }> {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d")!;
    const image = this.info.bitmap ?? (await createImageBitmap(this.info.blob));

    context.drawImage(
      image,
      source.x,
      source.y,
      source.width,
      source.height,
      0,
      0,
      width,
      height,
    );

    image.close();
    this.info.bitmap = undefined;
    return { canvas, context };
  }

  /**
   * create OffscreenCanvas from Blob
   * @param width
   * @param height
   * @param quality
   * @param source 原图上的取样区，默认按当前 resize 设置推导
   * @returns
   */
  async createBlob(
    width: number,
    height: number,
    quality: number,
    source: Dimension = this.getSourceDimension(),
  ) {
    const { canvas } = await this.createCanvas(width, height, source);
    const opiton: ImageEncodeOptions = {
      type: this.option.format.target
        ? Mimes[this.option.format.target]
        : this.info.blob.type,
      quality,
    };
    return canvas.convertToBlob(opiton);
  }
}
