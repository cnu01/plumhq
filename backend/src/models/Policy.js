import mongoose from 'mongoose';

const policySchema = new mongoose.Schema({
  policy_id: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },
  policy_name: {
    type: String,
    required: true,
  },
  effective_date: {
    type: Date,
    required: true,
  },
  policy_holder: {
    company: String,
    employees_covered: Number,
    dependents_covered: Boolean,
  },
  coverage_details: {
    annual_limit: Number,
    per_claim_limit: Number,
    family_floater_limit: Number,
    consultation_fees: {
      covered: Boolean,
      sub_limit: Number,
      copay_percentage: Number,
      network_discount: Number,
    },
    diagnostic_tests: {
      covered: Boolean,
      sub_limit: Number,
      pre_authorization_required: Boolean,
      covered_tests: [String],
    },
    pharmacy: {
      covered: Boolean,
      sub_limit: Number,
      generic_drugs_mandatory: Boolean,
      branded_drugs_copay: Number,
    },
    dental: {
      covered: Boolean,
      sub_limit: Number,
      routine_checkup_limit: Number,
      procedures_covered: [String],
      cosmetic_procedures: Boolean,
    },
    vision: {
      covered: Boolean,
      sub_limit: Number,
      eye_test_covered: Boolean,
      glasses_contact_lenses: Boolean,
      lasik_surgery: Boolean,
    },
    alternative_medicine: {
      covered: Boolean,
      sub_limit: Number,
      covered_treatments: [String],
      therapy_sessions_limit: Number,
    },
  },
  waiting_periods: {
    initial_waiting: Number,
    pre_existing_diseases: Number,
    maternity: Number,
    specific_ailments: {
      type: Map,
      of: Number,
    },
  },
  exclusions: [String],
  claim_requirements: {
    documents_required: [String],
    submission_timeline_days: Number,
    minimum_claim_amount: Number,
  },
  network_hospitals: [String],
  cashless_facilities: {
    available: Boolean,
    network_only: Boolean,
    pre_approval_required: Boolean,
    instant_approval_limit: Number,
  },
}, {
  timestamps: true,
});

export default mongoose.model('Policy', policySchema);
