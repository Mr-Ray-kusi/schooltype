export function startSerialPoll(callback, intervalMs) {
  let stopped = false;
  let inFlight = false;

  const tick = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      await callback();
    } finally {
      inFlight = false;
    }
  };

  void tick();
  const interval = globalThis.setInterval(() => void tick(), intervalMs);

  return () => {
    stopped = true;
    globalThis.clearInterval(interval);
  };
}
