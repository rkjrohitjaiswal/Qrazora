import { NextRequest, NextResponse } from 'next/server';
import { processStripeWebhook } from '@/lib/billing-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');

  try {
    await connectToDatabase();
    const result = await processStripeWebhook(rawBody, signature);
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: result.status });
    }
    return NextResponse.json({ received: true, duplicate: Boolean(result.duplicate) });
  } catch (err) {
    logError({ environment: 'server', location: 'POST /api/webhooks/stripe', error: err });
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
