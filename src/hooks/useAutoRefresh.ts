import { useState, useEffect, useCallback } from 'react';

interface UseAutoRefreshOptions {
  enabled?: boolean;
  intervalSeconds?: number;
  onRefresh?: () => void;
}

interface UseAutoRefreshReturn {
  isRefreshing: boolean;
  lastRefreshedAt: Date | null;
  refreshCount: number;
  manualRefresh: () => Promise<void>;
  setEnabled: (enabled: boolean) => void;
  setInterval: (seconds: number) => void;
}

export function useAutoRefresh(
  refreshFn: () => Promise<void>,
  options: UseAutoRefreshOptions = {}
): UseAutoRefreshReturn {
  const {
    enabled = true,
    intervalSeconds = 30,
    onRefresh
  } = options;

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [isEnabled, setIsEnabled] = useState(enabled);
  const [interval, setInterval] = useState(intervalSeconds * 1000);

  const executeRefresh = useCallback(async () => {
    if (isRefreshing) return;

    try {
      setIsRefreshing(true);
      await refreshFn();
      setLastRefreshedAt(new Date());
      setRefreshCount(prev => prev + 1);
      
      if (onRefresh) {
        onRefresh();
      }
    } catch (error) {
      console.error('Auto-refresh failed:', error);
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshFn, onRefresh, isRefreshing]);

  // Auto-refresh loop
  useEffect(() => {
    if (!isEnabled) return;

    const timerId = setInterval(executeRefresh, interval);
    
    return () => {
      clearInterval(timerId);
    };
  }, [isEnabled, interval, executeRefresh]);

  // Manual refresh function
  const manualRefresh = useCallback(async () => {
    await executeRefresh();
  }, [executeRefresh]);

  // Update enabled state
  const setEnabledState = useCallback((newEnabled: boolean) => {
    setIsEnabled(newEnabled);
  }, []);

  // Update interval
  const setIntervalState = useCallback((seconds: number) => {
    setInterval(seconds * 1000);
  }, []);

  return {
    isRefreshing,
    lastRefreshedAt,
    refreshCount,
    manualRefresh,
    setEnabled: setEnabledState,
    setInterval: setIntervalState
  };
}

// Hook for subscribing to server-sent auto-refresh broadcasts
export function useServerAutoRefresh<T>(
  fetchData: () => Promise<T>,
  initialValue: T,
  options: UseAutoRefreshOptions = {}
): UseAutoRefreshReturn & { data: T } {
  const [data, setData] = useState<T>(initialValue);
  
  const refreshData = useCallback(async () => {
    const newData = await fetchData();
    setData(newData);
  }, [fetchData]);

  const autoRefresh = useAutoRefresh(refreshData, options);

  // Initial fetch
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  return {
    ...autoRefresh,
    data
  };
}

// Hook for websocket-based real-time updates
export function useRealTimeUpdates<T>(
  endpoint: string,
  initialValue: T,
  options: UseAutoRefreshOptions = {}
): UseAutoRefreshReturn & { data: T; isConnected: boolean } {
  const [data, setData] = useState<T>(initialValue);
  const [isConnected, setIsConnected] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [isEnabled, setIsEnabled] = useState(options.enabled ?? true);

  useEffect(() => {
    if (!isEnabled) return;

    // In a real implementation, this would connect to a WebSocket or SSE endpoint
    // For now, we'll simulate with polling
    const pollInterval = setInterval(async () => {
      try {
        setIsRefreshing(true);
        const response = await fetch(endpoint);
        if (response.ok) {
          const newData = await response.json();
          setData(newData);
          setLastRefreshedAt(new Date());
          setRefreshCount(prev => prev + 1);
        }
        setIsConnected(true);
      } catch (error) {
        console.error('Real-time update failed:', error);
        setIsConnected(false);
      } finally {
        setIsRefreshing(false);
      }
    }, (options.intervalSeconds ?? 30) * 1000);

    return () => {
      clearInterval(pollInterval);
    };
  }, [endpoint, isEnabled, options.intervalSeconds]);

  const manualRefresh = useCallback(async () => {
    try {
      setIsRefreshing(true);
      const response = await fetch(endpoint);
      if (response.ok) {
        const newData = await response.json();
        setData(newData);
        setLastRefreshedAt(new Date());
        setRefreshCount(prev => prev + 1);
      }
    } catch (error) {
      console.error('Manual refresh failed:', error);
    } finally {
      setIsRefreshing(false);
    }
  }, [endpoint]);

  return {
    data,
    isConnected,
    isRefreshing,
    lastRefreshedAt,
    refreshCount,
    manualRefresh,
    setEnabled: setIsEnabled,
    setInterval: () => {} // Not used in real-time mode
  };
}
