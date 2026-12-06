import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectToDatabase } from '@/lib/db';
import { logError } from '@/lib/error-logger';

export async function GET() {
  try {
    await connectToDatabase();
    const ready = mongoose.connection.readyState === 1;
    return NextResponse.json(
      { status: ready ? 'ok' : 'degraded', database: ready ? 'connected' : 'disconnected' },
      { status: ready ? 200 : 503 }
    );
  } catch (err) {
    logError({
      environment: 'server',
      location: 'GET /api/health',
      error: err,
    });
    return NextResponse.json(
      { status: 'degraded', database: 'unavailable' },
      { status: 503 }
    );
  }
}
