# API Documentation

Simple and human-friendly guide to the OPD Claim Adjudication API.

---

## Base URL
```
http://localhost:3001/api
```

---

## Authentication
Currently, no authentication required. In production, add JWT tokens.

---

## Endpoints

### 1. Submit a Claim
**What it does**: Upload a medical document and process a new claim.

**Endpoint**: `POST /claims/submit`

**Request**:
- **Type**: `multipart/form-data`
- **Body**:
  - `memberId` (string, required) - Member ID like "MEM_001"
  - `document` (file, required) - Medical bill/prescription (JPEG, PNG, or PDF, max 10MB)

**Example using cURL**:
```bash
curl -X POST http://localhost:3001/api/claims/submit \
  -F "memberId=MEM_001" \
  -F "document=@/path/to/medical_bill.jpg"
```

**Response** (Success - 200):
```json
{
  "success": true,
  "message": "Claim processed successfully",
  "data": {
    "claim_id": "CLM_1700000000000_ABC123",
    "member_id": "MEM_001",
    "decision": "APPROVED",
    "claimed_amount": 5000,
    "approved_amount": 5000,
    "confidence_score": 0.95,
    "processing_time_ms": 4250,
    "extracted_data": {
      "patient_name": "John Doe",
      "treatment_date": "2025-11-20",
      "doctor_name": "Dr. Smith",
      "diagnosis": "Viral Fever",
      "total_amount": 5000
    },
    "rejection_reasons": [],
    "notes": "Claim approved as all conditions met",
    "next_steps": "Payment will be processed within 3-5 business days"
  }
}
```

**Response** (Rejected - 200):
```json
{
  "success": true,
  "message": "Claim processed successfully",
  "data": {
    "claim_id": "CLM_1700000000000_XYZ789",
    "decision": "REJECTED",
    "claimed_amount": 15000,
    "approved_amount": 0,
    "rejection_reasons": [
      "EXCEEDS_LIMIT: Claim amount 15000 exceeds annual OPD limit 10000"
    ],
    "notes": "Claim rejected due to policy violations",
    "next_steps": "Contact support or submit appeal with additional documentation"
  }
}
```

**Possible Decisions**:
- `APPROVED` - Claim fully approved
- `PARTIAL` - Partially approved (some items excluded)
- `REJECTED` - Claim rejected
- `MANUAL_REVIEW` - Needs human review (low confidence or edge case)

---

### 2. Get All Claims
**What it does**: Retrieve list of all claims with optional filters.

**Endpoint**: `GET /claims`

**Query Parameters** (all optional):
- `status` - Filter by status: `COMPLETED`, `PENDING_REVIEW`
- `decision` - Filter by decision: `APPROVED`, `REJECTED`, `PARTIAL`, `MANUAL_REVIEW`
- `member_id` - Filter by member ID
- `limit` - Number of results (default: 100)

**Example**:
```bash
# Get all approved claims
GET /claims?decision=APPROVED

# Get all claims for a member
GET /claims?member_id=MEM_001

# Get claims needing review
GET /claims?status=PENDING_REVIEW
```

**Response**:
```json
{
  "success": true,
  "data": [
    {
      "claim_id": "CLM_1700000000000_ABC123",
      "member_id": "MEM_001",
      "decision": "APPROVED",
      "claimed_amount": 5000,
      "approved_amount": 5000,
      "created_at": "2025-11-22T10:30:00Z",
      "status": "COMPLETED"
    },
    {
      "claim_id": "CLM_1700000000001_DEF456",
      "member_id": "MEM_002",
      "decision": "REJECTED",
      "claimed_amount": 15000,
      "approved_amount": 0,
      "created_at": "2025-11-22T11:15:00Z",
      "status": "COMPLETED"
    }
  ]
}
```

---

### 3. Get Claim Details
**What it does**: Get full details of a specific claim.

**Endpoint**: `GET /claims/:claimId`

**Example**:
```bash
GET /claims/CLM_1700000000000_ABC123
```

**Response**:
```json
{
  "success": true,
  "data": {
    "claim_id": "CLM_1700000000000_ABC123",
    "member_id": "MEM_001",
    "policy_id": "POL_STANDARD_2025",
    "document": {
      "original_name": "medical_bill.jpg",
      "file_type": "image/jpeg",
      "file_size": 245678,
      "public_url": "https://storage.supabase.co/..."
    },
    "extracted_data": {
      "patient_name": "John Doe",
      "patient_age": 32,
      "treatment_date": "2025-11-20T00:00:00Z",
      "doctor_name": "Dr. Smith",
      "doctor_registration": "MCI-12345",
      "hospital_name": "City Hospital",
      "diagnosis": "Viral Fever",
      "consultation_fee": 500,
      "medicines_prescribed": [
        { "name": "Paracetamol", "quantity": "10 tablets", "amount": 50 }
      ],
      "total_amount": 5000
    },
    "validation_results": {
      "all_required_fields_present": true,
      "within_policy_limits": true,
      "no_exclusions_violated": true,
      "waiting_period_satisfied": true
    },
    "decision": "APPROVED",
    "claimed_amount": 5000,
    "approved_amount": 5000,
    "confidence_score": 0.95,
    "extraction_confidence": 0.92,
    "notes": "Claim approved as all conditions met",
    "created_at": "2025-11-22T10:30:00Z",
    "processing_time_ms": 4250
  }
}
```

---

### 4. Manual Review Decision
**What it does**: Admin makes decision on claims flagged for manual review.

**Endpoint**: `POST /claims/:claimId/review`

**Request Body**:
```json
{
  "adminDecision": "APPROVED",
  "adminNotes": "Reviewed medical necessity, claim approved",
  "reviewedBy": "admin@plum.com"
}
```

**Fields**:
- `adminDecision` (required) - `APPROVED` or `REJECTED`
- `adminNotes` (required) - Reason for decision
- `reviewedBy` (required) - Admin email/ID

**Response**:
```json
{
  "success": true,
  "message": "Manual review completed",
  "data": {
    "claim_id": "CLM_1700000000000_ABC123",
    "decision": "APPROVED",
    "manual_review": {
      "reviewed_by": "admin@plum.com",
      "reviewed_at": "2025-11-22T12:00:00Z",
      "admin_decision": "APPROVED",
      "admin_notes": "Reviewed medical necessity, claim approved",
      "final_approved_amount": 5000
    }
  }
}
```

---

### 5. Get Member Info
**What it does**: Retrieve member details and their policy.

**Endpoint**: `GET /members/:memberId`

**Example**:
```bash
GET /members/MEM_001
```

**Response**:
```json
{
  "success": true,
  "data": {
    "member_id": "MEM_001",
    "name": "John Doe",
    "date_of_birth": "1993-05-15T00:00:00Z",
    "gender": "male",
    "policy_id": "POL_STANDARD_2025",
    "policy": {
      "policy_name": "Standard OPD Coverage",
      "coverage_details": {
        "opd_consultation_limit": 10000,
        "pharmacy_limit": 5000,
        "diagnostic_limit": 8000
      }
    },
    "ytd_claims": {
      "total": 5000,
      "by_category": {
        "consultation": 2000,
        "pharmacy": 1500,
        "diagnostic": 1500
      }
    }
  }
}
```

---

### 6. Get All Policies
**What it does**: List all available insurance policies.

**Endpoint**: `GET /policies`

**Response**:
```json
{
  "success": true,
  "data": [
    {
      "policy_id": "POL_STANDARD_2025",
      "policy_name": "Standard OPD Coverage",
      "coverage_details": {
        "opd_consultation_limit": 10000,
        "pharmacy_limit": 5000,
        "diagnostic_limit": 8000,
        "dental_limit": 3000,
        "vision_limit": 2000
      },
      "waiting_periods": {
        "general": 30,
        "dental": 90,
        "vision": 60,
        "pre_existing": 180
      },
      "exclusions": [
        "cosmetic_procedures",
        "experimental_treatments",
        "non_allopathic_medicine"
      ]
    }
  ]
}
```

---

## Error Responses

All errors return appropriate HTTP status codes with JSON body:

**400 Bad Request** - Invalid input:
```json
{
  "success": false,
  "message": "Member ID and document are required"
}
```

**404 Not Found** - Resource not found:
```json
{
  "success": false,
  "message": "Member not found"
}
```

**500 Internal Server Error** - Server error:
```json
{
  "success": false,
  "message": "Internal server error",
  "error": "Error details..."
}
```

---

## Common Rejection Reasons

Claims can be rejected for various reasons:

- `MISSING_REQUIRED_FIELDS` - Essential information missing from document
- `EXCEEDS_LIMIT` - Amount exceeds policy coverage limit
- `EXCLUDED_TREATMENT` - Treatment type not covered by policy
- `WAITING_PERIOD_NOT_MET` - Member hasn't completed required waiting period
- `INVALID_PROVIDER` - Treatment from non-network provider
- `DUPLICATE_CLAIM` - Claim already submitted for same treatment
- `PRE_EXISTING_EXCLUSION` - Pre-existing condition not yet covered
- `ILLEGIBLE_DOCUMENTS` - Document quality too poor to process
- `FRAUD_SUSPECTED` - Unusual patterns detected

---

## Tips for Using the API

1. **File Size**: Keep documents under 10MB. Compress large files before upload.

2. **File Format**: PDF works best for multi-page bills. JPEG/PNG for single images.

3. **Image Quality**: Clear, well-lit photos improve OCR accuracy.

4. **Member ID**: Always verify member ID before submission.

5. **Processing Time**: Most claims process in 4-5 seconds. Complex cases may take up to 12 seconds.

6. **Confidence Score**: Scores below 0.7 may trigger manual review.

7. **Check YTD**: Use GET /members/:id to check year-to-date usage before submitting large claims.

---

## Testing the API

**Using Postman/Insomnia**:
1. Create new POST request to `/claims/submit`
2. Set body type to `form-data`
3. Add `memberId` as text field
4. Add `document` as file field
5. Send request

**Using JavaScript (fetch)**:
```javascript
const formData = new FormData();
formData.append('memberId', 'MEM_001');
formData.append('document', fileInput.files[0]);

const response = await fetch('http://localhost:3001/api/claims/submit', {
  method: 'POST',
  body: formData
});

const result = await response.json();
console.log(result);
```

---

**Need Help?** Check the detailed test cases in `/docs/test_cases_comprehensive.json` for example scenarios.
