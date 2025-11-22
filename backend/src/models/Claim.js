import mongoose from 'mongoose';

const claimSchema = new mongoose.Schema({
  claim_id: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  member_id: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: 'Member',
    index: true,
  },
  member_employee_id: {
    type: String,
    required: true,
    index: true,
    comment: 'Employee ID like EMP001 for lookup',
  },
  policy_id: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    ref: 'Policy',
  },
  
  // Document information
  document: {
    original_name: String,
    file_type: String,
    file_size: Number,
    storage_path: String,
    public_url: String,
  },
  
  // OCR extracted text
  ocr_text: {
    type: String,
  },
  
  // AI extracted fields
  extracted_data: {
    patient_name: String,
    patient_age: Number,
    treatment_date: Date,
    doctor_name: String,
    doctor_registration: String,
    hospital_name: String,
    diagnosis: String,
    medicines_prescribed: [String],
    tests_ordered: [String],
    procedures_performed: [String],
    claim_amount: Number,
    consultation_fee: Number,
    diagnostic_fee: Number,
    pharmacy_fee: Number,
    other_fees: Number,
    is_network_provider: Boolean,
  },
  
  // Claim categorization
  claim_category: {
    type: String,
    enum: ['consultation', 'diagnostic', 'pharmacy', 'dental', 'vision', 'alternative_medicine', 'mixed'],
  },
  
  // AI extraction confidence
  extraction_confidence: {
    type: Number,
    min: 0,
    max: 1,
  },
  
  // Rule engine results
  validation_results: {
    eligibility_check: {
      policy_active: Boolean,
      waiting_period_satisfied: Boolean,
      member_verified: Boolean,
      issues: [String],
    },
    document_validation: {
      legible: Boolean,
      complete: Boolean,
      authentic: Boolean,
      date_consistent: Boolean,
      patient_match: Boolean,
      issues: [String],
    },
    coverage_verification: {
      service_covered: Boolean,
      not_excluded: Boolean,
      pre_auth_ok: Boolean,
      issues: [String],
    },
    limit_validation: {
      within_annual_limit: Boolean,
      within_sub_limit: Boolean,
      within_per_claim_limit: Boolean,
      copay_applicable: Boolean,
      copay_amount: Number,
      issues: [String],
    },
    medical_necessity: {
      diagnosis_justifies_treatment: Boolean,
      prescription_aligns: Boolean,
      medically_necessary: Boolean,
      issues: [String],
    },
    fraud_indicators: {
      detected: Boolean,
      flags: [String],
    },
  },
  
  // Final decision
  decision: {
    type: String,
    required: true,
    enum: ['APPROVED', 'REJECTED', 'PARTIAL', 'MANUAL_REVIEW', 'PENDING_MANUAL_REVIEW'],
    index: true,
  },
  
  claimed_amount: {
    type: Number,
    required: true,
  },
  
  approved_amount: {
    type: Number,
    default: 0,
  },
  
  // Deductions and discounts
  copay_amount: {
    type: Number,
    default: 0,
  },
  
  network_discount: {
    type: Number,
    default: 0,
  },
  
  is_network_hospital: {
    type: Boolean,
    default: false,
  },
  
  gst_amount: {
    type: Number,
    default: 0,
    comment: 'GST is paid by insurance company separately',
  },
  
  rejection_reasons: [{
    type: String,
  }],
  
  // Confidence scores
  confidence_score: {
    type: Number,
    min: 0,
    max: 1,
  },
  
  overall_confidence: {
    type: Number,
    min: 0,
    max: 1,
  },
  
  ocr_confidence: {
    type: Number,
    min: 0,
    max: 1,
  },
  
  notes: {
    type: String,
  },
  
  next_steps: {
    type: String,
  },
  
  // Manual review flags
  requires_manual_review: {
    type: Boolean,
    default: false,
    index: true,
  },
  
  manual_review_reason: {
    type: String,
  },
  
  // Admin manual review
  manual_review: {
    required: {
      type: Boolean,
      default: false,
    },
    reviewed_by: String,
    reviewed_at: Date,
    admin_decision: {
      type: String,
      enum: ['APPROVED', 'REJECTED', null],
    },
    admin_notes: String,
    final_approved_amount: Number,
  },
  
  // Status tracking
  status: {
    type: String,
    required: true,
    enum: ['PROCESSING', 'COMPLETED', 'PENDING_REVIEW', 'REVIEWED'],
    default: 'PROCESSING',
    index: true,
  },
  
  // Processing metadata
  processing_time_ms: Number,
  // Flags for adjustments/capping
  adjustment_flags: [String],
  
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
});

// Indexes for efficient queries
claimSchema.index({ created_at: -1 });
claimSchema.index({ member_id: 1, created_at: -1 });
claimSchema.index({ member_employee_id: 1, created_at: -1 });
claimSchema.index({ status: 1, decision: 1 });

export default mongoose.model('Claim', claimSchema);
