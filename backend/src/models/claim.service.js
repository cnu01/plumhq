import ocrService from './ocr.service.js';
import aiService from './ai.service.js';
import storageService from './storage.service.js';
import RulesEngine from './rules.service.js';
import Member from '../models/Member.js';
import Policy from '../models/Policy.js';
import Claim from '../models/Claim.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * Main Claim Processing Service
 * Orchestrates all services to process and adjudicate claims
 */
class ClaimService {
  /**
   * Process a new claim submission
   */
  async processClaimSubmission(memberId, file) {
    const startTime = Date.now();
    
    try {
      // OPTIMIZED Step 1: Fetch member with policy populated and claim history in parallel
      const [member, recentClaims] = await Promise.all([
        Member.findOne({ member_id: memberId }).populate('policy'),
        this.getMemberClaimHistory(memberId),
      ]);
      
      if (!member) {
        throw new Error('Member not found');
      }

      const policy = member.policy;

      if (!policy) {
        throw new Error('Policy not found');
      }

      // Generate claim ID
      const claimId = `CLM_${Date.now()}_${uuidv4().substring(0, 8).toUpperCase()}`;

      // OPTIMIZED Step 2: Parallel upload and OCR
      const [uploadResult, ocrResult] = await Promise.all([
        storageService.uploadDocument(
          file.buffer,
          file.originalname,
          memberId,
          claimId
        ),
        ocrService.extractText(file.buffer, file.mimetype),
      ]);

      // Check if document is legible
      if (!ocrService.isTextLegible(ocrResult.text)) {
        // Save claim as rejected
        return await this.saveRejectedClaim({
          claimId,
          memberId,
          member,
          policy,
          file,
          uploadResult,
          ocrResult,
          rejectionReason: 'ILLEGIBLE_DOCUMENTS',
          processingTime: Date.now() - startTime,
        });
      }

      // OPTIMIZED Step 3: Single comprehensive AI analysis (extraction + fraud) - SANITIZED
      const memberInfo = {
        name: String(member.name || ''),
        age: typeof member.calculateAge === 'function' ? member.calculateAge() : 0,
        date_of_birth: member.date_of_birth || new Date(),
      };
      
      // recentClaims already fetched in parallel with policy above
      const { data: aiExtraction, confidence: extractionConfidence, fraudAnalysis } = 
        await aiService.analyzeClaimComprehensive(
          ocrResult.text || '',
          memberInfo,
          recentClaims
        );

      // OPTIMIZED Step 4: Rule-based adjudication (medical necessity + fraud in rules)
      const rulesEngine = new RulesEngine();
      const adjudicationResult = await rulesEngine.adjudicate(
        aiExtraction,
        member,
        policy,
        ocrResult.confidence,
        {
          extractionConfidence,
          fraudAnalysis,
        },
        recentClaims // Pass member history for fraud rules
      );

      // OPTIMIZED Step 5: Save claim to database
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

      // OPTIMIZED Step 6: Update member YTD asynchronously (non-blocking)
      if (adjudicationResult.decision === 'APPROVED' || adjudicationResult.decision === 'PARTIAL') {
        this.updateMemberYTD(member, claim).catch(err => {
          console.error('YTD Update Error (non-critical):', err);
        });
      }

      return claim;
    } catch (error) {
      console.error('Claim processing error:', error);
      throw error;
    }
  }

  /**
   * Save claim to database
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

    const claim = new Claim({
      claim_id: claimId,
      member_id: memberId,
      policy_id: member.policy_id,
      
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
      approved_amount: adjudicationResult.approved_amount,
      rejection_reasons: adjudicationResult.rejection_reasons,
      confidence_score: adjudicationResult.confidence_score,
      notes: adjudicationResult.notes,
      next_steps: adjudicationResult.next_steps,
      
      manual_review: {
        required: adjudicationResult.decision === 'MANUAL_REVIEW',
      },
      
      status: adjudicationResult.decision === 'MANUAL_REVIEW' ? 'PENDING_REVIEW' : 'COMPLETED',
      processing_time_ms: processingTime,
    });

    await claim.save();
    return claim;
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

    const claim = new Claim({
      claim_id: claimId,
      member_id: memberId,
      policy_id: member.policy_id,
      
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

    await claim.save();
    return claim;
  }

  /**
   * Get member claim history for fraud detection
   */
  async getMemberClaimHistory(memberId) {
    const claims = await Claim.find({ member_id: memberId })
      .sort({ created_at: -1 })
      .limit(10)
      .lean();

    const now = new Date();
    const thisMonth = claims.filter(c => {
      const claimDate = new Date(c.created_at);
      return claimDate.getMonth() === now.getMonth() && 
             claimDate.getFullYear() === now.getFullYear();
    });

    const avgAmount = claims.length > 0
      ? claims.reduce((sum, c) => sum + (c.claimed_amount || 0), 0) / claims.length
      : 0;

    const previousDiagnoses = claims
      .map(c => c.extracted_data?.diagnosis)
      .filter(Boolean);

    return {
      claimsThisMonth: thisMonth.length,
      avgClaimAmount: avgAmount,
      previousDiagnoses,
    };
  }

  /**
   * Update member's YTD claims
   */
  async updateMemberYTD(member, claim) {
    const category = claim.claim_category;
    const approvedAmount = claim.approved_amount;

    const updateData = {
      'ytd_claims.total': member.ytd_claims.total + approvedAmount,
    };

    // Update category-specific YTD
    if (category && category !== 'mixed') {
      const categoryPath = `ytd_claims.by_category.${category}`;
      const currentCategoryAmount = member.ytd_claims.by_category?.[category] || 0;
      updateData[categoryPath] = currentCategoryAmount + approvedAmount;
    }

    await Member.findByIdAndUpdate(member._id, { $set: updateData });
  }

  /**
   * Get claim by ID
   */
  async getClaimById(claimId) {
    const claim = await Claim.findOne({ claim_id: claimId });
    return claim;
  }

  /**
   * Get all claims (for admin)
   */
  async getAllClaims(filters = {}) {
    const query = {};
    
    if (filters.status) {
      query.status = filters.status;
    }
    
    if (filters.decision) {
      query.decision = filters.decision;
    }
    
    if (filters.member_id) {
      query.member_id = filters.member_id;
    }

    const claims = await Claim.find(query)
      .sort({ created_at: -1 })
      .limit(filters.limit || 100);

    return claims;
  }

  /**
   * Admin manual review decision
   */
  async processManualReview(claimId, adminDecision, adminNotes, reviewedBy) {
    const claim = await Claim.findOne({ claim_id: claimId });
    
    if (!claim) {
      throw new Error('Claim not found');
    }

    if (!claim.manual_review.required) {
      throw new Error('This claim does not require manual review');
    }

    const finalApprovedAmount = adminDecision === 'APPROVED' 
      ? (claim.approved_amount || claim.claimed_amount)
      : 0;

    claim.manual_review.reviewed_by = reviewedBy;
    claim.manual_review.reviewed_at = new Date();
    claim.manual_review.admin_decision = adminDecision;
    claim.manual_review.admin_notes = adminNotes;
    claim.manual_review.final_approved_amount = finalApprovedAmount;
    claim.status = 'REVIEWED';

    // Update overall decision if admin overrides
    if (adminDecision === 'APPROVED') {
      claim.decision = 'APPROVED';
      claim.approved_amount = finalApprovedAmount;
      
      // Update member YTD
      const member = await Member.findOne({ member_id: claim.member_id });
      if (member) {
        await this.updateMemberYTD(member, claim);
      }
    } else if (adminDecision === 'REJECTED') {
      claim.decision = 'REJECTED';
      claim.approved_amount = 0;
      if (!claim.rejection_reasons.includes('MANUAL_REJECTION')) {
        claim.rejection_reasons.push('MANUAL_REJECTION');
      }
    }

    await claim.save();
    return claim;
  }

  /**
   * Determine claim category
   */
  determineClaimCategory(extractedData) {
    const hasConsultation = (extractedData.consultation_fee || 0) > 0;
    const hasDiagnostic = (extractedData.diagnostic_fee || 0) > 0 || (extractedData.tests_ordered?.length || 0) > 0;
    const hasPharmacy = (extractedData.pharmacy_fee || 0) > 0 || (extractedData.medicines_prescribed?.length || 0) > 0;
    
    const diagnosis = (extractedData.diagnosis || '').toLowerCase();
    
    // Check for specific categories
    if (diagnosis.includes('dental') || diagnosis.includes('tooth') || diagnosis.includes('gum')) {
      return 'dental';
    }
    if (diagnosis.includes('vision') || diagnosis.includes('eye') || diagnosis.includes('optical')) {
      return 'vision';
    }
    if (diagnosis.includes('ayurved') || diagnosis.includes('homeopath') || diagnosis.includes('unani')) {
      return 'alternative_medicine';
    }
    
    // For general OPD
    if (hasDiagnostic && !hasConsultation && !hasPharmacy) {
      return 'diagnostic';
    }
    if (hasPharmacy && !hasConsultation && !hasDiagnostic) {
      return 'pharmacy';
    }
    if (hasConsultation) {
      return 'consultation';
    }
    
    return 'mixed';
  }
}

const claimService = new ClaimService();

export default claimService;
