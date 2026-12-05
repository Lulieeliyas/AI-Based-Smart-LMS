import apiClient from './apiClient';

const paymentMethodService = {
  // Read-only list for all users
  getPaymentMethods: () => apiClient.get('/fines/payment-methods/'),

  // Admin CRUD operations
  createPaymentMethod: (data) => apiClient.post('/fines/admin/payment-methods/', data),
  
  updatePaymentMethod: (id, data) => apiClient.patch(`/fines/admin/payment-methods/${id}/`, data),
  
  deletePaymentMethod: (id) => apiClient.delete(`/fines/admin/payment-methods/${id}/`),
};

export default paymentMethodService;