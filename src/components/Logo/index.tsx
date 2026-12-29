import style from "./index.module.scss";
import { observer } from "mobx-react-lite";

interface LogoProps {
  iconSize?: number;
  title?: string;
  /** 小屏只留图标。页头空间紧张要开，页脚有的是地方，默认关 */
  compact?: boolean;
}

export const Logo = observer(({ iconSize = 36, title = "Az-im", compact = false }: LogoProps) => {
  return (
    <div className={style.container} aria-label={title}>
      <img
        className={style.icon}
        src="/favicon.svg"
        width={iconSize}
        height={iconSize}
        alt=""
        draggable={false}
      />
      <span className={compact ? `${style.wordmark} ${style.compact}` : style.wordmark}>
        Az<b>-im</b>
      </span>
    </div>
  );
});
