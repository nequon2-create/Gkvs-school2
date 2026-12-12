import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { buildStudentDocumentTitle } from '../utils/printDocumentTitle';
import { executePrintWithLayout, type PrintLayoutSettings } from '../utils/printLayout';
import { PrintOptionsModal } from '../components/shared/PrintOptionsModal';
import { CachedImage } from '../components/common/CachedImage';
import { prefetchCachedMedia } from '../utils/mediaCache';
import { getWebCache, setWebCache } from '../utils/webDataCache';
import {
    Trophy,
    GraduationCap,
    Award,
    Search,
    Printer,
    RotateCcw,
    CheckCircle2,
    AlertCircle,
    X,
    ChevronRight,
    Sparkles
} from 'lucide-react';
import './CertificationPage.css';

interface StudentRecord {
    id: string;
    registration_number: string;
    full_name: string;
    photo_url?: string | null;
    parent_name?: string | null;
    classes?: {
        id: string;
        class_name: string;
        section: string | null;
    } | null;
    academic_years?: {
        id: string;
        year_name: string;
        is_current?: boolean;
    } | null;
}

type CertificateType = 'student_of_year' | 'graduation' | 'achievement';

interface CertificateForm {
    studentName: string;
    className: string;
    registrationNo: string;
    academicYear: string;
    awardDate: string;
    certificateNo: string;
    citationTitle: string;
    description: string;
    signatoryLeft: string;
    signatoryRight: string;
    photoUrl: string;
    showPhoto: boolean;
    showSeal: boolean;
}

const CERTIFICATE_TEMPLATES: {
    id: CertificateType;
    title: string;
    subtitle: string;
    icon: typeof Trophy;
    accentColor: string;
    defaultCitation: string;
    defaultDescription: string;
    defaultLeftSign: string;
}[] = [
    {
        id: 'student_of_year',
        title: 'Student of the Year',
        subtitle: 'Gold Crest Honour Award',
        icon: Trophy,
        accentColor: '#B45309',
        defaultCitation: 'STUDENT OF THE YEAR',
        defaultDescription:
            'In recognition of outstanding academic dedication, exemplary discipline, leadership, and all-round excellence throughout the academic year.',
        defaultLeftSign: 'Class Teacher'
    },
    {
        id: 'graduation',
        title: 'Graduation Certificate',
        subtitle: 'Royal Navy Ceremonial',
        icon: GraduationCap,
        accentColor: '#1E3A5F',
        defaultCitation: 'CERTIFICATE OF GRADUATION',
        defaultDescription:
            'Has successfully completed all prescribed coursework and milestones with distinction and is hereby proudly graduated to the next stage of learning.',
        defaultLeftSign: 'Academic Coordinator'
    },
    {
        id: 'achievement',
        title: 'School Achievement',
        subtitle: 'Modern Cupertino Honour',
        icon: Award,
        accentColor: '#0071E3',
        defaultCitation: 'CERTIFICATE OF ACHIEVEMENT',
        defaultDescription:
            'Awarded for remarkable performance, merit, and distinction in school academics / sports / co-curricular activities.',
        defaultLeftSign: 'Event Coordinator'
    }
];

const formatDateReadable = (isoDate: string): string => {
    if (!isoDate) return '';
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
};

export function CertificationPage() {
    const [students, setStudents] = useState<StudentRecord[]>([]);
    const [loadingStudents, setLoadingStudents] = useState(true);
    const [currentYearName, setCurrentYearName] = useState('2026-2027');

    const [selectedType, setSelectedType] = useState<CertificateType>('student_of_year');
    const [searchQuery, setSearchQuery] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);

    const [form, setForm] = useState<CertificateForm>(() => {
        const tpl = CERTIFICATE_TEMPLATES[0];
        return {
            studentName: '',
            className: '',
            registrationNo: '',
            academicYear: '2026-2027',
            awardDate: new Date().toISOString().split('T')[0],
            certificateNo: 'GKVS-CERT-001',
            citationTitle: tpl.defaultCitation,
            description: tpl.defaultDescription,
            signatoryLeft: tpl.defaultLeftSign,
            signatoryRight: 'Headmaster / Principal',
            photoUrl: '',
            showPhoto: true,
            showSeal: true
        };
    });

    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
    const [showPrintOptions, setShowPrintOptions] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
    };

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 3200);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        void Promise.resolve().then(() => fetchStudentsDirectory());
    }, []);

    const fetchStudentsDirectory = async () => {
        const cached = getWebCache<{ students: StudentRecord[]; yearName: string }>(
            'certifications_directory',
            5 * 60 * 1000,
        );
        if (cached) {
            setStudents(cached.students);
            if (cached.yearName) {
                setCurrentYearName(cached.yearName);
                setForm(prev => ({ ...prev, academicYear: cached.yearName }));
            }
            setLoadingStudents(false);
            void prefetchCachedMedia(cached.students.map((s) => s.photo_url), 40);
            return;
        }

        setLoadingStudents(true);
        try {
            const [yearRes, studentsRes] = await Promise.all([
                supabase.from('academic_years').select('id, year_name, is_current').order('start_date', { ascending: false }),
                supabase
                    .from('students')
                    .select(`
                        id,
                        registration_number,
                        full_name,
                        photo_url,
                        parent_name,
                        classes ( id, class_name, section ),
                        academic_years ( id, year_name, is_current )
                    `)
                    .eq('is_active', true)
                    .order('full_name', { ascending: true })
            ]);

            if (studentsRes.error) throw studentsRes.error;
            const list = (studentsRes.data || []) as unknown as StudentRecord[];
            setStudents(list);

            const activeYear = (yearRes.data || []).find(y => y.is_current) || (yearRes.data || [])[0];
            const yearName = activeYear?.year_name || '';
            if (yearName) {
                setCurrentYearName(yearName);
                setForm(prev => ({ ...prev, academicYear: yearName }));
            }
            setWebCache('certifications_directory', { students: list, yearName });
            void prefetchCachedMedia(list.map((s) => s.photo_url), 40);
        } catch (err) {
            console.error('Error loading students:', err);
            showToast('error', 'Failed to load student directory.');
        } finally {
            setLoadingStudents(false);
        }
    };

    const filteredStudents = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return students.slice(0, 8);
        return students
            .filter(s =>
                s.full_name.toLowerCase().includes(q) ||
                (s.registration_number || '').toLowerCase().includes(q) ||
                (s.classes?.class_name || '').toLowerCase().includes(q)
            )
            .slice(0, 10);
    }, [students, searchQuery]);

    const handleSwitchTemplate = (type: CertificateType) => {
        setSelectedType(type);
        const meta = CERTIFICATE_TEMPLATES.find(t => t.id === type)!;
        setForm(prev => ({
            ...prev,
            citationTitle: meta.defaultCitation,
            description: meta.defaultDescription,
            signatoryLeft: meta.defaultLeftSign
        }));
    };

    const handleSelectStudent = (st: StudentRecord) => {
        setShowDropdown(false);
        setSearchQuery(st.full_name);

        const classLabel = st.classes
            ? `${st.classes.class_name}${st.classes.section ? ` (${st.classes.section})` : ''}`
            : '';

        setForm(prev => ({
            ...prev,
            studentName: st.full_name,
            className: classLabel,
            registrationNo: st.registration_number || '',
            academicYear: st.academic_years?.year_name || currentYearName,
            photoUrl: st.photo_url || ''
        }));

        showToast('success', `Selected ${st.full_name}`);
    };

    const handleReset = () => {
        const meta = CERTIFICATE_TEMPLATES.find(t => t.id === selectedType)!;
        setSearchQuery('');
        setForm({
            studentName: '',
            className: '',
            registrationNo: '',
            academicYear: currentYearName,
            awardDate: new Date().toISOString().split('T')[0],
            certificateNo: 'GKVS-CERT-001',
            citationTitle: meta.defaultCitation,
            description: meta.defaultDescription,
            signatoryLeft: meta.defaultLeftSign,
            signatoryRight: 'Headmaster / Principal',
            photoUrl: '',
            showPhoto: true,
            showSeal: true
        });
        showToast('success', 'Certificate form cleared.');
    };

    const handlePrint = () => {
        if (!form.studentName.trim()) {
            showToast('error', 'Please select or enter a Student Name first.');
            return;
        }
        setShowPrintOptions(true);
    };

    const handleConfirmPrint = (settings: PrintLayoutSettings) => {
        const tplMeta = CERTIFICATE_TEMPLATES.find(t => t.id === selectedType);
        const docTitle = buildStudentDocumentTitle(
            tplMeta?.title || 'Certificate',
            form.studentName,
            form.certificateNo
        );
        setShowPrintOptions(false);
        executePrintWithLayout({
            docKind: 'certificate',
            title: docTitle,
            settings,
        });
    };

    const updateField = <K extends keyof CertificateForm>(key: K, value: CertificateForm[K]) => {
        setForm(prev => ({ ...prev, [key]: value }));
    };

    return (
        <div className="awards-cert-page">
            {/* Floating Apple Toast */}
            {toast && (
                <div className={`awards-toast no-print ${toast.type}`} role="status">
                    {toast.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
                    <span>{toast.message}</span>
                    <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
                        <X size={14} />
                    </button>
                </div>
            )}

            {/* Header */}
            <header className="awards-header no-print">
                <div className="awards-header-left">
                    <div className="awards-header-icon">
                        <Award size={20} />
                    </div>
                    <div>
                        <h1>School Certificates</h1>
                        <p>Create Student of the Year, Graduation, and Achievement certificates for any student</p>
                    </div>
                </div>

                <div className="awards-header-actions">
                    <button type="button" className="aw-btn secondary" onClick={handleReset}>
                        <RotateCcw size={16} />
                        <span>Reset</span>
                    </button>
                    <button type="button" className="aw-btn primary" onClick={handlePrint}>
                        <Printer size={16} />
                        <span>Print / Save PDF</span>
                    </button>
                </div>
            </header>

            {/* 3 Template Selector Bar */}
            <section className="awards-template-bar no-print" aria-label="Certificate Templates">
                {CERTIFICATE_TEMPLATES.map(tpl => {
                    const Icon = tpl.icon;
                    const active = selectedType === tpl.id;
                    return (
                        <button
                            key={tpl.id}
                            type="button"
                            className={`aw-template-pill ${active ? 'active' : ''}`}
                            style={{ '--tpl-color': tpl.accentColor } as React.CSSProperties}
                            onClick={() => handleSwitchTemplate(tpl.id)}
                        >
                            <div className="aw-tpl-icon">
                                <Icon size={18} />
                            </div>
                            <div className="aw-tpl-text">
                                <strong>{tpl.title}</strong>
                                <span>{tpl.subtitle}</span>
                            </div>
                        </button>
                    );
                })}
            </section>

            {/* Simple Clean Split Workspace */}
            <div className="awards-workspace">
                {/* Left: Simple Form Controls */}
                <aside className="awards-controls-card no-print">
                    <div className="controls-section">
                        <label className="section-label">1. Select Student</label>
                        <div className="aw-search-wrap">
                            <Search size={16} className="aw-search-ico" />
                            <input
                                type="text"
                                placeholder={loadingStudents ? 'Loading students...' : 'Search student name or reg no...'}
                                value={searchQuery}
                                onFocus={() => setShowDropdown(true)}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setShowDropdown(true);
                                }}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    className="aw-search-clear"
                                    onClick={() => {
                                        setSearchQuery('');
                                        setShowDropdown(false);
                                    }}
                                >
                                    <X size={13} />
                                </button>
                            )}

                            {showDropdown && (
                                <div className="aw-dropdown">
                                    {filteredStudents.length === 0 ? (
                                        <div className="aw-dropdown-empty">No student matched — enter name below manually.</div>
                                    ) : (
                                        filteredStudents.map(st => (
                                            <button
                                                key={st.id}
                                                type="button"
                                                className="aw-dropdown-row"
                                                onClick={() => handleSelectStudent(st)}
                                            >
                                                <div className="aw-mini-avatar">
                                                    {st.photo_url ? (
                                                        <CachedImage src={st.photo_url} alt={st.full_name} />
                                                    ) : (
                                                        <span>{st.full_name.charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                                <div className="aw-dropdown-meta">
                                                    <strong>{st.full_name}</strong>
                                                    <span>
                                                        Class {st.classes?.class_name || 'N/A'} • Reg: {st.registration_number || 'N/A'}
                                                    </span>
                                                </div>
                                                <ChevronRight size={14} className="aw-chev" />
                                            </button>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="controls-section">
                        <label className="section-label">2. Certificate Details</label>
                        <div className="aw-form-grid">
                            <div className="aw-field span-2">
                                <label>Student Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Aarav Patil"
                                    value={form.studentName}
                                    onChange={(e) => updateField('studentName', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Class / Grade</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Class 5 - A"
                                    value={form.className}
                                    onChange={(e) => updateField('className', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Academic Year</label>
                                <input
                                    type="text"
                                    value={form.academicYear}
                                    onChange={(e) => updateField('academicYear', e.target.value)}
                                />
                            </div>

                            <div className="aw-field span-2">
                                <label>Certificate Heading</label>
                                <input
                                    type="text"
                                    value={form.citationTitle}
                                    onChange={(e) => updateField('citationTitle', e.target.value)}
                                />
                            </div>

                            <div className="aw-field span-2">
                                <label>Citation / Achievement Note</label>
                                <textarea
                                    rows={3}
                                    value={form.description}
                                    onChange={(e) => updateField('description', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Date</label>
                                <input
                                    type="date"
                                    value={form.awardDate}
                                    onChange={(e) => updateField('awardDate', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Certificate No.</label>
                                <input
                                    type="text"
                                    value={form.certificateNo}
                                    onChange={(e) => updateField('certificateNo', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Left Signature</label>
                                <input
                                    type="text"
                                    value={form.signatoryLeft}
                                    onChange={(e) => updateField('signatoryLeft', e.target.value)}
                                />
                            </div>

                            <div className="aw-field">
                                <label>Right Signature</label>
                                <input
                                    type="text"
                                    value={form.signatoryRight}
                                    onChange={(e) => updateField('signatoryRight', e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="aw-toggles">
                            <label className="aw-toggle-chip">
                                <input
                                    type="checkbox"
                                    checked={form.showPhoto}
                                    onChange={(e) => updateField('showPhoto', e.target.checked)}
                                />
                                <span>Student Photo</span>
                            </label>
                            <label className="aw-toggle-chip">
                                <input
                                    type="checkbox"
                                    checked={form.showSeal}
                                    onChange={(e) => updateField('showSeal', e.target.checked)}
                                />
                                <span>Award Seal</span>
                            </label>
                        </div>
                    </div>
                </aside>

                {/* Right: Live A4 Landscape Preview */}
                <main className="awards-preview-stage">
                    <div className="preview-stage-top no-print">
                        <span className="stage-indicator">
                            <Sparkles size={14} />
                            Live A4 Landscape Certificate Preview
                        </span>
                    </div>

                    <div className="awards-canvas-wrap">
                        {/* ===================================================== */}
                        {/* TEMPLATE 1: STUDENT OF THE YEAR (GOLD CREST)          */}
                        {/* ===================================================== */}
                        {selectedType === 'student_of_year' && (
                            <article className="award-sheet tpl-year" id="printable-certificate">
                                <div className="year-gold-border">
                                    <div className="year-inner-border">
                                        <span className="yr-corner tl" aria-hidden="true">✦</span>
                                        <span className="yr-corner tr" aria-hidden="true">✦</span>
                                        <span className="yr-corner bl" aria-hidden="true">✦</span>
                                        <span className="yr-corner br" aria-hidden="true">✦</span>

                                        <header className="yr-header">
                                            <img src="/logo.jpeg" alt="GKVS Logo" className="yr-logo" />
                                            <div className="yr-school-info">
                                                <div className="yr-trust">APPAJI EDUCATION TRUST (R.)</div>
                                                <h2>GRAMEENA KRIDA VASATI SHALE</h2>
                                                <p>Sharan Sirasagi, Kalaburagi • Academic Year {form.academicYear}</p>
                                            </div>
                                            {form.showPhoto && (
                                                <div className="yr-photo-frame">
                                                    {form.photoUrl ? (
                                                        <CachedImage src={form.photoUrl} alt={form.studentName || 'Student'} />
                                                    ) : (
                                                        <span>{(form.studentName || 'S').charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                            )}
                                        </header>

                                        <div className="yr-title-block">
                                            <div className="yr-trophy-badge">
                                                <Trophy size={20} />
                                                <span>ANNUAL HONOUR AWARD</span>
                                            </div>
                                            <h1>{form.citationTitle || 'STUDENT OF THE YEAR'}</h1>
                                        </div>

                                        <p className="yr-presented">THIS HONOUR IS PROUDLY PRESENTED TO</p>

                                        <div className="yr-recipient">
                                            {form.studentName || 'Student Full Name'}
                                        </div>

                                        <div className="yr-class-line">
                                            {form.className ? `Class ${form.className}` : 'Student'}
                                            {form.registrationNo ? `  •  Reg No: ${form.registrationNo}` : ''}
                                        </div>

                                        <p className="yr-citation">{form.description}</p>

                                        <footer className="yr-footer">
                                            <div className="yr-sig">
                                                <div className="yr-sig-line" />
                                                <strong>{form.signatoryLeft}</strong>
                                                <span>Date: {formatDateReadable(form.awardDate)}</span>
                                            </div>

                                            {form.showSeal && (
                                                <div className="yr-gold-seal">
                                                    <span>★ GKVS ★</span>
                                                    <strong>EXCELLENCE</strong>
                                                    <small>{form.academicYear}</small>
                                                </div>
                                            )}

                                            <div className="yr-sig">
                                                <div className="yr-sig-line" />
                                                <strong>{form.signatoryRight}</strong>
                                                <span>Ref: {form.certificateNo}</span>
                                            </div>
                                        </footer>
                                    </div>
                                </div>
                            </article>
                        )}

                        {/* ===================================================== */}
                        {/* TEMPLATE 2: GRADUATION CERTIFICATE (NAVY CEREMONIAL)  */}
                        {/* ===================================================== */}
                        {selectedType === 'graduation' && (
                            <article className="award-sheet tpl-grad" id="printable-certificate">
                                <div className="grad-navy-frame">
                                    <div className="grad-gold-inset">
                                        <header className="grad-header">
                                            <img src="/logo.jpeg" alt="GKVS Logo" className="grad-logo" />
                                            <div className="grad-school">
                                                <span className="grad-trust">Appaji Education Trust (R.)</span>
                                                <h2>GRAMEENA KRIDA VASATI SHALE</h2>
                                                <p>Sharan Sirasagi, Kalaburagi</p>
                                            </div>
                                            {form.showPhoto && (
                                                <div className="grad-photo">
                                                    {form.photoUrl ? (
                                                        <CachedImage src={form.photoUrl} alt={form.studentName || 'Student'} />
                                                    ) : (
                                                        <span>{(form.studentName || 'G').charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                            )}
                                        </header>

                                        <div className="grad-banner-wrap">
                                            <GraduationCap size={26} className="grad-cap-icon" />
                                            <h1>{form.citationTitle || 'CERTIFICATE OF GRADUATION'}</h1>
                                            <div className="grad-divider" />
                                        </div>

                                        <p className="grad-sub-lead">Be it known that</p>

                                        <div className="grad-student-name">
                                            {form.studentName || 'Graduate Name'}
                                        </div>

                                        <div className="grad-stage-pill">
                                            {form.className ? `Graduating Class: ${form.className}` : 'Graduating Student'} &nbsp;•&nbsp; Session {form.academicYear}
                                        </div>

                                        <p className="grad-body-text">{form.description}</p>

                                        <footer className="grad-footer">
                                            <div className="grad-sig">
                                                <div className="grad-sig-rule" />
                                                <strong>{form.signatoryLeft}</strong>
                                                <span>Issued: {formatDateReadable(form.awardDate)}</span>
                                            </div>

                                            {form.showSeal && (
                                                <div className="grad-ribbon-seal">
                                                    <GraduationCap size={18} />
                                                    <strong>GRADUATE</strong>
                                                    <span>{form.academicYear}</span>
                                                </div>
                                            )}

                                            <div className="grad-sig">
                                                <div className="grad-sig-rule" />
                                                <strong>{form.signatoryRight}</strong>
                                                <span>No. {form.certificateNo}</span>
                                            </div>
                                        </footer>
                                    </div>
                                </div>
                            </article>
                        )}

                        {/* ===================================================== */}
                        {/* TEMPLATE 3: SCHOOL ACHIEVEMENT (CUPERTINO MODERN)     */}
                        {/* ===================================================== */}
                        {selectedType === 'achievement' && (
                            <article className="award-sheet tpl-achieve" id="printable-certificate">
                                <div className="ach-side-stripe" />

                                <div className="ach-main">
                                    <header className="ach-header">
                                        <div className="ach-brand">
                                            <img src="/logo.jpeg" alt="GKVS Logo" className="ach-logo" />
                                            <div>
                                                <span>Appaji Education Trust (R.)</span>
                                                <h2>Grameena Krida Vasati Shale</h2>
                                                <p>Sharan Sirasagi, Kalaburagi</p>
                                            </div>
                                        </div>
                                        <div className="ach-meta-right">
                                            <span className="ach-session-pill">{form.academicYear}</span>
                                            <small>{form.certificateNo}</small>
                                        </div>
                                    </header>

                                    <div className="ach-center-stage">
                                        <div className="ach-hero-row">
                                            {form.showPhoto && (
                                                <div className="ach-avatar">
                                                    {form.photoUrl ? (
                                                        <CachedImage src={form.photoUrl} alt={form.studentName || 'Student'} />
                                                    ) : (
                                                        <span>{(form.studentName || 'A').charAt(0).toUpperCase()}</span>
                                                    )}
                                                </div>
                                            )}
                                            <div>
                                                <div className="ach-kicker">
                                                    <Award size={15} />
                                                    <span>RECOGNITION OF MERIT</span>
                                                </div>
                                                <h1>{form.citationTitle || 'CERTIFICATE OF ACHIEVEMENT'}</h1>
                                            </div>
                                        </div>

                                        <div className="ach-awarded-box">
                                            <span className="ach-proudly">PROUDLY AWARDED TO</span>
                                            <div className="ach-student-name">
                                                {form.studentName || 'Student Full Name'}
                                            </div>
                                            <div className="ach-student-sub">
                                                {form.className ? `Class ${form.className}` : 'Student'}
                                                {form.registrationNo ? ` • Reg No: ${form.registrationNo}` : ''}
                                            </div>
                                            <p className="ach-desc">{form.description}</p>
                                        </div>
                                    </div>

                                    <footer className="ach-footer">
                                        <div className="ach-sig">
                                            <div className="ach-sig-line" />
                                            <strong>{form.signatoryLeft}</strong>
                                            <span>{formatDateReadable(form.awardDate)}</span>
                                        </div>

                                        {form.showSeal && (
                                            <div className="ach-blue-seal">
                                                <Award size={18} />
                                                <span>MERIT SEAL</span>
                                            </div>
                                        )}

                                        <div className="ach-sig">
                                            <div className="ach-sig-line" />
                                            <strong>{form.signatoryRight}</strong>
                                            <span>Grameena Krida Vasati Shale</span>
                                        </div>
                                    </footer>
                                </div>
                            </article>
                        )}
                    </div>
                </main>
            </div>

            <PrintOptionsModal
                isOpen={showPrintOptions}
                docKind="certificate"
                documentLabel={CERTIFICATE_TEMPLATES.find(t => t.id === selectedType)?.title || 'Certificate'}
                onClose={() => setShowPrintOptions(false)}
                onPrint={handleConfirmPrint}
            />
        </div>
    );
}
