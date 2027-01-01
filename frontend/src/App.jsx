import React, { Suspense, lazy, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useAuth } from './context/AuthContext';
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import ProtectedRoute from './components/common/ProtectedRoute';
import RoleDashboard from './components/common/RoleDashboard';
import AdminSidebar from './components/common/AdminSidebar';
import Login from './components/auth/Login';
import PublicDashboard from './components/public/PublicDashboard';

// Lazy-loaded Auth & Public routes
const Register = lazy(() => import('./components/auth/Register'));
const ForgotPassword = lazy(() => import('./components/auth/Forgotpassword'));
const ResetPasswordConfirm = lazy(() => import('./components/auth/ResetPasswordConfirm'));
const VerifyEmail = lazy(() => import('./components/auth/VerifyEmail'));
const ResetPasswordOTP = lazy(() => import('./components/auth/ResetPasswordOTP'));
const AccountCreatedSuccess = lazy(() => import('./components/auth/AccountCreatedSuccess'));
const PublicBooks = lazy(() => import('./components/public/PublicBooks'));
const PublicBookDetail = lazy(() => import('./components/public/PublicBookDetail'));
const AboutPage = lazy(() => import('./pages/about/AboutPage'));
const AboutFeaturesPage = lazy(() => import('./pages/about/AboutFeaturesPage'));
const AboutTeamPage = lazy(() => import('./pages/about/AboutTeamPage'));

// Lazy-loaded Books & Borrowing
const ShelfManagement = lazy(() => import('./components/books/ShelfManagement'));
const LocationManager = lazy(() => import('./components/books/LocationManager'));
const BookList = lazy(() => import('./components/books/BookList'));
const BookDetails = lazy(() => import('./components/books/BookDetails'));
const BookManagement = lazy(() => import('./components/books/BookManagement'));
const BorrowHistory = lazy(() => import('./components/borrowing/BorrowHistory'));
const BorrowingRecordsPage = lazy(() => import('./components/borrowing/BorrowingRecordsPage'));

// Lazy-loaded Fines & Payments
const FineManagement = lazy(() => import('./components/fines/FineManagement'));
const PaymentResult = lazy(() => import('./components/fines/PaymentResult'));

// Lazy-loaded Dashboards
const Dashboard = lazy(() => import('./components/dashboard/Dashboard'));
const AdminDashboard = lazy(() => import('./components/dashboard/AdminDashboard'));
const StudentDashboard = lazy(() => import('./components/dashboard/StudentDashboard'));
const LibrarianDashboard = lazy(() => import('./components/dashboard/LibrarianDashboard'));
const AssignedStaffDashboard = lazy(() => import('./components/dashboard/AssignedStaffDashboard'));
const DigitalOfficerDashboard = lazy(() => import('./pages/digital-officer/DigitalOfficerDashboard'));

// Lazy-loaded Other & Admin Panels
const Recommendations = lazy(() => import('./components/recommendations/Recommendations'));
const DigitalResources = lazy(() => import('./components/digital/DigitalResources'));
const Reports = lazy(() => import('./components/reports/Reports'));
const UserProfile = lazy(() => import('./components/users/UserProfile'));
const UserManagement = lazy(() => import('./components/users/UserManagement'));
const ChangePassword = lazy(() => import('./components/users/ChangePassword'));
const Notifications = lazy(() => import('./components/notifications/Notifications'));
const BackupManagement = lazy(() => import('./components/admin/BackupManagement'));
const RestoreLogs = lazy(() => import('./components/admin/RestoreLogs'));
const SystemSettings = lazy(() => import('./components/admin/SystemSettings'));
const AuditLogs = lazy(() => import('./components/admin/AuditLogs'));
const RbacStudioPage = lazy(() => import('./pages/admin/rbac/RbacStudioPage'));
const DynamicDashboardPage = lazy(() => import('./pages/rbac/DynamicDashboardPage'));
const DynamicCustomPage = lazy(() => import('./pages/rbac/DynamicCustomPage'));

// Styles
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './App.css';

function App() {
    const { user, isAuthenticated } = useAuth();
    const [sidebarExpanded, setSidebarExpanded] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('sidebar_expanded') === 'true';
        }
        return false;
    });
    const showSidebar = Boolean(isAuthenticated && user);
    const toggleSidebar = () => {
        setSidebarExpanded((prev) => {
            const next = !prev;
            try {
                localStorage.setItem('sidebar_expanded', String(next));
            } catch {
                // ignore storage errors
            }
            return next;
        });
    };

    return (
        <>
            <div className="d-flex flex-column min-vh-100">
                <Navbar
                    showSidebar={showSidebar}
                    sidebarExpanded={sidebarExpanded}
                    onToggleSidebar={toggleSidebar}
                />
                <div className={`app-main-layout ${showSidebar ? 'has-sidebar' : ''} ${sidebarExpanded ? 'sidebar-expanded' : ''}`}>
                    {showSidebar && <AdminSidebar user={user} expanded={sidebarExpanded} onToggle={toggleSidebar} />}
                    <main className="container-fluid px-3 px-lg-4 flex-grow-1 mt-4 app-main-content">
                        <Suspense
                            fallback={
                                <div className="d-flex justify-content-center align-items-center py-5">
                                    <div className="spinner-border text-primary" role="status">
                                        <span className="visually-hidden">Loading...</span>
                                    </div>
                                </div>
                            }
                        >
                        <Routes>
                            {/* Public & Auth Routes */}
                            <Route path="/" element={<RoleDashboard />} />
                            <Route path="/public" element={<PublicDashboard />} />
                            <Route path="/public/books" element={<PublicBooks />} />
                            <Route path="/public/books/:id" element={<PublicBookDetail />} />
                            <Route path="/about" element={<AboutPage />} />
                            <Route path="/about/features" element={<AboutFeaturesPage />} />
                            <Route path="/about/modules" element={<Navigate to="/about/features" replace />} />
                            <Route path="/about/team" element={<AboutTeamPage />} />
                            <Route path="/about/architecture" element={<Navigate to="/about/team" replace />} />
                            <Route path="/login" element={<Login />} />
                            <Route path="/register" element={<Register />} />
                            <Route path="/forgot-password" element={<ForgotPassword />} />
                            <Route path="/reset-password/:token" element={<ResetPasswordConfirm />} />
                            <Route path="/reset-password-otp" element={<ResetPasswordOTP />} />
                            <Route path="/verify-email" element={<VerifyEmail />} />
                            <Route path="/account-created" element={<AccountCreatedSuccess />} />

                            {/* Dashboards */}
                            <Route path="/admin/dashboard" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
                            <Route path="/librarian/dashboard" element={<ProtectedRoute allowedRoles={['librarian', 'admin']}><LibrarianDashboard /></ProtectedRoute>} />
                            <Route path="/assigned-staff/dashboard" element={<ProtectedRoute allowedRoles={['librarian', 'admin']}><AssignedStaffDashboard /></ProtectedRoute>} />
                            <Route path="/digital-officer/dashboard" element={<ProtectedRoute allowedRoles={['digital_officer', 'admin']}><DigitalOfficerDashboard /></ProtectedRoute>} />
                            <Route path="/staff/dashboard" element={<ProtectedRoute allowedRoles={['academic_staff', 'admin']}><Dashboard /></ProtectedRoute>} />
                            <Route path="/student/dashboard" element={<ProtectedRoute allowedRoles={['student', 'guest', 'admin']}><StudentDashboard /></ProtectedRoute>} />
                            <Route path="/dashboard" element={<ProtectedRoute><RoleDashboard /></ProtectedRoute>} />
                            
                            {/* Books & Locations */}
                            <Route path="/books/manage" element={<ProtectedRoute allowedRoles={['librarian', 'admin']} requiredModule="book_management"><BookManagement /></ProtectedRoute>} />
                            <Route path="/books" element={<ProtectedRoute><BookList /></ProtectedRoute>} />
                            <Route path="/books/:id" element={<ProtectedRoute><BookDetails /></ProtectedRoute>} />
                            <Route path="/shelves" element={<ProtectedRoute allowedRoles={['librarian', 'admin']} requiredModule="shelving"><ShelfManagement /></ProtectedRoute>} />
                            <Route path="/locations" element={<ProtectedRoute allowedRoles={['librarian', 'admin']} requiredModule="shelving"><LocationManager /></ProtectedRoute>} />
                            
                            {/* Borrowing */}
                            <Route path="/borrowings" element={<ProtectedRoute><BorrowHistory /></ProtectedRoute>} />
                            <Route path="/borrowings/all" element={<ProtectedRoute allowedRoles={['librarian', 'admin']} requiredModule="circulation"><BorrowingRecordsPage /></ProtectedRoute>} />
                            
                            {/* Fines & Payments */}
                            <Route path="/fines" element={<ProtectedRoute allowedRoles={['student', 'academic_staff', 'digital_officer', 'admin', 'librarian']} requiredPermission="fines.view"><FineManagement /></ProtectedRoute>} />
                            <Route path="/payment-result" element={<ProtectedRoute><PaymentResult /></ProtectedRoute>} />
                            
                            {/* Misc */}
                            <Route path="/recommendations" element={<ProtectedRoute><Recommendations /></ProtectedRoute>} />
                            <Route path="/digital" element={<ProtectedRoute><DigitalResources /></ProtectedRoute>} />

                            <Route path="/reports" element={<ProtectedRoute allowedRoles={['student', 'academic_staff', 'digital_officer', 'librarian', 'admin']} requiredModule="reports"><Reports /></ProtectedRoute>} />
                            <Route path="/profile" element={<ProtectedRoute><UserProfile /></ProtectedRoute>} />
                            <Route path="/change-password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
                            <Route path="/users" element={<ProtectedRoute allowedRoles={['admin', 'librarian']}><UserManagement /></ProtectedRoute>} />
                            <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
                            
                            {/* Admin Panels */}
                            <Route path="/admin/backups" element={<Navigate to="/admin/backups/history" replace />} />
                            <Route path="/admin/backups/create" element={<ProtectedRoute allowedRoles={['admin']}><BackupManagement view="create" /></ProtectedRoute>} />
                            <Route path="/admin/backups/history" element={<ProtectedRoute allowedRoles={['admin']}><BackupManagement view="history" /></ProtectedRoute>} />
                            <Route path="/admin/restores" element={<ProtectedRoute allowedRoles={['admin']}><RestoreLogs /></ProtectedRoute>} />
                            <Route path="/admin/settings" element={<ProtectedRoute allowedRoles={['admin']}><SystemSettings /></ProtectedRoute>} />
                            <Route path="/admin/audit" element={<ProtectedRoute allowedRoles={['admin']}><AuditLogs /></ProtectedRoute>} />
                            <Route path="/admin/rbac" element={<ProtectedRoute allowedRoles={['admin']} requiredPermission="admin_panel.manage"><RbacStudioPage /></ProtectedRoute>} />

                            {/* Dynamic No-Code Workspaces & Pages */}
                            <Route path="/workspace" element={<ProtectedRoute><DynamicDashboardPage /></ProtectedRoute>} />
                            <Route path="/workspace/:slug" element={<ProtectedRoute><DynamicDashboardPage /></ProtectedRoute>} />
                            <Route path="/p/:slug" element={<ProtectedRoute><DynamicCustomPage /></ProtectedRoute>} />
                            
                            {/* Fallback */}
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                        </Suspense>
                    </main>
                </div>
                <Footer
                    showSidebar={showSidebar}
                    sidebarExpanded={sidebarExpanded}
                />
            </div>
            <ToastContainer position="top-right" autoClose={3000} />
        </>
    );
}
export default App;