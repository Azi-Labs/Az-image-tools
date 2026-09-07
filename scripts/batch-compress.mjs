/**
 * 批量压缩磁盘上的 PNG，用的是和压缩页完全同一条流水线：
 * imagequant 调色板量化 -> oxipng 优化。
 *
 * 注意：默认会**就地覆盖原文件，且没有备份**。量化是有损的
 * （默认 128 色），压过就回不去了，拿不准先加 --dry-run 看一遍。
 *
 * 参数直接从 src 里取，不再抄一份——抄的那份迟早和网站上的默认值
 * 对不上，而它偏偏又声称自己"和网站一致"。
 *
 * 因为要 import TypeScript 源码，跑它得用 tsx：
 *   npm run compress:png -- <目录> [选项]
 */
import { createRequire } from "node:module";
import { promises as fs, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const toolRoot = fileURLToPath(new URL("..", import.meta.url));

globalThis.require = require;
if (!globalThis.self) globalThis.self = globalThis;

const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const href =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  if (href.startsWith("file://") && href.endsWith(".wasm")) {
    const bytes = readFileSync(new URL(href));
    return new Response(bytes, {
      status: 200,
      headers: { "content-type": "application/wasm" },
    });
  }
  return nativeFetch(input, init);
};

function prepareEmscriptenDir(relativePackageDir, jsFile) {
  const dir = join(toolRoot, "node_modules", relativePackageDir);
  globalThis.__dirname = dir;
  globalThis.self.location = { href: pathToFileURL(join(dir, jsFile)).href };
  return dir;
}

prepareEmscriptenDir(
  "@squoosh-kit/imagequant/dist/wasm/imagequant",
  "imagequant_node.js",
);
const { createImagequantQuantizer } = await import("@squoosh-kit/imagequant");

prepareEmscriptenDir(
  "@squoosh-kit/oxipng/dist/wasm/oxipng",
  "squoosh_oxipng.js",
);
const { createOxipngOptimizer } = await import("@squoosh-kit/oxipng");

// 和压缩页共用同一份默认值与 oxipng 档位
const { DefaultCompressOption } = await import("@/options");
const { OXI_PNG_LEVEL, OXI_PNG_EXTREME_LEVEL } = await import(
  "@/engines/ImageBase"
);

const PNG_COLORS = DefaultCompressOption.png.colors;
const PNG_DITHERING = DefaultCompressOption.png.dithering;

/**
 * 只压 PNG。这里之所以把别的图片格式也数进来，是为了在结果里如实说
 * 一句"另外 N 张不是 PNG，我没动"——否则用户会以为整个目录都压过了。
 */
const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".svg",
]);

const USAGE = `用法：npm run compress:png -- <目录> [选项]
      npm run compress:png -- --list <清单文件> [选项]

递归压缩目录下的 PNG，**就地覆盖原文件，没有备份**。
量化有损（默认 ${PNG_COLORS} 色），压过不可逆，拿不准先 --dry-run。

  --dry-run          只统计不写盘
  --extreme          oxipng 用 level ${OXI_PNG_EXTREME_LEVEL}（默认 ${OXI_PNG_LEVEL}，更慢更小）
  --min-saving <字节> 省不到这么多就不替换（默认 0）
  --concurrency <n>  并发数（默认 2）
  -h, --help         显示这段说明`;

function parseArgs(argv) {
  const args = {
    help: false,
    target: "",
    listFile: "",
    dryRun: false,
    extreme: false,
    minSaving: 0,
    concurrency: 2,
  };

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--extreme") {
      args.extreme = true;
    } else if (arg === "--min-saving") {
      args.minSaving = Number(argv[++i] ?? "0");
    } else if (arg === "--concurrency") {
      args.concurrency = Math.max(1, Number(argv[++i] ?? "2"));
    } else if (arg === "--list") {
      args.listFile = argv[++i] ?? "";
    } else if (!args.target) {
      args.target = arg;
    }
  }

  // 没给目标和显式求助都只是"没说清要干嘛"，不是异常，别甩一串堆栈
  if (args.help || (!args.target && !args.listFile)) return null;

  return args;
}

async function loadFileList(listPath, baseDir = process.cwd()) {
  const text = await fs.readFile(listPath, "utf8");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => (line.match(/^[A-Za-z]:[\\/]/) ? line : resolve(baseDir, line)));
}

async function walkFiles(root) {
  const files = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        files.push(full);
      }
    }
  }
  await walk(root);
  return files;
}

async function loadRgba(filePath) {
  const { data, info } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  };
}

async function atomicReplace(targetPath, buffer) {
  const tempPath = join(
    tmpdir(),
    `az-im-${randomBytes(8).toString("hex")}.png`,
  );
  await fs.writeFile(tempPath, buffer);
  await fs.rename(tempPath, targetPath);
}

async function compressPng(filePath, codecs, extreme) {
  const image = await loadRgba(filePath);
  const quantized = await codecs.quantize(image, {
    numColors: PNG_COLORS,
    dither: PNG_DITHERING,
  });
  const optimized = await codecs.optimize(quantized, {
    level: extreme ? OXI_PNG_EXTREME_LEVEL : OXI_PNG_LEVEL,
  });
  return Buffer.from(optimized);
}

async function runPool(items, concurrency, worker) {
  let index = 0;
  const results = new Array(items.length);

  async function runner() {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => runner()),
  );
  return results;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args) {
    console.log(USAGE);
    return;
  }

  let pngFiles = [];
  let skipped = 0;
  let targetLabel = "";

  if (args.listFile) {
    const listPath = resolve(args.listFile);
    const listed = await loadFileList(listPath, args.target ? resolve(args.target) : process.cwd());
    const existing = [];
    for (const file of listed) {
      const st = await fs.stat(file).catch(() => null);
      if (!st?.isFile()) {
        console.warn(`Missing, skip: ${file}`);
        continue;
      }
      existing.push(file);
    }
    pngFiles = existing.filter((file) => extname(file).toLowerCase() === ".png");
    skipped = existing.length - pngFiles.length;
    targetLabel = `list:${listPath}`;
  } else {
    const targetRoot = resolve(args.target);
    const stat = await fs.stat(targetRoot).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new Error(`Target directory not found: ${targetRoot}`);
    }
    const files = await walkFiles(targetRoot);
    pngFiles = files.filter((file) => extname(file).toLowerCase() === ".png");
    skipped = files.length - pngFiles.length;
    targetLabel = targetRoot;
  }

  if (pngFiles.length === 0) {
    console.log("No PNG files found.");
    return;
  }

  console.log(`Target: ${targetLabel}`);
  console.log(
    `Found ${pngFiles.length} PNG files${skipped ? ` (${skipped} non-PNG skipped)` : ""}`,
  );
  console.log(
    `Options: colors=${PNG_COLORS}, dither=${PNG_DITHERING}, oxipng=${args.extreme ? OXI_PNG_EXTREME_LEVEL : OXI_PNG_LEVEL}, concurrency=${args.concurrency}`,
  );

  const quantize = createImagequantQuantizer("client");
  const optimize = createOxipngOptimizer("client");
  const codecs = { quantize, optimize };

  let processed = 0;
  let replaced = 0;
  let skippedSmall = 0;
  let failed = 0;
  let beforeTotal = 0;
  let afterTotal = 0;

  const started = Date.now();
  const logEvery = Math.max(1, Math.floor(pngFiles.length / 20));

  await runPool(pngFiles, args.concurrency, async (filePath) => {
    const before = (await fs.stat(filePath)).size;
    beforeTotal += before;

    try {
      const output = await compressPng(filePath, codecs, args.extreme);
      const after = output.byteLength;
      afterTotal += after;
      processed += 1;

      const saving = before - after;
      const savingPct = before > 0 ? (saving / before) * 100 : 0;
      const shouldReplace =
        !args.dryRun && saving > args.minSaving && after < before;

      if (shouldReplace) {
        await atomicReplace(filePath, output);
        replaced += 1;
      } else if (after >= before) {
        skippedSmall += 1;
      }

      if (processed % logEvery === 0 || processed === pngFiles.length) {
        console.log(
          `[${processed}/${pngFiles.length}] ${(before / 1024).toFixed(1)}KB -> ${(after / 1024).toFixed(1)}KB (${savingPct.toFixed(1)}%) ${shouldReplace ? "replaced" : "kept"}`,
        );
      }

      return { filePath, before, after, ok: true, replaced: shouldReplace };
    } catch (error) {
      failed += 1;
      afterTotal += before;
      console.error(`FAILED: ${filePath}`);
      console.error(error);
      return { filePath, before, after: before, ok: false, replaced: false };
    }
  });

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const saved = beforeTotal - afterTotal;
  const savedPct = beforeTotal > 0 ? (saved / beforeTotal) * 100 : 0;

  console.log("\n=== Summary ===");
  console.log(`Processed: ${processed}`);
  console.log(`Replaced: ${replaced}${args.dryRun ? " (dry-run)" : ""}`);
  console.log(`Skipped (no gain): ${skippedSmall}`);
  console.log(`Failed: ${failed}`);
  console.log(
    `Size: ${(beforeTotal / 1024 / 1024).toFixed(2)} MB -> ${(afterTotal / 1024 / 1024).toFixed(2)} MB (${savedPct.toFixed(1)}% saved)`,
  );
  console.log(`Elapsed: ${elapsed}s`);

  await quantize.terminate?.();
  await optimize.terminate?.();
}

const originalLog = console.log.bind(console);
console.log = (...values) => {
  const first = values[0];
  if (
    typeof first === "string" &&
    (first.startsWith("[WasmLoader]") ||
      first.startsWith("[ImageQuant Worker]") ||
      first.startsWith("[imagequant/bridge]") ||
      first.startsWith("[oxipng/bridge]"))
  ) {
    return;
  }
  originalLog(...values);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
