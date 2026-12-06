import React, { useState } from 'react';
import { Link } from 'react-router-dom';

const AdminFeatures = () => {
    const [open, setOpen] = useState(null);
    const toggle = (section) => setOpen((current) => current === section ? null : section);

    const featureGroups = [
        {
            id: 'user-management',
            title: 'User & Access Control',
            description: 'Manage users and system access',
            icon: 'bi-people-fill',
            links: [
                { to: '/admin/rbac', label: 'Dynamic RBAC & No-Code Studio', icon: 'bi-shield-lock' },
                { to: '/users', label: 'User Management', icon: 'bi-person-gear' },
                { to: '/admin/audit', label: 'Audit Logs & IP Tracking', icon: 'bi-shield-check' },
            ],
        },
        {
            id: 'system-admin',
            title: 'System & Database',
            description: 'Backups, restores, and configurations',
            icon: 'bi-hdd-stack-fill',
            links: [
                { to: '/admin/backups', label: 'Database Backups', icon: 'bi-database-fill-down' },
                { to: '/admin/restores', label: 'Restore Management', icon: 'bi-arrow-counterclockwise' },
                { to: '/admin/settings', label: 'System Settings', icon: 'bi-gear-fill' },
            ],
        },
        {
            id: 'library-ops',
            title: 'Library Operations',
            description: 'Manage fines, books, and borrowing',
            icon: 'bi-journal-bookmark-fill',
            links: [
                { to: '/fines', label: 'Fine Management', icon: 'bi-cash-coin' },
                { to: '/borrowings/all', label: 'All Borrowings', icon: 'bi-arrow-left-right' },
                { to: '/books/manage', label: 'Manage Books', icon: 'bi-book-half' },
                { to: '/locations', label: 'Sections & Shelves Setup', icon: 'bi-geo-alt' }, // 👈 NEW
                { to: '/shelves', label: 'Layout Analytics & Charts', icon: 'bi-bar-chart-steps' }, // 👈 NEW
            ],
        },
        {
            id: 'reports',
            title: 'Reports & Analytics',
            description: 'Explore library reports and insights',
            icon: 'bi-graph-up-arrow',
            links: [
                { to: '/reports', label: 'Visual Reports & Charts', icon: 'bi-file-earmark-bar-graph' },
            ],
        },
    ];

    return (
        <section className="admin-features-section mt-4">
            <div className="admin-section-heading mb-3">
                <h4 className="fw-bold">Administration Tools</h4>
                <p className="text-muted">Access system management, operations, and monitoring features</p>
            </div>

            <div className="admin-feature-grid">
                {featureGroups.map((group) => {
                    const isOpen = open === group.id;
                    return (
                        <article className={`admin-feature-card ${isOpen ? 'feature-open' : ''}`} key={group.id}>
                            <button className="admin-feature-toggle" onClick={() => toggle(group.id)}>
                                <span className="admin-feature-icon"><i className={`bi ${group.icon}`} /></span>
                                <span className="admin-feature-info">
                                    <strong>{group.title}</strong>
                                    <small>{group.description}</small>
                                </span>
                                <span className="admin-feature-chevron">
                                    <i className={`bi ${isOpen ? 'bi-chevron-up' : 'bi-chevron-down'}`} />
                                </span>
                            </button>

                            {isOpen && (
                                <div className="admin-feature-links">
                                    {group.links.map((link) => (
                                        <Link key={link.to} to={link.to} className="admin-feature-link">
                                            <i className={`bi ${link.icon}`} />
                                            <span>{link.label}</span>
                                            <i className="bi bi-arrow-up-right ms-auto" />
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </article>
                    );
                })}
            </div>
        </section>
    );
};

export default AdminFeatures;