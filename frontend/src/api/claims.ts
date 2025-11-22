import api, { handleApiError } from './client';

export interface SubmitClaimData {
  member_id: string;
  document: File;
}

export interface SubmitClaimResponse {
  claim_id: string;
  decision: string;
  claimed_amount: number;
  approved_amount: number;
  rejection_reasons: string[];
  confidence_score: number;
  notes: string;
  next_steps: string;
  status: string;
  created_at: string;
  processing_time_ms: number;
}

export interface ClaimStatus {
  claim_id: string;
  member_id: string | { _id: string; member_id: string; name: string };
  member_name?: string;
  member_employee_id?: string;
  decision: string;
  claimed_amount: number;
  approved_amount: number;
  rejection_reasons: string[];
  confidence_score: number;
  ocr_confidence?: number;
  overall_confidence?: number;
  requires_manual_review?: boolean;
  manual_review_reason?: string | null;
  notes: string;
  next_steps: string;
  status: string;
  created_at: string;
  updated_at: string;
  extracted_data: {
    patient_name: string | null;
    patient_age: number | null;
    treatment_date: string | null;
    doctor_name: string | null;
    doctor_registration: string | null;
    hospital_name: string | null;
    diagnosis: string | null;
    medicines_prescribed: string[];
    tests_ordered: string[];
    procedures_performed: string[];
    consultation_fee: number | null;
    diagnostic_fee: number | null;
    pharmacy_fee: number | null;
    other_fees: number | null;
    claim_amount: number;
  };
  validation_results: any;
  manual_review: {
    required: boolean;
    reviewed_by?: string | null;
    reviewed_at?: string | null;
    admin_decision?: string | null;
    admin_notes?: string | null;
    final_approved_amount?: number | null;
  };
  document: {
    public_url: string;
    original_name: string;
  };
  adjustment_flags?: string[];
}

export const submitClaim = async (data: SubmitClaimData): Promise<SubmitClaimResponse> => {
  try {
    const formData = new FormData();
    formData.append('member_id', data.member_id);
    formData.append('document', data.document);

    const response = await api.post<{ success: boolean; data: SubmitClaimResponse }>('/api/claims/submit', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    
    return response.data.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};

export const getClaimStatus = async (claimId: string): Promise<ClaimStatus> => {
  try {
    const response = await api.get<{ success: boolean; data: ClaimStatus }>(`/api/claims/${claimId}`);
    return response.data.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};
