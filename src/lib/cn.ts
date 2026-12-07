import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Class composition helper (Stage: library adoption). Merges conflicting
// Tailwind utilities so variant props compose cleanly, e.g.
// cn("bg-white border-line", overloaded && "bg-primary-surface").
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
