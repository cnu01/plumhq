import React, { useState } from 'react';
import { Card, Input, message, Button, Descriptions, Tag, Spin } from 'antd';
import { SearchOutlined, FileTextOutlined } from '@ant-design/icons';
import { getClaimStatus, ClaimStatus } from '../api/claims';
import { formatCurrency, formatDate, getStatusColor, getStatusText } from '../utils/formatters';

const { Search } = Input;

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
    <div className="min-h-screen bg-gray-100 pt-24 pb-12">
      <div className="max-w-3xl mx-auto px-6">
        <Card className="shadow-md rounded-lg">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-semibold mb-2 text-gray-900">
              Track Your Claim
            </h1>
            <p className="text-sm text-gray-500">Enter your claim ID to check status</p>
          </div>

          <div className="mb-6">
            <Search
              placeholder="Enter Claim ID (e.g., CLM_1234567890_ABCD1234)"
              allowClear
              enterButton={<Button type="primary" icon={<SearchOutlined />} loading={loading}>Search</Button>}
              onSearch={handleSearch}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-full"
            />
          </div>

          {loading && (
            <div className="text-center py-8">
              <Spin size="large" />
              <p className="mt-3 text-sm text-gray-500">Loading claim details...</p>
            </div>
          )}

          {!loading && claim && (
            <div className="space-y-4">
              <div className="bg-linear-to-r from-plum-50 to-pink-50 p-4 rounded-lg border border-plum-200">
                <div className="flex justify-between items-center mb-3">
                  <div>
                    <div className="text-xs text-gray-600 mb-1">Claim ID</div>
                    <div className="text-sm font-bold text-gray-900">{claim.claim_id}</div>
                  </div>
                  <Tag color={getStatusColor(claim.decision)} className="text-xs px-3 py-1">
                    {claim.decision}
                  </Tag>
                </div>

                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs text-gray-600">Claimed Amount</div>
                    <div className="text-base font-bold text-gray-900">{formatCurrency(claim.claimed_amount)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-600">Approved Amount</div>
                    <div className="text-base font-bold text-green-600">{formatCurrency(claim.approved_amount)}</div>
                  </div>
                </div>
              </div>

              <Card title="Claim Details" className="rounded-lg" size="small">
                <Descriptions column={1} bordered>
                  <Descriptions.Item label="Member ID">
                    {typeof claim.member_id === 'object' ? claim.member_id.member_id : claim.member_id}
                  </Descriptions.Item>
                  <Descriptions.Item label="Member Name">
                    {claim.member_name || (typeof claim.member_id === 'object' ? claim.member_id.name : 'N/A')}
                  </Descriptions.Item>
                  <Descriptions.Item label="Status">
                    <Tag color={getStatusColor(claim.status)}>{getStatusText(claim.status)}</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Confidence Score">
                    {(claim.confidence_score * 100).toFixed(0)}%
                  </Descriptions.Item>
                  <Descriptions.Item label="Submitted">{formatDate(claim.created_at)}</Descriptions.Item>
                  {/* <Descriptions.Item label="Notes">{claim.notes || 'N/A'}</Descriptions.Item> */}
                  <Descriptions.Item label="Next Steps">{claim.next_steps || 'N/A'}</Descriptions.Item>
                </Descriptions>
              </Card>

              {/* {claim.rejection_reasons && claim.rejection_reasons.length > 0 && (
                <Card title="Rejection Reasons" className="rounded-2xl border-red-200">
                  <ul className="list-disc list-inside space-y-2">
                    {claim.rejection_reasons.map((reason, idx) => (
                      <li key={idx} className="text-red-600">{formatRejectionReason(reason)}</li>
                    ))}
                  </ul>
                </Card>
              )} */}

              {claim.extracted_data && (
                <Card title="Extracted Information" className="rounded-lg" size="small">
                  <Descriptions column={2} bordered size="small">
                    <Descriptions.Item label="Patient Name">{claim.extracted_data.patient_name || 'N/A'}</Descriptions.Item>
                    <Descriptions.Item label="Patient Age">{claim.extracted_data.patient_age || 'N/A'}</Descriptions.Item>
                    <Descriptions.Item label="Treatment Date">
                      {claim.extracted_data.treatment_date ? formatDate(claim.extracted_data.treatment_date) : 'N/A'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Doctor">{claim.extracted_data.doctor_name || 'N/A'}</Descriptions.Item>
                    <Descriptions.Item label="Hospital">{claim.extracted_data.hospital_name || 'N/A'}</Descriptions.Item>
                    <Descriptions.Item label="Diagnosis">{claim.extracted_data.diagnosis || 'N/A'}</Descriptions.Item>
                  </Descriptions>
                </Card>
              )}

              {claim.document && claim.document.public_url && (
                <Card title="Documents" className="rounded-lg" size="small">
                  <a href={claim.document.public_url} target="_blank" rel="noopener noreferrer" className="flex items-center text-sm text-plum-600 hover:text-plum-700">
                    <FileTextOutlined className="mr-2" />
                    View Uploaded Document: {claim.document.original_name}
                  </a>
                </Card>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default TrackClaimPage;
