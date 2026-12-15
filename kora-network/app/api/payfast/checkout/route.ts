import { NextResponse } from 'next/server';

// Recurring membership checkout is deliberately closed until the iKhokha
// subscription lifecycle (initial charge, renewal, cancellation and webhook
// reconciliation) has been implemented and acceptance-tested.
export async function POST() {
  return NextResponse.json(
    { error: 'KORA membership checkout is temporarily unavailable while iKhokha recurring billing is being verified.' },
    { status: 503 },
  );
}
