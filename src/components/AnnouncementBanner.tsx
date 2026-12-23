import { Megaphone } from 'lucide-react';

export function AnnouncementBanner({ message }: { message: string }) {
  const clean = message.trim();
  if (!clean) return null;

  return (
    <div
      role="status"
      className="no-print border-b border-[#E8EDF5] bg-[#FFF3DF] px-4 py-2.5 text-center text-xs font-medium text-[#17243A]"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2">
        <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#2457D6]" />
        <span>{clean}</span>
      </div>
    </div>
  );
}
