import { cn } from "@/lib/utils";

/**
 * The andrewmorgan.ai sage mark. The light and dark variants are locked vector assets
 * (public/brand, from Fabric); CSS picks the one for the active theme.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <>
      <img src="/brand/am-ai-sage-light.svg" alt="" aria-hidden className={cn("dark:hidden", className)} />
      <img src="/brand/am-ai-sage-dark.svg" alt="" aria-hidden className={cn("hidden dark:block", className)} />
    </>
  );
}

/** The product name, shown next to the mark. */
export const PRODUCT_NAME = "A2A UI";
