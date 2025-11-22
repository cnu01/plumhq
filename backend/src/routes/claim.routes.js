import express from 'express';
import { submitClaim, trackClaim, getAllClaims, processManualReview } from '../controllers/claim.controller.js';
import { upload } from '../config/multer.js';

const router = express.Router();

/**
 * POST /api/claims/submit
 * Submit a new claim with document
 */
router.post('/submit', upload.single('document'), submitClaim);

/**
 * GET /api/claims/:claimId
 * Track claim by ID
 */
router.get('/:claimId', trackClaim);

/**
 * GET /api/claims
 * Get all claims (Admin)
 * Query params: status, decision, member_id, limit
 */
router.get('/', getAllClaims);

/**
 * PATCH /api/claims/:claimId/review
 * Admin manual review decision
 */
router.patch('/:claimId/review', processManualReview);

export default router;
