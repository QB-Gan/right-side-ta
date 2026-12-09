import { useCallback, useEffect, useState } from 'react';
import { fetchCases, fetchDashboard, fetchTickerHistory } from '../services/dataClient';
import { CasesFile } from '../types/dojo';
import { DashboardSnapshot, TickerHistoryFile, TickerId } from '../types/market';

export function useMarketData() {
  const [dashboard, setDashboard] = useState<DashboardSnapshot | null>(null);
  const [histories, setHistories] = useState<Partial<Record<TickerId, TickerHistoryFile>>>({});
  const [casesFile, setCasesFile] = useState<CasesFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchDashboard();
      setDashboard(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : '数据加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const ensureTicker = useCallback(async (id: TickerId) => {
    try {
      const hist = await fetchTickerHistory(id);
      setHistories((prev) => (prev[id] ? prev : { ...prev, [id]: hist }));
      return hist;
    } catch {
      return null;
    }
  }, []);

  const ensureCases = useCallback(async () => {
    try {
      const data = await fetchCases();
      setCasesFile(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  return {
    dashboard,
    histories,
    casesFile,
    loading,
    error,
    reload: loadDashboard,
    ensureTicker,
    ensureCases,
  };
}
