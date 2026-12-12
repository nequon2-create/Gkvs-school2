import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getWebCache, setWebCache } from '../utils/webDataCache';
import { EditSchoolModal } from '../components/settings/EditSchoolModal';
import { UploadLogoModal } from '../components/settings/UploadLogoModal';
import { ChangePasswordModal } from '../components/settings/ChangePasswordModal';
import { ManageCalendarModal } from '../components/settings/ManageCalendarModal';

interface StorageUsage {
    database: { used: number; total: number; percentage: number };
    fileStorage: { used: number; total: number; percentage: number };
}

export function SettingsPage() {
    const navigate = useNavigate();
    const [darkMode, setDarkMode] = useState(false);
    const [user, setUser] = useState<any>(null);
    const [storageUsage, setStorageUsage] = useState<StorageUsage>({
        database: { used: 0, total: 500, percentage: 0 },
        fileStorage: { used: 0, total: 1024, percentage: 0 },
    });
    const [emailNotifications, setEmailNotifications] = useState(true);
    const [absenceAlerts, setAbsenceAlerts] = useState(true);
    const [loading, setLoading] = useState(true);

    // Exclusive Modal & Toast States
    const [activeModal, setActiveModal] = useState<'none' | 'editSchool' | 'uploadLogo' | 'changePassword' | 'manageCalendar' | 'twoFactor' | 'backup' | 'exportConfirm' | 'logoutConfirm'>('none');
    const [exportingData, setExportingData] = useState(false);
    const [settingsToast, setSettingsToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    useEffect(() => {
        if (!settingsToast) return;
        const t = window.setTimeout(() => setSettingsToast(null), 3500);
        return () => window.clearTimeout(t);
    }, [settingsToast]);

    useEffect(() => {
        fetchUserData();
        fetchStorageUsage();
    }, []);

    const fetchUserData = async () => {
        try {
            const {
                data: { user },
            } = await supabase.auth.getUser();
            setUser(user);
            console.log('✅ User loaded:', user?.email);

            if (user?.id) {
                // Note: users table only has: id, email, role, created_at, updated_at, full_name, phone
                // email_notifications and absence_alerts are local preferences only
            }
        } catch (err) {
            console.error('Error fetching user:', err);
        } finally {
            setLoading(false);
        }
    };

    const handleToggleEmailNotifications = async () => {
        const newValue = !emailNotifications;
        setEmailNotifications(newValue);
        // Note: users table has no email_notifications column - preference is local only
    };

    const handleToggleAbsenceAlerts = async () => {
        const newValue = !absenceAlerts;
        setAbsenceAlerts(newValue);
        // Note: users table has no absence_alerts column - preference is local only
    };

    const fetchStorageUsage = async () => {
        try {
            const cached = getWebCache<StorageUsage>('settings_storage_usage', 5 * 60 * 1000);
            if (cached) {
                setStorageUsage(cached);
                return;
            }

            // Get real database usage
            const { count: studentCount } = await supabase
                .from('students')
                .select('*', { count: 'exact', head: true });

            const { count: marksCount } = await supabase
                .from('marks')
                .select('*', { count: 'exact', head: true });

            const { count: attendanceCount } = await supabase
                .from('student_attendance')
                .select('*', { count: 'exact', head: true });

            // Estimate database size (rough calculation: 1KB per record)
            const totalRecords = (studentCount || 0) + (marksCount || 0) + (attendanceCount || 0);
            const estimatedDbSize = (totalRecords * 0.001); // KB to MB
            const dbPercentage = Math.min((estimatedDbSize / 500) * 100, 100);

            // Get file storage from Supabase
            let totalFileSize = 0;
            try {
                const buckets = ['student-photos', 'teacher-photos'];
                for (const bucket of buckets) {
                    const { data: files } = await supabase.storage.from(bucket).list();
                    if (files) {
                        totalFileSize += files.length * 0.5; // Assume 0.5MB per file
                    }
                }
            } catch (err) {
                console.log('Storage buckets might not exist yet');
            }

            const filePercentage = (totalFileSize / 1024) * 100;

            const nextUsage: StorageUsage = {
                database: {
                    used: Math.round(estimatedDbSize),
                    total: 500,
                    percentage: Math.round(dbPercentage),
                },
                fileStorage: {
                    used: Math.round(totalFileSize),
                    total: 1024,
                    percentage: Math.round(filePercentage),
                },
            };
            setStorageUsage(nextUsage);
            setWebCache('settings_storage_usage', nextUsage);

            console.log('✅ Storage usage updated');
        } catch (err) {
            console.error('Error fetching storage:', err);
        }
    };

    const handleManageCalendar = () => {
        setActiveModal('manageCalendar');
    };

    const handleExportData = () => {
        setActiveModal('exportConfirm');
    };

    const executeExportData = async () => {
        try {
            setExportingData(true);

            const fetchAllRows = async (table: 'students' | 'teachers', columns: string) => {
                const pageSize = 500;
                const allRows: any[] = [];
                let from = 0;
                while (true) {
                    const { data, error } = await supabase
                        .from(table)
                        .select(columns)
                        .range(from, from + pageSize - 1);
                    if (error) throw error;
                    if (!data || data.length === 0) break;
                    allRows.push(...data);
                    if (data.length < pageSize) break;
                    from += pageSize;
                }
                return allRows;
            };

            const [students, teachers] = await Promise.all([
                fetchAllRows(
                    'students',
                    'id,registration_number,full_name,date_of_birth,gender,class_id,section,roll_number,parent_name,parent_phone,parent_email,address,academic_year_id,is_active,login_id,created_at'
                ),
                fetchAllRows(
                    'teachers',
                    'id,registration_number,full_name,phone,email,subjects,doj,qualification,gender,date_of_birth,address,login_id,created_at'
                ),
            ]);

            let csvContent = "data:text/csv;charset=utf-8,";

            csvContent += "--- STUDENTS ---\n";
            if (students && students.length > 0) {
                const studentHeaders = Object.keys(students[0]).join(",");
                csvContent += studentHeaders + "\n";
                students.forEach(row => {
                    const values = Object.values(row).map(val => typeof val === 'string' ? `"${val.replace(/"/g, '""')}"` : val);
                    csvContent += values.join(",") + "\n";
                });
            } else {
                csvContent += "No student records found.\n";
            }

            csvContent += "\n--- TEACHERS ---\n";
            if (teachers && teachers.length > 0) {
                const teacherHeaders = Object.keys(teachers[0]).join(",");
                csvContent += teacherHeaders + "\n";
                teachers.forEach(row => {
                    const values = Object.values(row).map(val => typeof val === 'string' ? `"${val.replace(/"/g, '""')}"` : val);
                    csvContent += values.join(",") + "\n";
                });
            } else {
                csvContent += "No teacher records found.\n";
            }

            const encodedUri = encodeURI(csvContent);
            const link = document.createElement("a");
            link.setAttribute("href", encodedUri);
            link.setAttribute("download", `school_data_export_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            setActiveModal('none');
            setSettingsToast({ type: 'success', message: 'All student and teacher records exported to CSV.' });
        } catch (err: any) {
            console.error('Export error:', err);
            setSettingsToast({ type: 'error', message: 'Failed to export data: ' + err.message });
        } finally {
            setExportingData(false);
        }
    };

    const handleDatabaseBackup = () => {
        setActiveModal('backup');
    };

    const handleLogout = () => {
        setActiveModal('logoutConfirm');
    };

    const executeLogout = async () => {
        setActiveModal('none');
        await supabase.auth.signOut();
        navigate('/login');
    };

    const toggleDarkMode = () => {
        const newMode = !darkMode;
        setDarkMode(newMode);

        // Apply dark mode to body
        if (newMode) {
            document.body.classList.add('dark-mode');
        } else {
            document.body.classList.remove('dark-mode');
        }

        console.log(`🎨 Dark mode ${newMode ? 'enabled' : 'disabled'}`);
    };

    const getProgressColor = (percentage: number) => {
        if (percentage >= 90) return '#FF453A'; // Red - Critical
        if (percentage >= 75) return '#FF9F0A'; // Orange - Warning
        return '#30D158'; // Green - Healthy
    };

    const StorageBar = ({ label, used, total, unit, percentage }: any) => (
        <div style={{ marginBottom: '28px' }}>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '12px',
                }}
            >
                <span style={{ fontSize: '15px', fontWeight: '600', color: '#1D1D1F' }}>{label}</span>
                <span style={{ fontSize: '15px', fontWeight: '600', color: '#86868B' }}>
                    {used} / {total} {unit}
                </span>
            </div>

            {/* Progress Bar */}
            <div
                style={{
                    width: '100%',
                    height: '14px',
                    background: '#EFEFEF',
                    borderRadius: '7px',
                    overflow: 'hidden',
                    position: 'relative',
                    boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.1)',
                }}
            >
                <div
                    style={{
                        width: `${percentage}%`,
                        height: '100%',
                        background: getProgressColor(percentage),
                        borderRadius: '7px',
                        transition: 'width 0.5s ease',
                        boxShadow: `0 0 10px ${getProgressColor(percentage)}40`,
                    }}
                />
            </div>

            {/* Status Text */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '10px',
                }}
            >
                {percentage >= 90 && (
                    <>
                        <span style={{ fontSize: '20px' }}>⚠️</span>
                        <span
                            style={{
                                fontSize: '13px',
                                fontWeight: '700',
                                color: '#FF453A',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px',
                            }}
                        >
                            {percentage}% Used - CRITICAL
                        </span>
                    </>
                )}
                {percentage >= 75 && percentage < 90 && (
                    <>
                        <span style={{ fontSize: '18px' }}>⚡</span>
                        <span
                            style={{
                                fontSize: '13px',
                                fontWeight: '600',
                                color: '#FF9F0A',
                            }}
                        >
                            {percentage}% Used - Warning
                        </span>
                    </>
                )}
                {percentage < 75 && (
                    <>
                        <span style={{ fontSize: '18px' }}>✅</span>
                        <span
                            style={{
                                fontSize: '13px',
                                fontWeight: '500',
                                color: '#30D158',
                            }}
                        >
                            {percentage}% Used - Healthy
                        </span>
                    </>
                )}
            </div>
        </div>
    );

    if (loading) {
        return (
            <div
                style={{
                    padding: '80px 32px',
                    textAlign: 'center',
                    fontSize: '17px',
                    color: '#86868B',
                }}
            >
                Loading settings...
            </div>
        );
    }

    return (
        <div style={{ padding: '32px', maxWidth: '1200px', margin: '0 auto' }}>
            <h1
                style={{
                    fontSize: '40px',
                    fontWeight: '700',
                    color: 'var(--text-primary)',
                    marginBottom: '48px',
                }}
            >
                Settings
            </h1>

            <div style={{ display: 'grid', gap: '24px' }}>
                {/* ========================================= */}
                {/* ACCOUNT SECTION */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>👤</span> Account Information
                    </h2>

                    {/* Email */}
                    <div style={{ marginBottom: '24px' }}>
                        <div
                            style={{
                                fontSize: '13px',
                                fontWeight: '600',
                                color: '#86868B',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px',
                                marginBottom: '8px',
                            }}
                        >
                            Email Address
                        </div>
                        <div
                            style={{
                                fontSize: '19px',
                                fontWeight: '600',
                                color: 'var(--text-primary)',
                                padding: '12px 16px',
                                background: 'var(--surface-secondary)',
                                borderRadius: '12px',
                                display: 'inline-block',
                            }}
                        >
                            📧 {user?.email || 'admin@school.com'}
                        </div>
                    </div>

                    {/* Role */}
                    <div style={{ marginBottom: '32px' }}>
                        <div
                            style={{
                                fontSize: '13px',
                                fontWeight: '600',
                                color: '#86868B',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px',
                                marginBottom: '8px',
                            }}
                        >
                            Role
                        </div>
                        <div
                            style={{
                                fontSize: '17px',
                                fontWeight: '600',
                                color: 'var(--text-primary)',
                                padding: '12px 16px',
                                background: 'var(--surface-secondary)',
                                borderRadius: '12px',
                                display: 'inline-block',
                            }}
                        >
                            🛡️ Administrator
                        </div>
                    </div>

                    {/* Logout Button */}
                    <button
                        onClick={handleLogout}
                        style={{
                            padding: '16px 40px',
                            background: '#FF453A',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(255,69,58,0.3)',
                            transition: 'all 0.2s',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 16px rgba(255,69,58,0.4)';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = '0 4px 12px rgba(255,69,58,0.3)';
                        }}
                    >
                        <span style={{ fontSize: '20px' }}>🚪</span>
                        Logout
                    </button>
                </div>

                {/* ========================================= */}
                {/* APPEARANCE */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>🎨</span> Appearance
                    </h2>

                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '20px',
                            background: 'var(--surface-secondary)',
                            borderRadius: '16px',
                        }}
                    >
                        <div>
                            <div
                                style={{
                                    fontSize: '19px',
                                    fontWeight: '600',
                                    color: 'var(--text-primary)',
                                    marginBottom: '6px',
                                }}
                            >
                                {darkMode ? '🌙 Dark Mode' : '☀️ Light Mode'}
                            </div>
                            <div style={{ fontSize: '14px', color: '#86868B' }}>
                                Switch between light and dark theme
                            </div>
                        </div>
                        <div
                            onClick={toggleDarkMode}
                            style={{
                                width: '70px',
                                height: '38px',
                                background: darkMode ? '#0071E3' : '#D1D1D6',
                                borderRadius: '19px',
                                position: 'relative',
                                cursor: 'pointer',
                                transition: 'background 0.3s',
                                boxShadow: darkMode
                                    ? '0 0 20px rgba(0,113,227,0.4)'
                                    : '0 2px 8px rgba(0,0,0,0.1)',
                            }}
                        >
                            <div
                                style={{
                                    width: '34px',
                                    height: '34px',
                                    background: 'var(--text-primary)',
                                    borderRadius: '50%',
                                    position: 'absolute',
                                    top: '2px',
                                    left: darkMode ? '34px' : '2px',
                                    transition: 'left 0.3s',
                                    boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '16px',
                                }}
                            >
                                {darkMode ? '🌙' : '☀️'}
                            </div>
                        </div>
                    </div>
                </div>

                {/* ========================================= */}
                {/* STORAGE & RESOURCES (LIVE FROM SUPABASE) */}
                {/* ========================================= */}
                <div
                    style={{
                        background: '#fff',
                        border: '1px solid rgba(0,0,0,0.1)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <div style={{ marginBottom: '32px' }}>
                        <h2
                            style={{
                                fontSize: '24px',
                                fontWeight: '700',
                                color: 'var(--text-primary)',
                                marginBottom: '8px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                            }}
                        >
                            <span style={{ fontSize: '28px' }}>💾</span> Storage & Resources
                        </h2>
                        <p
                            style={{
                                fontSize: '14px',
                                color: 'var(--text-secondary)',
                                margin: 0,
                            }}
                        >
                            Live usage data from Supabase • Free Plan Limits
                        </p>
                    </div>

                    <StorageBar
                        label="📊 Estimated Database Records"
                        used={storageUsage.database.used}
                        total={storageUsage.database.total}
                        unit="MB"
                        percentage={storageUsage.database.percentage}
                    />

                    <StorageBar
                        label="📁 File Storage (Estimated)"
                        used={storageUsage.fileStorage.used}
                        total={storageUsage.fileStorage.total}
                        unit="MB"
                        percentage={storageUsage.fileStorage.percentage}
                    />

                    {/* Info Box */}
                    <div
                        style={{
                            marginTop: '32px',
                            padding: '20px',
                            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                            borderRadius: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            color: '#fff',
                        }}
                    >
                        <span style={{ fontSize: '32px' }}>💡</span>
                        <div style={{ flex: 1 }}>
                            <div
                                style={{
                                    fontSize: '15px',
                                    fontWeight: '700',
                                    marginBottom: '4px',
                                }}
                            >
                                Free Plan Limits
                            </div>
                            <div style={{ fontSize: '13px', opacity: 0.9 }}>
                                Upgrade to Pro for unlimited resources and advanced features
                            </div>
                        </div>
                    </div>
                </div>

                {/* ========================================= */}
                {/* NOTIFICATIONS */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>🔔</span> Notifications
                    </h2>

                    {/* Email Notifications */}
                    <div
                        style={{
                            marginBottom: '24px',
                            padding: '20px',
                            background: 'var(--surface-secondary)',
                            borderRadius: '16px',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <div>
                                <div
                                    style={{
                                        fontSize: '17px',
                                        fontWeight: '600',
                                        color: 'var(--text-primary)',
                                        marginBottom: '6px',
                                    }}
                                >
                                    Email Notifications
                                </div>
                                <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                                    Receive important updates via email
                                </div>
                            </div>
                            <div
                                onClick={handleToggleEmailNotifications}
                                style={{
                                    width: '70px',
                                    height: '38px',
                                    background: emailNotifications ? '#0071E3' : '#D1D1D6',
                                    borderRadius: '19px',
                                    position: 'relative',
                                    cursor: 'pointer',
                                    transition: 'background 0.3s',
                                }}
                            >
                                <div
                                    style={{
                                        width: '34px',
                                        height: '34px',
                                        background: '#fff',
                                        borderRadius: '50%',
                                        position: 'absolute',
                                        top: '2px',
                                        left: emailNotifications ? '34px' : '2px',
                                        transition: 'left 0.3s',
                                        boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                                    }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Absence Alerts */}
                    <div
                        style={{
                            padding: '20px',
                            background: 'var(--surface-secondary)',
                            borderRadius: '16px',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <div>
                                <div
                                    style={{
                                        fontSize: '17px',
                                        fontWeight: '600',
                                        color: 'var(--text-primary)',
                                        marginBottom: '6px',
                                    }}
                                >
                                    Student Absence Alerts
                                </div>
                                <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                                    Get notified when students are absent
                                </div>
                            </div>
                            <div
                                onClick={handleToggleAbsenceAlerts}
                                style={{
                                    width: '70px',
                                    height: '38px',
                                    background: absenceAlerts ? '#0071E3' : '#D1D1D6',
                                    borderRadius: '19px',
                                    position: 'relative',
                                    cursor: 'pointer',
                                    transition: 'background 0.3s',
                                }}
                            >
                                <div
                                    style={{
                                        width: '34px',
                                        height: '34px',
                                        background: '#fff',
                                        borderRadius: '50%',
                                        position: 'absolute',
                                        top: '2px',
                                        left: absenceAlerts ? '34px' : '2px',
                                        transition: 'left 0.3s',
                                        boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                                    }}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* ========================================= */}
                {/* SECURITY */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>🔐</span> Security
                    </h2>

                    <button
                        onClick={() => setActiveModal('changePassword')}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            marginBottom: '16px',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,113,227,0.05)';
                            e.currentTarget.style.borderColor = '#0071E3';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--surface-secondary)';
                            e.currentTarget.style.borderColor = 'var(--border-light)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>🔑</span>
                        Change Password
                    </button>

                    <button
                        onClick={() => setActiveModal('twoFactor')}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,113,227,0.05)';
                            e.currentTarget.style.borderColor = '#0071E3';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--surface-secondary)';
                            e.currentTarget.style.borderColor = 'var(--border-light)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>🛡️</span>
                        Enable Two-Factor Authentication
                    </button>
                </div>

                {/* ========================================= */}
                {/* SCHOOL SETTINGS */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>🏫</span> School Settings
                    </h2>

                    <button
                        onClick={() => setActiveModal('editSchool')}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            marginBottom: '16px',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,113,227,0.05)';
                            e.currentTarget.style.borderColor = '#0071E3';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--surface-secondary)';
                            e.currentTarget.style.borderColor = 'var(--border-light)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>📝</span>
                        Edit School Information
                    </button>

                    <button
                        onClick={() => setActiveModal('uploadLogo')}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            marginBottom: '16px',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,113,227,0.05)';
                            e.currentTarget.style.borderColor = '#0071E3';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--surface-secondary)';
                            e.currentTarget.style.borderColor = 'var(--border-light)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>🖼️</span>
                        Upload School Logo
                    </button>

                    <button
                        onClick={handleManageCalendar}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border-light)',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,113,227,0.05)';
                            e.currentTarget.style.borderColor = '#0071E3';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'var(--surface-secondary)';
                            e.currentTarget.style.borderColor = 'var(--border-light)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>📅</span>
                        Manage Academic Calendar
                    </button>
                </div>

                {/* ========================================= */}
                {/* DATA MANAGEMENT */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>📥</span> Data Management
                    </h2>

                    <button
                        onClick={handleExportData}
                        disabled={exportingData}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--success)',
                            color: 'var(--surface-white)',
                            border: 'none',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            marginBottom: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            justifyContent: 'center',
                            boxShadow: '0 4px 12px var(--shadow-small)',
                            transition: 'all 0.2s',
                            opacity: exportingData ? 0.7 : 1,
                        }}
                        onMouseEnter={(e) => {
                            if (!exportingData) {
                                e.currentTarget.style.transform = 'translateY(-2px)';
                                e.currentTarget.style.boxShadow = '0 6px 16px var(--shadow-medium)';
                            }
                        }}
                        onMouseLeave={(e) => {
                            if (!exportingData) {
                                e.currentTarget.style.transform = 'translateY(0)';
                                e.currentTarget.style.boxShadow = '0 4px 12px var(--shadow-small)';
                            }
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>📊</span>
                        {exportingData ? 'Exporting...' : 'Export All Data (CSV)'}
                    </button>

                    <button
                        onClick={handleDatabaseBackup}
                        style={{
                            width: '100%',
                            padding: '18px 24px',
                            background: 'var(--success)',
                            color: 'var(--surface-white)',
                            border: 'none',
                            borderRadius: '16px',
                            fontSize: '17px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            justifyContent: 'center',
                            boxShadow: '0 4px 12px var(--shadow-small)',
                            transition: 'all 0.2s',
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 16px var(--shadow-medium)';
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = '0 4px 12px var(--shadow-small)';
                        }}
                    >
                        <span style={{ fontSize: '24px' }}>💾</span>
                        Backup Database
                    </button>
                </div>

                {/* ========================================= */}
                {/* SYSTEM & CREDITS */}
                {/* ========================================= */}
                <div
                    style={{
                        background: 'var(--surface-white)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '24px',
                        padding: '40px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                >
                    <h2
                        style={{
                            fontSize: '24px',
                            fontWeight: '700',
                            color: 'var(--text-primary)',
                            marginBottom: '28px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                        }}
                    >
                        <span style={{ fontSize: '28px' }}>💻</span> System & Credits
                    </h2>
                    
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                        <div>
                            <div style={{ fontSize: '13px', fontWeight: '600', color: '#86868B', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                                Application Version
                            </div>
                            <div style={{ fontSize: '17px', fontWeight: '600', color: 'var(--text-primary)' }}>
                                v1.0.0 (Production Release)
                            </div>
                        </div>

                        <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '24px' }}>
                            <div style={{ fontSize: '13px', fontWeight: '600', color: '#86868B', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '16px' }}>
                                Product Architecture & Development
                            </div>
                            
                            <div style={{ 
                                display: 'flex', 
                                alignItems: 'center', 
                                gap: '24px', 
                                background: '#09090b', 
                                border: '1px solid #27272a',
                                padding: '28px', 
                                borderRadius: '20px',
                                flexWrap: 'wrap'
                            }}>
                                <img 
                                    src="/nequon_logo.jpg" 
                                    alt="Nequon Logo" 
                                    style={{ 
                                        width: '80px', 
                                        height: '80px', 
                                        borderRadius: '16px',
                                        objectFit: 'cover',
                                        border: '1px solid #3f3f46'
                                    }} 
                                />
                                <div style={{ flex: 1, minWidth: '250px' }}>
                                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#ffffff', marginBottom: '4px', letterSpacing: '0.5px' }}>
                                        NEQUON
                                    </div>
                                    <div style={{ fontSize: '14px', fontWeight: '600', color: '#a1a1aa', marginBottom: '8px' }}>
                                        Next-Gen Software Engineering & Automation
                                    </div>
                                    <div style={{ fontSize: '13px', color: '#71717a', lineHeight: '1.5' }}>
                                        We architect and build premium, high-scale web and mobile platforms that power modern organizations.
                                    </div>
                                </div>
                                <a 
                                    href="https://nequon.com" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    style={{
                                        padding: '14px 28px',
                                        background: '#ffffff',
                                        color: '#09090b',
                                        borderRadius: '12px',
                                        fontSize: '15px',
                                        fontWeight: '700',
                                        textDecoration: 'none',
                                        transition: 'all 0.2s',
                                        boxShadow: '0 4px 12px rgba(255,255,255,0.1)'
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.transform = 'translateY(-2px)';
                                        e.currentTarget.style.boxShadow = '0 6px 20px rgba(255,255,255,0.15)';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.transform = 'translateY(0)';
                                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(255,255,255,0.1)';
                                    }}
                                >
                                    Visit Website
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {settingsToast && (
                <div
                    role="status"
                    style={{
                        position: 'fixed',
                        top: '22px',
                        right: '28px',
                        zIndex: 1300,
                        padding: '12px 18px',
                        borderRadius: '14px',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        boxShadow: '0 14px 32px rgba(0,0,0,0.14)',
                        background: settingsToast.type === 'success' ? '#ECFDF5' : '#FEF2F2',
                        border: settingsToast.type === 'success' ? '1px solid #A7F3D0' : '1px solid #FECACA',
                        color: settingsToast.type === 'success' ? '#065F46' : '#991B1B',
                    }}
                >
                    {settingsToast.message}
                </div>
            )}

            {activeModal === 'editSchool' && (
                <EditSchoolModal
                    onClose={() => setActiveModal('none')}
                    onSuccess={() => {
                        setActiveModal('none');
                        setSettingsToast({ type: 'success', message: 'School information updated successfully.' });
                    }}
                />
            )}

            {activeModal === 'uploadLogo' && (
                <UploadLogoModal
                    onClose={() => setActiveModal('none')}
                    onSuccess={() => {
                        setActiveModal('none');
                        setSettingsToast({ type: 'success', message: 'School logo uploaded successfully.' });
                    }}
                />
            )}

            {activeModal === 'changePassword' && (
                <ChangePasswordModal
                    onClose={() => setActiveModal('none')}
                    onSuccess={() => {
                        setActiveModal('none');
                        setSettingsToast({ type: 'success', message: 'Password updated successfully.' });
                    }}
                />
            )}

            {activeModal === 'manageCalendar' && (
                <ManageCalendarModal
                    onClose={() => setActiveModal('none')}
                    onSuccess={() => {
                        setActiveModal('none');
                        setSettingsToast({ type: 'success', message: 'Academic calendar settings saved.' });
                    }}
                />
            )}

            {(activeModal === 'twoFactor' || activeModal === 'backup' || activeModal === 'exportConfirm' || activeModal === 'logoutConfirm') && (
                <div
                    onClick={() => setActiveModal('none')}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(15, 23, 42, 0.48)',
                        backdropFilter: 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '20px',
                        zIndex: 1200,
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            background: '#FFFFFF',
                            borderRadius: '20px',
                            width: '100%',
                            maxWidth: '440px',
                            boxShadow: '0 24px 60px rgba(0,0,0,0.22)',
                            border: '1px solid #E5E7EB',
                            overflow: 'hidden',
                        }}
                    >
                        <div style={{ padding: '18px 22px', borderBottom: '1px solid #E5E7EB' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#1D1D1F' }}>
                                {activeModal === 'twoFactor' && 'Two-Factor Authentication (2FA)'}
                                {activeModal === 'backup' && 'Database Backups'}
                                {activeModal === 'exportConfirm' && 'Export All School Data?'}
                                {activeModal === 'logoutConfirm' && 'Confirm Logout'}
                            </h3>
                        </div>
                        <div style={{ padding: '18px 22px', fontSize: '14px', color: '#475569', lineHeight: 1.55 }}>
                            {activeModal === 'twoFactor' &&
                                'Two-factor authentication uses Supabase Authenticator Assurance Levels (AAL2 / TOTP). Manage enrolled authenticator devices from your Supabase Auth dashboard.'}
                            {activeModal === 'backup' &&
                                'Database backups are managed automatically by Supabase Point-in-Time Recovery (PITR). To download a full SQL snapshot, visit Supabase Dashboard → Database → Backups.'}
                            {activeModal === 'exportConfirm' &&
                                'This will download a CSV file containing all student and teacher records from the directory.'}
                            {activeModal === 'logoutConfirm' &&
                                'Are you sure you want to sign out of the GKVS Admin Portal?'}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '14px 22px', background: '#F8FAFC', borderTop: '1px solid #E5E7EB' }}>
                            {(activeModal === 'exportConfirm' || activeModal === 'logoutConfirm') && (
                                <button
                                    type="button"
                                    onClick={() => setActiveModal('none')}
                                    style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer' }}
                                >
                                    Cancel
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    if (activeModal === 'exportConfirm') executeExportData();
                                    else if (activeModal === 'logoutConfirm') executeLogout();
                                    else setActiveModal('none');
                                }}
                                disabled={exportingData}
                                style={{
                                    padding: '9px 18px',
                                    borderRadius: '10px',
                                    border: 'none',
                                    background: activeModal === 'logoutConfirm' ? '#DC2626' : '#0071E3',
                                    color: '#FFFFFF',
                                    fontSize: '13.5px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                {activeModal === 'exportConfirm'
                                    ? exportingData
                                        ? 'Exporting...'
                                        : 'Download CSV'
                                    : activeModal === 'logoutConfirm'
                                        ? 'Sign Out'
                                        : 'Got It'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
