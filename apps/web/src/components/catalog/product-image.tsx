import Image, { type ImageProps } from "next/image";

/**
 * Product pictures come from object storage. Generated SVG placeholders are
 * served as-is (the optimizer does not rasterise SVG); photos go through
 * next/image optimisation.
 */
export function ProductImage({ src, alt, ...props }: Omit<ImageProps, "src"> & { src: string }) {
  return <Image src={src} alt={alt} unoptimized={src.endsWith(".svg")} {...props} />;
}
