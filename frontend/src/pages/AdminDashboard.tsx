import React, { useState, useEffect } from 'react';
import { Table, Card, Tag, Button, Modal, Form, Input, Select, message, Space, Descriptions, Spin } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import { getAllClaims, decideClaim, AdminDecisionData, AdminClaimsListItem } from '../api/admin';
import { getClaimStatus, ClaimStatus } from '../api/claims';
import { formatCurrency, formatDate, getStatusColor, getStatusText, formatRejectionReason, formatNotes } from '../utils/formatters';

const { TextArea } = Input;
const { Option } = Select;

const AdminDashboard: React.FC = () => {
  const [claims, setClaims] = useState<AdminClaimsListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [viewModalVisible, setViewModalVisible] = useState(false);
  const [selectedClaim, setSelectedClaim] = useState<AdminClaimsListItem | null>(null);
  const [viewClaimDetails, setViewClaimDetails] = useState<ClaimStatus | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string | undefined>(undefined);
  const [filterDecision, setFilterDecision] = useState<string | undefined>(undefined);
  const [form] = Form.useForm();

  const fetchClaims = async (status?: string, decision?: string) => {
    setLoading(true);
    try {
      const data = await getAllClaims(status, decision);
      setClaims(data);
    } catch (error: any) {
      message.error(error.message || 'Failed to fetch claims');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClaims();
  }, []);

  const showDecisionModal = (claim: AdminClaimsListItem) => {
    setSelectedClaim(claim);
    form.setFieldsValue({
      admin_decision: 'APPROVED',
      admin_notes: '',
      reviewed_by: 'Admin',
    });
    setModalVisible(true);
  };

  const showViewModal = async (claim: AdminClaimsListItem) => {
    setViewModalVisible(true);
    setLoadingDetails(true);
    try {
      const details = await getClaimStatus(claim.claim_id);
      setViewClaimDetails(details);
    } catch (error: any) {
      message.error(error.message || 'Failed to fetch claim details');
      setViewModalVisible(false);
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleDecision = async (values: any) => {
    if (!selectedClaim) return;

    try {
      const decisionData: AdminDecisionData = {
        admin_decision: values.admin_decision,
        admin_notes: values.admin_notes,
        reviewed_by: values.reviewed_by,
      };

      await decideClaim(selectedClaim.claim_id, decisionData);
      message.success('Decision submitted successfully');
      setModalVisible(false);
      form.resetFields();
      fetchClaims(filterStatus, filterDecision);
    } catch (error: any) {
      message.error(error.message || 'Failed to submit decision');
    }
  };

  const columns = [
    {
      title: 'Claim ID',
      dataIndex: 'claim_id',
      key: 'claim_id',
      fixed: 'left' as const,
      width: 200,
    },
    {
      title: 'Member ID',
      key: 'member_id',
      render: (_: any, record: AdminClaimsListItem) => (
        typeof record.member_id === 'object' ? record.member_id.member_id : record.member_id
      ),
    },
    {
      title: 'Member Name',
      key: 'member_name',
      render: (_: any, record: AdminClaimsListItem) => (
        record.member_name || (typeof record.member_id === 'object' ? record.member_id.name : 'N/A')
      ),
    },
    {
      title: 'Decision',
      dataIndex: 'decision',
      key: 'decision',
      render: (decision: string) => (
        <Tag color={getStatusColor(decision)}>{decision}</Tag>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={getStatusColor(status)}>{getStatusText(status)}</Tag>
      ),
    },
    {
      title: 'Claimed Amount',
      dataIndex: 'claimed_amount',
      key: 'claimed_amount',
      render: (amount: number) => formatCurrency(amount),
    },
    {
      title: 'Approved Amount',
      dataIndex: 'approved_amount',
      key: 'approved_amount',
      render: (amount: number) => formatCurrency(amount),
    },
    {
      title: 'Submitted',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (date: string) => formatDate(date),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right' as const,
      render: (_: any, record: AdminClaimsListItem) => (
        <Space>
          <Button
            type="default"
            size="small"
            onClick={() => showViewModal(record)}
          >
            View
          </Button>
          {record.manual_review_required && record.status !== 'REVIEWED' && (
            <Button
              type="primary"
              size="small"
              onClick={() => showDecisionModal(record)}
            >
              Review
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const handleFilterChange = (status?: string, decision?: string) => {
    setFilterStatus(status);
    setFilterDecision(decision);
    fetchClaims(status, decision);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6 pt-24">
      <Card className="mb-6">
        <h1 className="text-3xl font-bold text-plum-700 mb-4">Admin Dashboard</h1>
        <Space className="mb-4">
          <Select
            style={{ width: 200 }}
            placeholder="Filter by Status"
            allowClear
            onChange={(value) => handleFilterChange(value, filterDecision)}
          >
            <Option value="PENDING">Pending</Option>
            <Option value="UNDER_REVIEW">Under Review</Option>
            <Option value="REVIEWED">Reviewed</Option>
          </Select>
          <Select
            style={{ width: 200 }}
            placeholder="Filter by Decision"
            allowClear
            onChange={(value) => handleFilterChange(filterStatus, value)}
          >
            <Option value="APPROVED">Approved</Option>
            <Option value="REJECTED">Rejected</Option>
            <Option value="PARTIAL">Partial</Option>
            <Option value="MANUAL_REVIEW">Manual Review</Option>
          </Select>
        </Space>
      </Card>

      <Card>
        <Table
          columns={columns}
          dataSource={claims}
          rowKey="claim_id"
          loading={loading}
          scroll={{ x: 1200 }}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: (total) => `Total ${total} claims`,
          }}
        />
      </Card>

      <Modal
        title="Review Claim"
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={null}
        width={600}
      >
        {selectedClaim && (
          <>
            <div className="mb-4 p-4 bg-gray-50 rounded">
              <p><strong>Claim ID:</strong> {selectedClaim.claim_id}</p>
              <p><strong>Member ID:</strong> {typeof selectedClaim.member_id === 'object' ? selectedClaim.member_id.member_id : selectedClaim.member_id}</p>
              <p><strong>Member Name:</strong> {selectedClaim.member_name || (typeof selectedClaim.member_id === 'object' ? selectedClaim.member_id.name : 'N/A')}</p>
              <p><strong>Claimed Amount:</strong> {formatCurrency(selectedClaim.claimed_amount)}</p>
              <p><strong>Current Decision:</strong> <Tag color={getStatusColor(selectedClaim.decision)}>{selectedClaim.decision}</Tag></p>
              {selectedClaim.rejection_reasons && selectedClaim.rejection_reasons.length > 0 && (
                <div className="mt-2">
                  <strong>Rejection Reasons:</strong>
                  <ul className="list-disc ml-5">
                    {selectedClaim.rejection_reasons.map((reason, idx) => (
                      <li key={idx}>{formatRejectionReason(reason)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <Form form={form} onFinish={handleDecision} layout="vertical">
              <Form.Item
                name="admin_decision"
                label="Decision"
                rules={[{ required: true, message: 'Please select a decision' }]}
              >
                <Select>
                  <Option value="APPROVED">Approve</Option>
                  <Option value="REJECTED">Reject</Option>
                  <Option value="PARTIAL">Partial Approval</Option>
                </Select>
              </Form.Item>

              <Form.Item
                name="admin_notes"
                label="Admin Notes"
                rules={[{ required: true, message: 'Please provide notes' }]}
              >
                <TextArea rows={4} placeholder="Provide detailed notes for this decision..." />
              </Form.Item>

              <Form.Item
                name="reviewed_by"
                label="Reviewed By"
                rules={[{ required: true, message: 'Please enter reviewer name' }]}
              >
                <Input placeholder="Enter reviewer name" />
              </Form.Item>

              <Form.Item>
                <Space>
                  <Button type="primary" htmlType="submit">
                    Submit Decision
                  </Button>
                  <Button onClick={() => setModalVisible(false)}>
                    Cancel
                  </Button>
                </Space>
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>

      <Modal
        title="Claim Details"
        open={viewModalVisible}
        onCancel={() => {
          setViewModalVisible(false);
          setViewClaimDetails(null);
        }}
        footer={null}
        width={750}
      >
        {loadingDetails ? (
          <div className="text-center py-8">
            <Spin size="large" />
            <p className="mt-3 text-gray-600 text-sm">Loading claim details...</p>
          </div>
        ) : viewClaimDetails && (
          <div className="space-y-4">
            <div className="bg-linear-to-r from-plum-50 to-pink-50 p-4 rounded-xl border border-plum-200">
              <div className="flex justify-between items-center mb-3">
                <div>
                  <div className="text-xs text-gray-600 mb-1">Claim ID</div>
                  <div className="text-sm font-bold text-gray-900">{viewClaimDetails.claim_id}</div>
                </div>
                <Tag color={getStatusColor(viewClaimDetails.decision)} className="text-xs px-3 py-1">
                  {viewClaimDetails.decision}
                </Tag>
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-gray-600">Claimed Amount</div>
                  <div className="text-base font-bold text-gray-900">{formatCurrency(viewClaimDetails.claimed_amount)}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-600">Approved Amount</div>
                  <div className="text-base font-bold text-green-600">{formatCurrency(viewClaimDetails.approved_amount)}</div>
                </div>
              </div>
            </div>

            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Member ID">
                {typeof viewClaimDetails.member_id === 'object' ? viewClaimDetails.member_id.member_id : viewClaimDetails.member_id}
              </Descriptions.Item>
              <Descriptions.Item label="Member Name">
                {viewClaimDetails.member_name || (typeof viewClaimDetails.member_id === 'object' ? viewClaimDetails.member_id.name : 'N/A')}
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <Tag color={getStatusColor(viewClaimDetails.status)}>{getStatusText(viewClaimDetails.status)}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Confidence Score">
                {(viewClaimDetails.confidence_score * 100).toFixed(0)}%
              </Descriptions.Item>
              <Descriptions.Item label="Submitted">{formatDate(viewClaimDetails.created_at)}</Descriptions.Item>
              <Descriptions.Item label="Notes">{formatNotes(viewClaimDetails.notes)}</Descriptions.Item>
              <Descriptions.Item label="Next Steps">{viewClaimDetails.next_steps || 'N/A'}</Descriptions.Item>
            </Descriptions>

            {viewClaimDetails.rejection_reasons && viewClaimDetails.rejection_reasons.length > 0 && (
              <div className="mb-5 mt-5 px-3 py-2 bg-red-50 rounded-lg border border-red-200">
                <h3 className="font-semibold text-sm mb-1.5 text-red-600">Rejection Reasons</h3>
                <ul className="list-disc list-inside space-y-0 text-sm">
                  {viewClaimDetails.rejection_reasons.map((reason, idx) => (
                    <li key={idx} className="text-red-600">{formatRejectionReason(reason)}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewClaimDetails.extracted_data && (
              <div>
                <h3 className="font-semibold text-sm mb-2">Extracted Information</h3>
                <Descriptions column={2} bordered size="small">
                  <Descriptions.Item label="Patient Name">{viewClaimDetails.extracted_data.patient_name || 'N/A'}</Descriptions.Item>
                  <Descriptions.Item label="Patient Age">{viewClaimDetails.extracted_data.patient_age || 'N/A'}</Descriptions.Item>
                  <Descriptions.Item label="Treatment Date">
                    {viewClaimDetails.extracted_data.treatment_date ? formatDate(viewClaimDetails.extracted_data.treatment_date) : 'N/A'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Doctor">{viewClaimDetails.extracted_data.doctor_name || 'N/A'}</Descriptions.Item>
                  <Descriptions.Item label="Hospital">{viewClaimDetails.extracted_data.hospital_name || 'N/A'}</Descriptions.Item>
                  <Descriptions.Item label="Diagnosis">{viewClaimDetails.extracted_data.diagnosis || 'N/A'}</Descriptions.Item>
                </Descriptions>
              </div>
            )}

            {viewClaimDetails.document && viewClaimDetails.document.public_url && (
              <div>
                <h3 className="font-semibold text-sm mb-2">Documents</h3>
                <a href={viewClaimDetails.document.public_url} target="_blank" rel="noopener noreferrer" className="flex items-center text-sm text-plum-600 hover:text-plum-700">
                  <FileTextOutlined className="mr-2" />
                  View Uploaded Document: {viewClaimDetails.document.original_name}
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AdminDashboard;
