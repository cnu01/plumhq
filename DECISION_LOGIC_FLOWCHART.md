# Claim Adjudication Decision Logic Flowchart

This flowchart shows how the backend processes a medical claim from document upload to final decision.

---

## High-Level Flow

```
┌─────────────────┐
│  Claim Submitted│
│  (Document +    │
│   Member ID)    │
└────────┬────────┘
         │
         ▼
┌─────────────────────────────────────────────┐
│         STEP 1: VALIDATION                  │
│  • Check member exists                      │
│  • Verify policy is active                  │
│  • Validate file format & size              │
└────────┬────────────────────────────────────┘
         │
         │ Valid?
         ├─── NO ──→ Return 400 Error
         │
         ▼ YES
┌─────────────────────────────────────────────┐
│    STEP 2: PARALLEL PROCESSING              │
│                                             │
│  ┌───────────────┐    ┌─────────────────┐  │
│  │ Upload to     │    │  OCR Extraction │  │
│  │ Supabase      │    │  (OpenAI Vision)│  │
│  │               │    │                 │  │
│  │ Get public URL│    │ Extract text    │  │
│  └───────────────┘    └─────────────────┘  │
│         │                      │            │
│         └──────────┬───────────┘            │
└────────────────────┼────────────────────────┘
                     │
                     ▼
         ┌───────────────────────┐
         │ Is text legible?      │
         │ (Confidence > 30%)    │
         └───┬───────────────┬───┘
             │               │
         NO  │               │ YES
             │               │
             ▼               ▼
    ┌────────────┐    ┌──────────────────────┐
    │  REJECT    │    │ STEP 3: AI EXTRACTION│
    │ "ILLEGIBLE │    │  (Single LLM Call)   │
    │ DOCUMENTS" │    │                      │
    └────────────┘    │ • Extract patient    │
                      │   info               │
                      │ • Extract doctor     │
                      │   details            │
                      │ • Extract diagnosis  │
                      │ • Extract amounts    │
                      │ • Detect fraud       │
                      │   patterns           │
                      └──────────┬───────────┘
                                 │
                                 ▼
                      ┌─────────────────────────┐
                      │ STEP 4: RULES ENGINE    │
                      │                         │
                      │ Validate Against Rules: │
                      └──────────┬──────────────┘
                                 │
                ┌────────────────┼────────────────┐
                │                │                │
                ▼                ▼                ▼
         ┌─────────────┐  ┌─────────────┐  ┌─────────────┐
         │  Rule 1:    │  │  Rule 2:    │  │  Rule 3:    │
         │  Required   │  │  Policy     │  │  Fraud      │
         │  Fields     │  │  Limits     │  │  Detection  │
         └──────┬──────┘  └──────┬──────┘  └──────┬──────┘
                │                │                │
                └────────────────┼────────────────┘
                                 │
                                 ▼
                    ┌────────────────────────┐
                    │ STEP 5: MAKE DECISION  │
                    └────────────┬───────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        │                        │                        │
        ▼                        ▼                        ▼
┌───────────────┐      ┌──────────────────┐      ┌──────────────┐
│   APPROVED    │      │     REJECTED     │      │    PARTIAL   │
│               │      │                  │      │   APPROVAL   │
│ All rules     │      │ • Missing fields │      │              │
│ passed        │      │ • Exceeds limits │      │ Some items   │
│               │      │ • Excluded item  │      │ excluded     │
│ Confidence    │      │ • Fraud detected │      │              │
│ > 0.7         │      │                  │      │ Confidence   │
│               │      │ Confidence check │      │ > 0.7        │
└───────┬───────┘      └────────┬─────────┘      └──────┬───────┘
        │                       │                        │
        │                       │                        │
        │              ┌────────▼────────┐               │
        │              │ Low Confidence? │               │
        │              │  (< 0.7)        │               │
        │              └────┬──────┬─────┘               │
        │                   │      │                     │
        │                NO │      │ YES                 │
        │                   │      │                     │
        │                   │      ▼                     │
        │                   │  ┌──────────────────┐     │
        │                   │  │ MANUAL_REVIEW    │     │
        │                   │  │                  │     │
        │                   │  │ Flag for human   │     │
        │                   │  │ review           │     │
        │                   │  └──────────────────┘     │
        │                   │                           │
        └───────────────────┴───────────────────────────┘
                            │
                            ▼
                ┌───────────────────────┐
                │ STEP 6: SAVE TO DB    │
                │                       │
                │ • Save claim record   │
                │ • Update member YTD   │
                │ • Return response     │
                └───────────────────────┘
```

---

## Detailed Rule Validation Logic

```
┌─────────────────────────────────────────────────────────────┐
│                  RULES ENGINE VALIDATION                    │
└─────────────────────────────────────────────────────────────┘

RULE 1: REQUIRED FIELDS CHECK
┌──────────────────────────────────────┐
│ Has patient name?                    │──NO──→ REJECT
├──────────────────────────────────────┤
│ Has treatment date?                  │──NO──→ REJECT
├──────────────────────────────────────┤
│ Has total amount?                    │──NO──→ REJECT
├──────────────────────────────────────┤
│ Has doctor name? (if prescribed)     │──NO──→ FLAG (not reject)
├──────────────────────────────────────┤
│ Has diagnosis? (if complex)          │──NO──→ FLAG (not reject)
└──────────────────────────────────────┘
                 │
                 ▼ ALL PASS
                 
RULE 2: POLICY LIMITS CHECK
┌──────────────────────────────────────┐
│ Get member's YTD claims              │
├──────────────────────────────────────┤
│ Calculate: Claim + YTD               │
├──────────────────────────────────────┤
│ Compare with policy limits:          │
│                                      │
│ • OPD Consultation Limit             │
│ • Pharmacy Limit                     │
│ • Diagnostic Limit                   │
│ • Dental Limit                       │
│ • Vision Limit                       │
│ • Annual Total Limit                 │
└──────────┬───────────────────────────┘
           │
           ├──→ Within Limits → PASS
           │
           └──→ Exceeds Limit → REJECT or PARTIAL
                 (approve up to remaining limit)

RULE 3: WAITING PERIOD CHECK
┌──────────────────────────────────────┐
│ Calculate days since policy start    │
├──────────────────────────────────────┤
│ Check waiting period for category:   │
│  • General OPD: 30 days              │
│  • Dental: 90 days                   │
│  • Vision: 60 days                   │
│  • Pre-existing: 180 days            │
└──────────┬───────────────────────────┘
           │
           ├──→ Period satisfied → PASS
           │
           └──→ Too early → REJECT

RULE 4: EXCLUSIONS CHECK
┌──────────────────────────────────────┐
│ Check diagnosis/treatment against    │
│ policy exclusions:                   │
│                                      │
│ • Cosmetic procedures                │
│ • Experimental treatments            │
│ • Alternative medicine (if excluded) │
│ • Substance abuse treatment          │
│ • Infertility treatment              │
└──────────┬───────────────────────────┘
           │
           ├──→ Not excluded → PASS
           │
           └──→ Excluded → REJECT

RULE 5: FRAUD DETECTION
┌──────────────────────────────────────┐
│ Check for fraud patterns:            │
│                                      │
│ • Duplicate claims this month        │
│   (> 3 claims)                       │
│                                      │
│ • Unusual amounts                    │
│   (> 3x average)                     │
│                                      │
│ • Repeated diagnosis                 │
│   (same diagnosis multiple times)    │
│                                      │
│ • Short time between claims          │
│   (< 2 days apart)                   │
└──────────┬───────────────────────────┘
           │
           ├──→ No fraud signals → PASS
           │
           └──→ Fraud suspected → FLAG for MANUAL_REVIEW

RULE 6: MEDICAL NECESSITY (AI-based)
┌──────────────────────────────────────┐
│ LLM evaluates:                       │
│                                      │
│ • Is diagnosis valid?                │
│ • Do medicines match diagnosis?      │
│ • Are tests appropriate?             │
│ • Is treatment reasonable?           │
└──────────┬───────────────────────────┘
           │
           ├──→ Medically necessary → PASS
           │
           └──→ Questionable → FLAG for MANUAL_REVIEW

RULE 7: NETWORK PROVIDER (if applicable)
┌──────────────────────────────────────┐
│ Is provider in network?              │
│ (Check hospital/doctor against list) │
└──────────┬───────────────────────────┘
           │
           ├──→ In network → PASS (100% coverage)
           │
           └──→ Out of network → PARTIAL (80% coverage)
```

---

## Decision Matrix

```
┌─────────────────────────────────────────────────────────────────┐
│                      FINAL DECISION LOGIC                       │
└─────────────────────────────────────────────────────────────────┘

IF all rules PASS + confidence > 0.7
    → APPROVED
    → approved_amount = claimed_amount
    → status = COMPLETED

ELSE IF critical rule FAILED (missing fields, excluded, waiting period)
    → REJECTED
    → approved_amount = 0
    → status = COMPLETED
    → rejection_reasons = [list of failures]

ELSE IF amount exceeds limit BUT otherwise valid
    → PARTIAL APPROVAL
    → approved_amount = remaining_limit
    → status = COMPLETED
    → notes = "Approved up to policy limit"

ELSE IF confidence < 0.7 OR fraud flags OR questionable medical necessity
    → MANUAL_REVIEW
    → status = PENDING_REVIEW
    → notes = "Requires human review"
    → (Admin can later approve/reject)

```

---

## Confidence Score Calculation

```
┌─────────────────────────────────────────────────────────────┐
│              OVERALL CONFIDENCE SCORE                       │
└─────────────────────────────────────────────────────────────┘

Confidence = (OCR_Confidence × 0.3) + (Extraction_Confidence × 0.4) 
             + (Validation_Score × 0.3)

Where:
  OCR_Confidence = 0.0 to 1.0 (from Vision API)
  Extraction_Confidence = 0.0 to 1.0 (from LLM)
  Validation_Score = 0.0 to 1.0 (% of rules passed)

Example:
  OCR = 0.95 (95% confident in text extraction)
  Extraction = 0.90 (90% confident in field extraction)
  Validation = 1.0 (all rules passed)
  
  Final = (0.95 × 0.3) + (0.90 × 0.4) + (1.0 × 0.3)
        = 0.285 + 0.36 + 0.3
        = 0.945 (94.5% confidence)

Decision thresholds:
  ≥ 0.85: Auto-approve (if rules pass)
  0.70-0.84: Approve with flag
  < 0.70: Manual review required
```

---

## Processing Time Breakdown

```
┌─────────────────────────────────────────────────────────────┐
│                  TYPICAL TIMING                             │
└─────────────────────────────────────────────────────────────┘

STEP 1: Validation                        ~50ms
STEP 2: Upload + OCR (parallel)           ~2.5s
  ├─ Upload to Supabase                   ~800ms
  └─ OCR (OpenAI Vision)                  ~2.5s
STEP 3: AI Extraction + Fraud Detection   ~1.5s
STEP 4: Rules Engine Validation           ~200ms
STEP 5: Decision Making                   ~50ms
STEP 6: Save to Database                  ~150ms
────────────────────────────────────────────────
TOTAL:                                    ~4-5s

Note: Complex PDFs or low-quality images may take up to 12s
```

---

## Error Handling Flow

```
┌─────────────────────────────────────────┐
│        ERROR SCENARIOS                  │
└─────────────────────────────────────────┘

Member not found
  → Return 404 error
  → Message: "Member not found"

Invalid file format
  → Return 400 error
  → Message: "Only JPEG, PNG, PDF allowed"

File too large (> 10MB)
  → Return 400 error
  → Message: "File size exceeds 10MB limit"

OCR fails (corrupted PDF)
  → Try PDF repair
  → If still fails: Return 500 error

AI extraction fails
  → Return partial data
  → Flag for manual review
  → Log error to monitoring

Database connection fails
  → Retry 3 times
  → If still fails: Return 503 error
  → Message: "Service temporarily unavailable"

Supabase upload fails
  → Retry once
  → If fails: Return 500 error
  → Claim not created
```

---

## Manual Review Workflow

```
┌─────────────────────────────────────────────────────────────┐
│           MANUAL REVIEW PROCESS                             │
└─────────────────────────────────────────────────────────────┘

Claim flagged for manual review
         │
         ▼
┌────────────────────────┐
│ Status: PENDING_REVIEW │
└────────────────────────┘
         │
         ▼
Admin views claim in dashboard
  • See all extracted data
  • View original document
  • Check validation results
  • Review AI confidence scores
  • See fraud flags
         │
         ▼
Admin makes decision
  ├─→ APPROVE
  │   • Enter final amount
  │   • Add approval notes
  │   • Update member YTD
  │
  └─→ REJECT
      • Select rejection reason
      • Add notes for member
      • No YTD update
         │
         ▼
┌──────────────────┐
│ Status: REVIEWED │
│ Final decision   │
│ recorded         │
└──────────────────┘
```

---

**This flowchart represents the complete claim processing logic in the backend services.**
