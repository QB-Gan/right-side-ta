import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Code2,
  Gamepad2,
  XCircle,
} from 'lucide-react';
import { COURSE_LESSONS } from '../../engine/courseContent';
import { MiniConceptChart } from '../charts/MiniConceptChart';
import { PineScriptModal } from './PineScriptModal';

interface CourseViewProps {
  isDark: boolean;
  onLaunchCase: (caseId: string) => void;
}

export const CourseView: React.FC<CourseViewProps> = ({ isDark, onLaunchCase }) => {
  const [activeLessonId, setActiveLessonId] = useState(COURSE_LESSONS[0].id);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [pineOpen, setPineOpen] = useState(false);

  const lesson =
    COURSE_LESSONS.find((l) => l.id === activeLessonId) ?? COURSE_LESSONS[0];

  const handleSelectOption = (quizId: string, optionIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [quizId]: optionIdx }));
  };

  return (
    <div className="space-y-4">
      {/* Header + Pine Script Toolbox Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-4.5 w-4.5 text-cyan-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              右侧交易速成微课（5 堂核心课 + 随堂测验）
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            彻底讲透 HH/HL/LH/LL、激进试空 vs 稳健右侧、量价扫流动性与结构止损；每课直达对应真实历史关卡练手。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPineOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-bold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
        >
          <Code2 className="h-4 w-4" />
          <span>复制同款 TradingView Pine 脚本</span>
        </button>
      </div>

      {/* Lesson Tabs */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {COURSE_LESSONS.map((item) => {
          const active = item.id === lesson.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveLessonId(item.id)}
              className={`rounded-xl border p-2.5 text-left transition ${
                active
                  ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#131a26] dark:text-slate-400'
              }`}
            >
              <div className="font-mono text-[10px] font-bold opacity-75">
                第 {item.number} 课 · {item.durationMin}m
              </div>
              <div className="mt-0.5 line-clamp-2 text-xs font-bold text-slate-900 dark:text-white">
                {item.title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Lesson Body */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Core Theory & Key Points */}
        <div className="space-y-4 xl:col-span-7">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                LESSON {lesson.number}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Clock className="h-3 w-3" /> 约 {lesson.durationMin} 分钟
              </span>
            </div>

            <h3 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
              {lesson.title}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {lesson.subtitle}
            </p>

            {/* Core Iron Rule Callout */}
            <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-semibold leading-relaxed text-amber-800 dark:text-amber-200">
              核心铁律：{lesson.coreRule}
            </div>

            {/* Key Points */}
            <div className="mt-4 space-y-3">
              {lesson.keyPoints.map((kp, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-slate-100 bg-slate-50/90 p-3 dark:border-slate-800/80 dark:bg-[#0d131f]"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {i + 1}. {kp.heading}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {kp.body}
                  </p>
                  {kp.highlight && (
                    <div className="mt-1.5 rounded-lg bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
                      💡 {kp.highlight}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Direct CTA to Corresponding Real Historical Dojo Case */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-500/10 to-emerald-500/10 p-3.5">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  光看理论不够，马上去真实历史 K 线里练手！
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {lesson.relatedCaseLabel}（盲测无剧透，点击下一天实操）
                </div>
              </div>
              <button
                type="button"
                onClick={() => onLaunchCase(lesson.relatedCaseId)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-cyan-500"
              >
                <Gamepad2 className="h-4 w-4" />
                <span>进入对应关卡</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Right: Interactive Concept Diagram & Inline Quizzes */}
        <div className="space-y-4 xl:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
            <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
              交互概念示意图
            </div>
            <MiniConceptChart type={lesson.diagramType} isDark={isDark} />
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#131a26]">
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              随堂即时检验（{lesson.quizzes.length} 题）
            </div>
            <div className="mt-3 space-y-4">
              {lesson.quizzes.map((q, qIdx) => {
                const chosen = selectedAnswers[q.id];
                const answered = chosen !== undefined;
                const isCorrect = chosen === q.correctIndex;

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0d131f]"
                  >
                    <div className="text-xs font-bold leading-relaxed text-slate-900 dark:text-white">
                      Q{qIdx + 1}. {q.question}
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {q.options.map((opt, oIdx) => {
                        let btnStyle =
                          'border-slate-200 bg-white text-slate-700 hover:border-cyan-500/50 dark:border-slate-700/80 dark:bg-[#131a26] dark:text-slate-300';
                        if (answered) {
                          if (oIdx === q.correctIndex) {
                            btnStyle =
                              'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold';
                          } else if (oIdx === chosen) {
                            btnStyle =
                              'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300';
                          } else {
                            btnStyle =
                              'border-slate-200/50 bg-white/50 text-slate-400 dark:border-slate-800 dark:bg-[#131a26]/50';
                          }
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => handleSelectOption(q.id, oIdx)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${btnStyle}`}
                          >
                            <span>{opt}</span>
                            {answered && oIdx === q.correctIndex && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                            )}
                            {answered && oIdx === chosen && oIdx !== q.correctIndex && (
                              <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {answered && (
                      <div
                        className={`mt-2.5 rounded-lg p-2.5 text-[11px] leading-relaxed ${
                          isCorrect
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        <span className="font-bold">
                          {isCorrect ? '✅ 回答正确：' : '💡 复盘解析：'}
                        </span>
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <PineScriptModal open={pineOpen} onClose={() => setPineOpen(false)} />
    </div>
  );
};
