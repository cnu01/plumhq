import { differenceInDays, isWithinInterval } from 'date-fns';

// Revised RulesEngine (no caching) implementing adjudication_rules.md
class RulesEngine {
  constructor() {
    this.rejectionReasons = [];
    this.flags = [];
  }

  async adjudicate(extractedData, member, policy, ocrConfidence, aiAnalysis, memberHistory) {
    this.rejectionReasons = [];
    this.flags = [];

    const eligibility_check = this._eligibility(extractedData, member, policy);
    const document_validation = this._documents(extractedData, member, policy, ocrConfidence);
    const coverage_verification = this._coverage(extractedData, policy);
    const limit_validation = this._limits(extractedData, member, policy);
    const medical_necessity = this._medical(extractedData);
    const fraud_indicators = this._fraud(extractedData, memberHistory);

    const results = { eligibility_check, document_validation, coverage_verification, limit_validation, medical_necessity, fraud_indicators };
    const decision = this._decision(results, extractedData, member, policy, ocrConfidence, aiAnalysis?.extractionConfidence || 0.7);

    return {
      validation_results: results,
      decision: decision.status,
      approved_amount: decision.approved_amount,
      rejection_reasons: this.rejectionReasons,
      flags: this.flags,
      requires_manual_review: decision.requires_manual_review || false,
      manual_review_reason: decision.manual_review_reason || null,
      confidence_score: this._confidence(results, ocrConfidence, aiAnalysis),
      overall_confidence: decision.overall_confidence,
      ocr_confidence: ocrConfidence,
      network_discount: decision.network_discount || 0,
      is_network_hospital: decision.is_network_hospital || false,
      gst_amount: decision.gst_amount || 0,
      notes: this._notes(results, decision),
      next_steps: this._next(decision.status, this.rejectionReasons, decision.requires_manual_review),
    };
  }

  // Step 1: Eligibility
  _eligibility(extractedData, member, policy) {
    const issues = [];
    const treatmentDate = extractedData.treatment_date ? new Date(extractedData.treatment_date) : new Date();
    const policy_active = isWithinInterval(treatmentDate, { start: new Date(member.policy_start_date), end: new Date(member.policy_end_date) });
    if (!policy_active) { this._reject('POLICY_INACTIVE', 'Policy not active on treatment date'); }

    // Waiting periods
    const joinDate = new Date(member.join_date);
    const daysSinceJoin = differenceInDays(treatmentDate, joinDate);
    let waiting_period_satisfied = true;
    const waiting = policy.waiting_periods || {};
    const initialWait = waiting.initial_waiting || 0;
    if (daysSinceJoin < initialWait) {
      waiting_period_satisfied = false;
      this._reject('WAITING_PERIOD', `Initial waiting period (${initialWait} days) not satisfied.`);
    }
    if (extractedData.diagnosis && Array.isArray(member.pre_existing_conditions)) {
      const diagLower = String(extractedData.diagnosis).toLowerCase();
      const specific = waiting.specific_ailments || {};
      for (const cond of member.pre_existing_conditions) {
        const cLower = String(cond).toLowerCase().replace(/\s+/g,'_');
        if (diagLower.includes(String(cond).toLowerCase())) {
          const req = specific[cLower] || waiting.pre_existing_diseases || 0;
            if (daysSinceJoin < req) {
              waiting_period_satisfied = false;
              this._reject('WAITING_PERIOD', `Waiting period for ${cond} (${req} days) not met. Elapsed ${daysSinceJoin}.`);
            }
        }
      }
    }

    // Member verification (name similarity)
    let member_verified = true;
    if (extractedData.patient_name && member.name) {
      const sim = this._nameSimilarity(extractedData.patient_name, member.name);
      if (sim < 0.6) { member_verified = false; this._reject('PATIENT_MISMATCH', 'Patient name mismatch'); }
    }

    return { policy_active, waiting_period_satisfied, member_verified, issues };
  }

  // Step 2: Documents
  _documents(extractedData, member, policy, ocrConfidence) {
    const issues = [];
    const claimReq = policy.claim_requirements || {};
    const legible = (ocrConfidence || 0) >= 0.2;
    if (!legible) this._reject('ILLEGIBLE_DOCUMENTS', 'Document not legible');

    // Relax required fields for OPD claims
    // For simple consultation bills, doctor_name and diagnosis might not be on the bill
    const category = this._category(extractedData);
    const isSimpleConsultation = category === 'consultation' && 
      !extractedData.medicines_prescribed?.length && 
      !extractedData.tests_ordered?.length;
    
    let requiredFields;
    if (isSimpleConsultation) {
      // Simple consultation only needs: treatment_date, total_amount
      requiredFields = ['treatment_date', 'total_amount'];
    } else {
      // Other claims need doctor_name for prescription validation
      requiredFields = ['treatment_date', 'total_amount'];
      // Only require doctor_name if medicines or tests are prescribed
      if (extractedData.medicines_prescribed?.length > 0 || extractedData.tests_ordered?.length > 0) {
        requiredFields.push('doctor_name');
      }
    }
    
    const missing = requiredFields.filter(f => !extractedData[f]);
    let complete = missing.length === 0;
    
    // Check for doctor name only if medicines/tests prescribed
    if (missing.includes('doctor_name')) {
      this._reject('INVALID_PRESCRIPTION', 'Doctor name required for prescription items');
    }
    
    // Diagnosis is optional but helpful - don't reject if missing
    if (!extractedData.diagnosis) {
      issues.push('Diagnosis not specified on bill');
    }
    
    if (!complete) {
      const nonPrescriptionMissing = missing.filter(m => m !== 'doctor_name');
      if (nonPrescriptionMissing.length) {
        this._reject('MISSING_DOCUMENTS', `Missing required fields: ${nonPrescriptionMissing.join(', ')}`);
      }
    }

    // Authenticity: doctor registration - only check if doctor_name is present
    let authentic = true;
    if (extractedData.doctor_name) {
      // Only validate registration if doctor name is provided
      if (!extractedData.doctor_registration) { 
        // Don't reject, just flag for review
        issues.push('Doctor registration number not provided');
        authentic = false;
      } else if (!this._doctorReg(extractedData.doctor_registration)) { 
        authentic = false; 
        this._reject('DOCTOR_REG_INVALID','Doctor registration number format invalid'); 
      }
    }

    // Date consistency (bill_date vs treatment_date; future/past submission window)
    let date_consistent = true;
    if (extractedData.treatment_date) {
      const tDate = new Date(extractedData.treatment_date);
      const now = new Date();
      const daysDiff = differenceInDays(now, tDate);
      const submissionWindow = claimReq.submission_timeline_days || 30;
      if (daysDiff > submissionWindow) { date_consistent = false; this._reject('LATE_SUBMISSION', `Submitted after ${submissionWindow}-day window`); }
      if (daysDiff < 0) { date_consistent = false; this._reject('DATE_MISMATCH', 'Treatment date in future'); }
      if (extractedData.bill_date && extractedData.bill_date !== extractedData.treatment_date) {
        const bDate = new Date(extractedData.bill_date);
        const gap = Math.abs(differenceInDays(bDate, tDate));
        if (gap > 7) { date_consistent = false; this._reject('DATE_MISMATCH','Bill date differs >7 days from treatment date'); }
      }
    }

    // Patient match (age + name)
    let patient_match = true;
    if (!member || !member.name) { patient_match = false; this._reject('MEMBER_NOT_COVERED','Member record not found'); }
    else if (extractedData.patient_age && member.date_of_birth) {
      const expectedAge = this._age(member.date_of_birth, extractedData.treatment_date);
      const diff = Math.abs(expectedAge - extractedData.patient_age);
      if (diff > 2) { patient_match = false; issues.push(`Age mismatch expected ${expectedAge} got ${extractedData.patient_age}`); }
    }

    return { legible, complete, authentic, date_consistent, patient_match, issues };
  }

  // Step 3: Coverage
  _coverage(extractedData, policy) {
    const issues = [];
    const coverage = policy.coverage_details || {};
    const category = this._category(extractedData);
    let service_covered = true; let not_excluded = true; let pre_auth_ok = true;

    // Exclusions
    const diag = String(extractedData.diagnosis || '').toLowerCase();
    const exclusions = Array.isArray(policy.exclusions)? policy.exclusions.map(e=>e.toLowerCase()) : [];
    if (exclusions.some(ex => diag.includes(ex))) { not_excluded = false; this._reject('EXCLUDED_CONDITION','Diagnosis in exclusions list'); }

    // Category coverage
    const map = {
      consultation: coverage.consultation_fees?.covered,
      diagnostic: coverage.diagnostic_tests?.covered,
      pharmacy: coverage.pharmacy?.covered,
      dental: coverage.dental?.covered,
      vision: coverage.vision?.covered,
      alternative_medicine: coverage.alternative_medicine?.covered,
    };
    if (category !== 'mixed' && map.hasOwnProperty(category) && map[category] === false) {
      service_covered = false; this._reject('SERVICE_NOT_COVERED', `${category} not covered`);
    }

    // Diagnostic test coverage + pre-auth (MRI / CT need phrase "with pre-auth")
    if (category === 'diagnostic') {
      const tests = Array.isArray(extractedData.tests_ordered)? extractedData.tests_ordered : [];
      const coveredTests = coverage.diagnostic_tests?.covered_tests || [];
      const uncovered = tests.filter(t => !coveredTests.some(ct => t.toLowerCase().includes(ct.toLowerCase().split(' (')[0])));
      if (uncovered.length && coveredTests.length) issues.push(`Potentially uncovered tests: ${uncovered.join(', ')}`);
      const needsPreAuth = tests.some(t => /(mri|ct)/i.test(t) && !/pre[- ]?auth|authorization/i.test(t));
      if (needsPreAuth) { pre_auth_ok = false; this._reject('PRE_AUTH_MISSING','MRI/CT requires pre-auth'); }
    }
    return { service_covered, not_excluded, pre_auth_ok, issues };
  }

  // Step 4: Limits
  _limits(extractedData, member, policy) {
    const issues = [];
    const coverage = policy.coverage_details || {};
    const category = this._category(extractedData);
    const claimAmount = Number(extractedData.total_amount) || 0;
    const minAmount = policy.claim_requirements?.minimum_claim_amount || 500;
    let within_annual_limit = true, within_sub_limit = true, within_per_claim_limit = true;
    let copay_applicable = false, copay_amount = 0, network_discount = 0, is_network_hospital = false, gst_amount = 0;

    if (claimAmount < minAmount) { this._reject('BELOW_MIN_AMOUNT',`Below minimum ₹${minAmount}`); within_annual_limit=false; within_sub_limit=false; within_per_claim_limit=false; }

    const perClaim = coverage.per_claim_limit || Infinity;
    if (claimAmount > perClaim) { within_per_claim_limit = false; this._reject('PER_CLAIM_EXCEEDED',`Exceeds per-claim limit ₹${perClaim}`); }

    const annual = coverage.annual_limit || Infinity;
    const ytd = member.ytd_claims?.total || 0;
    if (ytd + claimAmount > annual) { within_annual_limit = false; this._reject('ANNUAL_LIMIT_EXCEEDED',`Would exceed annual limit ₹${annual}`); }

    // Sub-limit + copay per category
    let subLimit, ytdCat=0, catAmount=claimAmount, copayPct=0;
    switch (category) {
      case 'consultation':
        subLimit = coverage.consultation_fees?.sub_limit;
        ytdCat = member.ytd_claims?.by_category?.consultation || 0;
        catAmount = Number(extractedData.consultation_fee)||0;
        copayPct = coverage.consultation_fees?.copay_percentage||0; break;
      case 'diagnostic':
        subLimit = coverage.diagnostic_tests?.sub_limit;
        ytdCat = member.ytd_claims?.by_category?.diagnostic || 0;
        catAmount = Number(extractedData.diagnostic_fee)||0; break;
      case 'pharmacy':
        subLimit = coverage.pharmacy?.sub_limit;
        ytdCat = member.ytd_claims?.by_category?.pharmacy || 0;
        catAmount = Number(extractedData.pharmacy_fee)||0;
        if (coverage.pharmacy?.generic_drugs_mandatory && extractedData.medicines_prescribed?.some(m => /branded|brand/i.test(m))) copayPct = coverage.pharmacy?.branded_drugs_copay || 0;
        break;
      case 'dental':
        subLimit = coverage.dental?.sub_limit; ytdCat = member.ytd_claims?.by_category?.dental || 0; break;
      case 'vision':
        subLimit = coverage.vision?.sub_limit; ytdCat = member.ytd_claims?.by_category?.vision || 0; break;
      case 'alternative_medicine':
        subLimit = coverage.alternative_medicine?.sub_limit; ytdCat = member.ytd_claims?.by_category?.alternative_medicine || 0; break;
    }
    if (subLimit && category !== 'mixed' && ytdCat + catAmount > subLimit) { within_sub_limit=false; this._reject('SUB_LIMIT_EXCEEDED',`Exceeds ${category} sub-limit ₹${subLimit}`); }
    if (copayPct>0) { copay_applicable = true; copay_amount = Math.round(claimAmount * (copayPct/100)); issues.push(`Copay ${copayPct}% ₹${copay_amount}`); }

    // Network discount
    if (extractedData.hospital_name) {
      const nameLower = extractedData.hospital_name.toLowerCase();
      is_network_hospital = (policy.network_hospitals||[]).some(h=> nameLower.includes(h.toLowerCase()));
      if (is_network_hospital && category==='consultation') {
        const discPct = coverage.consultation_fees?.network_discount || 0;
        network_discount = Math.round(claimAmount * (discPct/100));
        issues.push(`Network discount ${discPct}% ₹${network_discount}`);
      }
    }

    // GST computation
    if (extractedData.gst_amount) gst_amount = Math.round(Number(extractedData.gst_amount));
    else if (extractedData.total_amount_with_gst && extractedData.total_amount) gst_amount = Math.round(Number(extractedData.total_amount_with_gst) - Number(extractedData.total_amount));

    return { within_annual_limit, within_sub_limit, within_per_claim_limit, copay_applicable, copay_amount, network_discount, is_network_hospital, gst_amount, issues };
  }

  // Step 5: Medical Necessity
  _medical(extractedData) {
    const issues = [];
    const diagnosis = String(extractedData.diagnosis||'').toLowerCase();
    let diagnosis_justifies_treatment = true, prescription_aligns = true, medically_necessary = true;
    const category = this._category(extractedData);
    if ((!diagnosis || diagnosis.length < 3)) {
      const hasTests = (extractedData.tests_ordered?.length || 0) > 0;
      const allowMissingDiagnosis = hasTests && (category === 'diagnostic' || category === 'mixed');
      if (allowMissingDiagnosis) {
        diagnosis_justifies_treatment = true;
        medically_necessary = true;
        issues.push('No explicit diagnosis; inferred medical necessity from ordered tests (mixed/diagnostic).');
      } else {
        diagnosis_justifies_treatment=false; medically_necessary=false; this._reject('NOT_MEDICALLY_NECESSARY','Diagnosis missing/too short');
      }
    }
    const experimental = /(experimental|trial|investigational|unapproved)/i.test(diagnosis);
    if (experimental) { medically_necessary=false; this._reject('EXPERIMENTAL_TREATMENT','Experimental treatment'); }
    const cosmetic = /(cosmetic|aesthetic|whitening|botox|filler|liposuction|rhinoplasty|facelift|veneer|bleaching)/i.test(diagnosis);
    if (cosmetic) { medically_necessary=false; this._reject('COSMETIC_PROCEDURE','Cosmetic procedure'); }
    // Simple antibiotic alignment heuristic
    if (Array.isArray(extractedData.medicines_prescribed)) {
      const meds = extractedData.medicines_prescribed.map(m=>m.toLowerCase());
      const hasAntibiotic = meds.some(m=>/(amoxicillin|antibiotic|azithromycin|ciprofloxacin)/i.test(m));
      const bacterial = /(infection|bacterial|uti|sinusitis|fever)/i.test(diagnosis);
      if (hasAntibiotic && !bacterial) { prescription_aligns=false; issues.push('Antibiotics without bacterial diagnosis'); }
    }
    return { diagnosis_justifies_treatment, prescription_aligns, medically_necessary, issues };
  }

  // Step 6: Fraud Indicators
  _fraud(extractedData, memberHistory) {
    const flags = [];
    let detected = false;
    const amount = Number(extractedData.total_amount)||0;
    const claimsThisMonth = memberHistory?.claimsThisMonth || 0;
    const avg = memberHistory?.avgClaimAmount || 0;
    if (claimsThisMonth >=5) { detected=true; flags.push('TOO_MANY_CLAIMS'); }
    if (avg>0 && amount > avg*3) { detected=true; flags.push('AMOUNT_SPIKE'); }
    if (amount > 25000) { flags.push('HIGH_VALUE_CLAIM'); }
    // duplicate detection
    if (memberHistory?.claims?.length) {
      const diagLower = String(extractedData.diagnosis||'').toLowerCase();
      const dateStr = extractedData.treatment_date? new Date(extractedData.treatment_date).toISOString().split('T')[0]:'';
      const dup = memberHistory.claims.some(c=> {
        const cDate = c.extracted_data?.treatment_date? new Date(c.extracted_data.treatment_date).toISOString().split('T')[0]:'';
        const cDiag = String(c.extracted_data?.diagnosis||'').toLowerCase();
        const cAmt = c.claimed_amount || 0;
        return cDate===dateStr && cDiag===diagLower && Math.abs(cAmt-amount)<10; });
      if (dup) { detected=true; this._reject('DUPLICATE_CLAIM','Duplicate of prior claim'); flags.push('DUPLICATE_PATTERN'); }
    }
    if (detected) this._reject('FRAUD_SUSPECTED','Fraud indicators present');
    return { detected, flags };
  }

  // Decision
  _decision(results, extractedData, member, policy, ocrConfidence, aiConf) {
    const claimAmount = Number(extractedData.total_amount)||0;
    const overallConfidence = ((ocrConfidence||0)+(aiConf||0))/2;
    const LIMIT_LOW_CONF = 0.55; // Lowered from 0.7 to reduce false manual reviews
    const LIMIT_VERY_LOW_CONF = 0.35; // New threshold for hard rejections
    
    // Hard rejection if any critical rejection other than document quality
    if (this.rejectionReasons.length) {
      const docOnly = this.rejectionReasons.every(r => ['ILLEGIBLE_DOCUMENTS','MISSING_DOCUMENTS','DATE_MISMATCH'].includes(r));
      if (docOnly && overallConfidence >= LIMIT_VERY_LOW_CONF) {
        return { status:'MANUAL_REVIEW', approved_amount:0, requires_manual_review:true, manual_review_reason:'Document issues require manual verification', overall_confidence:overallConfidence };
      }
      return { status:'REJECTED', approved_amount:0, overall_confidence:overallConfidence };
    }
    
    // Fraud detection → manual review
    if (results.fraud_indicators.detected) {
      return { status:'MANUAL_REVIEW', approved_amount:0, requires_manual_review:true, manual_review_reason:'Fraud indicators detected', overall_confidence: overallConfidence };
    }
    
    // High value claims → manual review (threshold increased to 30k)
    if (claimAmount > 30000) {
      return { status:'MANUAL_REVIEW', approved_amount:0, requires_manual_review:true, manual_review_reason:'High value claim requires review', overall_confidence: overallConfidence };
    }
    
    // Very low confidence → manual review
    if (overallConfidence < LIMIT_LOW_CONF) {
      return { status:'MANUAL_REVIEW', approved_amount:0, requires_manual_review:true, manual_review_reason: `Low confidence (${Math.round(overallConfidence*100)}%) requires review`, overall_confidence: overallConfidence };
    }
    
    // Apply limits (partial approval logic)
    let payable = claimAmount;
    const lv = results.limit_validation;
    
    if (lv.network_discount) payable -= lv.network_discount;
    if (lv.copay_applicable) payable -= lv.copay_amount;
    
    // Cap by per-claim limit
    const perClaim = policy.coverage_details?.per_claim_limit || Infinity;
    if (payable > perClaim) { 
      payable = perClaim; 
      this.flags.push('CAPPED_AT_PER_CLAIM_LIMIT');
    }
    
    // Cap by remaining annual limit
    const annual = policy.coverage_details?.annual_limit || Infinity;
    const remainingAnnual = Math.max(annual - (member?.ytd_claims?.total || 0), 0);
    if (payable > remainingAnnual && remainingAnnual > 0) { 
      payable = remainingAnnual; 
      this.flags.push('CAPPED_AT_ANNUAL_LIMIT');
    } else if (remainingAnnual === 0) {
      // No remaining budget → reject
      this._reject('ANNUAL_LIMIT_EXCEEDED', 'Annual limit fully exhausted');
      return { status:'REJECTED', approved_amount:0, overall_confidence:overallConfidence };
    }
    
    const status = (payable < claimAmount && payable > 0) ? 'PARTIAL' : 'APPROVED';
    return { 
      status, 
      approved_amount: Math.max(0, Math.round(payable)), 
      overall_confidence: overallConfidence, 
      network_discount: lv.network_discount||0, 
      is_network_hospital: lv.is_network_hospital||false, 
      gst_amount: lv.gst_amount||0 
    };
  }

  // Confidence aggregation
  _confidence(results, ocrConf, aiAnalysis) {
    const doc = results.document_validation; const factors = [];
    factors.push(ocrConf || 0.6);
    if (aiAnalysis?.extractionConfidence) factors.push(aiAnalysis.extractionConfidence);
    const docScore = ['legible','complete','authentic','date_consistent','patient_match'].filter(k=> doc[k]).length / 5;
    factors.push(docScore);
    let score = factors.reduce((a,b)=>a+b,0)/factors.length;
    if (this.rejectionReasons.length) score *= 0.5;
    return Math.round(score*100)/100;
  }

  _notes(results, decision) {
    const notes=[];
    if (decision.status==='APPROVED') notes.push('All rules satisfied.');
    if (decision.status==='PARTIAL') { notes.push('Partially approved due to limits.'); if (this.flags.length) notes.push(this.flags.join(', ')); }
    if (decision.status==='REJECTED') notes.push('Rejected due to: '+ this.rejectionReasons.join(', '));
    if (decision.status==='MANUAL_REVIEW') notes.push('Sent for manual review.');
    return notes.join(' ');
  }

  _next(status, reasons, manual) {
    if (status==='APPROVED') return 'Reimbursement will be processed within 3-5 business days.';
    if (status==='PARTIAL') return 'Partial amount approved; see breakdown for adjustments.';
    if (status==='REJECTED') {
      if (reasons.includes('MISSING_DOCUMENTS')) return 'Provide missing documents and resubmit.';
      if (reasons.includes('WAITING_PERIOD')) return 'Waiting period not met; resubmit later.';
      if (reasons.includes('EXCLUDED_CONDITION')) return 'Treatment excluded under policy.';
      return 'Contact support if you wish to appeal.';
    }
    if (status==='MANUAL_REVIEW' || manual) return 'Our team will manually review and may request more info.';
    return '';
  }

  // Helpers
  _reject(code, message) { this.rejectionReasons.push(code); }
  _doctorReg(reg) { return /^[A-Z]{2,}[\/\-]?\d{3,}[\/\-]?\d{2,4}$/i.test(String(reg).trim()); }
  _age(dob, atDate) { const d=new Date(dob); const ref= atDate? new Date(atDate): new Date(); let age= ref.getFullYear()-d.getFullYear(); const m= ref.getMonth()-d.getMonth(); if (m<0 || (m===0 && ref.getDate()<d.getDate())) age--; return age; }
  _nameSimilarity(a,b){ const n1=(a||'').toLowerCase().replace(/[^a-z]/g,' '); const n2=(b||'').toLowerCase().replace(/[^a-z]/g,' '); if(n1===n2) return 1; const w1=n1.split(/\s+/).filter(Boolean); const w2=n2.split(/\s+/).filter(Boolean); const matches=w1.filter(w=> w2.some(x=> x.startsWith(w)|| w.startsWith(x))); return matches.length/Math.max(w1.length||1,w2.length||1); }
  _category(ex){
    const hasConsult = Number(ex.consultation_fee) > 0;
    const hasDiag = (Number(ex.diagnostic_fee) > 0) || (ex.tests_ordered?.length > 0);
    const hasPharm = (Number(ex.pharmacy_fee) > 0) || (ex.medicines_prescribed?.length > 0);
    const diagTxt = (ex.diagnosis||'').toLowerCase();
    
    // Special category detection from diagnosis
    if(/dental|tooth|gum|cavity|orthodontic/.test(diagTxt)) return 'dental';
    if(/vision|eye|optical|glasses|lens|cataract/.test(diagTxt)) return 'vision';
    if(/ayurved|homeopath|unani|naturopath|acupuncture/.test(diagTxt)) return 'alternative_medicine';
    
    const activeCategories = [hasConsult, hasDiag, hasPharm].filter(Boolean).length;
    if(activeCategories > 1) return 'mixed';
    if(hasDiag) return 'diagnostic';
    if(hasPharm) return 'pharmacy';
    if(hasConsult) return 'consultation';
    
    // Fallback: if we have total_amount but no specific category fees, assume consultation
    if (Number(ex.total_amount) > 0) return 'consultation';
    
    return 'mixed';
  }
}

export default RulesEngine;
