import apiClient from './apiClient';

const fineService = {
  // Fines
  getFines: () =>
    apiClient.get('/fines/'),

  createFine: (data) =>
    apiClient.post('/fines/create/', data),

  waiveFine: (id, data = {}) =>
    apiClient.post(`/fines/${id}/waive/`, data),

  recordManualPayment: (id, data = {}) =>
    apiClient.post(`/fines/${id}/record-payment/`, data),

  // Fine reports
  getReports: () =>
    apiClient.get('/fines/reports/'),

  submitReport: (data) =>
    apiClient.post('/fines/reports/', data),

  reviewReport: (id, data) =>
    apiClient.post(`/fines/reports/${id}/review/`, data),

  // Fine extension requests
  getExtensionRequests: () =>
    apiClient.get('/fines/extensions/'),

  requestExtension: (data) =>
    apiClient.post('/fines/extensions/', data),

  reviewExtension: (id, data) =>
    apiClient.post(`/fines/extensions/${id}/review/`, data),

  // Chapa payments
  initializePayment: (data) =>
    apiClient.post('/fines/payments/initialize/', data),

  verifyPayment: (data) =>
    apiClient.post('/fines/payments/verify/', data),

  getPaymentHistory: () =>
    apiClient.get('/fines/payments/history/'),

  uploadReceipt: (formData) =>
    apiClient.post('/fines/payments/upload-receipt/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  reviewReceipt: (paymentId, data) =>
    apiClient.post(`/fines/payments/${paymentId}/review-receipt/`, data),
};

export default fineService;
