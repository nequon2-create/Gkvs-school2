import React, { useState } from 'react';
import {
    Linking,
    Modal,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppleColors, AppleTypography } from '../config/theme';

interface LegalPrivacyModalProps {
    visible: boolean;
    initialTab?: 'privacy' | 'deletion';
    onClose: () => void;
}

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL || 'https://nequon.com/privacy';
const DELETION_URL = process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL || '';
const SUPPORT_EMAIL = 'nequon2@gmail.com';

export function LegalPrivacyModal({
    visible,
    initialTab = 'privacy',
    onClose,
}: LegalPrivacyModalProps) {
    const [tab, setTab] = useState<'privacy' | 'deletion'>(initialTab);

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle="pageSheet"
            onShow={() => setTab(initialTab)}
            onRequestClose={onClose}
        >
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.header}>
                    <View>
                        <Text style={styles.headerTitle}>Legal & Data Protection</Text>
                        <Text style={styles.headerSubtitle}>GKVS School • Operated by Nequon</Text>
                    </View>
                    <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
                        <Ionicons name="close" size={22} color={AppleColors.textPrimary} />
                    </TouchableOpacity>
                </View>

                <View style={styles.tabRow}>
                    <TouchableOpacity
                        style={[styles.tabBtn, tab === 'privacy' && styles.tabBtnActive]}
                        onPress={() => setTab('privacy')}
                        activeOpacity={0.8}
                    >
                        <Text style={[styles.tabText, tab === 'privacy' && styles.tabTextActive]}>
                            Privacy Policy
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.tabBtn, tab === 'deletion' && styles.tabBtnActive]}
                        onPress={() => setTab('deletion')}
                        activeOpacity={0.8}
                    >
                        <Text style={[styles.tabText, tab === 'deletion' && styles.tabTextActive]}>
                            Account Deletion
                        </Text>
                    </TouchableOpacity>
                </View>

                <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
                    {tab === 'privacy' ? (
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>1. Information We Collect</Text>
                            <Text style={styles.paragraph}>
                                GKVS School (developed and published by Nequon) stores only school-authorized
                                educational records: student names, registration numbers, class/section placement,
                                attendance logs, exam marks, homework attachments, fee receipts, and parent/teacher
                                contact details provided by school administration.
                            </Text>

                            <Text style={styles.sectionTitle}>2. How Data Is Used & Protected</Text>
                            <Text style={styles.paragraph}>
                                Data is used strictly for academic administration, attendance tracking, report cards,
                                homework sharing, and fee communication. All network traffic is encrypted via HTTPS/TLS,
                                credentials are one-way hashed in our PostgreSQL database, and device session tokens
                                are stored in hardware-backed Android Keystore / iOS Keychain storage. We never sell or
                                share student or parent data with third-party advertisers.
                            </Text>

                            <Text style={styles.sectionTitle}>3. Camera & Photo Permissions</Text>
                            <Text style={styles.paragraph}>
                                Camera and photo-library permissions are optional and used only when teachers upload
                                homework photos or when parents save report cards or homework sheets to their gallery.
                            </Text>

                            <Text style={styles.sectionTitle}>4. Contact</Text>
                            <Text style={styles.paragraph}>
                                Data Protection Officer (Nequon / GKVS School): {SUPPORT_EMAIL}
                            </Text>

                            <TouchableOpacity
                                style={styles.linkBtn}
                                onPress={() => Linking.openURL(PRIVACY_URL).catch(() => undefined)}
                                activeOpacity={0.8}
                            >
                                <Ionicons name="open-outline" size={16} color="#FFFFFF" />
                                <Text style={styles.linkBtnText}>Open Online Privacy Notice</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>Account & Data Deletion Policy</Text>
                            <Text style={styles.paragraph}>
                                School accounts for students, parents, and teachers are provisioned by the GKVS
                                School Administration. Parents, students, or teachers may request deletion of their
                                mobile login access and non-mandatory profile records at any time.
                            </Text>

                            <Text style={styles.sectionTitle}>How to Request Deletion</Text>
                            <Text style={styles.paragraph}>
                                1. Send an email to {SUPPORT_EMAIL} with subject &quot;GKVS Account Deletion&quot;
                                including your Login ID / Registration Number and full name.{'\n'}
                                2. You may also submit a written request at the GKVS School Office.{'\n'}
                                3. Verified deletion requests are processed within 7 working days. Statutory
                                academic/fee ledger records required by educational regulations are retained only
                                as mandated by school governance and anonymized where applicable.
                            </Text>

                            <TouchableOpacity
                                style={styles.linkBtn}
                                onPress={() =>
                                    Linking.openURL(
                                        DELETION_URL ||
                                            `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                                                'GKVS School Account Deletion Request'
                                            )}`
                                    ).catch(() => undefined)
                                }
                                activeOpacity={0.8}
                            >
                                <Ionicons name="mail-outline" size={16} color="#FFFFFF" />
                                <Text style={styles.linkBtnText}>Request Account Deletion</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </ScrollView>
            </SafeAreaView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: AppleColors.background,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 16,
        backgroundColor: '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: AppleColors.borderLight,
    },
    headerTitle: {
        ...AppleTypography.headline,
        color: AppleColors.textPrimary,
        fontWeight: '700',
    },
    headerSubtitle: {
        ...AppleTypography.caption,
        color: AppleColors.textSecondary,
        marginTop: 2,
    },
    closeBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: AppleColors.background,
        justifyContent: 'center',
        alignItems: 'center',
    },
    tabRow: {
        flexDirection: 'row',
        padding: 12,
        gap: 8,
        backgroundColor: '#FFFFFF',
    },
    tabBtn: {
        flex: 1,
        paddingVertical: 10,
        borderRadius: 12,
        alignItems: 'center',
        backgroundColor: AppleColors.background,
    },
    tabBtnActive: {
        backgroundColor: AppleColors.primary,
    },
    tabText: {
        ...AppleTypography.body,
        fontSize: 14,
        color: AppleColors.textSecondary,
        fontWeight: '600',
    },
    tabTextActive: {
        color: '#FFFFFF',
    },
    body: {
        padding: 20,
        paddingBottom: 40,
    },
    section: {
        gap: 10,
    },
    sectionTitle: {
        ...AppleTypography.headline,
        color: AppleColors.textPrimary,
        fontWeight: '700',
        marginTop: 8,
    },
    paragraph: {
        ...AppleTypography.body,
        color: AppleColors.textSecondary,
        lineHeight: 22,
    },
    linkBtn: {
        marginTop: 16,
        backgroundColor: AppleColors.primary,
        borderRadius: 14,
        paddingVertical: 14,
        paddingHorizontal: 18,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
    },
    linkBtnText: {
        ...AppleTypography.headline,
        color: '#FFFFFF',
        fontWeight: '700',
    },
});
