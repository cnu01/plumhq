import { Router } from 'express';
import RulesEngine from '../services/rules.service.js';
import Member from '../models/Member.js';
import Policy from '../models/Policy.js';

const router = Router();

/**
 * Direct Rules Testing Endpoint - Bypasses OCR/AI
 * POST /api/test/rules
 * Body: { member_id, extracted_data }
 */
router.post('/rules', async (req, res, next) => {
  try {
    const { member_id, extracted_data } = req.body;

    if (!member_id || !extracted_data) {
      return res.status(400).json({
        success: false,
        message: 'member_id and extracted_data are required'
      });
    }

    // Fetch member and policy
    const member = await Member.findOne({ member_id }).populate('policy');
    
    if (!member) {
      // Test MEMBER_NOT_COVERED rule
      return res.status(200).json({
        success: true,
        data: {
          decision: 'REJECTED',
          rejection_reasons: ['MEMBER_NOT_COVERED'],
          approved_amount: 0,
          notes: 'Member not found in database'
        }
      });
    }

    const policy = member.policy;

    // Run rules engine directly
    const rulesEngine = new RulesEngine();
    const adjudicationResult = await rulesEngine.adjudicate(
      extracted_data,
      member,
      policy,
      1.0, // Perfect OCR confidence for testing
      { extractionConfidence: 1.0 }, // Perfect AI confidence for testing
      [] // Empty member history for now
    );

    res.status(200).json({
      success: true,
      data: {
        member_id,
        decision: adjudicationResult.decision,
        claimed_amount: extracted_data.total_amount || 0,
        approved_amount: adjudicationResult.approved_amount,
        rejection_reasons: adjudicationResult.rejection_reasons,
        copay_amount: adjudicationResult.validation_results?.limit_validation?.copay_amount || 0,
        network_discount: adjudicationResult.network_discount || 0,
        is_network_hospital: adjudicationResult.is_network_hospital || false,
        gst_amount: adjudicationResult.gst_amount || 0,
        confidence_score: adjudicationResult.confidence_score,
        overall_confidence: adjudicationResult.overall_confidence,
        requires_manual_review: adjudicationResult.requires_manual_review,
        manual_review_reason: adjudicationResult.manual_review_reason,
        notes: adjudicationResult.notes,
        next_steps: adjudicationResult.next_steps,
        validation_results: adjudicationResult.validation_results
      }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
