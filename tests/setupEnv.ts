process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://tasco:tasco@localhost:5432/tasco_test';
process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
process.env.STELLAR_NETWORK = process.env.STELLAR_NETWORK ?? 'testnet';
process.env.STELLAR_HORIZON_URL = process.env.STELLAR_HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
process.env.STELLAR_SOROBAN_RPC_URL =
  process.env.STELLAR_SOROBAN_RPC_URL ?? 'https://soroban-testnet.stellar.org';
process.env.STELLAR_SECRET_KEY =
  process.env.STELLAR_SECRET_KEY ?? 'SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
process.env.USDC_CONTRACT_ADDRESS = process.env.USDC_CONTRACT_ADDRESS ?? 'CTESTUSDCCONTRACTADDRESS';
process.env.ESCROW_CONTRACT_ADDRESS = process.env.ESCROW_CONTRACT_ADDRESS ?? 'CTESTESCROWCONTRACTADDRESS';
process.env.PLATFORM_FEE_BPS = process.env.PLATFORM_FEE_BPS ?? '250';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? 'test-access-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret';
process.env.WEBHOOK_SIGNING_SECRET = process.env.WEBHOOK_SIGNING_SECRET ?? 'test-webhook-secret';
