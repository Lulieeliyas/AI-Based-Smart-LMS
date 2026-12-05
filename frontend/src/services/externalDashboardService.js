import apiClient from './apiClient';

const externalDashboardService = {
  // Admin & discovery
  listDashboards: (params = {}) => apiClient.get('/users/external-dashboards/', { params }),
  createDashboard: (data) => apiClient.post('/users/external-dashboards/', data),
  getDashboard: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/`),
  updateDashboard: (identifier, data) => apiClient.patch(`/users/external-dashboards/${identifier}/`, data),
  deleteDashboard: (identifier) => apiClient.delete(`/users/external-dashboards/${identifier}/`),

  getMyExternalDashboards: () => apiClient.get('/users/my-external-dashboards/'),
  getAssignableUsers: () => apiClient.get('/users/external-dashboards/assignable-users/'),

  // Roles inside an external dashboard
  listRoles: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/roles/`),
  createRole: (identifier, data) => apiClient.post(`/users/external-dashboards/${identifier}/roles/`, data),
  updateRole: (identifier, roleId, data) =>
    apiClient.patch(`/users/external-dashboards/${identifier}/roles/${roleId}/`, data),
  deleteRole: (identifier, roleId) =>
    apiClient.delete(`/users/external-dashboards/${identifier}/roles/${roleId}/`),

  // Members & user restrictions inside an external dashboard
  listMembers: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/members/`),
  assignMember: (identifier, data) => apiClient.post(`/users/external-dashboards/${identifier}/members/`, data),
  updateMember: (identifier, memberId, data) =>
    apiClient.patch(`/users/external-dashboards/${identifier}/members/${memberId}/`, data),
  removeMember: (identifier, memberId) =>
    apiClient.delete(`/users/external-dashboards/${identifier}/members/${memberId}/`),

  // Agenda module
  listAgenda: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/agenda/`),
  createAgenda: (identifier, data) => apiClient.post(`/users/external-dashboards/${identifier}/agenda/`, data),
  updateAgenda: (identifier, itemId, data) =>
    apiClient.patch(`/users/external-dashboards/${identifier}/agenda/${itemId}/`, data),
  deleteAgenda: (identifier, itemId) =>
    apiClient.delete(`/users/external-dashboards/${identifier}/agenda/${itemId}/`),

  // Seating module
  listSeats: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/seats/`),
  createSeat: (identifier, data) => apiClient.post(`/users/external-dashboards/${identifier}/seats/`, data),
  updateSeat: (identifier, seatId, data) =>
    apiClient.patch(`/users/external-dashboards/${identifier}/seats/${seatId}/`, data),
  deleteSeat: (identifier, seatId) =>
    apiClient.delete(`/users/external-dashboards/${identifier}/seats/${seatId}/`),

  // Tasks module
  listTasks: (identifier) => apiClient.get(`/users/external-dashboards/${identifier}/tasks/`),
  createTask: (identifier, data) => apiClient.post(`/users/external-dashboards/${identifier}/tasks/`, data),
  updateTask: (identifier, taskId, data) =>
    apiClient.patch(`/users/external-dashboards/${identifier}/tasks/${taskId}/`, data),
  deleteTask: (identifier, taskId) =>
    apiClient.delete(`/users/external-dashboards/${identifier}/tasks/${taskId}/`),
};

export default externalDashboardService;
