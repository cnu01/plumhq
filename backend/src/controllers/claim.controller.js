import claimService from '../services/claim.service.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Submit a new claim
 */
export const submitClaim = async (req, res, next) => {
  try {
    const { member_id } = req.body;

    if (!member_id) {
      throw new ApiError(400, 'Member ID is required');
    }

    if (!req.file) {
      throw new ApiError(400, 'Document file is required');
    }

    // Process the claim
    const claim = await claimService.processClaimSubmission(member_id, req.file);

    res.status(201).json({
      success: true,
      message: 'Claim processed successfully',
      data: {
        claim_id: claim.claim_id,
        decision: claim.decision,
        claimed_amount: claim.claimed_amount,
        approved_amount: claim.approved_amount,
        copay_amount: claim.copay_amount,
        network_discount: claim.network_discount,
        is_network_hospital: claim.is_network_hospital,
        gst_amount: claim.gst_amount,
        rejection_reasons: claim.rejection_reasons,
        confidence_score: claim.confidence_score,
        ocr_confidence: claim.ocr_confidence,
        overall_confidence: claim.overall_confidence,
        requires_manual_review: claim.requires_manual_review,
        manual_review_reason: claim.manual_review_reason,
        notes: claim.notes,
        next_steps: claim.next_steps,
        status: claim.status,
        created_at: claim.created_at,
        processing_time_ms: claim.processing_time_ms,
        adjustment_flags: claim.adjustment_flags,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Track claim by ID
 */
export const trackClaim = async (req, res, next) => {
  try {
    const { claimId } = req.params;

    const claim = await claimService.getClaimById(claimId);

    if (!claim) {
      throw new ApiError(404, 'Claim not found');
    }

    res.status(200).json({
      success: true,
      data: {
        claim_id: claim.claim_id,
        member_id: claim.member_id,
        member_name: claim.member_id?.name,
        member_employee_id: claim.member_employee_id,
        decision: claim.decision,
        claimed_amount: claim.claimed_amount,
        approved_amount: claim.approved_amount,
        rejection_reasons: claim.rejection_reasons,
        confidence_score: claim.confidence_score,
        ocr_confidence: claim.ocr_confidence,
        overall_confidence: claim.overall_confidence,
        requires_manual_review: claim.requires_manual_review,
        manual_review_reason: claim.manual_review_reason,
        notes: claim.notes,
        next_steps: claim.next_steps,
        status: claim.status,
        created_at: claim.created_at,
        updated_at: claim.updated_at,
        extracted_data: claim.extracted_data,
        validation_results: claim.validation_results,
        manual_review: claim.manual_review,
        document: {
          public_url: claim.document?.public_url,
          original_name: claim.document?.original_name,
        },
        adjustment_flags: claim.adjustment_flags,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get all claims (Admin)
 */
export const getAllClaims = async (req, res, next) => {
  try {
    const { status, decision, member_id, limit } = req.query;

    const filters = {};
    if (status) filters.status = status;
    if (decision) filters.decision = decision;
    if (member_id) filters.member_id = member_id;
    if (limit) filters.limit = parseInt(limit);

    const claims = await claimService.getAllClaims(filters);

    res.status(200).json({
      success: true,
      count: claims.length,
      data: claims.map(claim => ({
        claim_id: claim.claim_id,
        member_id: claim.member_id,
        member_name: claim.member_id?.name,
        member_employee_id: claim.member_employee_id,
        decision: claim.decision,
        claimed_amount: claim.claimed_amount,
        approved_amount: claim.approved_amount,
        status: claim.status,
        created_at: claim.created_at,
        confidence_score: claim.confidence_score,
        manual_review_required: claim.manual_review?.required,
        rejection_reasons: claim.rejection_reasons,
      })),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Admin manual review decision
 */
export const processManualReview = async (req, res, next) => {
  try {
    const { claimId } = req.params;
    const { admin_decision, admin_notes, reviewed_by } = req.body;

    if (!admin_decision || !['APPROVED', 'REJECTED'].includes(admin_decision)) {
      throw new ApiError(400, 'Valid admin decision (APPROVED/REJECTED) is required');
    }

    if (!reviewed_by) {
      throw new ApiError(400, 'Reviewer name is required');
    }

    const claim = await claimService.processManualReview(
      claimId,
      admin_decision,
      admin_notes || '',
      reviewed_by
    );

    res.status(200).json({
      success: true,
      message: 'Manual review processed successfully',
      data: {
        claim_id: claim.claim_id,
        decision: claim.decision,
        approved_amount: claim.approved_amount,
        admin_decision: claim.manual_review.admin_decision,
        admin_notes: claim.manual_review.admin_notes,
        reviewed_by: claim.manual_review.reviewed_by,
        reviewed_at: claim.manual_review.reviewed_at,
        status: claim.status,
      },
    });
  } catch (error) {
    next(error);
  }
};
