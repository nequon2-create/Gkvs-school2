import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackButton } from '../components/common';
import {
    ProfileTypeToggle,
    StudentProfileForm,
    TeacherProfileForm,
} from '../components/features/profiles';
import { useProfileCreation } from '../hooks/useProfileCreation';
import type { ProfileType, StudentFormData, TeacherFormData } from '../types/profile.types';
import './CreateProfilePage.css';

export function CreateProfilePage() {
    const navigate = useNavigate();
    const {
        academicYears,
        classes,
        loadingYears,
        loadingClasses,
        createStudent,
        createTeacher,
    } = useProfileCreation();

    const [activeType, setActiveType] = useState<ProfileType>('student');
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    const [successMessage, setSuccessMessage] = useState('');
    const [createdProfile, setCreatedProfile] = useState<{ id: string; type: ProfileType } | null>(null);
    const [errorInfo, setErrorInfo] = useState<{ message: string; existingPath?: string; existingName?: string } | null>(null);
    const [formKey, setFormKey] = useState(0);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    const showSuccessBanner = (message: string, id: string | undefined, type: ProfileType) => {
        if (timerRef.current) clearTimeout(timerRef.current);
        setErrorInfo(null);
        setSuccess(true);
        setSuccessMessage(message);
        setCreatedProfile(id ? { id, type } : null);
        setFormKey((prev) => prev + 1);
        window.scrollTo({ top: 0, behavior: 'smooth' });

        timerRef.current = setTimeout(() => {
            setSuccess(false);
            setSuccessMessage('');
            setCreatedProfile(null);
        }, 12000);
    };

    const handleStudentSubmit = async (data: StudentFormData) => {
        setSubmitting(true);
        setSuccess(false);
        setErrorInfo(null);

        try {
            const result = await createStudent(data);

            if (result.success) {
                showSuccessBanner(
                    `Student "${data.full_name}" created successfully! Login ID: ${data.login_id}`,
                    result.id,
                    'student'
                );
            } else {
                setErrorInfo({
                    message: result.error || 'Failed to create student profile',
                    existingPath: result.existingId ? `/students/${result.existingId}` : undefined,
                    existingName: result.existingName,
                });
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleTeacherSubmit = async (data: TeacherFormData) => {
        setSubmitting(true);
        setSuccess(false);
        setErrorInfo(null);

        try {
            const result = await createTeacher(data);

            if (result.success) {
                showSuccessBanner(
                    `Teacher "${data.full_name}" created successfully! Login ID: ${data.login_id}`,
                    result.id,
                    'teacher'
                );
            } else {
                setErrorInfo({
                    message: result.error || 'Failed to create teacher profile',
                    existingPath: result.existingId ? `/teachers/${result.existingId}` : undefined,
                    existingName: result.existingName,
                });
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="create-profile-page">
            {/* Header */}
            <header className="page-header animate-fade-in">
                <div>
                    <BackButton to="/dashboard" />
                    <h1 className="page-title">Create Profile</h1>
                    <p className="page-subtitle">Add new student or teacher to the system</p>
                </div>
            </header>

            {/* Success Message */}
            {success && (
                <div className="success-banner animate-slide-in">
                    <svg
                        className="success-icon"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M5 13l4 4L19 7"
                        />
                    </svg>
                    <span className="banner-text">{successMessage}</span>
                    <div className="banner-actions">
                        {createdProfile && (
                            <button
                                type="button"
                                className="banner-btn banner-btn-primary"
                                onClick={() =>
                                    navigate(
                                        createdProfile.type === 'student'
                                            ? `/students/${createdProfile.id}`
                                            : `/teachers/${createdProfile.id}`
                                    )
                                }
                            >
                                View Profile
                            </button>
                        )}
                        <button
                            type="button"
                            className="banner-btn banner-btn-secondary"
                            onClick={() => navigate(createdProfile?.type === 'teacher' ? '/teachers' : '/students')}
                        >
                            {createdProfile?.type === 'teacher' ? 'View All Teachers' : 'View All Students'}
                        </button>
                    </div>
                </div>
            )}

            {/* Error Message */}
            {errorInfo && (
                <div className="error-banner-inline animate-slide-in">
                    <svg
                        className="success-icon"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                    </svg>
                    <span className="banner-text">{errorInfo.message}</span>
                    {errorInfo.existingPath && (
                        <div className="banner-actions">
                            <button
                                type="button"
                                className="banner-btn banner-btn-danger"
                                onClick={() => navigate(errorInfo.existingPath!)}
                            >
                                Open {errorInfo.existingName ? `"${errorInfo.existingName}"` : 'Existing Profile'}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Profile Type Toggle */}
            <ProfileTypeToggle activeType={activeType} onTypeChange={(type) => { setActiveType(type); setErrorInfo(null); }} />

            {/* Active Form */}
            <div className="form-container">
                {activeType === 'student' ? (
                    <StudentProfileForm
                        key={formKey}
                        onSubmit={handleStudentSubmit}
                        academicYears={academicYears}
                        classes={classes}
                        loading={submitting}
                        loadingYears={loadingYears}
                        loadingClasses={loadingClasses}
                    />
                ) : (
                    <TeacherProfileForm
                        key={formKey}
                        onSubmit={handleTeacherSubmit}
                        loading={submitting}
                    />
                )}
            </div>
        </div>
    );
}
