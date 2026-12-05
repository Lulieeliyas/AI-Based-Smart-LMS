import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext'; // ✅ adjust path to your actual file location

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};