import React, { useState } from 'react';
import {
    View,
    Text,
    TextInput,
    StyleSheet,
    Alert,
    ActivityIndicator,
    Image,
    ScrollView,
    Linking,
    StatusBar,
    SafeAreaView,
    TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../config/supabase';
import { useAuthStore } from '../../store/authStore';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList, UserRole } from '../../types';
import { AppleColors, AppleTypography, AppleShadows } from '../../config/theme';
import { AppleTouchable } from '../../components/AppleTouchable';
import { LegalPrivacyModal } from '../../components/LegalPrivacyModal';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

export default function LoginScreen({ route, navigation }: Props) {
    const { role } = route.params || { role: 'parent' };

    const [loginId, setLoginId] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [legalModalTab, setLegalModalTab] = useState<'privacy' | 'deletion' | null>(null);
    const { setUser } = useAuthStore();

    const handleLogin = async () => {
        if (!loginId.trim() || !password.trim()) {
            Alert.alert('Missing Fields', 'Please enter your Login ID and Password.');
            return;
        }

        setLoading(true);
        try {
            const { data: authResponse, error } = await supabase.functions.invoke('mobile-login', {
                body: {
                    role,
                    loginId: loginId.trim(),
                    password: password.trim(),
                },
            });

            if (error || !authResponse?.user || !authResponse?.session) {
                Alert.alert(
                    'Login Failed',
                    authResponse?.error || 'Invalid Login ID or Password. Please check your credentials and try again.'
                );
                return;
            }

            await supabase.auth.setSession(authResponse.session);
            const profile = authResponse.user;

            const userObj =
                role === 'teacher'
                    ? {
                          id: profile.id,
                          role: role as UserRole,
                          full_name: profile.full_name,
                          login_id: profile.login_id,
                          registration_number: profile.registration_number || undefined,
                          subjects: profile.subjects || undefined,
                          phone: profile.phone || undefined,
                          email: profile.email || undefined,
                          photo_url: profile.photo_url || undefined,
                          session: authResponse.session,
                      }
                    : {
                          id: profile.id,
                          role: role as UserRole,
                          full_name: profile.full_name,
                          login_id: profile.login_id || profile.registration_number,
                          registration_number: profile.registration_number || undefined,
                          class_id: profile.class_id || undefined,
                          roll_number: profile.roll_number?.toString() || undefined,
                          academic_year_id: profile.academic_year_id || undefined,
                          photo_url: profile.photo_url || undefined,
                          session: authResponse.session,
                      };

            await setUser(userObj);
        } catch (err) {
            console.error('Login exception:', err);
            Alert.alert('Connection Error', 'Unable to reach the school database. Please check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    const roleTitle = role === 'teacher' ? 'Teacher Portal' : 'Parent & Student Portal';

    return (
        <SafeAreaView style={styles.safeArea}>
            <StatusBar barStyle="dark-content" />
            <ScrollView
                style={styles.container}
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {/* Back Button */}
                <View style={styles.navBar}>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => navigation.goBack()}
                        activeOpacity={0.7}
                    >
                        <Ionicons name="chevron-back" size={24} color={AppleColors.primary} />
                        <Text style={styles.backButtonText}>Roles</Text>
                    </TouchableOpacity>
                </View>

                {/* Header Branding */}
                <View style={styles.headerSection}>
                    <View style={styles.logoWrapper}>
                        <Image
                            source={require('../../../assets/images/logo.jpeg')}
                            style={styles.logo}
                            resizeMode="cover"
                        />
                    </View>
                    <Text style={styles.schoolNameMain}>Grameen Krida Vasati Shale</Text>
                    <Text style={styles.schoolNameSub}>Sharan Sirasagi</Text>
                    <View style={styles.badgeContainer}>
                        <Text style={styles.appLabel}>{roleTitle}</Text>
                    </View>
                </View>

                {/* Apple Grouped Sign-In Card */}
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Sign In</Text>
                    <Text style={styles.cardSubtitle}>
                        Enter the credentials provided by the school administrator.
                    </Text>

                    {/* Login ID Input */}
                    <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>Login ID</Text>
                        <View style={styles.inputContainer}>
                            <Ionicons name="person-outline" size={18} color={AppleColors.textTertiary} style={styles.inputIcon} />
                            <TextInput
                                style={styles.input}
                                placeholder={`Enter ${role} ID (e.g. ${role === 'teacher' ? 'TCH101' : 'STU101'})`}
                                placeholderTextColor={AppleColors.textTertiary}
                                value={loginId}
                                onChangeText={setLoginId}
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                        </View>
                    </View>

                    {/* Password Input */}
                    <View style={styles.inputGroup}>
                        <Text style={styles.inputLabel}>Password</Text>
                        <View style={styles.inputContainer}>
                            <Ionicons name="lock-closed-outline" size={18} color={AppleColors.textTertiary} style={styles.inputIcon} />
                            <TextInput
                                style={styles.input}
                                placeholder="Enter your password"
                                placeholderTextColor={AppleColors.textTertiary}
                                value={password}
                                onChangeText={setPassword}
                                secureTextEntry
                                autoCapitalize="none"
                            />
                        </View>
                    </View>

                    {/* Tactile Apple Sign-In Button */}
                    <AppleTouchable
                        style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
                        onPress={handleLogin}
                        disabled={loading}
                        hapticStyle="medium"
                    >
                        {loading ? (
                            <ActivityIndicator color="#FFFFFF" size="small" />
                        ) : (
                            <Text style={styles.loginBtnText}>Sign In</Text>
                        )}
                    </AppleTouchable>
                </View>

                {/* Footer Section */}
                <View style={styles.footerContainer}>
                    <View style={styles.legalLinksRow}>
                        <TouchableOpacity onPress={() => setLegalModalTab('privacy')} activeOpacity={0.7}>
                            <Text style={styles.legalLinkText}>Privacy Policy</Text>
                        </TouchableOpacity>
                        <Text style={styles.legalDivider}>•</Text>
                        <TouchableOpacity onPress={() => setLegalModalTab('deletion')} activeOpacity={0.7}>
                            <Text style={styles.legalLinkText}>Account Deletion</Text>
                        </TouchableOpacity>
                    </View>
                    <Text style={styles.footer}>© 2026 GKVS School • Nequon</Text>
                    <TouchableOpacity
                        onPress={() => Linking.openURL('https://nequon.com')}
                        activeOpacity={0.7}
                        style={styles.nequonFooterLink}
                    >
                        <Text style={styles.nequonFooterText}>Powered by Nequon</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
            <LegalPrivacyModal
                visible={legalModalTab !== null}
                initialTab={legalModalTab ?? 'privacy'}
                onClose={() => setLegalModalTab(null)}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: AppleColors.background,
    },
    container: {
        flex: 1,
        backgroundColor: AppleColors.background,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingBottom: 32,
    },
    navBar: {
        flexDirection: 'row',
        paddingVertical: 12,
    },
    backButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 4,
        paddingHorizontal: 2,
    },
    backButtonText: {
        ...AppleTypography.body,
        color: AppleColors.primary,
        marginLeft: 2,
    },
    headerSection: {
        alignItems: 'center',
        marginBottom: 24,
    },
    logoWrapper: {
        width: 84,
        height: 84,
        borderRadius: 22,
        backgroundColor: AppleColors.surface,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 14,
        borderWidth: 1,
        borderColor: AppleColors.borderLight,
        ...AppleShadows.card,
        overflow: 'hidden',
    },
    logo: {
        width: 80,
        height: 80,
        borderRadius: 20,
    },
    schoolNameMain: {
        ...AppleTypography.title3,
        fontWeight: '700',
        color: AppleColors.textPrimary,
        textAlign: 'center',
    },
    schoolNameSub: {
        ...AppleTypography.subhead,
        color: AppleColors.textSecondary,
        textAlign: 'center',
        marginTop: 2,
    },
    badgeContainer: {
        marginTop: 10,
        backgroundColor: AppleColors.primaryLight,
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 12,
    },
    appLabel: {
        ...AppleTypography.caption,
        color: AppleColors.primaryDark,
        fontWeight: '700',
    },
    card: {
        backgroundColor: AppleColors.surface,
        borderRadius: 24,
        padding: 24,
        borderWidth: 1,
        borderColor: AppleColors.borderSubtle,
        ...AppleShadows.card,
    },
    cardTitle: {
        ...AppleTypography.title2,
        color: AppleColors.textPrimary,
        fontWeight: '700',
    },
    cardSubtitle: {
        ...AppleTypography.footnote,
        color: AppleColors.textSecondary,
        marginTop: 6,
        marginBottom: 20,
        lineHeight: 18,
    },
    inputGroup: {
        marginBottom: 18,
    },
    inputLabel: {
        ...AppleTypography.subhead,
        fontWeight: '600',
        color: AppleColors.textPrimary,
        marginBottom: 8,
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: AppleColors.surfaceSecondary,
        borderWidth: 1,
        borderColor: AppleColors.borderLight,
        borderRadius: 14,
        paddingHorizontal: 14,
        height: 52,
    },
    inputIcon: {
        marginRight: 10,
    },
    input: {
        flex: 1,
        height: '100%',
        ...AppleTypography.body,
        color: AppleColors.textPrimary,
    },
    loginBtn: {
        height: 52,
        backgroundColor: AppleColors.primary,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 10,
        ...AppleShadows.subtle,
    },
    loginBtnDisabled: {
        opacity: 0.6,
    },
    loginBtnText: {
        ...AppleTypography.headline,
        color: '#FFFFFF',
        fontWeight: '700',
    },
    footerContainer: {
        marginTop: 28,
        alignItems: 'center',
        gap: 6,
    },
    legalLinksRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 4,
    },
    legalLinkText: {
        ...AppleTypography.caption,
        color: AppleColors.primary,
        fontWeight: '600',
    },
    legalDivider: {
        ...AppleTypography.caption,
        color: AppleColors.textTertiary,
    },
    footer: {
        ...AppleTypography.caption,
        color: AppleColors.textTertiary,
    },
    nequonFooterLink: {
        paddingVertical: 4,
    },
    nequonFooterText: {
        ...AppleTypography.caption,
        color: AppleColors.primary,
        fontWeight: '600',
    },
});
