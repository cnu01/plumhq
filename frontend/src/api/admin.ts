import api, { handleApiError } from './client';
import { ClaimStatus } from './claims';

export interface Member {
  _id: string;
  member_id: string;
  name: string;
  email: string;
  phone: string;
  policy_id: string;
  policy_start_date: string;
  policy_end_date: string;
}

export interface AdminClaimsListItem {
  claim_id: string;
  member_id: string | { _id: string; member_id: string; name: string };
  member_name?: string;
  member_employee_id?: string;
  decision: string;
  claimed_amount: number;
  approved_amount: number;
  status: string;
  created_at: string;
  confidence_score?: number;
  manual_review_required?: boolean;
  rejection_reasons?: string[];
}

export interface AdminDecisionData {
  admin_decision: 'APPROVED' | 'REJECTED';
  admin_notes: string;
  reviewed_by: string;
}

export interface AdminDecisionResponse {
  message: string;
  claim_id: string;
  decision: string;
  approved_amount: number;
  admin_decision: string;
  admin_notes: string;
  reviewed_by: string;
  reviewed_at: string;
  status: string;
}

export const getAllMembers = async (): Promise<Member[]> => {
  try {
    const response = await api.get<{ success: boolean; count: number; data: Member[] }>('/api/members');
    return response.data.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};

export const getAllClaims = async (status?: string, decision?: string): Promise<AdminClaimsListItem[]> => {
  try {
    const params: any = {};
    if (status) params.status = status;
    if (decision) params.decision = decision;
    
    const response = await api.get<{ success: boolean; count: number; data: AdminClaimsListItem[] }>('/api/claims', { params });
    return response.data.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};

export const decideClaim = async (
  claimId: string,
  decision: AdminDecisionData
): Promise<AdminDecisionResponse> => {
  try {
    const response = await api.patch<{ success: boolean; message: string; data: AdminDecisionResponse }>(
      `/api/claims/${claimId}/review`,
      decision
    );
    return response.data.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};
