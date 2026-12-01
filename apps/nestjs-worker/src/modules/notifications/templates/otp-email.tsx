import React from 'react';
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';

interface OtpEmailProps {
  otpCode: string;
  userName?: string;
}

export const OtpEmail = ({
  otpCode = '123456',
  userName = 'Phụ huynh',
}: OtpEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Mã xác thực FindKids Chore của bạn là {otpCode}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Xác thực Email</Heading>
          <Text style={text}>Chào {userName},</Text>
          <Text style={text}>
            Cảm ơn bạn đã đăng ký tài khoản FindKids Chore. Để hoàn tất việc xác thực, vui lòng nhập mã OTP gồm 6 chữ số dưới đây vào ứng dụng:
          </Text>
          <Section style={otpSection}>
            <Text style={otpText}>{otpCode}</Text>
          </Section>
          <Text style={text}>
            Mã OTP này có hiệu lực trong vòng 5 phút. Vui lòng không chia sẻ mã này cho bất kỳ ai.
          </Text>
          <Text style={footer}>
            Nếu bạn không yêu cầu mã này, vui lòng bỏ qua email.
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export default OtpEmail;

const main = {
  backgroundColor: '#f6f9fc',
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Ubuntu,sans-serif',
};

const container = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  padding: '20px 0 48px',
  marginBottom: '64px',
};

const h1 = {
  color: '#333',
  fontSize: '24px',
  fontWeight: '600',
  lineHeight: '40px',
  margin: '0 0 20px',
  textAlign: 'center' as const,
};

const text = {
  color: '#333',
  fontSize: '16px',
  lineHeight: '24px',
  margin: '16px 24px',
};

const otpSection = {
  background: '#f4f4f4',
  borderRadius: '4px',
  margin: '16px 24px',
  padding: '16px 24px',
  textAlign: 'center' as const,
};

const otpText = {
  color: '#000',
  fontSize: '32px',
  fontWeight: '700',
  letterSpacing: '4px',
  lineHeight: '40px',
  margin: '0',
};

const footer = {
  color: '#898989',
  fontSize: '14px',
  lineHeight: '22px',
  margin: '24px 24px 0',
};
