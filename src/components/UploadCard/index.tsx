import { useRef } from "react";
import { observer } from "mobx-react-lite";
import { ImagePlus } from "lucide-react";
import { ImageInput } from "../ImageInput";
import { PhotoStack } from "../PhotoStack";
import { Mimes } from "@/mimes";
import { FolderButton } from "../FolderButton";
import style from "./index.module.scss";

export const UploadCard = observer(({ dragActive }: { dragActive?: boolean }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className={style.container} data-active={dragActive}>
      <ImageInput ref={fileRef} />
      <PhotoStack mode="compress" />
      <strong>{dragActive ? "松开即可处理" : "把图片或文件夹拖到这里"}</strong>
      <p>{Object.keys(Mimes).map((s) => s.toUpperCase()).join(" · ")}</p>
      <div className={style.actions}>
        <button className="button buttonPrimary" type="button" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={19} />选择图片
        </button>
        <FolderButton />
      </div>
      <span className={style.hint}>也可以直接粘贴图片 <kbd>Ctrl / ⌘</kbd> + <kbd>V</kbd></span>
    </div>
  );
});
