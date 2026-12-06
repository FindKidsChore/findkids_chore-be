import { BlockList, isIP, SocketAddress } from 'node:net';
import type { Request } from 'express';

/** Chuẩn hóa IP để cùng một địa chỉ luôn dùng chung bộ đếm. */
function canonicalIp(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isIP(value)) return undefined;
  // Node có thể biểu diễn IPv4 dưới dạng IPv6, ví dụ ::ffff:172.18.0.4.
  if (value.startsWith('::ffff:') && isIP(value.slice(7)) === 4) {
    return value.slice(7);
  }
  // Rút gọn IPv6 về một cách viết thống nhất, tránh tách thành nhiều Redis key.
  return new SocketAddress({
    address: value,
    family: isIP(value) === 4 ? 'ipv4' : 'ipv6',
  }).address;
}

/**
 * Đọc RATE_LIMIT_TRUSTED_PROXY_CIDRS, ví dụ "172.16.0.0/12,fd00::/8".
 * Đây là mạng của proxy kết nối trực tiếp tới API, không phải IP người dùng.
 * BlockList chỉ được dùng để kiểm tra IP thuộc mạng; hàm này không chặn request.
 * Cấu hình rỗng nghĩa là không tin cậy proxy nào.
 */
export function trustedProxyList(cidrs: string): BlockList {
  const list = new BlockList();
  for (const entry of cidrs
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)) {
    const [address, prefix, extra] = entry.split('/');
    const version = isIP(address);
    // Nếu chỉ nhập một IP thì chỉ tin chính IP đó: /32 cho IPv4, /128 cho IPv6.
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
      // Báo lỗi khi khởi tạo thay vì âm thầm dùng một phạm vi tin cậy khác.
      throw new Error('Invalid RATE_LIMIT_TRUSTED_PROXY_CIDRS');
    }
    list.addSubnet(address, bits, version === 4 ? 'ipv4' : 'ipv6');
  }
  return list;
}

export function rateLimitIp(request: Request, trusted: BlockList): string {
  // Lấy IP kết nối trực tiếp từ socket trước; client không tự ghi đè được giá trị này.
  // Chỉ proxy đã cấu hình mới được cung cấp IP khách qua CF-Connecting-IP.
  // Proxy đó phải được bảo vệ ở hạ tầng; X-Forwarded-For không được dùng ở đây.
  const peer = canonicalIp(request.socket.remoteAddress);
  if (peer && trusted.check(peer, isIP(peer) === 4 ? 'ipv4' : 'ipv6')) {
    const visitor = canonicalIp(request.headers['cf-connecting-ip']);
    if (visitor) return visitor;
  }
  // Header sai hoặc proxy chưa được tin cậy: dùng IP socket.
  // Nếu socket thiếu IP, gom vào một bộ đếm 'unknown' thay vì tạo key ngẫu nhiên.
  return peer ?? 'unknown';
}

// Chỉ chuẩn hóa email phục vụ đếm lượt, không thay thế validation DTO hay
// thay đổi cách đối chiếu tài khoản đăng nhập. Giới hạn độ dài đầu vào là 320.
export function rateLimitEmail(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 320) return undefined;
  const email = value.trim().toLowerCase();
  return email.includes('@') ? email : undefined;
}
