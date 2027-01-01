
import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import { useRbac } from '../../context/RbacContext';
import './AdminSidebar.css';

function AdminSidebar({ user, expanded, onToggle }) {
    const { logout } = useAuth();
    const navigate = useNavigate();
    const { t } = useLanguage();
    const { unreadCount } = useNotifications();
    const {
        roles: rbacRoles,
        dashboards: rbacDashboards,
        default_dashboard: defaultRbacDashboard,
        pages: rbacPages,
        navigation: rbacNavigation,
        hasPermission,
        hasAnyPermission,
    } = useRbac();
    const [openGroup, setOpenGroup] = useState(null);

    const rbacRoleSlugs = rbacRoles.map((r) => r.slug);
    const hasCustomRbac = rbacRoleSlugs.length > 0;
    const role = hasCustomRbac ? rbacRoleSlugs[0] : user?.role;
    const hasRole = (slug) =>
        hasCustomRbac ? rbacRoleSlugs.includes(slug) : user?.role === slug;

    const isUnrestrictedLibrarian = hasRole('librarian');

    const roleDashboardMap = {
        admin: '/admin/dashboard',
        librarian: '/librarian/dashboard',
        student: '/student/dashboard',
        academic_staff: '/staff/dashboard',
        digital_officer: '/digital-officer/dashboard',
        guest: '/student/dashboard',
    };

    const dashboardPath =
        (defaultRbacDashboard?.slug && `/workspace/${defaultRbacDashboard.slug}`) ||
        roleDashboardMap[role] ||
        roleDashboardMap[user?.role] ||
        '/';

    const toggleGroup = (group) => {
        if (!expanded) {
            onToggle();
            setOpenGroup(group);
            return;
        }
        setOpenGroup((previous) =>
            previous === group ? null : group
        );
    };

    const handleItemNavigate = () => {
        if (expanded && typeof window !== 'undefined' && window.innerWidth < 992) {
            onToggle();
        }
    };

    const Item = ({ to, icon, label, children, badge }) => (
        <NavLink
            to={to}
            end
            onClick={handleItemNavigate}
            title={!expanded ? (label || (typeof children === 'string' ? children : undefined)) : undefined}
            className={({ isActive }) =>
                `sidebar-link ${isActive ? 'active' : ''}`
            }
        >
            <span className="sidebar-icon-wrap">
                <i className={`bi ${icon}`} />
                {!expanded && badge > 0 && <span className="sidebar-dot-badge" />}
            </span>
            {expanded && <span className="sidebar-link-label">{children}</span>}
            {expanded && badge > 0 && (
                <span className="badge bg-danger ms-auto rounded-pill">
                    {badge > 99 ? '99+' : badge}
                </span>
            )}
        </NavLink>
    );

    const Group = ({ id, icon, title, children }) => (
        <div className="sidebar-group">
            <button
                type="button"
                title={!expanded ? title : undefined}
                className={`sidebar-group-button ${
                    expanded && openGroup === id ? 'group-open' : ''
                }`}
                onClick={() => toggleGroup(id)}
                aria-expanded={expanded && openGroup === id}
            >
                <span className="sidebar-icon-wrap">
                    <i className={`bi ${icon}`} />
                </span>
                {expanded && <span className="sidebar-link-label">{title}</span>}

                {expanded && (
                    <i
                        className={`bi ms-auto sidebar-chevron ${
                            openGroup === id
                                ? 'bi-chevron-up'
                                : 'bi-chevron-down'
                        }`}
                    />
                )}
            </button>

            {expanded && openGroup === id && (
                <div className="sidebar-submenu">
                    {children}
                </div>
            )}
        </div>
    );

    return (
        <>
        {expanded && (
            <div
                className="sidebar-overlay"
                onClick={onToggle}
                aria-hidden="true"
            />
        )}
        <aside
            className={`admin-sidebar ${
                expanded ? 'expanded' : 'collapsed'
            }`}
        >
            {/* Fixed sidebar header */}
            <div className="sidebar-header">
                <button
                    type="button"
                    className="sidebar-toggle"
                    onClick={onToggle}
                    aria-label={
                        expanded
                            ? 'Close navigation menu'
                            : 'Open navigation menu'
                    }
                    title={expanded ? 'Close menu' : 'Open menu'}
                >
                    <i
                        className={`bi ${
                            expanded ? 'bi-x-lg' : 'bi-list'
                        }`}
                    />
                </button>

                {expanded && (
                    <span className="sidebar-title">
                        NAVIGATION MENU
                    </span>
                )}
            </div>

            {/* Scrollable navigation area (icon rail when collapsed, full menu when expanded) */}
            <nav className="sidebar-navigation">
                {expanded && (
                    <div className="sidebar-section-title">
                        MAIN MENU
                    </div>
                )}

                        <Item
                            to={dashboardPath}
                            icon="bi-speedometer2"
                        >
                            Dashboard
                        </Item>

                        {(rbacDashboards.length > 0 || rbacPages.length > 0 || rbacNavigation.length > 0) && (
                            <Group
                                id="dynamic-workspaces"
                                icon="bi-layout-wtf"
                                title="My Workspaces"
                            >
                                {rbacDashboards.map((d) => (
                                    <Item
                                        key={`dash-${d.id}`}
                                        to={`/workspace/${d.slug}`}
                                        icon="bi-speedometer"
                                    >
                                        {d.name}
                                    </Item>
                                ))}
                                {rbacPages.map((p) => (
                                    <Item
                                        key={`page-${p.id}`}
                                        to={`/p/${p.slug}`}
                                        icon="bi-file-earmark-text"
                                    >
                                        {p.title}
                                    </Item>
                                ))}
                                {rbacNavigation.map((n) => (
                                    <Item
                                        key={`nav-${n.id}`}
                                        to={n.path}
                                        icon={n.icon || 'bi-link-45deg'}
                                    >
                                        {n.label}
                                    </Item>
                                ))}
                            </Group>
                        )}

                        {/* Books */}
                        {(hasRole('admin') || isUnrestrictedLibrarian || hasPermission('books.manage')) && (
                            <Group
                                id="books"
                                icon="bi-book"
                                title="Books"
                            >
                                <Item
                                    to="/books"
                                    icon="bi-list-ul"
                                >
                                    Browse Books
                                </Item>

                                <Item
                                    to="/books/manage"
                                    icon="bi-pencil-square"
                                >
                                    Manage Books
                                </Item>
                            </Group>
                        )}

                        {!(hasRole('admin') || isUnrestrictedLibrarian || hasPermission('books.manage')) &&
                            (!hasCustomRbac || hasPermission('books.view')) && (
                            <Item to="/books" icon="bi-book">
                                Books
                            </Item>
                        )}

                        {/* Borrowings */}
                        {((!hasCustomRbac && (
                            role === 'student' ||
                            role === 'academic_staff' ||
                            role === 'digital_officer' ||
                            role === 'librarian' ||
                            role === 'admin'
                        )) || hasAnyPermission(['borrowing.view', 'borrowing.manage'])) && (
                            <Group
                                id="borrowing"
                                icon="bi-arrow-left-right"
                                title="Borrowings"
                            >
                                <Item
                                    to="/borrowings"
                                    icon="bi-clock-history"
                                >
                                    My Borrowings
                                </Item>

                                {(hasRole('admin') || isUnrestrictedLibrarian || hasPermission('borrowing.manage')) && (
                                    <Item
                                        to="/borrowings/all"
                                        icon="bi-collection"
                                    >
                                        All Borrowings
                                    </Item>
                                )}
                            </Group>
                        )}

                        {/* Recommendations */}
                        {role !== 'guest' && (
                            <Item
                                to="/recommendations"
                                icon="bi-stars"
                            >
                                Recommendations
                            </Item>
                        )}

                        {/* Digital Resources */}
                        {(!hasCustomRbac || hasPermission('digital_resources.view')) && (
                            <Item
                                to="/digital"
                                icon="bi-file-earmark-pdf"
                            >
                                Digital Resources
                            </Item>
                        )}

                        {hasRole('digital_officer') && (
                            <Item
                                to="/digital-officer/dashboard"
                                icon="bi-hdd-stack"
                            >
                                Digital Management
                            </Item>
                        )}

                        {/* Reports */}
                        {((!hasCustomRbac && [
                            'student',
                            'academic_staff',
                            'digital_officer',
                            'admin',
                        ].includes(role)) || isUnrestrictedLibrarian || hasPermission('reports.view')) && (
                            <Item to="/reports" icon="bi-bar-chart">
                                Reports
                            </Item>
                        )}

                        {/* Fines */}
                        {((!hasCustomRbac && role !== 'guest') ||
                            hasAnyPermission(['fines.view', 'fines.manage', 'fines.approve'])) && (
                            <Item
                                to="/fines"
                                icon="bi-cash-coin"
                            >
                                Fine Management
                            </Item>
                        )}

                        {/* Users */}
                        {(hasRole('admin') || isUnrestrictedLibrarian || hasPermission('users.manage')) && (
                            <Item to="/users" icon="bi-people">
                                Manage Users
                            </Item>
                        )}

                        {/* Admin-only features */}
                        {hasRole('admin') && (
                            <>
                                <div className="sidebar-divider" />

                                {expanded && (
                                    <div className="sidebar-section-title">
                                        ADMINISTRATION
                                    </div>
                                )}

                                <Group
                                    id="backup"
                                    icon="bi-database"
                                    title="Backup & Restore"
                                >
                                    <Item
                                        to="/admin/backups/create"
                                        icon="bi-cloud-arrow-up"
                                    >
                                        Create Backup
                                    </Item>

                                    <Item
                                        to="/admin/backups/history"
                                        icon="bi-clock-history"
                                    >
                                        Backup History
                                    </Item>

                                    <Item
                                        to="/admin/restores"
                                        icon="bi-arrow-counterclockwise"
                                    >
                                        Restore History
                                    </Item>
                                </Group>

                                <Item
                                    to="/admin/settings"
                                    icon="bi-gear"
                                >
                                    System Settings
                                </Item>

                                <Item
                                    to="/admin/audit"
                                    icon="bi-journal-text"
                                >
                                    Audit Logs
                                </Item>

                                {(role === 'admin' || hasPermission('admin_panel.manage')) && (
                                    <Item
                                        to="/admin/rbac"
                                        icon="bi-shield-lock"
                                    >
                                        RBAC &amp; Studio
                                    </Item>
                                )}
                            </>
                        )}

                        <div className="sidebar-divider" />

                        {expanded && (
                            <div className="sidebar-section-title">
                                MY ACCOUNT
                            </div>
                        )}

                        {role !== 'guest' && (
                            <>
                                <Item
                                    to="/notifications"
                                    icon="bi-bell"
                                    label={t('nav.notifications')}
                                    badge={unreadCount}
                                >
                                    {t('nav.notifications')}
                                </Item>

                                <Item
                                    to="/profile"
                                    icon="bi-person-circle"
                                >
                                    My Profile
                                </Item>

                                <Item
                                    to="/change-password"
                                    icon="bi-shield-lock"
                                >
                                    Change Password
                                </Item>
                            </>
                        )}

                        <button
                            type="button"
                            className="sidebar-link sidebar-logout-link"
                            title={!expanded ? t('nav.logout') : undefined}
                            onClick={() => {
                                handleItemNavigate();
                                logout();
                                navigate('/login');
                            }}
                        >
                            <span className="sidebar-icon-wrap">
                                <i className="bi bi-box-arrow-right" />
                            </span>
                            {expanded && (
                                <span className="sidebar-link-label">
                                    {t('nav.logout')}
                                </span>
                            )}
                        </button>
                    </nav>

                    {/* Fixed bottom user section - outside nav */}
                    <div
                        className="sidebar-user"
                        title={!expanded ? role?.replace('_', ' ').toUpperCase() : undefined}
                    >
                        <span className="sidebar-user-avatar">
                            <i className="bi bi-person-badge" />
                        </span>

                        {expanded && (
                            <div className="sidebar-user-meta">
                                <span className="sidebar-user-name">
                                    {user?.first_name || user?.username}
                                </span>
                                <span className="sidebar-user-role">
                                    {role?.replace('_', ' ').toUpperCase()}
                                </span>
                            </div>
                        )}
                    </div>
        </aside>
        </>
    );
}

export default AdminSidebar;
