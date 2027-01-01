import apiClient from './apiClient';

// Standardized base URL. 
// Note: Ensure your Django urls.py actually maps to '/borrowing/borrows/'
const BASE_URL = '/borrowing/borrows';

const borrowingService = {
  // --- User Endpoints ---
  getMyBorrowings: () => apiClient.get(`${BASE_URL}/`),
  canBorrow: () => apiClient.get(`${BASE_URL}/can-borrow/`),
  borrowBook: (bookId, borrowData = {}) => {
    if (borrowData instanceof FormData) {
      if (!borrowData.has('book_id')) borrowData.append('book_id', bookId);
      return apiClient.post(`${BASE_URL}/issue/`, borrowData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return apiClient.post(`${BASE_URL}/issue/`, { ...borrowData, book_id: bookId });
  },
  getMyWaitlist: () => apiClient.get(`${BASE_URL}/my-waitlist/`),
  cancelWaitlist: (waitlistId) => apiClient.post(`${BASE_URL}/${waitlistId}/cancel-waitlist/`),
  returnBook: (borrowingId, data = {}) => apiClient.post(`${BASE_URL}/${borrowingId}/return/`, data),
  getBorrowingDetail: (borrowingId) => apiClient.get(`${BASE_URL}/${borrowingId}/`),
  getBorrowingHistory: (borrowingId) => apiClient.get(`${BASE_URL}/${borrowingId}/`),
  getReceipt: (borrowingId) => apiClient.get(`${BASE_URL}/receipt/${borrowingId}/`),
  getActiveBorrowings: () => apiClient.get(`${BASE_URL}/active/`),
  getOverdueBorrowings: () => apiClient.get(`${BASE_URL}/overdue/`),
  
  // --- Statistics ---
  getMyBorrowingStatistics: () => apiClient.get(`${BASE_URL}/my-statistics/`, { params: { _silent: true } }),
  getBorrowingStatistics: () => apiClient.get(`${BASE_URL}/statistics/`, { params: { _silent: true } }),
  getReports: (params = {}) => apiClient.get(`${BASE_URL}/reports/`, { params }),

  // --- Librarian / Admin Endpoints ---
  getAllBorrowings: () => apiClient.get(`${BASE_URL}/all/`),
  getPendingRequests: () => apiClient.get(`${BASE_URL}/pending-requests/`),
  getReturnRequests: () => apiClient.get(`${BASE_URL}/return-requests/`),
  approveBorrowing: (borrowingId) => apiClient.post(`${BASE_URL}/${borrowingId}/approve/`),
  rejectBorrowing: (borrowingId, reason = '') => apiClient.post(`${BASE_URL}/${borrowingId}/reject/`, { reason }),
  
  inspectReturn: (borrowingId, data) => apiClient.post(`${BASE_URL}/${borrowingId}/inspect-return/`, {
    damage_status: data.damage_status,
    damage_notes: data.damage_notes || '',
    damage_fine: data.damage_fine ?? '0',
  }),
  
  finalizeReturn: (borrowingId) => apiClient.post(`${BASE_URL}/${borrowingId}/finalize-return/`),
  directIssue: (data) => apiClient.post(`${BASE_URL}/direct-issue/`, data),
  directIssueBook: (data) => apiClient.post(`${BASE_URL}/direct-issue/`, data),
  getBorrowerHistory: (params = {}) => apiClient.get(`${BASE_URL}/borrower-history/`, { params }),
  renewBorrowing: (borrowingId, days = 14) => apiClient.post(`${BASE_URL}/${borrowingId}/renew/`, { days }),

  // --- Fine & Payment Endpoints ---
  // Fixed: Changed '/borrowing/borrow/' to use the ${BASE_URL} variable
  verifyFinePayment: (borrowingId, transactionReference = '') => apiClient.post(`${BASE_URL}/${borrowingId}/verify-payment/`, { transaction_reference: transactionReference }),
  reportDamage: (borrowingId, data) => apiClient.post(`${BASE_URL}/${borrowingId}/report-damage/`, data),
  createPayment: (borrowingId) => apiClient.post(`${BASE_URL}/${borrowingId}/create-payment/`),
  verifyPayment: (borrowingId, txRef) => apiClient.get(`${BASE_URL}/${borrowingId}/verify-payment/`, { params: { tx_ref: txRef } }),
  getPaymentStatus: (borrowingId) => apiClient.get(`${BASE_URL}/${borrowingId}/payment-status/`),
  
  // --- Identity Verification ---
  verifyID: (data) => apiClient.post('/borrowing/verify-id/', data),
};

export default borrowingService;