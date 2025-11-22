import express from 'express';
import { getAllMembers, getMemberById } from '../controllers/member.controller.js';

const router = express.Router();

/**
 * GET /api/members
 * Get all members
 */
router.get('/', getAllMembers);

/**
 * GET /api/members/:memberId
 * Get member by ID
 */
router.get('/:memberId', getMemberById);

export default router;
