import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Card, Spin, message, Alert } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { getClaimStatus, ClaimStatus } from '../api/claims';
import ClaimCard from '../components/ClaimCard';

const ClaimStatusPage: React.FC = () => {
  const { claimId } = useParams<{ claimId: string }>();
  const [claim, setClaim] = useState<ClaimStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [polling, setPolling] = useState(false);

  const fetchClaimStatus = async (isPolling = false) => {
    if (!claimId) return;

    if (isPolling) {
      setPolling(true);
    }

    try {
      const data = await getClaimStatus(claimId);
      setClaim(data);
    } catch (error: any) {
      message.error(error.message || 'Failed to fetch claim status');
    } finally {
      setLoading(false);
      setPolling(false);
    }
  };

  useEffect(() => {
    fetchClaimStatus();
  }, [claimId]);

  useEffect(() => {
    // Poll every 3 seconds if status is PENDING or UNDER_REVIEW
    if (claim && ['PENDING', 'UNDER_REVIEW'].includes(claim.status)) {
      const interval = setInterval(() => {
        fetchClaimStatus(true);
      }, 3000);

      return () => clearInterval(interval);
    }
  }, [claim?.status, claimId]);

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center min-h-screen bg-gray-50 pt-24">
        <Spin size="large" />
        <p className="mt-4 text-gray-600">Loading claim details...</p>
      </div>
    );
  }

  if (!claim) {
    return (
      <div className="min-h-screen bg-gray-50 pt-24 pb-12">
        <div className="max-w-2xl mx-auto px-4">
          <Card>
            <p className="text-center text-gray-600">Claim not found</p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-50 to-gray-100 pt-24 pb-12">
      <div className="max-w-2xl mx-auto px-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Claim Status</h1>
          <p className="text-gray-600">Track your claim processing in real-time</p>
        </div>

        {/* Processing Alert */}
        {['PENDING', 'UNDER_REVIEW'].includes(claim.status) && (
          <Alert
            message="Processing Your Claim"
            description={
              <div>
                <p className="mb-2">
                  Your claim is being processed through our AI-powered adjudication engine. 
                  This typically takes 2-5 minutes.
                </p>
                <div className="flex items-center text-sm text-gray-600">
                  <SyncOutlined spin className="mr-2" />
                  Auto-refreshing every 3 seconds
                  {polling && <span className="ml-2 text-blue-600">• Updating...</span>}
                </div>
              </div>
            }
            type="info"
            showIcon
            className="mb-6"
          />
        )}

        {/* Manual Review Alert */}
        {claim.decision === 'MANUAL_REVIEW' && (
          <Alert
            message="Under Manual Review"
            description="Your claim has been flagged for manual review by our team. This may take 24-48 hours. We'll notify you once a decision is made."
            type="warning"
            showIcon
            className="mb-6"
          />
        )}

        <ClaimCard claim={claim} />
      </div>
    </div>
  );
};

export default ClaimStatusPage;
