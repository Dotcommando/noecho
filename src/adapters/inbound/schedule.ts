import type { Messages } from '../../ports/inbound/messages.ts';

export function schedule(api: Messages): () => void {
  const timer = setInterval(() => {
    try {
      api.sweep();
    } catch {
      console.error('Message cleanup failed');
    }
  }, 60000);

  timer.unref();

  return () => clearInterval(timer);
}
