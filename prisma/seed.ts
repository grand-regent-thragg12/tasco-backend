import { PrismaClient, UserRole, AssetType, TaskStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);

  const client = await prisma.user.upsert({
    where: { email: 'client@tasco.dev' },
    update: {},
    create: {
      email: 'client@tasco.dev',
      passwordHash,
      role: UserRole.client,
      displayName: 'Sample Client',
      stellarPublicKey: 'GA' + 'A'.repeat(54),
    },
  });

  const freelancer = await prisma.user.upsert({
    where: { email: 'freelancer@tasco.dev' },
    update: {},
    create: {
      email: 'freelancer@tasco.dev',
      passwordHash,
      role: UserRole.freelancer,
      displayName: 'Sample Freelancer',
      stellarPublicKey: 'GB' + 'B'.repeat(54),
    },
  });

  await prisma.user.upsert({
    where: { email: 'admin@tasco.dev' },
    update: {},
    create: {
      email: 'admin@tasco.dev',
      passwordHash,
      role: UserRole.admin,
      displayName: 'Sample Admin',
    },
  });

  await prisma.task.create({
    data: {
      clientId: client.id,
      freelancerId: freelancer.id,
      title: 'Design a landing page',
      description: 'Create a responsive landing page for a Stellar-based product.',
      priceAmount: 150,
      priceAsset: AssetType.USDC,
      status: TaskStatus.assigned,
    },
  });

  console.log('Seed data created.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
