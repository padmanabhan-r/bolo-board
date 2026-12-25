// Search vectors, kept small: 256 of the model's 768 numbers, one byte each, are enough to tell passages apart.
const DIMS = 256;

export function pack(embedding: number[]): string {
  const v = embedding.slice(0, DIMS);
  const size = Math.hypot(...v) || 1;
  return btoa(String.fromCharCode(...v.map((x) => Math.round((x / size) * 127) & 255)));
}
export function unpack(text: string): Float32Array {
  const bytes = Int8Array.from(atob(text), (c) => c.charCodeAt(0));
  const size = Math.hypot(...bytes) || 1;
  return Float32Array.from(bytes, (b) => b / size);
}
/** How alike two directions are, from -1 to 1. */
export function likeness(vector: Float32Array, embedding: number[]): number {
  let sum = 0;
  let size = 0;
  for (let d = 0; d < DIMS; d++) {
    sum += vector[d]! * embedding[d]!;
    size += embedding[d]! ** 2;
  }
  return sum / (Math.sqrt(size) || 1);
}
