import React from 'react';
import { Card, Tag, Progress, Descriptions } from 'antd';
import { ClaimStatus } from '../api/claims';
import { formatCurrency, formatDate, getStatusColor, getStatusText } from '../utils/formatters';

interface ClaimCardProps {
  claim: ClaimStatus;
}

const ClaimCard: React.FC<ClaimCardProps> = ({ claim }) => {
  // Calculate processing progress
  const getProgress = () => {
    if (claim.status === 'REVIEWED') return 100;
    if (claim.decision === 'MANUAL_REVIEW') return 75;
    if (claim.status === 'UNDER_REVIEW') return 60;
    if (claim.status === 'PENDING') return 30;
    return 10;
  };

  const progress = getProgress();

  return (
    <Card
      className="mb-4 shadow-sm"
      title={
        <div className="flex justify-between items-center">
          <span className="text-lg font-semibold text-gray-900">{claim.claim_id}</span>
          <Tag color={getStatusColor(claim.status)}>
            {getStatusText(claim.status)}
          </Tag>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Processing Progress */}
        {['PENDING', 'UNDER_REVIEW'].includes(claim.status) && (
          <div className="bg-blue-50 px-4 py-3 rounded">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-gray-700">Processing Status</span>
              <span className="text-xs text-gray-600">{progress}%</span>
            </div>
            <Progress 
              percent={progress} 
              status="active"
              strokeColor={{ from: '#a855f7', to: '#ec4899' }}
              showInfo={false}
            />
            <p className="text-xs text-gray-600 mt-2">
              {progress < 40 ? 'Extracting data from documents...' :
               progress < 70 ? 'Running adjudication rules...' : 'Finalizing decision...'}
            </p>
          </div>
        )}

        {/* Member Info */}
        {claim.member_name && (
          <div className="flex justify-between items-center">
            <span className="text-gray-600">Member Name:</span>
            <span className="font-medium text-gray-900">{claim.member_name}</span>
          </div>
        )}
        
        <div className="flex justify-between items-center">
          <span className="text-gray-600">Member ID:</span>
          <span className="font-medium text-gray-900">{claim.member_employee_id || claim.member_id}</span>
        </div>
        
        {/* Claimed Amount */}
        <div className="flex justify-between items-center bg-plum-50 px-4 py-3 rounded">
          <span className="text-gray-700 font-medium">Claimed Amount:</span>
          <span className="font-bold text-xl text-plum-700">{formatCurrency(claim.claimed_amount)}</span>
        </div>
        
        {/* Decision */}
        {claim.decision && (
          <div className="flex justify-between items-center">
            <span className="text-gray-600">Decision:</span>
            <Tag color={getStatusColor(claim.decision)}>{claim.decision}</Tag>
          </div>
        )}
        
        {/* Approved Amount */}
        {claim.approved_amount > 0 && (
          <div className="flex justify-between items-center bg-emerald-50 px-4 py-3 rounded">
            <span className="text-gray-700 font-medium">Approved Amount:</span>
            <span className="font-bold text-xl text-emerald-700">
              {formatCurrency(claim.approved_amount)}
            </span>
          </div>
        )}

        {/* Rejection Reasons */}
        {claim.rejection_reasons && claim.rejection_reasons.length > 0 && (
          <div className="bg-red-50 px-4 py-3 rounded">
            <p className="text-sm font-semibold text-gray-700 mb-2">Rejection Reasons:</p>
            <ul className="list-disc list-inside space-y-1">
              {claim.rejection_reasons.map((reason, idx) => (
                <li key={idx} className="text-sm text-red-700">{reason}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Confidence Score */}
        {claim.confidence_score !== null && claim.confidence_score !== undefined && (
          <div className="flex justify-between items-center text-sm">
            <span className="text-gray-600">Confidence Score:</span>
            <span className={`font-semibold ${claim.confidence_score >= 0.7 ? 'text-green-600' : 'text-orange-600'}`}>
              {(claim.confidence_score * 100).toFixed(1)}%
            </span>
          </div>
        )}

        {/* Manual Review */}
        {claim.manual_review.required && (
          <div className="bg-orange-50 px-4 py-3 rounded">
            <p className="text-sm font-semibold text-orange-700">Manual Review Required</p>
            <p className="text-xs text-orange-600 mt-1">
              This claim requires manual review by an administrator.
            </p>
            {claim.manual_review.reviewed_by && (
              <div className="mt-2 text-xs text-gray-600">
                <p>Reviewed by: {claim.manual_review.reviewed_by}</p>
                {claim.manual_review.admin_notes && (
                  <p className="mt-1">Notes: {claim.manual_review.admin_notes}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Document Link */}
        {claim.document && claim.document.public_url && (
          <div className="pt-3 border-t border-gray-200">
            <a 
              href={claim.document.public_url} 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-plum-600 hover:text-plum-700 text-sm"
            >
              View Uploaded Document ({claim.document.original_name}) →
            </a>
          </div>
        )}
        
        {/* Submission Date */}
        <div className="flex justify-between text-sm pt-3 border-t border-gray-200">
          <span className="text-gray-500">Submitted:</span>
          <span className="text-gray-700 font-medium">{formatDate(claim.created_at)}</span>
        </div>
      </div>
    </Card>
  );
};

export default ClaimCard;
