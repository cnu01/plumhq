// claim.service.optimized.js
import ocrService from './ocr.service.js';
import aiService from './ai.service.js';
import storageService from './storage.service.js';
import RulesEngine from './rules.service.js';
import Member from '../models/Member.js';
import Policy from '../models/Policy.js';
import Claim from '../models/Claim.js';
import { v4 as uuidv4 } from 'uuid';
import mongoose from 'mongoose';

/**
 * Optimized ClaimService (Mongoose-friendly)
 */
class ClaimService {
  /**
   * Process a new claim submission
   */
  async processClaimSubmission(memberId, file) {
    const startTime = Date.now();

    try {

      // Fetch member and recent stats in parallel.
      // - We need the Member document (non-lean) because we might call calculateAge or update it later.
      // - We populate only required policy fields to reduce payload.
      const memberPromise = Member.findOne({ member_id: memberId })
        .select('name member_id date_of_birth ytd_claims policy_id policy_start_date policy_end_date join_date pre_existing_conditions') // include required eligibility fields
        .populate({
          path: 'policy',
          // Pull all fields needed by rules engine: coverage, waiting periods, exclusions, requirements, network list
          select: 'policy_id policy_name effective_date coverage_details waiting_periods exclusions claim_requirements network_hospitals'
        })
        .exec();


      // getMemberClaimHistory is optimized below (uses aggregation + bounded recent list)
      const claimHistoryPromise = this.getMemberClaimHistory(memberId);

      const [member, recentClaimsSummary] = await Promise.all([memberPromise, claimHistoryPromise]);

      if (!member) throw new Error('Member not found');
      const policy = member.policy;
    //   if (!policy) throw new Error('Policy not found');

      const claimId = `CLM_${Date.now()}_${uuidv4().substring(0, 8).toUpperCase()}`;

      // Parallel upload & OCR
      const [uploadResult, ocrResult] = await Promise.all([
        storageService.uploadDocument(file.buffer, file.originalname, memberId, claimId),
        ocrService.extractText(file.buffer, file.mimetype),
      ]);

      // If OCR is very poor, save a rejected claim immediately
      const isLegible = ocrService.isTextLegible(ocrResult.text);
      if (!isLegible && (ocrResult.confidence || 0) < 0.40) {
        const rejected = await this.saveRejectedClaim({
          claimId,
          memberId,
          member,
          policy,
          file,
          uploadResult,
          ocrResult,
          rejectionReason: 'POOR_DOCUMENT_QUALITY',
          processingTime: Date.now() - startTime,
        });
        return rejected;
      }

      // Prepare minimal memberInfo for AI
      const memberInfo = {
        name: String(member.name || ''),
        age: typeof member.calculateAge === 'function' ? member.calculateAge() : this._calcAgeFromDob(member.date_of_birth),
        date_of_birth: member.date_of_birth || null,
      };

      const { data: aiExtraction, confidence: extractionConfidence, fraudAnalysis } =
        await aiService.analyzeClaimComprehensive(ocrResult.text || '', memberInfo, recentClaimsSummary);

      const rulesEngine = new RulesEngine();
      const adjudicationResult = await rulesEngine.adjudicate(
        aiExtraction,
        member,
        policy,
        ocrResult.confidence,
        { extractionConfidence, fraudAnalysis },
        recentClaimsSummary
      );

      const claim = await this.saveClaim({
        claimId,
        memberId,
        member,
        policy,
        file,
        uploadResult,
        ocrResult,
        aiExtraction: { data: aiExtraction, confidence: extractionConfidence },
        adjudicationResult,
        processingTime: Date.now() - startTime,
      });

      // Async, non-blocking YTD update: use $inc (no read) and avoid waiting
      if (['APPROVED', 'PARTIAL'].includes(adjudicationResult.decision)) {
        // scheduleYTDUpdate: we invoke and intentionally do not await to keep request fast
        this._scheduleYTDUpdate(member._id, claim.claim_category, claim.approved_amount)
          .catch(err => console.error('YTD update error (non-critical):', err));
      }

      return claim;
    } catch (error) {
      console.error('Claim processing error:', error);
      throw error;
    }
  }

  /**
   * Determine claim category (unchanged logic but cleaned)
   */
  determineClaimCategory(extractedData) {
    const hasConsultation = Number(extractedData.consultation_fee || 0) > 0;
    const hasDiagnostic = Number(extractedData.diagnostic_fee || 0) > 0 || (extractedData.tests_ordered?.length || 0) > 0;
    const hasPharmacy = Number(extractedData.pharmacy_fee || 0) > 0 || (extractedData.medicines_prescribed?.length || 0) > 0;

    const diagnosis = (extractedData.diagnosis || '').toLowerCase();

    if (diagnosis.includes('dental') || diagnosis.includes('tooth') || diagnosis.includes('gum')) return 'dental';
    if (diagnosis.includes('vision') || diagnosis.includes('eye') || diagnosis.includes('optical')) return 'vision';
    if (diagnosis.includes('ayurved') || diagnosis.includes('homeopath') || diagnosis.includes('unani')) return 'alternative_medicine';

    if (hasDiagnostic && !hasConsultation && !hasPharmacy) return 'diagnostic';
    if (hasPharmacy && !hasConsultation && !hasDiagnostic) return 'pharmacy';
    if (hasConsultation) return 'consultation';
    return 'mixed';
  }

  /**
   * Save Claim (unchanged fields but kept compact)
   */
  async saveClaim(data) {
    const {
      claimId,
      memberId,
      member,
      policy,
      file,
      uploadResult,
      ocrResult,
      aiExtraction,
      adjudicationResult,
      processingTime,
    } = data;

    const claimCategory = this.determineClaimCategory(aiExtraction.data);

    const claimDoc = new Claim({
      claim_id: claimId,
      member_id: member._id,
      member_employee_id: memberId,
      policy_id: member.policy._id,

      document: {
        original_name: file.originalname,
        file_type: file.mimetype,
        file_size: file.size,
        storage_path: uploadResult.path,
        public_url: uploadResult.publicUrl,
      },

      ocr_text: ocrResult.text,

      extracted_data: {
        ...aiExtraction.data,
        patient_name: aiExtraction.data.patient_name,
        patient_age: aiExtraction.data.patient_age,
        treatment_date: aiExtraction.data.treatment_date ? new Date(aiExtraction.data.treatment_date) : null,
        claim_amount: aiExtraction.data.total_amount,
      },

      claim_category: claimCategory,
      extraction_confidence: aiExtraction.confidence,

      validation_results: adjudicationResult.validation_results,

      decision: adjudicationResult.decision,
      claimed_amount: aiExtraction.data.total_amount || 0,
      approved_amount: adjudicationResult.approved_amount || 0,
      copay_amount: adjudicationResult.validation_results?.limit_validation?.copay_amount || 0,
      network_discount: adjudicationResult.network_discount || 0,
      is_network_hospital: adjudicationResult.is_network_hospital || false,
      gst_amount: adjudicationResult.gst_amount || 0,
      rejection_reasons: adjudicationResult.rejection_reasons || [],
      confidence_score: adjudicationResult.confidence_score || 0,
      ocr_confidence: ocrResult.confidence || 0,
      overall_confidence: adjudicationResult.overall_confidence || 0,
      requires_manual_review: adjudicationResult.requires_manual_review || false,
      manual_review_reason: adjudicationResult.manual_review_reason,
      notes: adjudicationResult.notes,
      next_steps: adjudicationResult.next_steps,

      manual_review: {
        required: adjudicationResult.decision === 'MANUAL_REVIEW',
      },

      adjustment_flags: adjudicationResult.flags || [],

      status: adjudicationResult.decision === 'MANUAL_REVIEW' ? 'PENDING_REVIEW' : 'COMPLETED',
      processing_time_ms: processingTime,
    });

    await claimDoc.save();
    return claimDoc;
  }

  /**
   * Save rejected claim (when OCR fails badly)
   */
  async saveRejectedClaim(data) {
    const {
      claimId,
      memberId,
      member,
      policy,
      file,
      uploadResult,
      ocrResult,
      rejectionReason,
      processingTime,
    } = data;

    const claimDoc = new Claim({
      claim_id: claimId,
      member_id: member._id,
      member_employee_id: memberId,
      policy_id: member.policy._id,

      document: {
        original_name: file.originalname,
        file_type: file.mimetype,
        file_size: file.size,
        storage_path: uploadResult.path,
        public_url: uploadResult.publicUrl,
      },

      ocr_text: ocrResult.text,
      extraction_confidence: ocrResult.confidence,

      decision: 'REJECTED',
      claimed_amount: 0,
      approved_amount: 0,
      rejection_reasons: [rejectionReason],
      confidence_score: 0,
      notes: 'Document quality too poor for processing',
      next_steps: 'Please submit a clearer image or PDF of the document',

      status: 'COMPLETED',
      processing_time_ms: processingTime,
    });

    await claimDoc.save();
    return claimDoc;
  }

  /**
   * Get member claim history - optimized:
   * - aggregation for counts & avg OVER ALL claims matching member
   * - bounded recent claims (last N) returned for duplicate detection and display
   */
  async getMemberClaimHistory(memberId) {
    // Duplicate check aggregation

    // Fetch member to get ObjectId
    const member = await Member.findOne({ member_id: memberId }).select('_id').lean();
    if (!member) {
      return { claims: [], claimsThisMonth: 0, avgClaimAmount: 0, previousDiagnoses: [] };
    }

    const memberObjectId = member._id;

    // Aggregation for summary metrics (fast, uses DB aggregation)
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const aggregation = await Claim.aggregate([
      { $match: { member_id: memberObjectId, status: { $in: ['COMPLETED', 'PROCESSING', 'PENDING_REVIEW'] } } },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalClaims: { $sum: 1 },
                avgAmount: { $avg: '$claimed_amount' },
                claimsThisMonth: { $sum: { $cond: [{ $gte: ['$created_at', monthStart] }, 1, 0] } },
              },
            },
          ],
          recent: [
            { $sort: { created_at: -1 } },
            { $limit: 50 }, // return last 50 claims for duplicate detection — configurable
            {
              $project: {
                claim_id: 1,
                created_at: 1,
                'extracted_data.treatment_date': 1,
                'extracted_data.diagnosis': 1,
                claimed_amount: 1,
                decision: 1,
                extraction_confidence: 1,
              },
            },
          ],
        },
      },
    ]);

    const summary = aggregation?.[0]?.summary?.[0] || {};
    const recent = aggregation?.[0]?.recent || [];

    const previousDiagnoses = recent
      .map(c => c.extracted_data?.diagnosis)
      .filter(Boolean);


    return {
      claims: recent, // bounded list for duplicate detection
      claimsThisMonth: summary.claimsThisMonth || 0,
      avgClaimAmount: summary.avgAmount || 0,
      previousDiagnoses,
    };
  }

  /**
   * Internal: schedule YTD update using atomic $inc (no read required)
   * - returns a promise (caller might intentionally not await)
   */
  async _scheduleYTDUpdate(memberObjectId, category, approvedAmount = 0) {
    if (!approvedAmount || approvedAmount <= 0) return Promise.resolve();

    // Build $inc payload
    const incPayload = { 'ytd_claims.total': Number(approvedAmount) };
    if (category && category !== 'mixed') {
      incPayload[`ytd_claims.by_category.${category}`] = Number(approvedAmount);
    }

    // Use findByIdAndUpdate with $inc for atomic update
    return Member.findByIdAndUpdate(memberObjectId, { $inc: incPayload }, { new: true }).exec();
  }

  /**
   * Get claim by ID
   */
  async getClaimById(claimId) {
    const claim = await Claim.findOne({ claim_id: claimId })
      .populate('member_id', 'name member_id')
      .lean();
    return claim;
  }

  /**
   * Get all claims (admin) (keeps limit & projection)
   */
  async getAllClaims(filters = {}) {
    const query = {};
    if (filters.status) query.status = filters.status;
    if (filters.decision) query.decision = filters.decision;
    if (filters.member_id) query.member_employee_id = filters.member_id;

    const claims = await Claim.find(query)
      .select('claim_id member_employee_id decision status claimed_amount approved_amount created_at')
      .populate('member_id', 'name member_id')
      .sort({ created_at: -1 })
      .limit(Math.min(Number(filters.limit || 100), 1000))
      .lean();

    return claims;
  }

  /**
   * Admin manual review decision (fixed: member lookup uses ObjectId)
   */
  async processManualReview(claimId, adminDecision, adminNotes, reviewedBy) {
    const claim = await Claim.findOne({ claim_id: claimId });
    if (!claim) throw new Error('Claim not found');
    if (!claim.manual_review?.required) throw new Error('This claim does not require manual review');

    const finalApprovedAmount = adminDecision === 'APPROVED'
      ? (claim.approved_amount || claim.claimed_amount || 0)
      : 0;

    claim.manual_review.reviewed_by = reviewedBy;
    claim.manual_review.reviewed_at = new Date();
    claim.manual_review.admin_decision = adminDecision;
    claim.manual_review.admin_notes = adminNotes;
    claim.manual_review.final_approved_amount = finalApprovedAmount;
    claim.status = 'REVIEWED';

    if (adminDecision === 'APPROVED') {
      claim.decision = 'APPROVED';
      claim.approved_amount = finalApprovedAmount;

      // Update member YTD atomically by member _id (no read)
      await this._scheduleYTDUpdate(claim.member_id, claim.claim_category, finalApprovedAmount);
    } else if (adminDecision === 'REJECTED') {
      claim.decision = 'REJECTED';
      claim.approved_amount = 0;
      claim.rejection_reasons = Array.isArray(claim.rejection_reasons) ? claim.rejection_reasons : [];
      if (!claim.rejection_reasons.includes('MANUAL_REJECTION')) {
        claim.rejection_reasons.push('MANUAL_REJECTION');
      }
    }

    await claim.save();
    return claim;
  }

  /**
   * Helper: calculate age from DOB (pure function)
   */
  _calcAgeFromDob(dob) {
    if (!dob) return 0;
    const b = new Date(dob);
    const now = new Date();
    let age = now.getFullYear() - b.getFullYear();
    const m = now.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
    return age;
  }
}

const claimService = new ClaimService();
export default claimService;
