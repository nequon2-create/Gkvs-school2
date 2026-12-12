import { useState, useCallback, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { fetchAllPaginated } from '../utils/supabasePagination';
import { getWebCache, invalidateWebCache, invalidateWebCachePrefix, setWebCache } from '../utils/webDataCache';
import { prefetchCachedMedia } from '../utils/mediaCache';
import type { StudentListItem, FilterOptions } from '../types/list.types';

export type StudentSortOrder = 'newest' | 'name';

interface UseStudentsReturn {
    students: StudentListItem[];
    loading: boolean;
    error: string | null;
    sortBy: StudentSortOrder;
    setSortBy: (sort: StudentSortOrder) => void;
    fetchStudents: () => Promise<void>;
    searchStudents: (query: string) => void;
    filterStudents: (filters: FilterOptions) => void;
    deleteStudent: (id: string) => Promise<boolean>;
    refreshStudents: () => Promise<void>;
}

function matchesStudentSearch(student: StudentListItem, searchLower: string): boolean {
    return (
        (student.full_name || '').toLowerCase().includes(searchLower) ||
        (student.registration_number || '').toLowerCase().includes(searchLower) ||
        (student.login_id || '').toLowerCase().includes(searchLower) ||
        (student.parent_name || '').toLowerCase().includes(searchLower)
    );
}

function sortStudentList(list: StudentListItem[], sortBy: StudentSortOrder): StudentListItem[] {
    const copy = [...list];
    if (sortBy === 'newest') {
        return copy.sort((a, b) => {
            const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (tb !== ta) return tb - ta;
            return (a.full_name || '').localeCompare(b.full_name || '');
        });
    }
    return copy.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
}

export function useStudents(initialSort: StudentSortOrder = 'newest'): UseStudentsReturn {
    const [students, setStudents] = useState<StudentListItem[]>(
        () => getWebCache<StudentListItem[]>('students_all', 3 * 60 * 1000) ?? [],
    );
    const [allStudents, setAllStudents] = useState<StudentListItem[]>(
        () => getWebCache<StudentListItem[]>('students_all', 3 * 60 * 1000) ?? [],
    );
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [filters, setFilters] = useState<FilterOptions>({});
    const [sortBy, setSortBy] = useState<StudentSortOrder>(initialSort);

    const fetchStudents = useCallback(async (forceRefresh = false) => {
        try {
            if (!forceRefresh) {
                const cached = getWebCache<StudentListItem[]>('students_all', 3 * 60 * 1000);
                if (cached) {
                    setAllStudents(cached);
                    setLoading(false);
                    void prefetchCachedMedia(cached.map((s) => s.photo_url), 40);
                    return;
                }
            }
            setLoading(true);
            setError(null);

            console.log('📚 Fetching students from database...');

            const data = await fetchAllPaginated<any>((from, to) =>
                supabase
                    .from('students')
                    .select(`
                        id,
                        registration_number,
                        full_name,
                        date_of_birth,
                        gender,
                        class_id,
                        section,
                        roll_number,
                        photo_url,
                        parent_name,
                        parent_phone,
                        parent_email,
                        address,
                        academic_year_id,
                        is_active,
                        login_id,
                        created_at,
                        classes (
                            id,
                            class_name,
                            section
                        ),
                        academic_years (
                            id,
                            year_name
                        )
                    `)
                    .order('full_name', { ascending: true })
                    .range(from, to)
            );

            console.log(`✅ Fetched ${data.length} students`);
            const typed = data as StudentListItem[];
            setWebCache('students_all', typed);
            setAllStudents(typed);
            void prefetchCachedMedia(typed.map((s) => s.photo_url), 40);
        } catch (err: any) {
            const errorMessage = err.message || 'Failed to fetch students';
            setError(errorMessage);
            console.error('Error:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    const searchStudents = useCallback((query: string) => {
        setSearchQuery(query);
    }, []);

    const filterStudents = useCallback((filters: FilterOptions) => {
        setFilters(filters);
    }, []);

    useEffect(() => {
        let isCancelled = false;

        const applyFiltersAndSearch = async () => {
            // 1. If filtering by a historical academic year, fetch from history
            if (filters.academicYearId && !filters.skipHistory) {
                try {
                    const { data: yearData } = await supabase
                        .from('academic_years')
                        .select('is_current')
                        .eq('id', filters.academicYearId)
                        .single();

                    if (yearData && !yearData.is_current) {
                        setLoading(true);
                        const { data: historyData, error: historyError } = await supabase
                            .from('student_enrollment_history')
                            .select(`
                                status,
                                class_id,
                                academic_year_id,
                                students (*),
                                classes (id, class_name, section),
                                academic_years (id, year_name)
                            `)
                            .eq('academic_year_id', filters.academicYearId);

                        if (historyError) throw historyError;

                        if (isCancelled) return;

                        let historicalStudents = (historyData || []).map((h: any) => ({
                            ...h.students,
                            class_id: h.class_id,
                            academic_year_id: h.academic_year_id,
                            is_active: h.status === 'active' || h.status === 'completed',
                            classes: h.classes,
                            academic_years: h.academic_years
                        })) as StudentListItem[];

                        // Apply remaining filters locally on historical data
                        if (filters.classId) {
                            historicalStudents = historicalStudents.filter(s => s.class_id === filters.classId);
                        }
                        if (filters.gender) {
                            historicalStudents = historicalStudents.filter(s => s.gender === filters.gender);
                        }
                        if (filters.isActive !== undefined) {
                            historicalStudents = historicalStudents.filter(s => s.is_active === filters.isActive);
                        }

                        // Apply search query locally
                        if (searchQuery.trim()) {
                            const searchLower = searchQuery.toLowerCase();
                            historicalStudents = historicalStudents.filter(student => matchesStudentSearch(student, searchLower));
                        }

                        setStudents(sortStudentList(historicalStudents, sortBy));
                        setLoading(false);
                        return;
                    }
                } catch (err) {
                    console.error('Failed to filter historical students', err);
                    setLoading(false);
                }
            }

            // 2. Normal local filtering for current active students
            let result = [...allStudents];

            if (filters.classId) {
                result = result.filter(s => s.class_id === filters.classId);
            }
            if (filters.academicYearId) {
                result = result.filter(
                    s => s.academic_year_id === filters.academicYearId || !s.academic_year_id
                );
            }
            if (filters.gender) {
                result = result.filter(s => s.gender === filters.gender);
            }
            if (filters.isActive !== undefined) {
                result = result.filter(s => s.is_active === filters.isActive);
            }

            // Apply search query locally
            if (searchQuery.trim()) {
                const searchLower = searchQuery.toLowerCase();
                result = result.filter(student => matchesStudentSearch(student, searchLower));
            }

            if (!isCancelled) {
                setStudents(sortStudentList(result, sortBy));
            }
        };

        applyFiltersAndSearch();

        return () => {
            isCancelled = true;
        };
    }, [allStudents, filters, searchQuery, sortBy]);

    const deleteStudent = useCallback(async (id: string): Promise<boolean> => {
        try {
            console.log(`🗑️ Permanently deleting student: ${id}`);

            const { data: deletedRows, error: deleteError } = await supabase
                .from('students')
                .delete()
                .eq('id', id)
                .select('id');

            if (deleteError) throw deleteError;
            if (!deletedRows || deletedRows.length === 0) {
                throw new Error('Student could not be deleted. Please verify your admin permissions.');
            }

            console.log('✅ Student permanently deleted');
            invalidateWebCache('students_all', 'dashboard_overview', 'classes_page_overview', 'student_attendance_classes', 'marks_students_averages', 'certifications_directory');
            invalidateWebCachePrefix('class_students_', 'fee_reports_', 'leaderboard_');
            await fetchStudents(true);
            return true;
        } catch (err: any) {
            console.error('❌ Error deleting student:', err);
            setError(err.message || 'Failed to delete student');
            return false;
        }
    }, [fetchStudents]);

    const refreshStudents = useCallback(async () => {
        await fetchStudents(true);
    }, [fetchStudents]);

    useEffect(() => {
        void Promise.resolve().then(() => fetchStudents());
    }, [fetchStudents]);

    return {
        students,
        loading,
        error,
        sortBy,
        setSortBy,
        fetchStudents,
        searchStudents,
        filterStudents,
        deleteStudent,
        refreshStudents,
    };
}
