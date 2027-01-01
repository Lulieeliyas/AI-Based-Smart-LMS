import React, { createContext, useState, useContext, useEffect } from 'react';
import { toast } from 'react-toastify';
import apiClient from '../services/apiClient';

export const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    checkAuth();
  }, []);

  // Poll & re-check active session so if the same user signs in on another browser,
  // this browser automatically logs out without waiting for a manual action.
  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;
    let lastCheckedAt = 0;
    const verifySession = () => {
      if (cancelled || !localStorage.getItem('access_token')) return;
      const now = Date.now();
      if (now - lastCheckedAt < 10000) return;
      lastCheckedAt = now;
      apiClient.get('/users/auth/session-check/').catch(() => {
        // 401 session_invalidated is handled by apiClient interceptor
      });
    };

    const intervalId = setInterval(verifySession, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verifySession();
      }
    };
    const handleStorage = (e) => {
      if (e.key === 'access_token' && !e.newValue) {
        delete apiClient.defaults.headers.common['Authorization'];
        setUser(null);
        setIsAuthenticated(false);
      }
    };

    window.addEventListener('focus', verifySession);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('storage', handleStorage);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener('focus', verifySession);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('storage', handleStorage);
    };
  }, [isAuthenticated]);

  const checkAuth = () => {
    const token = localStorage.getItem('access_token');
    const userData = localStorage.getItem('user_data');

    if (token && userData) {
      try {
        const parsedUser = JSON.parse(userData);
        setUser(parsedUser);
        setIsAuthenticated(true);
        apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      } catch (error) {
        console.error('Error parsing user data:', error);
        localStorage.removeItem('user_data');
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
      }
    } else {
      setUser(null);
      setIsAuthenticated(false);
    }
    setLoading(false);
  };

  // ✅ LOGIN — blocks unverified users
  const login = async (username, password) => {
    try {
      const response = await apiClient.post('/users/auth/login/', {
        username,
        password,
      });

      const { access, refresh, user } = response.data;

      localStorage.setItem('access_token', access);
      localStorage.setItem('refresh_token', refresh);
      localStorage.setItem('user_data', JSON.stringify(user));

      apiClient.defaults.headers.common['Authorization'] = `Bearer ${access}`;

      setUser(user);
      setIsAuthenticated(true);

      toast.success(`Welcome, ${user.first_name || user.username}!`);
      return { success: true, user };
    } catch (error) {
      let errorMsg = 'Login failed. Please check your credentials.';
      let requiresVerification = false;
      let email = '';

      if (error.response) {
        const data = error.response.data;

        // ✅ Handle 403 unverified email
        if (error.response.status === 403 && data.requires_verification) {
          errorMsg = data.error || 'Your email is not verified. Please verify it first.';
          requiresVerification = true;
          email = data.email || '';
          toast.warning(errorMsg);
          return { success: false, error: errorMsg, requiresVerification, email };
        }

        if (typeof data === 'object') {
          if (data.detail) errorMsg = data.detail;
          else if (data.error) errorMsg = data.error;
          else if (data.message) errorMsg = data.message;
          else if (data.non_field_errors) errorMsg = data.non_field_errors.join(', ');
          else {
            const firstKey = Object.keys(data)[0];
            if (firstKey) {
              errorMsg = `${firstKey}: ${
                Array.isArray(data[firstKey]) ? data[firstKey].join(', ') : data[firstKey]
              }`;
            }
          }
        } else {
          errorMsg = data;
        }
      } else if (error.request) {
        errorMsg = 'Network error. Please check your connection.';
      }

      toast.error(errorMsg);
      return { success: false, error: errorMsg, requiresVerification, email };
    }
  };

  // ✅ REGISTER — does NOT log in; user must verify email first
  const register = async (userData) => {
    try {
      const response = await apiClient.post('/users/auth/register/', userData);
      const data = response.data;

      // ✅ Store email for the verify page
      if (data.email) {
        sessionStorage.setItem('pending_verification_email', data.email);
      }

      toast.success(
        data.message ||
          'Registration successful. Please check your email for the OTP.'
      );

      // ✅ DO NOT store tokens or set user — user must verify first
      return {
        success: true,
        email: data.email,
        requiresVerification: data.requires_verification ?? true,
        message: data.message,
      };

    } catch (error) {
      console.error('Registration error:', {
        status: error.response?.status,
        response: error.response?.data,
        message: error.message,
      });

      let errorMsg = 'Registration failed. Please try again.';
      let errorObj = {};

      if (error.response) {
        const { status, data } = error.response;

        if (status >= 500) {
          errorMsg =
            data?.detail ||
            data?.message ||
            'The server encountered an error while processing registration. Please try again later.';
        } else if (typeof data === 'object' && data !== null) {
          if (data.detail) {
            errorMsg = data.detail;
          } else if (data.message) {
            errorMsg = data.message;
          } else if (data.non_field_errors) {
            errorMsg = data.non_field_errors.join(', ');
          } else {
            Object.keys(data).forEach((key) => {
              errorObj[key] = Array.isArray(data[key])
                ? data[key][0]
                : data[key];
            });

            return { success: false, error: errorObj };
          }
        } else {
          errorMsg = data || errorMsg;
        }
      } else if (error.request) {
        errorMsg = 'Network error. Please check your connection.';
      }

      toast.error(errorMsg);
      return { success: false, error: errorMsg };
    }
  };

  const updateUser = (updatedFields) => {
    setUser((previous) => {
      const merged =
        typeof updatedFields === 'function'
          ? updatedFields(previous)
          : { ...(previous || {}), ...(updatedFields || {}) };
      try {
        localStorage.setItem('user_data', JSON.stringify(merged));
      } catch {
        // Ignore storage errors
      }
      return merged;
    });
  };

  const logout = () => {
    const refreshToken = localStorage.getItem('refresh_token');
    if (localStorage.getItem('access_token')) {
      apiClient.post('/users/auth/logout/', { refresh: refreshToken }).catch(() => {});
    }
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user_data');
    sessionStorage.removeItem('pending_verification_email');
    delete apiClient.defaults.headers.common['Authorization'];
    setUser(null);
    setIsAuthenticated(false);
    toast.info('Logged out successfully');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated,
        login,
        register,
        logout,
        checkAuth,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
