import { useEffect, useState } from 'react';
import { getAIConfig, type AIConfigResponse } from '../api';

// The sidebar and chat must agree even after an Air restart or a YAML change.
export function useAIConfig(enabled: boolean) {
  const [config, setConfig] = useState<AIConfigResponse>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      const next = await getAIConfig().catch(() => undefined);
      if (active) setConfig(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    };
    void refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled]);
  return config;
}
