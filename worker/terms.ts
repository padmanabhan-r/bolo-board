// The words an AI interview is full of and everyday speech is not. Sarvam's speech recognition listens for them, so "RAG"
// said in the middle of a Tamil sentence is not heard as "array".
import { isShape } from "../shared/drawing";
import type { Board } from "../shared/lesson";

const CORE = [
  "RAG", "LLM", "KV cache", "embedding", "vector index", "vector database", "retriever", "reranker", "chunk", "top-k", "BM25", "context window", "token", "tokenizer", "transformer",
  "self-attention", "softmax", "logits", "temperature", "top-p", "inference", "latency", "throughput", "quantization", "LoRA", "fine-tuning", "RLHF", "DPO", "hallucination", "prompt",
  "guardrails", "agent", "multi-agent", "tool call", "MCP", "LangGraph", "eval", "precision", "recall", "overfitting",
];
/** What Sarvam accepts in one request. */
const MOST = 50;
const LONGEST = 64;

/** The core terms, and the names of the parts on the board, because the next question is usually about one of them. */
export function termsFor(board: Board | null, aboutAI = true): string[] {
  const parts = board?.kind === "sketch" ? board.drawing.items.filter(isShape).map((s) => s.label.replace(/\s+/g, " ").trim()) : [];
  const usable = parts.filter((p) => /[A-Za-z]{2}/.test(p) && p.length <= LONGEST && p.split(" ").length <= 4);
  const seen = new Set<string>();
  return [...(aboutAI ? CORE : []), ...usable].filter((t) => !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, MOST);
}
