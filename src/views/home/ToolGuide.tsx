import Link from "next/link";
import { ArrowRight, ArrowUpRight, Eraser, ScanLine, ZoomIn } from "lucide-react";
import { MAX_UPSCALE_EDGE } from "@/engines/ai-shared";
import style from "./ToolGuide.module.scss";

const repo = "https://github.com/Azi-Labs/Az-image-tools";

const tools = [
  {
    title: "移除背景",
    href: "/matting/",
    icon: ScanLine,
    description: "切换底色检查边缘，导出透明 PNG。",
  },
  {
    title: "放大图片",
    href: "/upscale/",
    icon: ZoomIn,
    description: `支持 2 倍和 4 倍放大，原图长边上限 ${MAX_UPSCALE_EDGE} 像素。`,
  },
  {
    title: "去水印",
    href: "/inpaint/",
    icon: Eraser,
    description: "用画笔修复小块区域，可逐步撤销。",
  },
];

export function ToolGuide() {
  return (
    <div className={style.guide}>
      <section>
        <h2>更多图片工具</h2>
        {tools.map(({ title, href, icon: Icon, description }) => (
          <Link key={href} href={href} className={style.tool}>
            <span><Icon size={21} aria-hidden="true" /></span>
            <div>
              <strong>{title}</strong>
              <p>{description}</p>
            </div>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </section>
      <section>
        <div className={style.heading}>
          <h2>开发进度</h2>
          <a href={repo + "/commits/main/"} target="_blank" rel="noreferrer">
            更新记录 <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
        <div className={style.notes}>
          <div>
            <h3>近期更新</h3>
            <p>拖动分隔线对比原图和压缩结果，放大查看细节。批量处理时能按规则改名，打包时也可只选体积变小的图片。</p>
          </div>
          <div>
            <h3>探索方向</h3>
            <p>如果要移除大块遮挡，能否在本机补全背后的景物？还需比较不同模型的修复效果和内存占用。</p>
          </div>
        </div>
      </section>
    </div>
  );
}
