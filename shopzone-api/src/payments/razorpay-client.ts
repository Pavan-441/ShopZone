import { asNumber, asString, field } from './razorpay-signature';

/**
 * Thin client for the two Razorpay REST calls the shop needs. This is the only file that talks to Razorpay
 * over the network; responses are validated field by field because they arrive as untyped JSON.
 * Docs: https://razorpay.com/docs/api/orders/ and https://razorpay.com/docs/api/payments/
 */

const RAZORPAY_API = 'https://api.razorpay.com/v1';
const REQUEST_TIMEOUT_MS = 10_000;

export interface RazorpayCredentials {
  readonly keyId: string;
  readonly keySecret: string;
}

export interface RazorpayOrder {
  readonly id: string;
  readonly amount: number;
  readonly currency: string;
}

export interface RazorpayPayment {
  readonly id: string;
  readonly orderId: string;
  readonly amount: number;
  readonly currency: string;
  readonly status: string;
}

/** Raised when Razorpay is unreachable, answers with an error, or returns something unexpected. */
export class RazorpayApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RazorpayApiError';
  }
}

async function call(
  credentials: RazorpayCredentials,
  path: string,
  init: { readonly method: 'GET' | 'POST'; readonly body?: unknown },
): Promise<unknown> {
  const authorization = Buffer.from(
    `${credentials.keyId}:${credentials.keySecret}`,
  ).toString('base64');
  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Basic ${authorization}`,
        'Content-Type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new RazorpayApiError('Could not reach Razorpay');
  }
  if (!response.ok)
    throw new RazorpayApiError(
      `Razorpay responded with HTTP ${response.status}`,
      response.status,
    );
  const json: unknown = await response.json();
  return json;
}

/** Creates a Razorpay order for `amountSubunits` (paise). `receipt` is our own reference, shown in the dashboard. */
export async function createRazorpayOrder(
  credentials: RazorpayCredentials,
  params: {
    readonly amountSubunits: number;
    readonly currency: string;
    readonly receipt: string;
  },
): Promise<RazorpayOrder> {
  const json = await call(credentials, '/orders', {
    method: 'POST',
    body: {
      amount: params.amountSubunits,
      currency: params.currency,
      receipt: params.receipt,
    },
  });
  const id = asString(field(json, 'id'));
  const amount = asNumber(field(json, 'amount'));
  const currency = asString(field(json, 'currency'));
  if (!id || amount === undefined || !currency)
    throw new RazorpayApiError('Razorpay returned an unexpected order');
  return { id, amount, currency };
}

/** Fetches a payment so its status, order and amount can be checked against what the shop expects. */
export async function fetchRazorpayPayment(
  credentials: RazorpayCredentials,
  paymentId: string,
): Promise<RazorpayPayment> {
  const json = await call(
    credentials,
    `/payments/${encodeURIComponent(paymentId)}`,
    { method: 'GET' },
  );
  const id = asString(field(json, 'id'));
  const orderId = asString(field(json, 'order_id'));
  const amount = asNumber(field(json, 'amount'));
  const currency = asString(field(json, 'currency'));
  const status = asString(field(json, 'status'));
  if (!id || !orderId || amount === undefined || !currency || !status) {
    throw new RazorpayApiError('Razorpay returned an unexpected payment');
  }
  return { id, orderId, amount, currency, status };
}
