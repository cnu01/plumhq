import React, { useState } from 'react';
import { Input, message, Button, Spin, Alert } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { getClaimStatus, ClaimStatus } from '../api/claims';
import ClaimCard from '../components/ClaimCard';

const TrackClaimPage: React.FC = () => {
  const [claim, setClaim] = useState<ClaimStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState('');

  const handleSearch = async (value: string) => {
    if (!value.trim()) {
      message.warning('Please enter a claim ID');
      return;
    }

    setLoading(true);
    try {
      const data = await getClaimStatus(value.trim());
      setClaim(data);
      message.success('Claim found!');
    } catch (error: any) {
      message.error(error.message || 'Claim not found');
      setClaim(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-50 to-gray-100 pt-24 pb-12">
      <div className="max-w-2xl mx-auto px-6">
        {/* <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Track Your Claim</h1>
          <p className="text-gray-600">Enter your claim ID to check status</p>
        </div> */}

        {/* Search Input */}
        <div className="bg-white rounded-2xl shadow-lg p-8 mb-6">
          <div className="flex gap-2">
            <Input
              placeholder="Enter Claim ID"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onPressEnter={() => handleSearch(searchText)}
              size="large"
              className="flex-1"
              allowClear
            />
            <Button
              type="primary"
              icon={<SearchOutlined />}
              onClick={() => handleSearch(searchText)}
              loading={loading}
              size="large"
              className="px-6"
            >
              Search
            </Button>
          </div>
        </div>

        {loading && (
          <div className="bg-white rounded-2xl shadow-lg p-12 text-center">
            <Spin size="large" />
            <p className="mt-4 text-gray-600">Loading claim details...</p>
          </div>
        )}

        {!loading && claim && (
          <>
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
          </>
        )}
      </div>
    </div>
  );
};

export default TrackClaimPage;
