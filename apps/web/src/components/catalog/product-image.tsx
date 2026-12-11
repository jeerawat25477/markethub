import Image, { type ImageProps } from "next/image";

/**
 * Product pictures come from object storage and are served as they are (ADR-033): the
 * worker already makes 400px WebP thumbnails for cards, seed placeholders are SVG, and in
 * Docker the Next optimizer could not reach the storage host the browser uses.
 */
export function ProductImage({ src, alt, ...props }: Omit<ImageProps, "src"> & { src: string }) {
  return <Image src={src} alt={alt} unoptimized {...props} />;
}
