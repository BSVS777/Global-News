import type { AuthConfig } from '../../src/types/auth';

export const TEST_AUTH_CONFIG: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret-0123',
  jwtExpiresIn: '1h',
  nodeEnv: 'test',
};
