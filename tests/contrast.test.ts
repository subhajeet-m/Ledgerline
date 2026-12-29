import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The WCAG AA minimums: 4.5:1 for text, 3:1 for the edges of controls and focus outlines
const css = readFileSync("app/globals.css", "utf8");
const light = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));

function luminance(token: string) {
    const match = light.match(new RegExp(`--${token}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`));
    if(!match)
        throw new Error(`No colour called ${token}`);
    const [L, C, hue] = match.slice(1).map(Number);
    const a = C * Math.cos(hue * Math.PI / 180), b = C * Math.sin(hue * Math.PI / 180);

    // OKLCH to linear sRGB (https://bottosson.github.io/posts/oklab/)
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    const [red, green, blue] = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ].map((value) => Math.min(1, Math.max(0, value)));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, two: string) {
    const [dark, bright] = [luminance(one), luminance(two)].sort((x, y) => x - y);
    return (bright + 0.05) / (dark + 0.05);
}

const surfaces = ["background", "card", "muted", "accent"];

it.each(["foreground", "muted-foreground", "destructive", "positive", "primary"].flatMap((text) => surfaces.map((on) => [text, on])))(
    "%s text is readable on %s", (text, on) => expect(contrast(text, on)).toBeGreaterThanOrEqual(4.5));

it.each(["input", "ring"].flatMap((edge) => ["background", "card"].map((on) => [edge, on])))(
    "the %s colour stands out from %s", (edge, on) => expect(contrast(edge, on)).toBeGreaterThanOrEqual(3));
