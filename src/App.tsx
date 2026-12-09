import React, { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { AnalysisView } from './components/analysis/AnalysisView';
import { CourseView } from './components/course/CourseView';
import { DojoView } from './components/dojo/DojoView';
import { DesktopSidebar } from './components/layout/DesktopSidebar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { TopBar } from './components/layout/TopBar';
import { OverviewView } from './components/overview/OverviewView';
import { useColorScheme } from './hooks/useColorScheme';
import { useMarketData } from './hooks/useMarketData';
import { useTheme } from './hooks/useTheme';
import { TabId, TickerId } from './types/market';

export const App: React.FC = () => {
  const { isDark, toggleTheme } = useTheme();
  const { scheme, toggleScheme } = useColorScheme();
  const {
    dashboard,
    histories,
    casesFile,
    loading,
    error,
    reload,
    ensureTicker,
    ensureCases,
  } = useMarketData();

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [selectedTicker, setSelectedTicker] = useState<TickerId>('gld');
  const [launchCaseId, setLaunchCaseId] = useState<string | null>(null);

  useEffect(() => {
    if (!dashboard) return;
    if (activeTab === 'analysis') {
      void ensureTicker(selectedTicker);
    } else if (activeTab === 'dojo') {
      void ensureCases();
    }
  }, [activeTab, dashboard, selectedTicker, ensureTicker, ensureCases]);

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectTicker = (id: TickerId) => {
    setSelectedTicker(id);
    setActiveTab('analysis');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLaunchCase = (caseId: string) => {
    setLaunchCaseId(caseId);
    setActiveTab('dojo');
    void ensureCases();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0b0f17] dark:text-slate-100">
      <TopBar
        dashboard={dashboard}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        colorScheme={scheme}
        onToggleColorScheme={toggleScheme}
        onReload={() => void reload()}
      />

      <div className="mx-auto flex max-w-[1600px]">
        <DesktopSidebar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          dashboard={dashboard}
        />

        <main className="min-w-0 flex-1 px-3 pb-24 pt-4 sm:px-5 lg:pb-10 lg:pt-5">
          {loading && !dashboard && (
            <div className="space-y-4">
              <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131a26]" />
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131a26]"
                  />
                ))}
              </div>
            </div>
          )}

          {error && !dashboard && (
            <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
              <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
              <h2 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                快照数据加载失败
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void reload()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>重新加载</span>
              </button>
            </div>
          )}

          {dashboard && (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  dashboard={dashboard}
                  colorScheme={scheme}
                  onInspectTicker={handleInspectTicker}
                  onNavigateTab={handleSelectTab}
                />
              )}

              {activeTab === 'analysis' && (
                <AnalysisView
                  dashboard={dashboard}
                  selectedTicker={selectedTicker}
                  onSelectTicker={setSelectedTicker}
                  histories={histories}
                  ensureTicker={ensureTicker}
                  isDark={isDark}
                  colorScheme={scheme}
                />
              )}

              {activeTab === 'dojo' && (
                <DojoView
                  dashboard={dashboard}
                  casesFile={casesFile}
                  histories={histories}
                  ensureTicker={ensureTicker}
                  initialCaseId={launchCaseId}
                  isDark={isDark}
                  colorScheme={scheme}
                />
              )}

              {activeTab === 'course' && (
                <CourseView isDark={isDark} onLaunchCase={handleLaunchCase} />
              )}
            </>
          )}
        </main>
      </div>

      <MobileBottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />
    </div>
  );
};

export default App;
