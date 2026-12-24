import type { PaymentProvider } from './types.ts';
import { stripeProvider } from './stripe.ts';
export function getPaymentProvider(): PaymentProvider {
  const active = (Deno.env.get('PAYMENT_PROVIDER') || 'stripe').toLowerCase().trim();
  if (active === 'stripe') return stripeProvider;
  throw new Error('Unsupported PAYMENT_PROVIDER: ' + active);
}