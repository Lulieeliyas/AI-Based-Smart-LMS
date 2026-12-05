import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

export const getSystemStats = async () => {
  // Try to find the token in common localStorage keys
  const token = localStorage.getItem('token') || 
                localStorage.getItem('access_token') || 
                localStorage.getItem('access');

  if (!token) {
    throw new Error('No authentication token found. Please log in again.');
  }

  // Added trailing slash to match backend logs
  const { data } = await axios.get(`${API_BASE}/admin/stats/`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });
  return data;
};