import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyMercadoPagoWebhook(
  dataId: unknown,
  requestId: unknown,
  signature: unknown,
  secret: string,
): string | null {
  if (
    typeof dataId !== 'string' ||
    !/^[a-z0-9]{1,128}$/i.test(dataId) ||
    typeof requestId !== 'string' ||
    !/^[a-z0-9_-]{1,128}$/i.test(requestId) ||
    typeof signature !== 'string'
  ) {
    return null;
  }

  const parts = signature.split(',').map((part) => part.trim());
  if (parts.length !== 2) return null;

  const timestamp = parts.find((part) => /^ts=\d{1,16}$/.test(part))?.slice(3);
  const digest = parts
    .find((part) => /^v1=[a-f0-9]{64}$/i.test(part))
    ?.slice(3);
  if (!timestamp || !digest) return null;

  const id = dataId.toLowerCase();
  const expected = createHmac('sha256', secret)
    .update(`id:${id};request-id:${requestId};ts:${timestamp};`)
    .digest();
  return timingSafeEqual(expected, Buffer.from(digest, 'hex')) ? id : null;
}
