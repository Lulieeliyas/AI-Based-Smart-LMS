
import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import externalDashboardService from '../../services/externalDashboardService';
import './AdminSidebar.css';

function AdminSidebar({ user, expanded, onToggle }) {
    const [openGroup, setOpenGroup] = useState(null);
    const [extInfo, setExtInfo] = useState({
        dashboards: [],
        default_external_dashboard: null,
        restrict_main_librarian: false,
    });

    const role = user?.role;

    useEffect(() => {
        if (!user || role === 'guest') return;
        let mounted = true;
        externalDashboardService
            .getMyExternalDashboards()
            .then((res) => {
                if (mounted && res.data) {
                    setExtInfo(res.data);
                }
            })
            .catch(() => {});
        return () => {
            mounted = false;
        };
    }, [user, role]);

    const externalDashboards = extInfo.dashboards || [];
    const restrictMainLibrarian = Boolean(extInfo.restrict_main_librarian && role !== 'admin');
    const isUnrestrictedLibrarian = role === 'librarian' && !restrictMainLibrarian;

    const dashboardPath =
        (role !== 'admin' && extInfo.default_external_dashboard?.external_url) ||
        {
            admin: '/admin/dashboard',
            librarian: '/librarian/dashboard',
            student: '/student/dashboard',
            academic_staff: '/staff/dashboard',
            digital_officer: '/digital-officer/dashboard',
            guest: '/student/dashboard',
        }[role] ||
        '/';

    const toggleGroup = (group) => {
        setOpenGroup((previous) =>
            previous === group ? null : group
        );
    };

    const Item = ({ to, icon, children }) => (
        <NavLink
            to={to}
            end
            className={({ isActive }) =>
                `sidebar-link ${isActive ? 'active' : ''}`
            }
        >
            <i className={`bi ${icon}`}></i>
            <span>{children}</span>
        </NavLink>
    );

    const Group = ({ id, icon, title, children }) => (
        <div className="sidebar-group">
            <button
                type="button"
                className={`sidebar-group-button ${
                    openGroup === id ? 'group-open' : ''
                }`}
                onClick={() => toggleGroup(id)}
                aria-expanded={openGroup === id}
            >
                <i className={`bi ${icon}`} />
                <span>{title}</span>

                <i
                    className={`bi ms-auto ${
                        openGroup === id
                            ? 'bi-chevron-up'
                            : 'bi-chevron-down'
                    }`}
                />
            </button>

            {openGroup === id && (
                <div className="sidebar-submenu">
                    {children}
                </div>
            )}
        </div>
    );

    return (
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

            {/* Scrollable navigation area */}
            {expanded && (
                <>
                    <nav className="sidebar-navigation">
                        <div className="sidebar-section-title">
                            MAIN MENU
                        </div>

                        <Item
                            to={dashboardPath}
                            icon="bi-speedometer2"
                        >
                            Dashboard
                        </Item>

                        {externalDashboards.length > 0 && (
                            <Group
                                id="external-dashboards"
                                icon="bi-window-stack"
                                title="External Dashboards"
                            >
                                {externalDashboards.map((d) => (
                                    <Item
                                        key={d.id || d.slug}
                                        to={d.external_url || `/external-dashboard/${d.slug}`}
                                        icon="bi-grid-1x2"
                                    >
                                        {d.name}
                                    </Item>
                                ))}
                            </Group>
                        )}

                        {/* Books */}
                        {(role === 'admin' || isUnrestrictedLibrarian) && (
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

                        {(role === 'student' ||
                            role === 'academic_staff' ||
                            role === 'guest' ||
                            role === 'digital_officer' ||
                            (role === 'librarian' && restrictMainLibrarian)) && (
                            <Item to="/books" icon="bi-book">
                                Books
                            </Item>
                        )}

                        {/* Borrowings */}
                        {(role === 'student' ||
                            role === 'academic_staff' ||
                            role === 'librarian' ||
                            role === 'admin') && (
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

                                {(role === 'admin' || isUnrestrictedLibrarian) && (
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
                        <Item
                            to="/digital"
                            icon="bi-file-earmark-pdf"
                        >
                            Digital Resources
                        </Item>

                        {role === 'digital_officer' && (
                            <Item
                                to="/digital-officer/dashboard"
                                icon="bi-hdd-stack"
                            >
                                Digital Management
                            </Item>
                        )}

                        {/* Reports */}
                        {([
                            'student',
                            'academic_staff',
                            'digital_officer',
                            'admin',
                        ].includes(role) || isUnrestrictedLibrarian) && (
                            <Item to="/reports" icon="bi-bar-chart">
                                Reports
                            </Item>
                        )}

                        {/* Fines */}
                        {role !== 'guest' && (
                            <Item
                                to="/fines"
                                icon="bi-cash-coin"
                            >
                                Fine Management
                            </Item>
                        )}

                        {/* Users */}
                        {(role === 'admin' || isUnrestrictedLibrarian) && (
                            <Item to="/users" icon="bi-people">
                                Manage Users
                            </Item>
                        )}

                        {/* Admin-only features */}
                        {role === 'admin' && (
                            <>
                                <div className="sidebar-divider" />

                                <div className="sidebar-section-title">
                                    ADMINISTRATION
                                </div>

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
                            </>
                        )}

                        <div className="sidebar-divider" />

                        <div className="sidebar-section-title">
                            MY ACCOUNT
                        </div>

                        {role !== 'guest' && (
                            <>
                                <Item
                                    to="/notifications"
                                    icon="bi-bell"
                                >
                                    Notifications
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
                    </nav>

                    {/* Fixed bottom user section - outside nav */}
                    <div className="sidebar-user">
                        <i className="bi bi-person-badge" />

                        <span>
                            {role?.replace('_', ' ').toUpperCase()}
                        </span>
                    </div>
                </>
            )}
        </aside>
    );
}

export default AdminSidebar;
