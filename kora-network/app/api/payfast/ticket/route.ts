import { NextResponse } from 'next/server';

// Ticket reservation/payment is not opened until an iKhokha-only checkout
// and verified ticket-order settlement flow has passed acceptance testing.
export async function POST() {
  return NextResponse.json(
    { error: 'KORA ticket checkout is temporarily unavailable while iKhokha settlement is being verified.' },
    { status: 503 },
  );
}
