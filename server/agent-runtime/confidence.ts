// Re-exports from platform layer
export {
  extractConfidenceFactors,
  computeConfidence,
  updateConfidence,
  shouldTerminate,
  shouldOfferCheckpoint,
} from "../platform/runtime/confidence";
export type { ConfidenceFactors } from "../platform/runtime/confidence";
