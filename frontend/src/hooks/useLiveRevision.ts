import { useLiveStore } from "@/store/liveStore";
import { useDebouncedValue } from "./useDebouncedValue";

/**
 * Debounced WebSocket revision counter. List pages include it in their fetch
 * key so backend events refresh the visible data without a manual reload.
 */
export function useLiveRevision(delay = 1500): number {
  const revision = useLiveStore((state) => state.revision);
  return useDebouncedValue(revision, delay);
}
