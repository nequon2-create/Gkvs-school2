import React, { Component, ErrorInfo, ReactNode } from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppleColors, AppleTypography } from '../config/theme';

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
        console.error('Unhandled mobile app error:', error, errorInfo);
    }

    public handleRetry = () => {
        this.setState({ hasError: false });
    };

    public render() {
        if (this.state.hasError) {
            return (
                <SafeAreaView style={styles.container}>
                    <View style={styles.card}>
                        <Text style={styles.title}>Something went wrong</Text>
                        <Text style={styles.subtitle}>
                            An unexpected error occurred in GKVS School. Tap below to reload the screen.
                        </Text>
                        <TouchableOpacity style={styles.button} onPress={this.handleRetry} activeOpacity={0.85}>
                            <Text style={styles.buttonText}>Try Again</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            );
        }

        return this.props.children;
    }
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: AppleColors.background,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    card: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 24,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: AppleColors.borderLight,
    },
    title: {
        ...AppleTypography.title2,
        color: AppleColors.textPrimary,
        marginBottom: 8,
        textAlign: 'center',
    },
    subtitle: {
        ...AppleTypography.body,
        fontSize: 15,
        color: AppleColors.textSecondary,
        textAlign: 'center',
        marginBottom: 20,
    },
    button: {
        backgroundColor: AppleColors.primary,
        paddingHorizontal: 24,
        paddingVertical: 12,
        borderRadius: 12,
    },
    buttonText: {
        ...AppleTypography.headline,
        color: '#FFFFFF',
        fontWeight: '700',
    },
});
