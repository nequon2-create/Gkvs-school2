import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    BookOpen,
    Plus,
    Search,
    Pencil,
    Trash2,
    X,
    Globe,
    GraduationCap,
    AlertTriangle,
    CheckCircle2
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getWebCache, setWebCache } from '../utils/webDataCache';
import './SubjectsPage.css';

interface SubjectRow {
    id: string;
    subject_name: string;
    subject_code: string;
    class_id: string | null;
    teacher_id: string | null;
    created_at?: string;
    updated_at?: string;
    classes?: { class_name: string; section: string | null } | null;
    teachers?: { full_name: string } | null;
}

interface SchoolClass {
    id: string;
    class_name: string;
    section: string | null;
    numeric_value: number;
}

interface TeacherOption {
    id: string;
    full_name: string;
}

interface DeleteImpact {
    marksCount: number;
    schedulesCount: number;
    homeworkCount: number;
}

function suggestSubjectCode(name: string, classId: string, classes: SchoolClass[]): string {
    const clean = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const prefix = (clean.slice(0, 3) || 'SUB').padEnd(3, 'X');
    if (!classId) return `${prefix}-GLB`;
    const cls = classes.find((c) => c.id === classId);
    const suffix = cls
        ? cls.class_name.replace(/\s+/g, '').toUpperCase().padStart(2, '0')
        : '01';
    return `${prefix}-${suffix}`;
}

export function SubjectsPage() {
    const [searchParams] = useSearchParams();
    const initialClassFilter = searchParams.get('classId') || 'all';

    const [subjects, setSubjects] = useState<SubjectRow[]>([]);
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [teachers, setTeachers] = useState<TeacherOption[]>([]);
    const [loading, setLoading] = useState(true);

    // Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [classFilter, setClassFilter] = useState<string>(initialClassFilter);

    // Add / Edit Modal
    const [formOpen, setFormOpen] = useState(false);
    const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null);
    const [formName, setFormName] = useState('');
    const [formCode, setFormCode] = useState('');
    const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
    const [formClassId, setFormClassId] = useState<string>('');
    const [formTeacherId, setFormTeacherId] = useState<string>('');
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    // Delete Modal
    const [subjectToDelete, setSubjectToDelete] = useState<SubjectRow | null>(null);
    const [deleteImpact, setDeleteImpact] = useState<DeleteImpact | null>(null);
    const [loadingImpact, setLoadingImpact] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Feedback Toast
    const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 3500);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useEffect(() => {
        void Promise.resolve().then(() => fetchAllData());
    }, []);

    const fetchAllData = async (forceRefresh = false) => {
        if (!forceRefresh) {
            const cached = getWebCache<{
                subjects: SubjectRow[];
                classes: SchoolClass[];
                teachers: TeacherOption[];
            }>('subjects_page_bundle', 5 * 60 * 1000);
            if (cached) {
                setSubjects(cached.subjects);
                setClasses(cached.classes);
                setTeachers(cached.teachers);
                setLoading(false);
                return;
            }
        }

        setLoading(true);
        try {
            const [subjRes, classRes, teachRes] = await Promise.all([
                supabase
                    .from('subjects')
                    .select('id, subject_name, subject_code, class_id, teacher_id, created_at, updated_at, classes(class_name, section), teachers(full_name)')
                    .order('subject_name', { ascending: true }),
                supabase
                    .from('classes')
                    .select('id, class_name, section, numeric_value')
                    .order('numeric_value', { ascending: true }),
                supabase
                    .from('teachers')
                    .select('id, full_name')
                    .order('full_name', { ascending: true }),
            ]);

            if (subjRes.error) throw subjRes.error;
            if (classRes.error) throw classRes.error;
            if (teachRes.error) throw teachRes.error;

            const nextSubjects = (subjRes.data as unknown as SubjectRow[]) || [];
            const nextClasses = classRes.data || [];
            const nextTeachers = teachRes.data || [];

            setSubjects(nextSubjects);
            setClasses(nextClasses);
            setTeachers(nextTeachers);
            setWebCache('subjects_page_bundle', {
                subjects: nextSubjects,
                classes: nextClasses,
                teachers: nextTeachers,
            });
        } catch (err: any) {
            console.error('Error loading subjects:', err);
            setToast({ type: 'error', message: err.message || 'Failed to load subjects.' });
        } finally {
            setLoading(false);
        }
    };

    const formatClassLabel = (cls?: { class_name: string; section: string | null } | null) => {
        if (!cls) return 'All Classes (Global)';
        return `Class ${cls.class_name}${cls.section ? ` (${cls.section})` : ''}`;
    };

    const openAddModal = () => {
        const preselectedClass = classFilter !== 'all' && classFilter !== 'global' ? classFilter : '';
        setEditingSubject(null);
        setFormName('');
        setFormCode('');
        setCodeManuallyEdited(false);
        setFormClassId(preselectedClass);
        setFormTeacherId('');
        setFormError(null);
        setFormOpen(true);
    };

    const openEditModal = (subject: SubjectRow) => {
        setEditingSubject(subject);
        setFormName(subject.subject_name);
        setFormCode(subject.subject_code);
        setCodeManuallyEdited(true);
        setFormClassId(subject.class_id || '');
        setFormTeacherId(subject.teacher_id || '');
        setFormError(null);
        setFormOpen(true);
    };

    const handleNameChange = (value: string) => {
        setFormName(value);
        if (!editingSubject && !codeManuallyEdited) {
            setFormCode(suggestSubjectCode(value, formClassId, classes));
        }
    };

    const handleClassChange = (value: string) => {
        setFormClassId(value);
        if (!editingSubject && !codeManuallyEdited && formName.trim()) {
            setFormCode(suggestSubjectCode(formName, value, classes));
        }
    };

    const handleSaveSubject = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError(null);

        const trimmedName = formName.trim();
        const trimmedCode = formCode.trim().toUpperCase();

        if (!trimmedName) {
            setFormError('Subject name is required.');
            return;
        }
        if (!trimmedCode) {
            setFormError('Subject code is required.');
            return;
        }

        const payload = {
            subject_name: trimmedName,
            subject_code: trimmedCode,
            class_id: formClassId || null,
            teacher_id: formTeacherId || null,
            updated_at: new Date().toISOString(),
        };

        setSaving(true);
        try {
            if (editingSubject) {
                const { data, error } = await supabase
                    .from('subjects')
                    .update(payload)
                    .eq('id', editingSubject.id)
                    .select('id, subject_name, subject_code, class_id, teacher_id, created_at, updated_at, classes(class_name, section), teachers(full_name)');

                if (error) throw error;
                if (!data || data.length === 0) {
                    throw new Error('Subject update was blocked by database permissions.');
                }

                const updated = data[0] as unknown as SubjectRow;
                setSubjects((prev) => {
                    const next = prev
                        .map((item) => (item.id === updated.id ? updated : item))
                        .sort((a, b) => a.subject_name.localeCompare(b.subject_name));
                    setWebCache('subjects_page_bundle', { subjects: next, classes, teachers });
                    return next;
                });
                setToast({ type: 'success', message: `Updated "${updated.subject_name}"` });
            } else {
                const { data, error } = await supabase
                    .from('subjects')
                    .insert(payload)
                    .select('id, subject_name, subject_code, class_id, teacher_id, created_at, updated_at, classes(class_name, section), teachers(full_name)');

                if (error) throw error;
                if (!data || data.length === 0) {
                    throw new Error('Subject creation was blocked by database permissions.');
                }

                const created = data[0] as unknown as SubjectRow;
                setSubjects((prev) => {
                    const next = [...prev, created].sort((a, b) => a.subject_name.localeCompare(b.subject_name));
                    setWebCache('subjects_page_bundle', { subjects: next, classes, teachers });
                    return next;
                });
                setToast({ type: 'success', message: `Added "${created.subject_name}"` });
            }

            setFormOpen(false);
        } catch (err: any) {
            if (err?.code === '23505') {
                setFormError('A subject with this code already exists in the selected class.');
            } else {
                setFormError(err?.message || 'Failed to save subject.');
            }
        } finally {
            setSaving(false);
        }
    };

    const openDeleteModal = async (subject: SubjectRow) => {
        setSubjectToDelete(subject);
        setDeleteImpact(null);
        setLoadingImpact(true);
        try {
            const [marksRes, schedRes, hwRes] = await Promise.all([
                supabase.from('marks').select('id', { count: 'exact', head: true }).eq('subject_id', subject.id),
                supabase.from('exam_schedules').select('id', { count: 'exact', head: true }).eq('subject_id', subject.id),
                supabase.from('homework').select('id', { count: 'exact', head: true }).eq('subject_id', subject.id),
            ]);

            setDeleteImpact({
                marksCount: marksRes.count || 0,
                schedulesCount: schedRes.count || 0,
                homeworkCount: hwRes.count || 0,
            });
        } catch (err) {
            console.error('Error checking subject usage:', err);
            setDeleteImpact({ marksCount: 0, schedulesCount: 0, homeworkCount: 0 });
        } finally {
            setLoadingImpact(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!subjectToDelete) return;
        setDeleting(true);
        try {
            const { data, error } = await supabase
                .from('subjects')
                .delete()
                .eq('id', subjectToDelete.id)
                .select('id');

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error('Delete was blocked by database permissions.');
            }

            const removedName = subjectToDelete.subject_name;
            setSubjects((prev) => {
                const next = prev.filter((s) => s.id !== subjectToDelete.id);
                setWebCache('subjects_page_bundle', { subjects: next, classes, teachers });
                return next;
            });
            setSubjectToDelete(null);
            setToast({ type: 'success', message: `Deleted "${removedName}" permanently.` });
        } catch (err: any) {
            console.error('Error deleting subject:', err);
            setToast({ type: 'error', message: err?.message || 'Failed to delete subject.' });
        } finally {
            setDeleting(false);
        }
    };

    const filteredSubjects = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return subjects.filter((s) => {
            if (classFilter === 'global' && s.class_id !== null) return false;
            if (classFilter !== 'all' && classFilter !== 'global' && s.class_id !== classFilter) return false;

            if (!q) return true;
            const className = s.classes?.class_name?.toLowerCase() || 'all classes global';
            const teacherName = s.teachers?.full_name?.toLowerCase() || '';
            return (
                s.subject_name.toLowerCase().includes(q) ||
                s.subject_code.toLowerCase().includes(q) ||
                className.includes(q) ||
                teacherName.includes(q)
            );
        });
    }, [subjects, searchQuery, classFilter]);

    const stats = useMemo(() => {
        const globalCount = subjects.filter((s) => !s.class_id).length;
        return {
            total: subjects.length,
            global: globalCount,
            classSpecific: subjects.length - globalCount,
        };
    }, [subjects]);

    return (
        <div className="subjects-page">
            <div className="subjects-header">
                <div>
                    <h1 className="subjects-title">Subjects Management</h1>
                    <p className="subjects-subtitle">
                        Add, edit, or delete global and class-specific subjects across the school.
                    </p>
                </div>
                <button className="subjects-add-btn" onClick={openAddModal}>
                    <Plus size={18} />
                    Add Subject
                </button>
            </div>

            {toast && (
                <div className={`subjects-toast ${toast.type}`}>
                    {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                    <span>{toast.message}</span>
                </div>
            )}

            <div className="subjects-stats-row">
                <div className="subjects-stat-card">
                    <div className="subjects-stat-value">{stats.total}</div>
                    <div className="subjects-stat-label">Total Subjects</div>
                </div>
                <div className="subjects-stat-card">
                    <div className="subjects-stat-value">{stats.global}</div>
                    <div className="subjects-stat-label">Global (All Classes)</div>
                </div>
                <div className="subjects-stat-card">
                    <div className="subjects-stat-value">{stats.classSpecific}</div>
                    <div className="subjects-stat-label">Class-Specific Subjects</div>
                </div>
            </div>

            <div className="subjects-toolbar">
                <div className="subjects-search-wrap">
                    <Search size={17} className="subjects-search-icon" />
                    <input
                        type="text"
                        className="subjects-search-input"
                        placeholder="Search by subject name, code, class, or teacher..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <select
                    className="subjects-filter-select"
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                >
                    <option value="all">All Subjects</option>
                    <option value="global">Global (All Classes)</option>
                    {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                            Class {cls.class_name}{cls.section ? ` (${cls.section})` : ''}
                        </option>
                    ))}
                </select>
            </div>

            <div className="subjects-table-card">
                {loading ? (
                    <div className="subjects-empty">Loading subjects...</div>
                ) : filteredSubjects.length === 0 ? (
                    <div className="subjects-empty">
                        <p style={{ margin: '0 0 12px 0', fontSize: '16px', fontWeight: 600, color: '#1D1D1F' }}>
                            No subjects match your filter
                        </p>
                        <button className="subjects-btn-primary" onClick={openAddModal}>
                            + Add First Subject
                        </button>
                    </div>
                ) : (
                    <div className="subjects-table-scroll">
                        <table className="subjects-table">
                            <thead>
                                <tr>
                                    <th>Subject</th>
                                    <th>Code</th>
                                    <th>Class / Scope</th>
                                    <th>Teacher</th>
                                    <th style={{ textAlign: 'right' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredSubjects.map((subject) => (
                                    <tr key={subject.id}>
                                        <td>
                                            <div className="subject-name-cell">
                                                <span className="subject-icon-badge">
                                                    <BookOpen size={16} />
                                                </span>
                                                <span>{subject.subject_name}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="subject-code-pill">{subject.subject_code}</span>
                                        </td>
                                        <td>
                                            <span className={`subject-scope-pill ${subject.class_id ? 'class' : 'global'}`}>
                                                {subject.class_id ? <GraduationCap size={13} /> : <Globe size={13} />}
                                                {formatClassLabel(subject.classes)}
                                            </span>
                                        </td>
                                        <td>{subject.teachers?.full_name || 'Unassigned'}</td>
                                        <td>
                                            <div className="subject-actions-cell">
                                                <button
                                                    type="button"
                                                    className="subject-action-btn edit"
                                                    onClick={() => openEditModal(subject)}
                                                >
                                                    <Pencil size={14} />
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className="subject-action-btn delete"
                                                    onClick={() => openDeleteModal(subject)}
                                                >
                                                    <Trash2 size={14} />
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Add / Edit Subject Modal */}
            {formOpen && (
                <div className="subjects-modal-backdrop" onClick={() => !saving && setFormOpen(false)}>
                    <div className="subjects-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="subjects-modal-header">
                            <h2 className="subjects-modal-title">
                                {editingSubject ? 'Edit Subject' : 'Add New Subject'}
                            </h2>
                            <button
                                type="button"
                                className="subjects-modal-close"
                                onClick={() => !saving && setFormOpen(false)}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveSubject}>
                            {formError && <div className="subjects-form-error">{formError}</div>}

                            <div className="subjects-form-group">
                                <label className="subjects-form-label">Subject Name *</label>
                                <input
                                    type="text"
                                    className="subjects-form-input"
                                    placeholder="e.g. Mathematics, English, Science"
                                    value={formName}
                                    onChange={(e) => handleNameChange(e.target.value)}
                                    autoFocus
                                />
                            </div>

                            <div className="subjects-form-group">
                                <label className="subjects-form-label">Subject Code *</label>
                                <input
                                    type="text"
                                    className="subjects-form-input"
                                    placeholder="e.g. MAT-06"
                                    value={formCode}
                                    onChange={(e) => {
                                        setCodeManuallyEdited(true);
                                        setFormCode(e.target.value);
                                    }}
                                />
                                <div className="subjects-form-hint">
                                    Must be unique within the same class.
                                </div>
                            </div>

                            <div className="subjects-form-group">
                                <label className="subjects-form-label">Assigned Class</label>
                                <select
                                    className="subjects-form-select"
                                    value={formClassId}
                                    onChange={(e) => handleClassChange(e.target.value)}
                                >
                                    <option value="">All Classes (Global)</option>
                                    {classes.map((cls) => (
                                        <option key={cls.id} value={cls.id}>
                                            Class {cls.class_name}{cls.section ? ` (${cls.section})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="subjects-form-group">
                                <label className="subjects-form-label">Assigned Teacher (Optional)</label>
                                <select
                                    className="subjects-form-select"
                                    value={formTeacherId}
                                    onChange={(e) => setFormTeacherId(e.target.value)}
                                >
                                    <option value="">Unassigned</option>
                                    {teachers.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.full_name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="subjects-modal-footer">
                                <button
                                    type="button"
                                    className="subjects-btn-secondary"
                                    onClick={() => setFormOpen(false)}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="subjects-btn-primary"
                                    disabled={saving}
                                >
                                    {saving ? 'Saving...' : editingSubject ? 'Save Changes' : 'Create Subject'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {subjectToDelete && (
                <div className="subjects-modal-backdrop" onClick={() => !deleting && setSubjectToDelete(null)}>
                    <div className="subjects-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="subjects-modal-header">
                            <h2 className="subjects-modal-title">Delete Subject</h2>
                            <button
                                type="button"
                                className="subjects-modal-close"
                                onClick={() => !deleting && setSubjectToDelete(null)}
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <p style={{ margin: '0 0 8px 0', fontSize: '15px', color: '#1D1D1F' }}>
                            Are you sure you want to delete <strong>{subjectToDelete.subject_name}</strong> ({subjectToDelete.subject_code}) for{' '}
                            <strong>{formatClassLabel(subjectToDelete.classes)}</strong>?
                        </p>

                        <div className="subjects-delete-warning">
                            {loadingImpact ? (
                                <span>Checking linked marks, exam schedules, and homework...</span>
                            ) : deleteImpact && (deleteImpact.marksCount > 0 || deleteImpact.schedulesCount > 0 || deleteImpact.homeworkCount > 0) ? (
                                <span>
                                    <strong>Warning:</strong> This subject is linked to{' '}
                                    <strong>{deleteImpact.marksCount}</strong> mark entries,{' '}
                                    <strong>{deleteImpact.schedulesCount}</strong> exam schedules, and{' '}
                                    <strong>{deleteImpact.homeworkCount}</strong> homework items. Deleting it will permanently remove those linked records.
                                </span>
                            ) : (
                                <span>This action permanently deletes the subject and cannot be undone.</span>
                            )}
                        </div>

                        <div className="subjects-modal-footer">
                            <button
                                type="button"
                                className="subjects-btn-secondary"
                                onClick={() => setSubjectToDelete(null)}
                                disabled={deleting}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="subjects-btn-danger"
                                onClick={handleConfirmDelete}
                                disabled={deleting || loadingImpact}
                            >
                                {deleting ? 'Deleting...' : 'Delete Permanently'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
