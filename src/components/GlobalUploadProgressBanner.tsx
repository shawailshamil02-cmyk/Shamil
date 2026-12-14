import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, UploadCloud } from 'lucide-react';
import { subscribeUploadProgress, UploadProgressTask } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';

export function GlobalUploadProgressBanner() {
  const { tr } = useAppPreferences();
  const [tasks, setTasks] = useState<UploadProgressTask[]>([]);

  useEffect(() => {
    return subscribeUploadProgress(setTasks);
  }, []);

  if (tasks.length === 0) return null;

  return (
    <div className="fixed top-16 right-3 sm:right-6 z-50 w-[min(22rem,calc(100vw-1.5rem))] space-y-2 pointer-events-none">
      {tasks.map((task) => (
        <div
          key={task.id}
          className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-[#101B2D]/95 backdrop-blur-md border border-stone-200 dark:border-slate-700 shadow-lg p-3 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 font-bold text-[#072540] dark:text-white">
              {task.status === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : task.status === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <UploadCloud className="w-4 h-4 text-[#0070F3] animate-pulse shrink-0" />
              )}
              <span className="truncate">
                {task.status === 'done'
                  ? tr(`Kimekamilika: ${task.label}`, `Completed: ${task.label}`)
                  : task.status === 'error'
                    ? tr(`Imeshindikana: ${task.label}`, `Failed: ${task.label}`)
                    : tr(`Inapakia ${task.label}...`, `Uploading ${task.label}...`)}
              </span>
            </div>
            <span className="font-mono font-bold text-[11px] text-[#0070F3] dark:text-sky-400 shrink-0 tabular-nums">
              {task.status === 'error' ? '!' : `${task.percent}%`}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                task.status === 'done'
                  ? 'bg-emerald-500'
                  : task.status === 'error'
                    ? 'bg-red-500'
                    : 'bg-[#0070F3]'
              }`}
              style={{ width: `${task.status === 'error' ? 100 : task.percent}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
