import type { CSSProperties } from "react";

export const DEFAULT_SPRINT_COLOR = "#005EB8";

export function sprintColorStyle(value?: string): CSSProperties {
  const color = value && /^#[0-9a-f]{6}$/i.test(value) ? value : DEFAULT_SPRINT_COLOR;
  const rgb = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  const foreground = (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? "#000000" : "#FFFFFF";
  return { backgroundColor: color, borderColor: color, color: foreground };
}
