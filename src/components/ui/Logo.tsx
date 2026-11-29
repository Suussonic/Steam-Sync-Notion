import Image from "next/image";

interface LogoProps {
  size?: number;
  className?: string;
}

/** Project mark, served from /public/logo.svg (decorative: the app name is always rendered next to it). */
export function Logo({ size = 32, className }: LogoProps) {
  return <Image src="/logo.svg" alt="" width={size} height={size} className={className} />;
}
