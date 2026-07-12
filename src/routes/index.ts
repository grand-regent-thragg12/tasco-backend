import { Router } from 'express';
import authRoutes from './auth.routes';
import taskRoutes from './task.routes';
import escrowRoutes from './escrow.routes';
import releaseRoutes from './release.routes';
import tipRoutes from './tip.routes';
import freelancerRoutes from './freelancer.routes';
import clientRoutes from './client.routes';
import disputeRoutes from './dispute.routes';

// Note: webhook.routes.ts is intentionally NOT mounted here. It needs the
// raw request body for HMAC signature verification and is mounted directly
// in app.ts, ahead of the global express.json() parser.
const router = Router();

router.use('/auth', authRoutes);
router.use('/tasks', taskRoutes);
router.use('/escrows', escrowRoutes);
router.use('/releases', releaseRoutes);
router.use('/tips', tipRoutes);
router.use('/freelancers', freelancerRoutes);
router.use('/clients', clientRoutes);
router.use('/disputes', disputeRoutes);

export default router;
