import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import './LoginPage.css';

export function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');
        setLoading(true);

        try {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                redirectTo: `${window.location.origin}/settings`,
            });
            if (resetError) throw resetError;
            setSuccessMessage(
                'Password reset instructions have been sent to your email address. Please check your inbox.'
            );
        } catch (err: any) {
            setError(err?.message || 'Unable to send reset email right now. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-container">
            <div className="login-card">
                <div className="login-header">
                    <img src="/logo.jpeg" alt="School Logo" className="school-logo" />
                    <h1>Grameen Krida vasati shale sharan sirasagi</h1>
                </div>

                <form onSubmit={handleSubmit} className="login-form">
                    <h2>Reset Password</h2>

                    {error && <div className="error-message">{error}</div>}
                    {successMessage && (
                        <div
                            style={{
                                background: '#ECFDF5',
                                border: '1px solid #A7F3D0',
                                color: '#065F46',
                                padding: '12px 14px',
                                borderRadius: '10px',
                                fontSize: '13.5px',
                                fontWeight: 600,
                                marginBottom: '16px',
                                lineHeight: 1.45,
                            }}
                        >
                            {successMessage}
                        </div>
                    )}

                    <div className="form-group">
                        <label htmlFor="reset-email">Registered Admin Email</label>
                        <input
                            id="reset-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            placeholder="admin@gkvsschool.com"
                            autoComplete="email"
                            disabled={loading}
                        />
                    </div>

                    <button type="submit" className="login-button" disabled={loading}>
                        {loading ? 'Sending Reset Link...' : 'Send Password Reset Link'}
                    </button>

                    <div className="auth-links" style={{ marginTop: '18px' }}>
                        <p>
                            Remember your password? <Link to="/login">Back to Sign In</Link>
                        </p>
                    </div>
                </form>

                <div className="login-footer">
                    <p className="help-text">
                        <strong>Need help?</strong> Contact your school administrator for manual account recovery.
                    </p>
                </div>
            </div>
        </div>
    );
}
