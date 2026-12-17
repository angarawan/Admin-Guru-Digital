import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Award,
  Save,
  CheckCircle2,
  Users,
  Search,
  Plus,
  Trash2,
  Dices,
  UserCheck,
  Sparkles,
  X,
  Layers,
  Check,
  RotateCcw,
  SlidersHorizontal,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  LayoutGrid,
  ListOrdered,
  Table as TableIcon,
} from 'lucide-react';
import {
  Student,
  ClassItem,
  SkillAssessment,
  SkillAssessmentIndicator,
  AttendanceRecord,
  AppSettings,
} from '../../types';
import { normalizeClassKey } from '../../services/storage';
import { getMaterialsForSemester, TP_OPTIONS } from '../../constants/materials';

interface SkillAssessmentViewProps {
  students: Student[];
  classes: ClassItem[];
  settings: AppSettings;
  existingAssessments: SkillAssessment[];
  attendance?: AttendanceRecord[];
  onSaveAssessmentBatch: (records: SkillAssessment[]) => Promise<void>;
  onDeleteAssessment: (id: string) => Promise<void>;
  onBatchDeleteAssessments?: (ids: string[]) => Promise<void>;
  onNavigateToDashboard?: () => void;
}

export const SkillAssessmentView: React.FC<SkillAssessmentViewProps> = ({
  students,
  classes,
  settings,
  existingAssessments,
  attendance = [],
  onSaveAssessmentBatch,
  onDeleteAssessment,
  onBatchDeleteAssessments,
  onNavigateToDashboard,
}) => {
  const practiceTypes = [
    'Praktik Gerak Dasar / Unjuk Kerja',
    'Permainan Bola Besar (Sepak Bola / Basket / Voli)',
    'Permainan Bola Kecil (Bulu Tangkis / Tenis Meja)',
    'Aktivitas Atletik (Lari / Lompat / Lempar)',
    'Aktivitas Kebugaran Jasmani',
    'Senam Lantai & Ketangkasan',
    'Aktivitas Renang & Air',
    'Presentasi / Diskusi PJOK',
  ];

  const feedbackPresets = [
    'Pelaksanaan gerak sangat baik, teknik terkoordinasi dengan rapi.',
    'Akurasi dan kelancaran gerak baik, pertahankan.',
    'Sikap awal dan akhir sudah tepat, perlu meningkatkan konsistensi gerak.',
    'Perlu bimbingan pada sikap tubuh dan keseimbangan saat bergerak.',
    'Perlu latihan intensif pada koordinasi kaki dan ayunan tangan.',
    'Gerakan aktif dan bersemangat, teknik dasar perlu dimatangkan.',
  ];

  const todayStr = new Date().toISOString().split('T')[0];
  const semesterMaterials = useMemo(
    () => getMaterialsForSemester(settings.semester),
    [settings.semester]
  );

  // Parameters
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [subject, setSubject] = useState<string>(settings.subject || 'PJOK');
  const [selectedTp, setSelectedTp] = useState<number>(1);
  const [topic, setTopic] = useState<string>(semesterMaterials[0] || 'Permainan Sepak Bola');
  const [practiceType, setPracticeType] = useState<string>(practiceTypes[0]);
  const [assessmentDate, setAssessmentDate] = useState<string>(todayStr);

  // Global Min & Max score parameter (default 80 - 88)
  const [paramMinScore, setParamMinScore] = useState<number>(80);
  const [paramMaxScore, setParamMaxScore] = useState<number>(88);
  const [paramMinText, setParamMinText] = useState<string>('80');
  const [paramMaxText, setParamMaxText] = useState<string>('88');

  // Keep selectedClassId synchronized when classes prop changes or if current id is not in classes
  useEffect(() => {
    if (classes.length > 0 && (!selectedClassId || !classes.some((c) => c.id === selectedClassId))) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  useEffect(() => {
    if (settings.subject) {
      setSubject(settings.subject);
    }
  }, [settings.subject]);

  // Keep topic synchronized when semester changes in Pengaturan
  useEffect(() => {
    if (semesterMaterials.length > 0 && !semesterMaterials.includes(topic)) {
      setTopic(semesterMaterials[0]);
    }
  }, [settings.semester, semesterMaterials]);

  // Selected student IDs for evaluation (multi-select)
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  // Dropdown open state for Langkah 2
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsStudentDropdownOpen(false);
      }
    };
    if (isStudentDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isStudentDropdownOpen]);

  // View Layout Mode: 'by-indicator' (default per request) | 'by-student' | 'table'
  const [viewMode, setViewMode] = useState<'by-indicator' | 'by-student' | 'table'>('by-indicator');

  // Indicators list with minScore & maxScore
  const [indicators, setIndicators] = useState<
    Array<{ name: string; weight: number; minScore: number; maxScore: number }>
  >([
    { name: 'Teknik Gerakan Awal / Sikap Tubuh', weight: 1, minScore: 80, maxScore: 88 },
    { name: 'Pelaksanaan Gerak / Akurasi', weight: 1, minScore: 80, maxScore: 88 },
    { name: 'Konsistensi & Kelancaran Gerak', weight: 1, minScore: 80, maxScore: 88 },
    { name: 'Sikap Akhir & Keseimbangan', weight: 1, minScore: 80, maxScore: 88 },
  ]);

  // Helper to get safe numeric score array [min..max] for any indicator
  const getIndicatorRange = (ind: { minScore: number; maxScore: number }): number[] => {
    const min = Math.max(0, Math.min(100, Math.floor(Number.isFinite(ind.minScore) ? ind.minScore : paramMinScore)));
    const max = Math.max(min, Math.min(100, Math.floor(Number.isFinite(ind.maxScore) ? ind.maxScore : paramMaxScore)));
    const count = Math.min(101, max - min + 1);
    return Array.from({ length: count }, (_, i) => min + i);
  };

  // Helper to get safe midpoint default score for an indicator
  const getIndicatorMidScore = (ind: { minScore: number; maxScore: number }): number => {
    const range = getIndicatorRange(ind);
    return range[Math.floor(range.length / 2)] ?? 84;
  };

  // Normalize any raw/legacy score into indicator's [min..max] range
  const normalizeScoreToIndicator = (
    rawScore: number | undefined,
    ind: { minScore: number; maxScore: number }
  ): number => {
    const range = getIndicatorRange(ind);
    const min = range[0];
    const max = range[range.length - 1];
    if (rawScore === undefined || Number.isNaN(rawScore)) {
      return getIndicatorMidScore(ind);
    }
    // Map legacy 1..4 scores if current indicator range is > 4
    if (rawScore >= 1 && rawScore <= 4 && min > 4) {
      return Math.round(min + ((rawScore - 1) / 3) * (max - min));
    }
    return Math.min(max, Math.max(min, Math.round(rawScore)));
  };

  // Scores map: { [studentId]: { scores: number[], feedback: string, notes: string } }
  const [studentGrades, setStudentGrades] = useState<
    Record<string, { scores: number[]; feedback: string; notes: string }>
  >({});

  const [studentSearchTerm, setStudentSearchTerm] = useState('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [randomAnimationStudent, setRandomAnimationStudent] = useState<Student | null>(null);

  // Track student keys saved in the current session per class & TP
  const [sessionSavedKeys, setSessionSavedKeys] = useState<string[]>([]);
  // Filter tab for student selection in Langkah 2: 'ungraded' (default) | 'graded' | 'all'
  const [filterGradedStatus, setFilterGradedStatus] = useState<'ungraded' | 'all' | 'graded'>('ungraded');

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId]
  );

  const isSameClass = (recordClassId: string) => {
    if (recordClassId === selectedClassId) return true;
    if (!currentClass) return false;
    if (recordClassId.toLowerCase() === currentClass.name.toLowerCase()) return true;
    return (
      normalizeClassKey(recordClassId) === normalizeClassKey(currentClass.name) ||
      normalizeClassKey(recordClassId) === normalizeClassKey(currentClass.id)
    );
  };

  // All active students for selected class (sorted alphabetically with class name & normalized fallback)
  const classStudents = useMemo(() => {
    return students
      .filter((s) => s.isActive && isSameClass(s.classId))
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [students, selectedClassId, currentClass]);

  const matchesCurrentSkillSlot = (a: SkillAssessment) => {
    if (!isSameClass(a.classId)) return false;
    if (a.academicYear && settings.academicYear && a.academicYear !== settings.academicYear) return false;
    if (a.semester && settings.semester && a.semester !== settings.semester) return false;
    if (typeof a.tpNumber === 'number') {
      return a.tpNumber === selectedTp;
    }
    return a.topic === topic && a.practiceType === practiceType;
  };

  // Track which TP (1..5) already have saved skill scores for this class
  const tpSavedCounts = useMemo(() => {
    const counts: Record<number, { count: number; topic?: string }> = {
      1: { count: 0 },
      2: { count: 0 },
      3: { count: 0 },
      4: { count: 0 },
      5: { count: 0 },
    };
    existingAssessments.forEach((a) => {
      if (!isSameClass(a.classId)) return;
      if (a.academicYear && settings.academicYear && a.academicYear !== settings.academicYear) return;
      if (a.semester && settings.semester && a.semester !== settings.semester) return;
      if (typeof a.tpNumber === 'number' && a.tpNumber >= 1 && a.tpNumber <= 5) {
        counts[a.tpNumber].count += 1;
        if (!counts[a.tpNumber].topic && a.topic) {
          counts[a.tpNumber].topic = a.topic;
        }
      }
    });
    return counts;
  }, [existingAssessments, selectedClassId, currentClass, settings.academicYear, settings.semester]);

  const handleSelectTp = (tp: number) => {
    setSelectedTp(tp);
    const savedTopic = tpSavedCounts[tp]?.topic;
    if (savedTopic) {
      setTopic(savedTopic);
    } else if (semesterMaterials.length > 0) {
      setTopic(semesterMaterials[(tp - 1) % semesterMaterials.length]);
    }
  };

  // Set of student IDs already evaluated & saved for this class & TP
  const alreadyGradedStudentIds = useMemo(() => {
    const set = new Set<string>();
    const prefix = `${selectedClassId}-tp${selectedTp}-`;
    sessionSavedKeys.forEach((k) => {
      if (k.startsWith(prefix)) {
        set.add(k.slice(prefix.length));
      }
    });
    existingAssessments.forEach((a) => {
      if (matchesCurrentSkillSlot(a)) {
        set.add(a.studentId);
      }
    });
    return set;
  }, [existingAssessments, selectedClassId, currentClass, selectedTp, topic, practiceType, sessionSavedKeys, settings.academicYear, settings.semester]);

  // Ungraded students (haven't been evaluated yet for this topic)
  const ungradedStudents = useMemo(() => {
    return classStudents.filter((s) => !alreadyGradedStudentIds.has(s.id));
  }, [classStudents, alreadyGradedStudentIds]);

  // Graded students (already evaluated and saved)
  const gradedStudents = useMemo(() => {
    return classStudents.filter((s) => alreadyGradedStudentIds.has(s.id));
  }, [classStudents, alreadyGradedStudentIds]);

  // Students marked as "Hadir" (H) or "Terlambat" (T) in attendance
  const presentStudentIds = useMemo(() => {
    const dateRecords = attendance.filter(
      (a) => a.classId === selectedClassId && a.date === assessmentDate
    );

    if (dateRecords.length > 0) {
      return new Set(
        dateRecords.filter((r) => r.status === 'H' || r.status === 'T').map((r) => r.studentId)
      );
    }

    // Fallback: look for the latest attendance date for this class
    const classRecords = attendance.filter((a) => a.classId === selectedClassId);
    if (classRecords.length > 0) {
      const dates = Array.from(new Set(classRecords.map((r) => r.date))).sort().reverse();
      const latestDate = dates[0];
      return new Set(
        classRecords
          .filter((r) => r.date === latestDate && (r.status === 'H' || r.status === 'T'))
          .map((r) => r.studentId)
      );
    }

    return new Set<string>();
  }, [attendance, selectedClassId, assessmentDate]);

  // Filtered student list displayed in dropdown based on filter tab and search term
  const displayClassStudents = useMemo(() => {
    let list = classStudents;
    if (filterGradedStatus === 'ungraded') {
      list = ungradedStudents;
    } else if (filterGradedStatus === 'graded') {
      list = gradedStudents;
    }
    if (!studentSearchTerm.trim()) return list;
    const q = studentSearchTerm.toLowerCase();
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [classStudents, ungradedStudents, gradedStudents, filterGradedStatus, studentSearchTerm]);

  // Actual selected student objects currently being evaluated
  const chosenStudents = useMemo(() => {
    return classStudents.filter((s) => selectedStudentIds.includes(s.id));
  }, [classStudents, selectedStudentIds]);

  // Calculate final score as weighted average of indicator scores within [minScore, maxScore]
  const calculateFinalScore = (scores: number[]): number => {
    let weightedSum = 0;
    let totalWeight = 0;

    indicators.forEach((ind, idx) => {
      const score = normalizeScoreToIndicator(scores[idx], ind);
      weightedSum += score * ind.weight;
      totalWeight += ind.weight;
    });

    if (totalWeight === 0) return 0;
    return Math.round(weightedSum / totalWeight);
  };

  // Helper score label relative to indicator min-max
  const getScoreLabel = (score: number, min: number, max: number): string => {
    const ratio = max === min ? 1 : (score - min) / (max - min);
    if (ratio >= 0.75) return 'Sangat Baik';
    if (ratio >= 0.45) return 'Baik';
    if (ratio >= 0.2) return 'Cukup';
    return 'Perlu Bimbingan';
  };

  // Score button styling when active relative to indicator min-max
  const getActiveButtonClass = (score: number, min: number, max: number): string => {
    const ratio = max === min ? 1 : (score - min) / (max - min);
    if (ratio >= 0.75) {
      return 'bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-400/40 ring-offset-1 font-black scale-105';
    }
    if (ratio >= 0.45) {
      return 'bg-blue-600 text-white border-blue-700 shadow-md ring-2 ring-blue-400/40 ring-offset-1 font-black scale-105';
    }
    if (ratio >= 0.2) {
      return 'bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-400/40 ring-offset-1 font-black scale-105';
    }
    return 'bg-rose-500 text-white border-rose-600 shadow-md ring-2 ring-rose-400/40 ring-offset-1 font-black scale-105';
  };

  // Update parameter global Min/Max & sync all indicators
  const handleParamMinChange = (raw: string) => {
    setParamMinText(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) {
      const clampedMin = Math.max(0, Math.min(100, parsed));
      setParamMinScore(clampedMin);
      const effectiveMax = Math.max(clampedMin, paramMaxScore);
      if (effectiveMax !== paramMaxScore) {
        setParamMaxScore(effectiveMax);
        setParamMaxText(String(effectiveMax));
      }
      setIndicators((prev) =>
        prev.map((ind) => ({
          ...ind,
          minScore: clampedMin,
          maxScore: Math.max(clampedMin, ind.maxScore),
        }))
      );
    }
  };

  const handleParamMaxChange = (raw: string) => {
    setParamMaxText(raw);
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed)) {
      const clampedMax = Math.max(0, Math.min(100, parsed));
      setParamMaxScore(clampedMax);
      const effectiveMin = Math.min(paramMinScore, clampedMax);
      if (effectiveMin !== paramMinScore) {
        setParamMinScore(effectiveMin);
        setParamMinText(String(effectiveMin));
      }
      setIndicators((prev) =>
        prev.map((ind) => ({
          ...ind,
          minScore: Math.min(ind.minScore, clampedMax),
          maxScore: Math.max(Math.min(ind.minScore, clampedMax), clampedMax),
        }))
      );
    }
  };

  const handleIndicatorRangeChange = (idx: number, field: 'minScore' | 'maxScore', raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) return;
    const val = Math.max(0, Math.min(100, parsed));
    setIndicators((prev) =>
      prev.map((ind, i) => {
        if (i !== idx) return ind;
        if (field === 'minScore') {
          return {
            ...ind,
            minScore: val,
            maxScore: Math.max(val, ind.maxScore),
          };
        }
        return {
          ...ind,
          minScore: Math.min(ind.minScore, val),
          maxScore: val,
        };
      })
    );
  };

  // Initialize grades and default student selection when parameters change
  useEffect(() => {
    const map: Record<string, { scores: number[]; feedback: string; notes: string }> = {};

    classStudents.forEach((st) => {
      const found = existingAssessments.find(
        (a) => matchesCurrentSkillSlot(a) && a.studentId === st.id
      );

      if (found && Array.isArray(found.indicators)) {
        map[st.id] = {
          scores: indicators.map((ind, idx) =>
            normalizeScoreToIndicator(found.indicators[idx]?.score, ind)
          ),
          feedback: found.feedback || feedbackPresets[1],
          notes: found.notes || 'Tuntas',
        };
      } else {
        map[st.id] = {
          scores: indicators.map((ind) => getIndicatorMidScore(ind)),
          feedback: feedbackPresets[1],
          notes: 'Tuntas',
        };
      }
    });

    setStudentGrades(map);
    setSaveSuccessMsg(null);

    // Keep selected IDs valid for current class
    if (classStudents.length > 0) {
      const existingIds = new Set(classStudents.map((s) => s.id));
      setSelectedStudentIds((prev) => prev.filter((id) => existingIds.has(id)));
    } else {
      setSelectedStudentIds([]);
    }
  }, [selectedClassId, selectedTp, topic, practiceType, classStudents.length, indicators.length, existingAssessments, settings.academicYear, settings.semester]);

  // Re-clamp student scores if indicator min/max changes
  useEffect(() => {
    setStudentGrades((prev) => {
      const next: typeof prev = {};
      Object.keys(prev).forEach((sid) => {
        const cur = prev[sid];
        next[sid] = {
          ...cur,
          scores: indicators.map((ind, idx) => normalizeScoreToIndicator(cur.scores[idx], ind)),
        };
      });
      return next;
    });
  }, [indicators]);

  // Click indicator score button within indicator's [min..max] range
  const handleScoreChange = (studentId: string, indicatorIdx: number, val: number) => {
    const ind = indicators[indicatorIdx];
    const range = getIndicatorRange(ind);
    const clamped = Math.min(range[range.length - 1], Math.max(range[0], val));
    setStudentGrades((prev) => {
      const current = prev[studentId] || {
        scores: indicators.map((item) => getIndicatorMidScore(item)),
        feedback: feedbackPresets[1],
        notes: 'Tuntas',
      };
      const newScores = [...current.scores];
      newScores[indicatorIdx] = clamped;
      return {
        ...prev,
        [studentId]: {
          ...current,
          scores: newScores,
        },
      };
    });
  };

  const handleFeedbackChange = (studentId: string, feedback: string) => {
    setStudentGrades((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        feedback,
      },
    }));
  };

  const handleAddIndicator = () => {
    const name = prompt('Masukkan nama kriteria / indikator penilaian:');
    if (name && name.trim()) {
      setIndicators((prev) => [
        ...prev,
        {
          name: name.trim(),
          weight: 1,
          minScore: paramMinScore,
          maxScore: Math.max(paramMinScore, paramMaxScore),
        },
      ]);
    }
  };

  const handleRemoveIndicator = (idx: number) => {
    if (indicators.length <= 1) {
      alert('Minimal harus ada 1 indikator penilaian.');
      return;
    }
    setIndicators((prev) => prev.filter((_, i) => i !== idx));
  };

  // Student selection helpers
  const handleToggleStudent = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const handleSelectAllStudents = () => {
    const pool = filterGradedStatus === 'ungraded' ? ungradedStudents : classStudents;
    if (pool.length === 0) {
      alert('Semua murid sudah dinilai untuk materi ini.');
      return;
    }
    setSelectedStudentIds(pool.map((s) => s.id));
  };

  const handleDeselectAllStudents = () => {
    setSelectedStudentIds([]);
  };

  const handleSelectPresentStudents = () => {
    const pool = filterGradedStatus === 'ungraded' ? ungradedStudents : classStudents;
    const ids = pool.filter((s) => presentStudentIds.has(s.id)).map((s) => s.id);
    if (ids.length > 0) {
      setSelectedStudentIds(ids);
    } else {
      alert('Tidak ada murid hadir yang belum dinilai pada tanggal ini.');
    }
  };

  // Group selection (e.g. 3 or 5 students taking a turn)
  const handleSelectBatchGroup = (batchSize: number) => {
    const pool = filterGradedStatus === 'ungraded' ? ungradedStudents : classStudents;
    if (pool.length === 0) {
      alert('Semua murid sudah dinilai untuk materi ini.');
      return;
    }
    const currentlySelectedSet = new Set(selectedStudentIds);
    const unselected = pool.filter((s) => !currentlySelectedSet.has(s.id));
    if (unselected.length > 0) {
      setSelectedStudentIds(unselected.slice(0, batchSize).map((s) => s.id));
    } else {
      setSelectedStudentIds(pool.slice(0, batchSize).map((s) => s.id));
    }
  };

  // Pick random student or group
  const handlePickRandomStudent = () => {
    const pool = filterGradedStatus === 'ungraded' ? ungradedStudents : classStudents;
    if (pool.length === 0) {
      alert('Semua murid sudah dinilai untuk materi ini.');
      return;
    }
    const randomIndex = Math.floor(Math.random() * pool.length);
    const chosen = pool[randomIndex];
    setRandomAnimationStudent(chosen);
    setSelectedStudentIds([chosen.id]);
  };

  const handlePickRandomGroup = (count: number) => {
    const pool = filterGradedStatus === 'ungraded' ? ungradedStudents : classStudents;
    if (pool.length === 0) {
      alert('Semua murid sudah dinilai untuk materi ini.');
      return;
    }
    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    const picked = shuffled.slice(0, count);
    setSelectedStudentIds(picked.map((s) => s.id));
    setRandomAnimationStudent(picked[0]);
  };

  // Apply score to all selected students for current indicator
  const handleSetIndicatorScoreForAllSelected = (indicatorIdx: number, score: number) => {
    setStudentGrades((prev) => {
      const next = { ...prev };
      selectedStudentIds.forEach((sid) => {
        const cur = next[sid] || {
          scores: indicators.map((ind) => getIndicatorMidScore(ind)),
          feedback: feedbackPresets[1],
          notes: 'Tuntas',
        };
        const updatedScores = [...cur.scores];
        updatedScores[indicatorIdx] = score;
        next[sid] = {
          ...cur,
          scores: updatedScores,
        };
      });
      return next;
    });
  };

  const handleSave = async () => {
    const targetStudents = chosenStudents.length > 0 ? chosenStudents : classStudents;
    if (targetStudents.length === 0) {
      alert('Silakan pilih minimal 1 murid untuk dinilai.');
      return;
    }

    setIsSaving(true);
    setSaveSuccessMsg(null);

    try {
      const recordsToSave: SkillAssessment[] = targetStudents.map((st) => {
        const item = studentGrades[st.id] || {
          scores: indicators.map((ind) => getIndicatorMidScore(ind)),
          feedback: feedbackPresets[1],
          notes: 'Tuntas',
        };

        const indList: SkillAssessmentIndicator[] = indicators.map((ind, i) => {
          const range = getIndicatorRange(ind);
          return {
            name: ind.name,
            score: normalizeScoreToIndicator(item.scores[i], ind),
            weight: ind.weight,
            minScore: range[0],
            maxScore: range[range.length - 1],
          };
        });

        const finalScore = calculateFinalScore(item.scores);
        const existing = existingAssessments.find(
          (a) => matchesCurrentSkillSlot(a) && a.studentId === st.id
        );

        return {
          id: existing ? existing.id : `sk-${selectedClassId}-tp${selectedTp}-${st.id}`,
          date: assessmentDate,
          classId: selectedClassId,
          subject,
          topic,
          tpNumber: selectedTp,
          practiceType,
          studentId: st.id,
          studentName: st.name,
          indicators: indList,
          finalScore,
          notes: item.notes || 'Tuntas',
          feedback: item.feedback || '',
          academicYear: settings.academicYear,
          semester: settings.semester,
        };
      });

      await onSaveAssessmentBatch(recordsToSave);
      const savedKeys = targetStudents.map((s) => `${selectedClassId}-tp${selectedTp}-${s.id}`);
      setSessionSavedKeys((prev) => Array.from(new Set([...prev, ...savedKeys])));
      setSelectedStudentIds([]); // clear chosen students so teacher can choose other names without repetition
      setSaveSuccessMsg(
        `Nilai keterampilan TP ${selectedTp} (${topic}) untuk ${recordsToSave.length} murid berhasil disimpan! Mengalihkan ke menu dashboard...`
      );
      if (onNavigateToDashboard) {
        setTimeout(() => {
          onNavigateToDashboard();
        }, 1200);
      }
    } catch (err: any) {
      alert('Gagal menyimpan nilai keterampilan: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            Penilaian Keterampilan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur rentang nilai Min–Max pada parameter dan indikator, pilih murid, lalu geser kiri-kanan untuk memberi nilai langsung sesuai rentang tersebut.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={isSaving || classStudents.length === 0}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Menyimpan...' : 'Simpan Nilai'}
          </button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* --- LANGKAH 1: PARAMETER & PENETAPAN INDIKATOR --- */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              Langkah 1
            </span>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              Parameter Pembelajaran & Indikator Penilaian
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddIndicator}
            className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Indikator
          </button>
        </div>

        {/* TP 1 - TP 5 Quick Selector */}
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Pilih Tujuan Pembelajaran (TP):
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              Semester {settings.semester}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {TP_OPTIONS.map((tp) => {
              const isActive = selectedTp === tp;
              const savedInfo = tpSavedCounts[tp];
              const hasSaved = savedInfo && savedInfo.count > 0;
              return (
                <button
                  key={tp}
                  type="button"
                  onClick={() => handleSelectTp(tp)}
                  title={
                    hasSaved
                      ? `TP ${tp} sudah tersimpan (${savedInfo.topic || 'Materi tersimpan'})`
                      : `Pilih TP ${tp}`
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs ring-2 ring-blue-400/40'
                      : hasSaved
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>TP {tp}</span>
                  {hasSaved && (
                    <Check
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Form Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Kelas</label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setRandomAnimationStudent(null);
              }}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Mata Pelajaran</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Bentuk Praktik</label>
            <select
              value={practiceType}
              onChange={(e) => setPracticeType(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {practiceTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Materi (Semester {settings.semester})
            </label>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
            >
              {!semesterMaterials.includes(topic) && topic && (
                <option value={topic}>{topic}</option>
              )}
              {semesterMaterials.map((mat) => (
                <option key={mat} value={mat}>
                  {mat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Tanggal</label>
            <input
              type="date"
              value={assessmentDate}
              onChange={(e) => setAssessmentDate(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Nilai Min (Global)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={paramMinText}
              onChange={(e) => handleParamMinChange(e.target.value)}
              onBlur={() => setParamMinText(String(paramMinScore))}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              placeholder="80"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Nilai Max (Global)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={paramMaxText}
              onChange={(e) => handleParamMaxChange(e.target.value)}
              onBlur={() => setParamMaxText(String(paramMaxScore))}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              placeholder="88"
            />
          </div>

          <div className="flex flex-col justify-end">
            <div className="px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-[11px] text-blue-800 dark:text-blue-200 flex items-center justify-between gap-2">
              <span className="font-semibold">Tombol Nilai:</span>
              <span className="font-mono font-bold">
                {paramMinScore}–{Math.max(paramMinScore, paramMaxScore)} ({Math.max(1, Math.max(paramMinScore, paramMaxScore) - paramMinScore + 1)})
              </span>
            </div>
          </div>
        </div>

        {/* Indicators List with Per-Indicator Min-Max Controls */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Indikator yang dinilai ({indicators.length} kriteria) — atur Min & Max tiap indikator bila berbeda:
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {indicators.map((ind, i) => {
              const range = getIndicatorRange(ind);
              return (
                <div
                  key={i}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 text-xs border border-slate-200 dark:border-slate-700 shadow-2xs"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-5 h-5 rounded-md bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span className="font-medium truncate" title={ind.name}>
                      {ind.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Min</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={ind.minScore}
                      onChange={(e) => handleIndicatorRangeChange(i, 'minScore', e.target.value)}
                      className="w-14 text-xs px-1.5 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold text-center"
                    />
                    <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Max</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={ind.maxScore}
                      onChange={(e) => handleIndicatorRangeChange(i, 'maxScore', e.target.value)}
                      className="w-14 text-xs px-1.5 py-1 border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono font-bold text-center"
                    />
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 hidden sm:inline">
                      ({range.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveIndicator(i)}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded cursor-pointer transition-colors"
                      title="Hapus indikator ini"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* --- LANGKAH 2: MEMILIH BEBERAPA NAMA MURID YANG DINILAI --- */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Langkah 2
            </span>
            <div>
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Pilih Nama Murid yang Dinilai
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Buka dropdown di bawah untuk mencentang nama-nama murid yang akan dinilai pada Langkah 3.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 text-right sm:text-left">
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
                chosenStudents.length > 0
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
              }`}
            >
              {chosenStudents.length} murid dicentang
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              ({gradedStudents.length} sudah dinilai · {ungradedStudents.length} belum)
            </span>
          </div>
        </div>

        {/* Dropdown Multi-Select with Checkboxes */}
        <div className="relative pt-1" ref={dropdownRef}>
          {/* Dropdown Trigger Button */}
          <button
            type="button"
            onClick={() => setIsStudentDropdownOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              isStudentDropdownOpen
                ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/40 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 bg-white dark:bg-slate-800/80 shadow-2xs'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  chosenStudents.length > 0
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-400'
                }`}
              >
                <Users className="w-4 h-4" />
              </div>
              <div className="text-left truncate">
                {chosenStudents.length === 0 ? (
                  <span className="text-slate-500 dark:text-slate-400 font-normal">
                    -- Klik di sini untuk membuka dropdown & memilih nama murid ({ungradedStudents.length} belum dinilai) --
                  </span>
                ) : (
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {chosenStudents.length} Murid Dicentang
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal truncate hidden sm:inline">
                      ({chosenStudents.map((s) => s.name).slice(0, 3).join(', ')}
                      {chosenStudents.length > 3 ? ` +${chosenStudents.length - 3} lainnya` : ''})
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {chosenStudents.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">
                  {chosenStudents.length} Terpilih
                </span>
              )}
              {isStudentDropdownOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {/* Dropdown Menu Panel */}
          {isStudentDropdownOpen && (
            <div className="absolute z-30 left-0 right-0 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-3 space-y-2.5 animate-in fade-in">
              {/* Filter Tabs: Belum Dinilai (default) vs Sudah Dinilai vs Semua */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setFilterGradedStatus('ungraded')}
                  className={`flex-1 py-1 px-2 rounded-md font-semibold text-center transition-all cursor-pointer ${
                    filterGradedStatus === 'ungraded'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Belum Dinilai ({ungradedStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterGradedStatus('graded')}
                  className={`flex-1 py-1 px-2 rounded-md font-semibold text-center transition-all cursor-pointer ${
                    filterGradedStatus === 'graded'
                      ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Sudah Dinilai ({gradedStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterGradedStatus('all')}
                  className={`py-1 px-2.5 rounded-md font-semibold text-center transition-all cursor-pointer ${
                    filterGradedStatus === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Semua ({classStudents.length})
                </button>
              </div>

              {/* Search Inside Dropdown */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama murid dalam dropdown..."
                  value={studentSearchTerm}
                  onChange={(e) => setStudentSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                  autoFocus
                />
              </div>

              {/* Quick Preset Actions inside Dropdown */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleSelectAllStudents}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Users className="w-3 h-3 text-blue-500" />
                  Centang Semua ({filterGradedStatus === 'ungraded' ? ungradedStudents.length : classStudents.length})
                </button>

                <button
                  type="button"
                  onClick={handleSelectPresentStudents}
                  className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold border border-emerald-200 dark:border-emerald-800 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <UserCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Centang Hadir
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectBatchGroup(3)}
                  className="px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold border border-indigo-200 dark:border-indigo-800 flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3 text-indigo-500" />
                  Giliran 3
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectBatchGroup(5)}
                  className="px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold border border-indigo-200 dark:border-indigo-800 flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3 text-indigo-500" />
                  Giliran 5
                </button>

                <button
                  type="button"
                  onClick={handlePickRandomStudent}
                  className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Dices className="w-3 h-3" />
                  Acak 1
                </button>

                {selectedStudentIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeselectAllStudents}
                    className="ml-auto text-[11px] text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                  >
                    Kosongkan Centang
                  </button>
                )}
              </div>

              {/* Scrollable Checkbox List (STRICTLY NO NIS) */}
              <div className="max-h-60 overflow-y-auto space-y-1 pr-1 divide-y divide-slate-100 dark:divide-slate-800">
                {displayClassStudents.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400 space-y-1">
                    {filterGradedStatus === 'ungraded' && ungradedStudents.length === 0 ? (
                      <>
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          ✓ Semua murid pada kelas ini sudah dinilai!
                        </div>
                        <div className="text-[11px]">
                          Pilih tab "Sudah Dinilai" di atas jika Anda ingin melihat kembali atau mengubah nilainya.
                        </div>
                      </>
                    ) : (
                      <div>Tidak ada nama murid yang cocok dengan "{studentSearchTerm}"</div>
                    )}
                  </div>
                ) : (
                  displayClassStudents.map((st, idx) => {
                    const isSelected = selectedStudentIds.includes(st.id);
                    const isPresent = presentStudentIds.has(st.id);
                    const isGraded = alreadyGradedStudentIds.has(st.id);

                    return (
                      <div
                        key={st.id}
                        onClick={() => handleToggleStudent(st.id)}
                        className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors pt-2 first:pt-2 ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {/* Checkbox */}
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center transition-colors shrink-0 ${
                              isSelected
                                ? 'bg-blue-600 text-white border border-blue-600'
                                : 'border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>

                          <span className="text-xs font-mono text-slate-400 w-5 tabular-nums shrink-0">
                            {idx + 1}.
                          </span>

                          {/* Student Name strictly without NIS */}
                          <span className={`text-xs font-semibold truncate ${isSelected ? 'text-blue-700 dark:text-blue-300' : ''}`}>
                            {st.name}
                          </span>

                          {isPresent && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                              Hadir
                            </span>
                          )}

                          {isGraded && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shrink-0">
                              Sudah Dinilai
                            </span>
                          )}
                        </div>

                        <div className="shrink-0 ml-2">
                          {isSelected ? (
                            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                              Dicentang
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              Belum
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Dropdown Footer */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Total <strong>{chosenStudents.length}</strong> murid dicentang
                </span>
                <button
                  type="button"
                  onClick={() => setIsStudentDropdownOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Selesai Memilih
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Selected Students Preview Chips */}
        {chosenStudents.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Murid yang dicentang untuk dinilai di Langkah 3 ({chosenStudents.length}):</span>
              <button
                type="button"
                onClick={handleDeselectAllStudents}
                className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer font-semibold"
              >
                Hapus Semua Centang
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200/80 dark:border-slate-800">
              {chosenStudents.map((st) => (
                <span
                  key={st.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-2xs"
                >
                  <span>{st.name}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleStudent(st.id)}
                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 rounded cursor-pointer"
                    title="Batal centang murid ini"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {randomAnimationStudent && (
          <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Dices className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-spin" style={{ animationIterationCount: 1, animationDuration: '0.4s' }} />
              <span className="font-bold text-amber-900 dark:text-amber-200">
                🎯 Murid Terpilih: {randomAnimationStudent.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRandomAnimationStudent(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold"
            >
              Tutup
            </button>
          </div>
        )}
      </div>

      {/* --- LANGKAH 3: PENILAIAN PER INDIKATOR (BARU DITAMPILKAN SETELAH NAMA MURID DICENTANG PADA LANGKAH 2) --- */}
      {chosenStudents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3.5 shadow-2xs">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto shadow-2xs">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Langkah 3
            </div>
            <h4 className="text-sm font-bold text-slate-800 dark:text-white">
              Lembar Penilaian Per Indikator Belum Ditampilkan
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Silakan buka dropdown pada <strong>Langkah 2</strong> di atas dan centang beberapa nama murid yang akan dinilai. Setelah dicentang, tombol nilai rentang {paramMinScore}–{Math.max(paramMinScore, paramMaxScore)} yang bisa digeser kiri–kanan akan tampil di sini.
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsStudentDropdownOpen(true)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              Buka Dropdown Pilihan Murid
            </button>
            <button
              type="button"
              onClick={handleSelectAllStudents}
              className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Centang Semua Murid ({classStudents.length})
            </button>
            {presentStudentIds.size > 0 && (
              <button
                type="button"
                onClick={handleSelectPresentStudents}
                className="px-3.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold cursor-pointer"
              >
                Centang Yang Hadir ({presentStudentIds.size})
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Navigation & Layout Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Langkah 3
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Penilaian Indikator (Nama Terkunci · Nilai Geser Kiri–Kanan)
              </span>
            </div>

            {/* View Mode Buttons */}
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewMode('by-indicator')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'by-indicator'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>Per Indikator (Fokus Giliran)</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('by-student')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'by-student'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Per Murid (Kartu Siswa)</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Tabel Ringkas</span>
              </button>
            </div>
          </div>


            {/* VIEW MODE 1: PER INDIKATOR (NAMA MURID TERKUNCI / BEKU DI KIRI, TOMBOL NILAI MIN-MAX GESER KIRI-KANAN) */}
            {viewMode === 'by-indicator' && (
              <div className="space-y-4">
                {indicators.map((ind, indIdx) => {
                  const range = getIndicatorRange(ind);
                  const min = range[0];
                  const max = range[range.length - 1];

                  return (
                    <div
                      key={indIdx}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden"
                    >
                      {/* Header Indikator */}
                      <div className="p-3.5 bg-gradient-to-r from-slate-100 via-slate-50 to-white dark:from-slate-800 dark:via-slate-800/70 dark:to-slate-900 border-b border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-blue-600 text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0">
                            {indIdx + 1}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                                Indikator {indIdx + 1}
                              </span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                Rentang Nilai {min} s/d {max} ({range.length} tombol)
                              </span>
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                              {ind.name}
                            </h4>
                          </div>
                        </div>

                        {/* Quick preset for all selected students on this indicator */}
                        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400 shrink-0 hidden sm:inline">Set Semua:</span>
                          {range.map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() => handleSetIndicatorScoreForAllSelected(indIdx, num)}
                              className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono font-bold text-[11px] transition-colors cursor-pointer shrink-0"
                              title={`Set skor ${num} untuk semua murid terpilih pada Indikator ${indIdx + 1}`}
                            >
                              {num}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* List of Chosen Students with Frozen Left Name & Horizontal Scrollable Score Buttons */}
                      <div className="overflow-x-auto">
                        <div className="min-w-full w-max divide-y divide-slate-100 dark:divide-slate-800">
                          {chosenStudents.map((st, sIdx) => {
                            const item = studentGrades[st.id] || {
                              scores: indicators.map((itemInd) => getIndicatorMidScore(itemInd)),
                              feedback: feedbackPresets[1],
                              notes: 'Tuntas',
                            };
                            const currentScore = normalizeScoreToIndicator(item.scores[indIdx], ind);
                            const finalScore = calculateFinalScore(item.scores);
                            const isPresent = presentStudentIds.has(st.id);

                            return (
                              <div
                                key={st.id}
                                className="flex items-center group hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                {/* Frozen Student Name Column (NO NIS) */}
                                <div className="sticky left-0 z-10 w-[165px] sm:w-[240px] shrink-0 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/95 py-2.5 px-2.5 sm:px-3.5 border-r border-slate-200 dark:border-slate-700 shadow-[3px_0_8px_-2px_rgba(0,0,0,0.08)] flex items-center gap-1.5 sm:gap-2.5">
                                  <span className="text-xs font-mono font-semibold text-slate-400 dark:text-slate-500 w-4 sm:w-5 text-center tabular-nums shrink-0">
                                    {sIdx + 1}.
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {st.name}
                                      </span>
                                      {isPresent && (
                                        <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                                          Hadir
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                                      <span>
                                        Skor: <strong className="text-slate-800 dark:text-slate-200 font-bold font-mono">{currentScore}</strong>
                                      </span>
                                      <span>·</span>
                                      <span>
                                        Akhir: <strong className="text-blue-600 dark:text-blue-400 font-bold font-mono">{finalScore}</strong>
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Horizontally Scrollable Score Buttons [min..max] */}
                                <div className="flex items-center gap-1.5 sm:gap-2 px-3 py-2.5 shrink-0">
                                  {range.map((num) => {
                                    const isActive = currentScore === num;

                                    return (
                                      <button
                                        key={num}
                                        type="button"
                                        onClick={() => handleScoreChange(st.id, indIdx, num)}
                                        title={`Skor ${num}: ${getScoreLabel(num, min, max)}`}
                                        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl text-xs sm:text-sm font-bold font-mono transition-all flex items-center justify-center border cursor-pointer active:scale-95 shadow-2xs shrink-0 ${
                                          isActive
                                            ? getActiveButtonClass(num, min, max)
                                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:border-slate-300'
                                        }`}
                                      >
                                        <span>{num}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* VIEW MODE 2: PER MURID (KARTU SISWA INDIVIDUAL) */}
            {viewMode === 'by-student' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {chosenStudents.map((st, sIdx) => {
                  const item = studentGrades[st.id] || {
                    scores: indicators.map((itemInd) => getIndicatorMidScore(itemInd)),
                    feedback: feedbackPresets[1],
                    notes: 'Tuntas',
                  };
                  const finalScore = calculateFinalScore(item.scores);
                  const isPresent = presentStudentIds.has(st.id);

                  return (
                    <div
                      key={st.id}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden flex flex-col justify-between"
                    >
                      {/* Student Card Header (NO NIS) */}
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-blue-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                            {sIdx + 1}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {st.name}
                              </span>
                              {isPresent && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                                  Hadir
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Final Score Badge */}
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 block font-semibold uppercase">Nilai Akhir</span>
                          <span
                            className={`font-mono font-bold text-sm px-2.5 py-0.5 rounded-md border ${
                              finalScore >= 85
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200'
                                : finalScore >= 75
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200'
                                : finalScore >= 65
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200'
                            }`}
                          >
                            {finalScore} / 100
                          </span>
                        </div>
                      </div>

                      {/* Indicators rows for this student */}
                      <div className="p-3.5 space-y-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                        {indicators.map((ind, i) => {
                          const range = getIndicatorRange(ind);
                          const min = range[0];
                          const max = range[range.length - 1];
                          const currentScore = normalizeScoreToIndicator(item.scores[i], ind);

                          return (
                            <div key={i} className="pt-2.5 first:pt-0 overflow-x-auto">
                              <div className="flex items-center min-w-full w-max gap-2">
                                <div className="sticky left-0 z-10 w-[145px] sm:w-[190px] shrink-0 bg-white dark:bg-slate-900 pr-2 border-r border-slate-100 dark:border-slate-800 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)]">
                                  <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
                                    Indikator {i + 1} ({min}–{max})
                                  </span>
                                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block truncate">
                                    {ind.name}
                                  </span>
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                    Skor: {currentScore}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0 pl-1">
                                  {range.map((num) => {
                                    const isActive = currentScore === num;

                                    return (
                                      <button
                                        key={num}
                                        type="button"
                                        onClick={() => handleScoreChange(st.id, i, num)}
                                        title={`Skor ${num}: ${getScoreLabel(num, min, max)}`}
                                        className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-xs font-bold font-mono transition-all flex items-center justify-center border cursor-pointer active:scale-95 shadow-2xs shrink-0 ${
                                          isActive
                                            ? getActiveButtonClass(num, min, max)
                                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {num}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Feedback Input */}
                      <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Umpan Balik Guru:
                          </label>
                        </div>
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={item.feedback}
                            onChange={(e) => handleFeedbackChange(st.id, e.target.value)}
                            placeholder="Catatan unjuk kerja murid..."
                            className="w-full text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-1 focus:ring-blue-500"
                          />
                          <div className="flex flex-wrap gap-1">
                            {feedbackPresets.slice(0, 3).map((preset, pIdx) => (
                              <button
                                key={pIdx}
                                type="button"
                                onClick={() => handleFeedbackChange(st.id, preset)}
                                className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 truncate max-w-[200px] cursor-pointer"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* VIEW MODE 3: TABEL RINGKAS (NAMA MURID BEKU DI KIRI, INDIKATOR GESER KIRI-KANAN) */}
            {viewMode === 'table' && (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-2.5 w-10 text-center">No</th>
                        {/* Frozen Student Name Header */}
                        <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 py-2.5 px-3 min-w-[165px] sm:min-w-[210px] border-r border-slate-200 dark:border-slate-700 shadow-[3px_0_8px_-2px_rgba(0,0,0,0.08)]">
                          Nama Murid
                        </th>
                        {indicators.map((ind, i) => {
                          const range = getIndicatorRange(ind);
                          return (
                            <th key={i} className="py-2.5 px-3 text-center min-w-[220px]">
                              <div className="font-bold text-slate-700 dark:text-slate-200">
                                Indikator {i + 1} ({range[0]}–{range[range.length - 1]})
                              </div>
                              <div className="text-[10px] font-normal text-slate-400 truncate max-w-[200px] mx-auto">
                                {ind.name}
                              </div>
                            </th>
                          );
                        })}
                        <th className="py-2.5 px-3 text-center w-24">Nilai Akhir</th>
                        <th className="py-2.5 px-3 min-w-[200px]">Umpan Balik</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {chosenStudents.map((st, idx) => {
                        const item = studentGrades[st.id] || {
                          scores: indicators.map((itemInd) => getIndicatorMidScore(itemInd)),
                          feedback: feedbackPresets[1],
                          notes: 'Tuntas',
                        };
                        const final = calculateFinalScore(item.scores);
                        const isPresent = presentStudentIds.has(st.id);

                        return (
                          <tr key={st.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                            <td className="py-2.5 px-2.5 text-center font-mono text-slate-400 tabular-nums">
                              {idx + 1}
                            </td>
                            {/* Frozen Student Name Cell */}
                            <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/95 py-2.5 px-3 border-r border-slate-200 dark:border-slate-700 shadow-[3px_0_8px_-2px_rgba(0,0,0,0.08)]">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[130px] sm:max-w-[170px]">
                                  {st.name}
                                </span>
                                {isPresent && (
                                  <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0">
                                    Hadir
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Indicators separated dynamic Min-Max buttons */}
                            {indicators.map((ind, i) => {
                              const range = getIndicatorRange(ind);
                              const min = range[0];
                              const max = range[range.length - 1];
                              const currentScore = normalizeScoreToIndicator(item.scores[i], ind);

                              return (
                                <td key={i} className="py-2.5 px-2.5 text-center">
                                  <div className="inline-flex items-center justify-center gap-1 w-max">
                                    {range.map((num) => {
                                      const isActive = currentScore === num;
                                      return (
                                        <button
                                          key={num}
                                          type="button"
                                          onClick={() => handleScoreChange(st.id, i, num)}
                                          title={`Skor ${num}: ${getScoreLabel(num, min, max)}`}
                                          className={`w-7 h-7 rounded-md text-[11px] font-mono font-bold transition-all flex items-center justify-center cursor-pointer active:scale-90 shrink-0 ${
                                            isActive
                                              ? getActiveButtonClass(num, min, max)
                                              : 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                                          }`}
                                        >
                                          {num}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </td>
                              );
                            })}

                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`font-mono font-bold text-xs px-2.5 py-1 rounded-md border tabular-nums ${
                                  final >= 85
                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200'
                                    : final >= 75
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200'
                                    : final >= 65
                                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200'
                                    : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200'
                                }`}
                              >
                                {final}
                              </span>
                            </td>

                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={item.feedback}
                                onChange={(e) => handleFeedbackChange(st.id, e.target.value)}
                                placeholder="Umpan balik..."
                                className="w-full text-xs px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Bottom Actions Bar */}
            <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Total {chosenStudents.length} murid dinilai
                </span>
                <span>·</span>
                <span>Skor tiap indikator pada rentang Min–Max dirata-ratakan menjadi Nilai Akhir</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Menyimpan...' : 'Simpan Nilai Keterampilan'}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};
