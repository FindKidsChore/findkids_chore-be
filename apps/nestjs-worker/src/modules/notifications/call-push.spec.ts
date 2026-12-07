import { buildCallPush } from './call-push';

describe('native call push transport', () => {
  const now = 1_800_000_000_000;
  const payload = {
    userId: 'recipient',
    title: 'Caller',
    body: 'Incoming',
    data: {
      type: 'INCOMING_CALL',
      callId: 'call-1',
      expiresAtMs: String(now + 45_000),
    },
  };

  it('delivers Android data-only calls and preserves the iOS alert and legacy Expo data', () => {
    const message = buildCallPush(
      payload,
      ['fake-token'],
      { title: 'Localized', body: 'Body' },
      now,
    )!;
    expect(message).not.toHaveProperty('notification');
    expect(message.android).toEqual({ priority: 'high', ttl: 45_000 });
    expect(message.data).toMatchObject({
      recipientId: 'recipient',
      callId: 'call-1',
      title: 'Localized',
      message: 'Body',
    });
    expect(JSON.parse(message.data!.body)).toMatchObject({
      type: 'INCOMING_CALL',
      callId: 'call-1',
    });
    expect(message.apns?.payload?.aps.alert).toEqual({
      title: 'Localized',
      body: 'Body',
    });
  });

  it.each(['CALL_CANCELLED', 'CALL_ENDED', 'CALL_ANSWERED_ELSEWHERE'])(
    'sends silent cleanup for %s without an alert or collapse key',
    (type) => {
      const message = buildCallPush(
        { ...payload, data: { type, callId: 'call-1' } },
        ['fake-token'],
        { title: 'Ignored', body: 'Ignored' },
        now,
      )!;
      expect(message.data).toEqual({
        type,
        callId: 'call-1',
        recipientId: 'recipient',
      });
      expect(message.android).not.toHaveProperty('notification');
      expect(message.android).not.toHaveProperty('collapseKey');
      expect(message.apns?.payload?.aps).not.toHaveProperty('alert');
    },
  );

  it('drops expired incoming jobs, including on queue retry', () => {
    expect(
      buildCallPush(
        payload,
        ['fake-token'],
        { title: '', body: '' },
        now + 46_000,
      ),
    ).toBeNull();
  });

  it('leaves ordinary notifications on the existing transport', () => {
    expect(
      buildCallPush(
        { ...payload, data: { type: 'CHORE_APPROVED' } },
        ['fake-token'],
        { title: '', body: '' },
        now,
      ),
    ).toBeUndefined();
  });
});
