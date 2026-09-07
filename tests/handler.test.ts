import assert from "node:assert/strict";
import test from "node:test";
import { convert, createImage } from "@/engines/handler";
import { getImageMime } from "@/mimes";
import { DefaultCompressOption } from "@/options";
import { JpegImage } from "@/engines/JpegImage";
import { PngImage } from "@/engines/PngImage";
import { AvifImage } from "@/engines/AvifImage";
import { SvgImage } from "@/engines/SvgImage";
import type { ImageInfo } from "@/engines/ImageBase";

function info(name: string, type: string): ImageInfo {
  return {
    key: 1,
    name,
    width: 100,
    height: 100,
    blob: new Blob([], { type }),
  };
}

/**
 * blob.type 为空是真实存在的：Windows 上没注册过的扩展名（.avif、
 * .webp、.heic 都常见）交给浏览器就是空字符串。这些文件能通过
 * isSupportedType 进列表、也能解码，编解码器就必须照样选得出来。
 */
test("认扩展名的图不能在选编解码器这一步掉队", () => {
  const cases: Array<[string, unknown]> = [
    ["photo.avif", AvifImage],
    ["photo.jpg", JpegImage],
    ["photo.JPEG", JpegImage],
    ["photo.png", PngImage],
    ["logo.svg", SvgImage],
  ];

  for (const [name, expected] of cases) {
    const file = info(name, "");
    const image = createImage(
      getImageMime({ name: file.name, type: file.blob.type }),
      file,
      DefaultCompressOption,
    );
    assert.ok(
      image instanceof (expected as new (...args: never[]) => unknown),
      `${name} 应该选到 ${(expected as { name: string }).name}，实际是 ${image?.constructor.name ?? "null"}`,
    );
  }
});

test("真的认不出来的格式仍然返回 null，由调用方如实报错", () => {
  const file = info("archive.zip", "application/zip");
  assert.equal(
    createImage(
      getImageMime({ name: file.name, type: file.blob.type }),
      file,
      DefaultCompressOption,
    ),
    null,
  );
});

/**
 * 这条盯的是 convert → createHandler 之间的接缝：
 * convert 用 getImageMime 认出了格式，就必须把它传下去。以前传的是
 * undefined，createHandler 退回读 blob.type，空 type 的图会在解码
 * 成功之后被判成「格式不支持」。
 *
 * 断言只看「有没有走到编解码器」，不看编码结果——node 里没有
 * OffscreenCanvas，编码本来就会失败并走 failResult。
 */
test("convert 把认出来的格式传给编解码器，而不是重新去读空的 blob.type", async () => {
  const originalCreateImageBitmap = Reflect.get(globalThis, "createImageBitmap");
  Reflect.set(globalThis, "createImageBitmap", async () => ({
    width: 100,
    height: 100,
    close() {},
  }));

  try {
    const output = await convert(
      {
        info: info("photo.avif", ""),
        option: DefaultCompressOption,
        jobId: 1,
      },
      "preview",
    );
    assert.notEqual(output, null, "空 type 的 .avif 不该被判成格式不支持");
  } finally {
    if (originalCreateImageBitmap === undefined) {
      Reflect.deleteProperty(globalThis, "createImageBitmap");
    } else {
      Reflect.set(globalThis, "createImageBitmap", originalCreateImageBitmap);
    }
  }
});
