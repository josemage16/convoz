import crypto from 'node:crypto';

const STATIC_LINK_ENV_MAP = {
  'llamadas-3': 'DLOCALGO_LINK_LLAMADAS_3',
  'llamadas-6': 'DLOCALGO_LINK_LLAMADAS_6',
  'llamadas-9': 'DLOCALGO_LINK_LLAMADAS_9',
  'recordatorios-5': 'DLOCALGO_LINK_RECORDATORIOS_5',
  'chequeos-mensual': 'DLOCALGO_LINK_CHEQUEOS_MENSUAL',
};

const COUNTRY_ISO_MAP = {
  Uruguay: 'UY',
  Argentina: 'AR',
  Chile: 'CL',
  Brasil: 'BR',
  Paraguay: 'PY',
  Colombia: 'CO',
  México: 'MX',
  Perú: 'PE',
  Bolivia: 'BO',
  Ecuador: 'EC',
  España: 'ES',
  'Estados Unidos': 'US',
};

function getApiBaseUrl() {
  const isSandbox = String(process.env.DLOCALGO_SANDBOX || 'true').toLowerCase() !== 'false';
  return isSandbox ? 'https://api-sbx.dlocalgo.com' : 'https://api.dlocalgo.com';
}

export function isDlocalApiConfigured() {
  return Boolean(process.env.DLOCALGO_API_KEY && process.env.DLOCALGO_SECRET_KEY);
}

export function getStaticPaymentLink(variantId, orderId) {
  const envKey = STATIC_LINK_ENV_MAP[variantId];
  const baseUrl = envKey ? (process.env[envKey] || '').trim() : '';
  if (!baseUrl) return '';
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}order_id=${encodeURIComponent(orderId)}`;
}

/**
 * Creates a dLocal Go payment link either via dLocal Go REST API,
 * via configured static dLocal Go payment link, or returns sandbox preview info.
 */
export async function createDlocalPaymentLink({ order, orderId, appOrigin }) {
  const successUrl = `${appOrigin}/?orderId=${encodeURIComponent(orderId)}&payment=success`;
  const backUrl = `${appOrigin}/?orderId=${encodeURIComponent(orderId)}&payment=cancelled`;
  const notificationUrl = `${appOrigin}/api/webhooks/dlocalgo`;

  // 1. Live / Sandbox dLocal Go API when credentials are present
  if (isDlocalApiConfigured()) {
    const apiKey = process.env.DLOCALGO_API_KEY.trim();
    const secretKey = process.env.DLOCALGO_SECRET_KEY.trim();
    const countryCode = COUNTRY_ISO_MAP[order.country] || 'UY';

    const response = await fetch(`${getApiBaseUrl()}/v1/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}:${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Number(order.amount),
        currency: order.currency || 'USD',
        country: countryCode,
        order_id: orderId,
        description: `ConVoz — ${order.productName} (${order.variantLabel})`,
        success_url: successUrl,
        back_url: backUrl,
        notification_url: notificationUrl,
        payer: {
          name: `${order.firstName} ${order.lastName}`.trim(),
          email: order.email,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Error al crear link de pago en dLocal Go (${response.status}): ${errText}`);
    }

    const data = await response.json();
    return {
      mode: 'api',
      paymentUrl: data.redirect_url || data.payment_url || '',
      paymentReference: data.id || data.payment_id || '',
      successUrl,
      notificationUrl,
    };
  }

  // 2. Static dLocal Go Payment Link configured in environment
  const staticLink = getStaticPaymentLink(order.variantId, orderId);
  if (staticLink) {
    return {
      mode: 'static_link',
      paymentUrl: staticLink,
      paymentReference: '',
      successUrl,
      notificationUrl,
    };
  }

  // 3. Sandbox / preview mode when merchant keys or links have not been set yet
  return {
    mode: 'sandbox',
    paymentUrl: '',
    paymentReference: '',
    successUrl,
    notificationUrl,
  };
}

/**
 * Verifies payment status against dLocal Go API when configured.
 */
export async function verifyDlocalPaymentViaApi(paymentReference) {
  if (!isDlocalApiConfigured() || !paymentReference) {
    return { checked: false, paid: false, status: 'UNAVAILABLE' };
  }
  const apiKey = process.env.DLOCALGO_API_KEY.trim();
  const secretKey = process.env.DLOCALGO_SECRET_KEY.trim();

  const response = await fetch(
    `${getApiBaseUrl()}/v1/payments/${encodeURIComponent(paymentReference)}`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}:${secretKey}`,
      },
    }
  );
  if (!response.ok) {
    throw new Error(`No se pudo consultar el pago en dLocal Go (HTTP ${response.status}).`);
  }
  const data = await response.json();
  const status = String(data.status || '').toUpperCase();
  const paid = status === 'PAID' || status === 'APPROVED' || status === 'COMPLETED';
  return { checked: true, paid, status, data };
}

/**
 * Verifies dLocal Go webhook HMAC-SHA256 signature when secret is configured.
 */
export function verifyDlocalWebhookSignature(rawBody, authHeader) {
  const apiKey = (process.env.DLOCALGO_API_KEY || '').trim();
  const secretKey = (process.env.DLOCALGO_SECRET_KEY || '').trim();
  if (!secretKey || !apiKey) return true; // No secret configured (dev/static mode)
  if (!authHeader) return false;

  const match = String(authHeader).match(/Signature:\s*([a-fA-F0-9]+)/);
  if (!match) return false;

  const expected = crypto
    .createHmac('sha256', secretKey)
    .update(`${apiKey}${rawBody}`)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(match[1], 'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false;
  }
}
