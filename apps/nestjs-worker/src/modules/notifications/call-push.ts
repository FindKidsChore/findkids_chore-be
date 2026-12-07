import type { MulticastMessage } from 'firebase-admin/messaging';
import type { SendPushPayload } from '@findkids/ts-types';

const terminalTypes = new Set([
  'CALL_CANCELLED',
  'CALL_ENDED',
  'CALL_ANSWERED_ELSEWHERE',
]);

/** Call messages must reach Android's native FCM service while locked. A global
 * notification payload would be consumed by the system tray before that service.
 * APNs keeps its alert for incoming calls; terminal events are silent cleanup. */
export function buildCallPush(
  payload: SendPushPayload,
  tokens: string[],
  localized: { title: string; body: string },
  now = Date.now(),
): MulticastMessage | null | undefined {
  const type = payload.data?.type;
  if (type !== 'INCOMING_CALL' && !terminalTypes.has(type ?? ''))
    return undefined;
  const incoming = type === 'INCOMING_CALL';
  const deadline = Number(payload.data?.expiresAtMs ?? now + 60_000);
  if (incoming && (!Number.isFinite(deadline) || deadline <= now)) return null;
  const data = {
    ...payload.data,
    recipientId: payload.userId,
    ...(incoming ? { expiresAtMs: String(deadline) } : {}),
  };
  return {
    tokens,
    data: {
      ...data,
      // Expo's older Android receiver still displays a regular call notification
      // and can recover canonical data on tap during a staged app rollout.
      ...(incoming
        ? {
            title: localized.title,
            message: localized.body,
            body: JSON.stringify(data),
            channelId: 'incoming-calls',
            sound: 'default',
          }
        : {}),
    },
    android: {
      priority: 'high',
      ttl: incoming ? Math.min(60_000, deadline - now) : 120_000,
    },
    apns: {
      headers: {
        'apns-priority': incoming ? '10' : '5',
        'apns-push-type': incoming ? 'alert' : 'background',
        'apns-expiration': String(
          Math.floor((incoming ? deadline : now + 120_000) / 1000),
        ),
      },
      payload: {
        aps: incoming
          ? { alert: localized, sound: 'default', contentAvailable: true }
          : { contentAvailable: true },
      },
    },
  };
}
