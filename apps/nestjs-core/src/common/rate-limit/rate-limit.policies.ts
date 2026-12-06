// Scope xác định ai dùng chung bộ đếm; user/family phải đến từ ngữ cảnh đã xác thực.
export type RateLimitScope = 'ip' | 'email' | 'user' | 'family';

/** Một bucket cho phép tối đa `limit` lượt trong `seconds` giây gần nhất. */
export interface RateLimitBucket {
  scope: RateLimitScope;
  limit: number;
  seconds: number;
}

// Mỗi policy là một nhóm điều kiện: tất cả bucket còn lượt thì mới được đi tiếp.
// Khi một bucket đầy, Redis không trừ thêm lượt ở bất kỳ bucket nào trong nhóm.
export const RATE_LIMIT_POLICIES = {
  // Chặn spam theo IP và dò mật khẩu theo email, kể cả khi đổi IP.
  // Hai cửa sổ email (1 phút và 15 phút) được kiểm tra đồng thời.
  login: [
    { scope: 'ip', limit: 30, seconds: 60 },
    { scope: 'email', limit: 5, seconds: 60 },
    { scope: 'email', limit: 20, seconds: 900 },
  ],
  register: [{ scope: 'ip', limit: 5, seconds: 60 }],
  socialLogin: [{ scope: 'ip', limit: 20, seconds: 60 }],
  // Giới hạn ngắn hạn và dài hạn cho thao tác thử mã mời.
  join: [
    { scope: 'ip', limit: 5, seconds: 60 },
    { scope: 'ip', limit: 30, seconds: 3600 },
  ],
  // otpRequest giới hạn lượt gọi endpoint; otpDelivery giới hạn lượt gửi theo email.
  otpRequest: [{ scope: 'ip', limit: 20, seconds: 60 }],
  // Kiểm tra trong AuthService.sendOtp, bao gồm cả lời gọi từ login/register,
  // để các đường gửi OTP cùng chia sẻ quota của một email.
  otpDelivery: [
    { scope: 'email', limit: 3, seconds: 60 },
    { scope: 'email', limit: 10, seconds: 3600 },
  ],
  otpVerify: [
    { scope: 'ip', limit: 30, seconds: 60 },
    { scope: 'email', limit: 5, seconds: 300 },
  ],
  // Đặt PIN và xác minh PIN là hai policy riêng, không dùng chung số lượt.
  pinVerify: [{ scope: 'user', limit: 5, seconds: 300 }],
  pinSet: [{ scope: 'user', limit: 5, seconds: 300 }],
  invite: [{ scope: 'user', limit: 10, seconds: 60 }],
  linkSocial: [{ scope: 'user', limit: 10, seconds: 60 }],
  // Giới hạn từng thành viên và tổng cả gia đình; không tách quota theo ảnh/nhiệm vụ.
  upload: [
    { scope: 'user', limit: 20, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  choreSubmit: [
    { scope: 'user', limit: 10, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  callToken: [
    { scope: 'user', limit: 15, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  // Ghi sao thủ công và chuyển sao cùng dùng ledgerWrite; reset có quota riêng.
  ledgerWrite: [
    { scope: 'user', limit: 20, seconds: 60 },
    { scope: 'family', limit: 60, seconds: 60 },
  ],
  ledgerReset: [{ scope: 'family', limit: 3, seconds: 60 }],
  rewardBuy: [
    { scope: 'user', limit: 10, seconds: 60 },
    { scope: 'family', limit: 30, seconds: 60 },
  ],
} as const satisfies Record<string, readonly RateLimitBucket[]>;

// Suy ra tên policy từ cấu hình để decorator/service không dùng tên không tồn tại.
export type RateLimitPolicy = keyof typeof RATE_LIMIT_POLICIES;
