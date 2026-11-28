import { COLOUR_HEX, RAINBOW } from "../config/balance";

export const INK = "#17122b";

/** k < 1 darkens towards a cool navy, k > 1 lightens towards cream. */
export function shade(hex: string, k: number): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const target = k <= 1 ? [36, 24, 66] : [255, 248, 226];
  const f = Math.abs(1 - k);
  return "#" + c.map((v, i) => Math.round(v + (target[i] - v) * f).toString(16).padStart(2, "0")).join("");
}

export function colourHex(colour: number): string {
  return colour === RAINBOW ? "#ffe45c" : COLOUR_HEX[colour];
}
