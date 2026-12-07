type Listener = (count: number) => void;

let activeRequests = 0;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((fn) => fn(activeRequests));
}

export function beginLoading(): void {
  activeRequests += 1;
  emit();
}

export function endLoading(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  emit();
}

export function getLoadingCount(): number {
  return activeRequests;
}

export function subscribeLoading(fn: Listener): () => void {
  listeners.add(fn);
  fn(activeRequests);
  return () => {
    listeners.delete(fn);
  };
}
