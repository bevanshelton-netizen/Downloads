'use client';

import { useState } from 'react';

export default function TicketBuyButton({
  tierId,
  label,
  disabled = false,
  attributionCode,
}: {
  tierId: string;
  label: string;
  disabled?: boolean;
  attributionCode?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function buy() {
    setBusy(true);
    try {
      const response = await fetch('/api/payfast/ticket', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tierId, quantity: 1, attributionCode }),
      });
      const result = await response.json();

      if (response.status === 401) {
        const next = window.location.pathname + window.location.search;
        window.location.assign(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      if (!response.ok) throw new Error(result.error || 'Checkout unavailable');

      if (
        typeof result.redirectUrl === 'string' &&
        result.redirectUrl.startsWith('https://securepay.ikhokha.red/')
      ) {
        window.location.assign(result.redirectUrl);
        return;
      }

      if (typeof result.action !== 'string' || !result.fields || typeof result.fields !== 'object') {
        throw new Error('Payment provider returned an unsupported checkout response');
      }

      const form = document.createElement('form');
      form.method = 'POST';
      form.action = result.action;
      Object.entries(result.fields as Record<string, string>).forEach(([name, value]) => {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.appendChild(input);
      });
      document.body.appendChild(form);
      form.submit();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Checkout unavailable');
      setBusy(false);
    }
  }

  return (
    <button className="primary" type="button" disabled={disabled || busy} onClick={buy}>
      {busy ? 'Reserving ticket…' : label}
    </button>
  );
}
