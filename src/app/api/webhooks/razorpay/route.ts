import { NextRequest, NextResponse } from 'next/server';
import { processRazorpayWebhook } from '@/lib/billing-service';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature');
  const eventId = request.headers.get('x-razorpay-event-id');

  try {
    await connectToDatabase();
    const result = await processRazorpayWebhook(rawBody, signature, undefined, eventId);
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: result.status });
    }
    return NextResponse.json({ received: true, duplicate: Boolean(result.duplicate) });
  } catch (err) {
    logError({ environment: 'server', location: 'POST /api/webhooks/razorpay', error: err });
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
