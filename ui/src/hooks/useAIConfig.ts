import { useCallback, useEffect, useRef, useState } from 'react';
import { getAIConfig, type AIConfigResponse } from '../api';

// The sidebar and chat must agree even after an Air restart or a YAML change.
export function useAIConfig(enabled: boolean) {
  const [config, setConfig] = useState<AIConfigResponse>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    const next = await getAIConfig().catch(() => undefined);
    if (generation.current === id) setConfig(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    return next;
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const poll = () => { if (!document.hidden) void refresh(); };
    poll();
    const timer = setInterval(poll, 5000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      generation.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [enabled, refresh]);
  return { config, refresh };
}
