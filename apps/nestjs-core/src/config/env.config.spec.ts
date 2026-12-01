import { validateEnv } from './env.config';

describe('validateEnv upload configuration', () => {
  it('preserves the S3 bucket and CloudFront URL for ConfigService', () => {
    const config = validateEnv({
      DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
      CLOUD_BUCKET_NAME: 'example-bucket',
      CLOUDFRONT_URL: 'https://cdn.example.test',
    });

    expect(config.CLOUD_BUCKET_NAME).toBe('example-bucket');
    expect(config.CLOUDFRONT_URL).toBe('https://cdn.example.test');
  });
});
