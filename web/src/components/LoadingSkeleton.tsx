import React from "react";

export const LoadingSkeleton: React.FC = () => {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading stories">
      <div className="pb-6 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10 space-y-3">
        <div className="h-5 w-48 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
        <div className="h-8 w-5/6 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
        <div className="h-4 w-2/3 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
        <div className="h-9 w-40 rounded-lg bg-[#172033]/10 dark:bg-[#0D2119]" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-[#172033]/10 dark:border-[#E6F4EC]/10">
        {[1, 2].map((i) => (
          <div key={i} className="space-y-2.5">
            <div className="h-4 w-32 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
            <div className="h-6 w-full rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
            <div className="h-8 w-36 rounded-lg bg-[#172033]/10 dark:bg-[#0D2119]" />
          </div>
        ))}
      </div>

      <div className="divide-y divide-[#172033]/10 dark:divide-[#E6F4EC]/10">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="py-3.5 flex items-center justify-between gap-4">
            <div className="h-5 w-3/4 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
            <div className="h-7 w-28 rounded bg-[#172033]/10 dark:bg-[#0D2119]" />
          </div>
        ))}
      </div>
    </div>
  );
};
