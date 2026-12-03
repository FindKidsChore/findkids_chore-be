import React from 'react';
import { otpCopy } from '../localization';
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
  language?: string;
}

export const OtpEmail = ({
  otpCode = '123456',
  language,
}: OtpEmailProps) => {
  const copy = otpCopy(language);
  return (
    <Html lang={language === 'vi' ? 'vi' : 'en'}>
      <Head />
      <Preview>{copy.preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>{copy.heading}</Heading>
          <Text style={text}>{copy.instructions}</Text>
          <Section style={otpSection}>
            <Text style={otpText}>{otpCode}</Text>
          </Section>
          <Text style={text}>{copy.expiry}</Text>
          <Text style={footer}>{copy.footer}</Text>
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
