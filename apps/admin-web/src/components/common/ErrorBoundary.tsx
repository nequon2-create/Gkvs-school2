import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
    children: ReactNode;
}

interface ErrorBoundaryState {
    hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    public state: ErrorBoundaryState = { hasError: false };

    public static getDerivedStateFromError(): ErrorBoundaryState {
        return { hasError: true };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
        console.error('Unhandled Admin Web error:', error, errorInfo);
    }

    public render() {
        if (this.state.hasError) {
            return (
                <div
                    style={{
                        minHeight: '100vh',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '32px',
                        background: '#F5F5F7',
                        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
                        textAlign: 'center',
                        color: '#1D1D1F',
                    }}
                >
                    <h1 style={{ fontSize: '28px', fontWeight: 700, margin: '0 0 8px' }}>
                        Something went wrong
                    </h1>
                    <p style={{ fontSize: '15px', color: '#6E6E73', margin: '0 0 24px', maxWidth: '420px' }}>
                        An unexpected rendering error occurred. Reload the page or return to the dashboard.
                    </p>
                    <div style={{ display: 'flex', gap: '12px' }}>
                        <button
                            type="button"
                            onClick={() => window.location.reload()}
                            style={{
                                padding: '10px 20px',
                                borderRadius: '11px',
                                border: 'none',
                                background: '#0071E3',
                                color: '#FFFFFF',
                                fontWeight: 600,
                                fontSize: '14px',
                                cursor: 'pointer',
                            }}
                        >
                            Reload Page
                        </button>
                        <a
                            href="/dashboard"
                            style={{
                                padding: '10px 20px',
                                borderRadius: '11px',
                                border: '1px solid #D2D2D7',
                                background: '#FFFFFF',
                                color: '#1D1D1F',
                                textDecoration: 'none',
                                fontWeight: 600,
                                fontSize: '14px',
                            }}
                        >
                            Go to Dashboard
                        </a>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}
