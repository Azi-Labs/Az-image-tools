// 静态站没有 Next 服务器做路径映射。保留分段目录，同时输出客户端预取用的点分文件名。
import { copyFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

for (const file of readdirSync("out", { recursive: true })) {
  const parts = file.split(sep);
  const start = parts.findIndex(part => part.startsWith("__next."));
  if (start < 0 || start === parts.length - 1 || parts.at(-1) !== "__PAGE__.txt") continue;
  const target = join("out", ...parts.slice(0, start), parts.slice(start).join("."));
  copyFileSync(join("out", file), target);
}
