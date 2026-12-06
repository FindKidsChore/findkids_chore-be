import { BlockList, isIP, SocketAddress } from 'node:net';
import type { Request } from 'express';

function canonicalIp(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isIP(value)) return undefined;
  if (value.startsWith('::ffff:') && isIP(value.slice(7)) === 4) {
    return value.slice(7);
  }
  return new SocketAddress({
    address: value,
    family: isIP(value) === 4 ? 'ipv4' : 'ipv6',
  }).address;
}

export function trustedProxyList(cidrs: string): BlockList {
  const list = new BlockList();
  for (const entry of cidrs
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)) {
    const [address, prefix, extra] = entry.split('/');
    const version = isIP(address);
    const bits =
      prefix === undefined ? (version === 4 ? 32 : 128) : Number(prefix);
    if (
      !version ||
      extra !== undefined ||
      prefix === '' ||
      !Number.isInteger(bits) ||
      bits < 0 ||
      bits > (version === 4 ? 32 : 128)
    ) {
      throw new Error('Invalid RATE_LIMIT_TRUSTED_PROXY_CIDRS');
    }
    list.addSubnet(address, bits, version === 4 ? 'ipv4' : 'ipv6');
  }
  return list;
}

export function rateLimitIp(request: Request, trusted: BlockList): string {
  // Never trust X-Forwarded-For or CF-Connecting-IP from an arbitrary peer.
  const peer = canonicalIp(request.socket.remoteAddress);
  if (peer && trusted.check(peer, isIP(peer) === 4 ? 'ipv4' : 'ipv6')) {
    const visitor = canonicalIp(request.headers['cf-connecting-ip']);
    if (visitor) return visitor;
  }
  return peer ?? 'unknown';
}

export function rateLimitEmail(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 320) return undefined;
  const email = value.trim().toLowerCase();
  return email.includes('@') ? email : undefined;
}
