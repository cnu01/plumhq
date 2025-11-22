export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
};

export const formatDate = (dateString: string): string => {
  return new Date(dateString).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const getStatusColor = (
  status: string
): 'default' | 'processing' | 'success' | 'error' | 'warning' => {
  switch (status) {
    case 'approved':
      return 'success';
    case 'rejected':
      return 'error';
    case 'processing':
      return 'processing';
    case 'manual_review':
      return 'warning';
    case 'partial':
      return 'success';
    case 'pending':
      return 'processing';
    default:
      return 'default';
  }
};

export const getStatusText = (status: string): string => {
  switch (status) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'processing':
      return 'Processing';
    case 'manual_review':
      return 'Under Review';
    case 'pending':
      return 'Pending';
    case 'partial':
      return 'Partially Approved';
    default:
      return status;
  }
};

export const formatRejectionReason = (reason: string): string => {
  return reason
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

export const formatNotes = (notes: string): string => {
  if (!notes) return 'N/A';
  
  // Match pattern like "Rejected due to: REASON1, REASON2"
  const rejectionPattern = /Rejected due to: (.+)/i;
  const match = notes.match(rejectionPattern);
  
  if (match) {
    const reasons = match[1].split(',').map(r => r.trim());
    const formattedReasons = reasons.map(formatRejectionReason).join(', ');
    return `Rejected due to: ${formattedReasons}`;
  }
  
  return notes;
};
