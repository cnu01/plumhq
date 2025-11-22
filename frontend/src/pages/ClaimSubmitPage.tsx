import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Upload, message, Card, Select } from 'antd';
import { InboxOutlined, CloudUploadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { submitClaim, SubmitClaimData } from '../api/claims';
import { getAllMembers, Member } from '../api/admin';
import type { UploadFile } from 'antd/es/upload/interface';

const { Dragger } = Upload;
const { Option } = Select;

const ClaimSubmitPage: React.FC = () => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    fetchMembers();
  }, []);

  const fetchMembers = async () => {
    try {
      const data = await getAllMembers();
      setMembers(data);
    } catch (error: any) {
      message.error('Failed to load members');
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleSubmit = async (values: any) => {
    if (fileList.length === 0) {
      message.error('Please upload a document');
      return;
    }

    setLoading(true);

    try {
      const file = fileList[0].originFileObj;
      
      if (!file) {
        message.error('No valid file to upload');
        setLoading(false);
        return;
      }

      const data: SubmitClaimData = {
        member_id: values.member_id,
        document: file as File,
      };

      const response = await submitClaim(data);
      
      message.success('Claim submitted successfully!');
      navigate(`/claim/status/${response.claim_id}`);
    } catch (error: any) {
      message.error(error.message || 'Failed to submit claim');
    } finally {
      setLoading(false);
    }
  };

  const uploadProps = {
    multiple: false,
    maxCount: 1,
    fileList,
    beforeUpload: (file: File) => {
      const isValidType = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'].includes(
        file.type
      );
      if (!isValidType) {
        message.error('Only PDF, JPG, JPEG, and PNG files are allowed');
        return Upload.LIST_IGNORE;
      }

      const isValidSize = file.size / 1024 / 1024 < 10;
      if (!isValidSize) {
        message.error('File must be smaller than 10MB');
        return Upload.LIST_IGNORE;
      }

      const uploadFile: UploadFile = {
        uid: `${Date.now()}-${file.name}`,
        name: file.name,
        status: 'done',
        originFileObj: file as any,
      };

      setFileList([uploadFile]);
      return false;
    },
    onRemove: () => {
      setFileList([]);
    },
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-gray-50 to-gray-100 pt-24 pb-12 flex items-center justify-center">
      <div className="w-full max-w-md px-6">
        {/* Form Card */}
        <div className="bg-white rounded-2xl shadow-lg p-8">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Submit Your Claim</h2>
            <p className="text-sm text-gray-500">Upload your documents and we'll handle the rest</p>
          </div>

          <Form
            form={form}
            layout="vertical"
            onFinish={handleSubmit}
          >
            {/* Member Selection */}
            <Form.Item
              label={<span className="text-sm font-medium text-gray-700">Select Member</span>}
              name="member_id"
              rules={[{ required: true, message: 'Please select a member' }]}
            >
              <Select
                placeholder="Select a member"
                loading={loadingMembers}
                showSearch
                size="large"
                suffixIcon={<span className="text-gray-400">▼</span>}
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                options={members.map(member => ({
                  label: `${member.name} (${member.member_id})`,
                  value: member.member_id,
                }))}
                className="w-full"
              />
            </Form.Item>

            {/* File Upload */}
            <div className="mb-6">
              {/* <label className="block text-sm font-medium text-gray-700 mb-2">
                Upload Medical Document
              </label> */}
              <Dragger 
                {...uploadProps}
                className="custom-upload-dragger"
              >
                <div className="py-10 text-center">
                  <div className="mb-4">
                    <InboxOutlined style={{ fontSize: '48px', color: '#a855f7' }} />
                  </div>
                  <p className="text-base font-semibold text-gray-900 mb-2">
                    Click or drag file to upload
                  </p>
                  <p className="text-sm text-gray-600 mb-1">
                    Support for PDF, JPG, or PNG file (max 10MB)
                  </p>
                  <p className="text-xs text-gray-400">
                    Upload prescription, bill, medical report, or lab report
                  </p>
                </div>
              </Dragger>
            </div>

            {/* Submit Button */}
            <Form.Item className="mb-0 mt-6">
              <Button
                type="primary"
                htmlType="submit"
                loading={loading}
                icon={<CloudUploadOutlined />}
                size="large"
                className="w-full h-11 font-medium"
              >
                Submit Claim
              </Button>
            </Form.Item>
          </Form>
        </div>
      </div>
    </div>
  );
};

export default ClaimSubmitPage;
