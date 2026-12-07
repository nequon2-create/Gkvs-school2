import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    Home,
    Calendar,
    Users,
    UserCheck,
    ClipboardList,
    FileText,
    GraduationCap,
    Award,
    CreditCard,
    Settings,
    BookOpen,
    BookMarked,
    CalendarDays,
    TrendingUp,
    Trophy,
    Menu,
    X,
} from 'lucide-react';
import './Sidebar.css';

interface NavItem {
    icon: React.ReactElement;
    label: string;
    path: string;
    matchPrefixes?: string[];
}

interface NavGroup {
    title: string;
    items: NavItem[];
}

const navigationGroups: NavGroup[] = [
    {
        title: 'Overview',
        items: [
            { icon: <Home size={18} strokeWidth={2} />, label: 'Dashboard', path: '/dashboard' },
        ],
    },
    {
        title: 'People',
        items: [
            { icon: <Users size={18} strokeWidth={2} />, label: 'Students', path: '/students' },
            { icon: <GraduationCap size={18} strokeWidth={2} />, label: 'Teachers', path: '/teachers' },
            { icon: <UserCheck size={18} strokeWidth={2} />, label: 'Create Profile', path: '/create-profile' },
        ],
    },
    {
        title: 'Academics',
        items: [
            { icon: <Calendar size={18} strokeWidth={2} />, label: 'Academic Years', path: '/academic-years' },
            { icon: <BookOpen size={18} strokeWidth={2} />, label: 'Classes', path: '/classes' },
            { icon: <BookMarked size={18} strokeWidth={2} />, label: 'Subjects', path: '/subjects' },
            { icon: <ClipboardList size={18} strokeWidth={2} />, label: 'Attendance', path: '/attendance' },
            { icon: <BookOpen size={18} strokeWidth={2} />, label: 'Homework', path: '/homework' },
            { icon: <FileText size={18} strokeWidth={2} />, label: 'Exams', path: '/exams' },
            { icon: <FileText size={18} strokeWidth={2} />, label: 'Marks', path: '/marks' },
            { icon: <Trophy size={18} strokeWidth={2} />, label: 'Leaderboard', path: '/leaderboard' },
            { icon: <TrendingUp size={18} strokeWidth={2} />, label: 'Promotions', path: '/promotions' },
        ],
    },
    {
        title: 'Operations',
        items: [
            { icon: <Award size={18} strokeWidth={2} />, label: 'Certification', path: '/certification' },
            {
                icon: <CreditCard size={18} strokeWidth={2} />,
                label: 'Billing',
                path: '/billing',
                matchPrefixes: ['/set-fees', '/create-receipt', '/fee-reports'],
            },
            { icon: <CalendarDays size={18} strokeWidth={2} />, label: 'Events & Calendar', path: '/events' },
            { icon: <Settings size={18} strokeWidth={2} />, label: 'Settings', path: '/settings' },
        ],
    },
];

export function Sidebar() {
    const navigate = useNavigate();
    const location = useLocation();
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => {
        setMobileOpen(false);
    }, [location.pathname]);

    useEffect(() => {
        if (!mobileOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setMobileOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [mobileOpen]);

    const isActive = (item: NavItem) => {
        if (location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)) {
            return true;
        }
        return Boolean(
            item.matchPrefixes?.some(
                (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
            )
        );
    };

    const currentItem = navigationGroups
        .flatMap((g) => g.items)
        .find((item) => isActive(item));

    const handleNavigate = (path: string) => {
        navigate(path);
        setMobileOpen(false);
    };

    return (
        <>
            {/* Mobile Translucent Top Navigation Bar */}
            <header className="mobile-glass-topbar no-print" aria-label="Mobile Navigation Bar">
                <button
                    type="button"
                    className="mobile-menu-trigger"
                    onClick={() => setMobileOpen((prev) => !prev)}
                    aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
                    aria-expanded={mobileOpen}
                >
                    {mobileOpen ? <X size={20} /> : <Menu size={20} />}
                </button>
                <div className="mobile-topbar-brand" onClick={() => handleNavigate('/dashboard')}>
                    <img src="/logo.jpeg" alt="School Crest" className="mobile-topbar-logo" />
                    <div className="mobile-topbar-titles">
                        <span className="mobile-topbar-school">GKVS Admin</span>
                        {currentItem && <span className="mobile-topbar-route">{currentItem.label}</span>}
                    </div>
                </div>
            </header>

            {/* Dimming Scrim for Mobile Drawer */}
            {mobileOpen && (
                <div
                    className="sidebar-scrim no-print"
                    onClick={() => setMobileOpen(false)}
                    aria-hidden="true"
                />
            )}

            <aside className={`sidebar no-print ${mobileOpen ? 'open' : ''}`} aria-label="Main Navigation">
                <div className="sidebar-header">
                    <div className="logo-container" onClick={() => handleNavigate('/dashboard')}>
                        <img
                            src="/logo.jpeg"
                            alt="School Logo"
                            className="sidebar-logo"
                        />
                        <div className="school-info">
                            <h2 className="school-name">Grameen Krida vasati shale sharan sirasagi</h2>
                            <span className="school-badge">Admin Workspace</span>
                        </div>
                    </div>
                </div>

                <nav className="sidebar-nav">
                    {navigationGroups.map((group) => (
                        <div key={group.title} className="nav-section">
                            <div className="nav-section-title">{group.title}</div>
                            <div className="nav-section-list">
                                {group.items.map((item) => {
                                    const active = isActive(item);
                                    return (
                                        <button
                                            key={item.path}
                                            type="button"
                                            className={`nav-item ${active ? 'active' : ''}`}
                                            aria-current={active ? 'page' : undefined}
                                            onClick={() => handleNavigate(item.path)}
                                        >
                                            <span className="nav-icon">{item.icon}</span>
                                            <span className="nav-label">{item.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="sidebar-footer">
                    <a
                        href="https://nequon.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sidebar-nequon-link"
                    >
                        <img src="/nequon_logo.jpg" alt="Nequon Logo" className="sidebar-nequon-logo" />
                        <span className="sidebar-nequon-text">Powered by Nequon</span>
                    </a>
                </div>
            </aside>
        </>
    );
}
