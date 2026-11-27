import Image from "next/image";
import type { CSSProperties } from "react";

export function FlyStableLogo({ size, className, style }: {
  size: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <Image
      src="/images/fly-stable-logo.webp"
      alt=""
      width={size}
      height={size}
      loading="eager"
      unoptimized
      className={className}
      style={style}
    />
  );
}
