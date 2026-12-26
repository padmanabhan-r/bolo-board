/**
 * Changes the rate of a voice that arrives in short pieces. It remembers the end of the last piece, so the curve runs
 * on across every join. Converting each piece alone leaves a click at each one.
 */
export function resampler() {
  let tail = new Float32Array(3);
  let position = 1;
  return (piece: Float32Array, from: number, to: number): Float32Array => {
    const input = new Float32Array(tail.length + piece.length);
    input.set(tail);
    input.set(piece, tail.length);
    const step = from / to;
    const output: number[] = [];
    for (; position < input.length - 2; position += step) {
      const i = Math.floor(position);
      const t = position - i;
      const a = input[i - 1]!, b = input[i]!, c = input[i + 1]!, d = input[i + 2]!;
      // A smooth curve through the two samples either side of the point.
      output.push(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))));
    }
    position -= piece.length;
    tail = input.slice(-3);
    return Float32Array.from(output);
  };
}
