import { Crop, Eraser, Scan, ZoomIn } from "lucide-react";
import style from "./PhotoStack.module.scss";

const badges = { compress: Crop, matting: Scan, upscale: ZoomIn, inpaint: Eraser };

// 三张独立的图层，和工具栏共享当前工具的色调。
export function PhotoStack({ mode }: { mode: keyof typeof badges }) {
  const Badge = badges[mode];
  return (
    <span className={style.scene} aria-hidden="true" data-tool={mode}>
      <span className={style.stack}>
        <i className={style.back} />
        <i className={style.mid} />
        <span className={style.print}>
          <svg viewBox="0 0 220 150" fill="none">
            <defs>
              <linearGradient id="photo-sky" x2="0" y2="1">
                <stop stopColor="var(--sky)" /><stop offset=".8" stopColor="#ffe29b" />
              </linearGradient>
              <linearGradient id="photo-water" x2="0" y2="1">
                <stop stopColor="#ffcf9d" /><stop offset="1" stopColor="var(--sky)" />
              </linearGradient>
              {mode === "matting" && <pattern id="mat" width="16" height="16" patternUnits="userSpaceOnUse">
                <rect width="16" height="16" fill="#fff" /><path d="M0 0h8v8H0zm8 8h8v8H8z" fill="#d8e5e9" />
              </pattern>}
            </defs>
            <path fill="url(#photo-sky)" d="M0 0h220v150H0z" />
            <circle cx="69" cy="49" r="25" fill="#fff7d4" />
            <path d="M0 60h37l14-3h12M132 35h50l10-3h19" stroke="#fff" strokeWidth="2" opacity=".56" />
            {mode === "matting" && <path d="M120 0h100v100H120z" fill="url(#mat)" />}
            <path fill="var(--ridge)" d="M0 105V69l28-15 22 16 22-10 36 19 50-42 29 23 33-12v57z" />
            <path fill="#fff5dc" d="m128 62 30-25 22 17-20-8-2 7-6-4z" />
            <path fill="var(--lake)" d="M0 150V75l16-6 34 16 26-11 49 18 22-9 24 4 49-25v88z" />
            <path fill="url(#photo-water)" d="M24 150 137 116l-50-9 48-11-15 10 59 10-70 34z" />
            <path d="M0 150V93l13 7v-9l-4 1 6-11h-3l5-10 5 10h-3l6 11-5-1v12l7 3v-5l-3 1 6-14 6 14-4-1v8l35 12 17 1L3 150zm220 0h-83l42-20 41-17z" fill="var(--forest)" />
            <path d="M15 28V15h14m162 0h14v13M15 122v13h14m162 0h14v-13" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </span>
        <span className={style.badge}><Badge size={25} strokeWidth={2.2} /></span>
      </span>
    </span>
  );
}
