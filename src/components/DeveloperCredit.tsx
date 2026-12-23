import { Code2, ExternalLink } from 'lucide-react';

interface DeveloperCreditProps {
  theme?: 'dark' | 'light';
  className?: string;
}

/**
 * Reusable developer attribution component.
 * Renders "Built by Rohit Kumar Jaiswal" with only the name linked to the portfolio.
 */
export function DeveloperCredit({
  theme = 'dark',
  className = '',
}: DeveloperCreditProps) {
  const isDark = theme === 'dark';

  return (
    <div className={`w-full ${className}`}>
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm">
        <Code2
          className={`h-3.5 w-3.5 shrink-0 ${
            isDark ? 'text-[#F5B74F]' : 'text-[#C27803]'
          }`}
          aria-hidden="true"
        />
        <span className={isDark ? 'text-[#CBD5E1]' : 'text-[#66758A]'}>
          Built by
        </span>
        <a
          href="https://rohitkumarjaiswal.in/"
          target="_blank"
          rel="noopener noreferrer"
          className={`group inline-flex items-center gap-1 rounded-sm font-medium underline decoration-1 underline-offset-4 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            isDark
              ? 'text-[#F5B74F] decoration-[#F5B74F]/45 hover:text-[#FCD37D] hover:decoration-[#FCD37D] focus-visible:ring-[#F5B74F] focus-visible:ring-offset-[#10141D]'
              : 'text-[#B45309] decoration-[#D97706]/40 hover:text-[#92400E] hover:decoration-[#B45309] focus-visible:ring-[#D97706] focus-visible:ring-offset-[#FFFFFF]'
          }`}
        >
          <span className="transition-transform duration-200 group-hover:-translate-y-px">
            Rohit Kumar Jaiswal
          </span>
          <ExternalLink
            className="h-3 w-3 shrink-0 opacity-75 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
            aria-hidden="true"
          />
        </a>
      </div>
      <div
        aria-hidden="true"
        className={`mx-auto mt-3 h-px max-w-xs ${
          isDark
            ? 'bg-gradient-to-r from-transparent via-[#F5B74F]/55 to-transparent shadow-[0_0_12px_rgba(245,183,79,0.35)]'
            : 'bg-gradient-to-r from-transparent via-[#D97706]/35 to-transparent'
        }`}
      />
    </div>
  );
}
