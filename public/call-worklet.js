// Hands the microphone's sound to a live interview, piece by piece.
registerProcessor(
  "capture",
  class extends AudioWorkletProcessor {
    process([input]) {
      if (input?.[0]) this.port.postMessage(input[0].slice(0));
      return true;
    }
  },
);
