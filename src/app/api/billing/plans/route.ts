import { NextResponse } from 'next/server';
import { isRazorpayConfigured, isStripeConfigured } from '@/lib/billing-providers';
import { listAllPlans } from '@/lib/entitlements';

export async function GET() {
  return NextResponse.json({
    plans: listAllPlans(),
    providers: {
      stripeConfigured: isStripeConfigured(),
      razorpayConfigured: isRazorpayConfigured(),
    },
  });
}
