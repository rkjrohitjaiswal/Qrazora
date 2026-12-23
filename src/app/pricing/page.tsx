import { Suspense } from 'react';
import Link from 'next/link';
import { QrCode } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { PricingView } from '@/components/PricingView';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { DeveloperCredit } from '@/components/DeveloperCredit';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { getAppSession } from '@/lib/auth';
import { isRazorpayConfigured, isStripeConfigured } from '@/lib/billing-providers';
import { listAllPlans } from '@/lib/entitlements';
import { getPlatformSettingsSafe } from '@/lib/platform-settings';

async function PricingContent() {
  const [session, settings] = await Promise.all([
    getAppSession(),
    getPlatformSettingsSafe(),
  ]);
  if (settings.maintenanceMode && session?.role !== 'admin') {
    return <MaintenanceScreen banner={settings.announcementBanner} />;
  }
  const plans = listAllPlans();
  const providers = {
    stripeConfigured: isStripeConfigured(),
    razorpayConfigured: isRazorpayConfigured(),
  };

  return (
    <>
      <AnnouncementBanner message={settings.announcementBanner} />
      <Navbar isAuthenticated={Boolean(session)} role={session?.role} theme="light" />
      <main className="flex-1 bg-[#F7F8FC]">
        <PricingView
          plans={plans}
          isAuthenticated={Boolean(session)}
          currentPlanId={session?.planId}
          providers={providers}
        />
      </main>
      <footer className="border-t border-[#E8EDF5] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-[#66758A] sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2457D6] text-white">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <span className="font-heading font-bold text-[#17243A]">QRAZORA</span>
              <span className="mx-2 text-[#E8EDF5]">•</span>
              <span>Make Every Scan Count.</span>
            </div>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-5 font-medium">
            <Link href="/" className="hover:text-[#17243A]">
              QR Studio
            </Link>
            <Link href="/pricing" className="hover:text-[#17243A]">
              Pricing
            </Link>
            <Link href="/login" className="hover:text-[#17243A]">
              Sign In
            </Link>
            <Link href="/signup" className="text-[#2457D6] hover:underline">
              Get Started
            </Link>
          </nav>
        </div>
        <div className="border-t border-[#E8EDF5] px-4 py-4 sm:px-6 lg:px-8">
          <DeveloperCredit theme="light" />
        </div>
      </footer>
    </>
  );
}

export default function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FC] text-[#17243A]">
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-[#66758A]">
            Loading Pricing...
          </div>
        }
      >
        <PricingContent />
      </Suspense>
    </div>
  );
}
