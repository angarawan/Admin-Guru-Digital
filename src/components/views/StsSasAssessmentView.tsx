import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileSpreadsheet,
  Save,
  CheckCircle2,
  Users,
  Search,
  Calculator,
  Trash2,
  Link2,
  Info,
  Download,
  Upload,
  Check,
  AlertCircle,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  Student,
  ClassItem,
  KnowledgeAssessment,
  AppSettings,
} from '../../types';
import { normalizeClassKey } from '../../services/storage';
import {
  ExternalSpreadsheetImportModal,
  ImportedGradeItem,
  MissingStudentBehavior,
} from '../ui/ExternalSpreadsheetImportModal';

interface StsSasAssessmentViewProps {
  students: Student[];
  classes: ClassItem[];
  settings: AppSettings;
  existingAssessments: KnowledgeAssessment[];
  onSaveAssessmentBatch: (records: KnowledgeAssessment[]) => Promise<void>;
  onDeleteAssessment: (id: string) => Promise<void>;
  onBatchDeleteAssessments?: (ids: string[]) => Promise<void>;
  onNavigateToDashboard?: () => void;
}

interface StudentStsSasEntry {
  sts: string;
  sas: string;
  notes: string;
}

interface BatchUploadPreviewItem {
  rawClass: string;
  rawName: string;
  sts: number | null;
  sas: number | null;
  notes: string;
  matchedStudent?: Student;
  matchedClass?: ClassItem;
  status: 'matched' | 'not_found' | 'invalid_score' | 'duplicate_merged';
  message: string;
}

const isStsRecord = (a: KnowledgeAssessment) => {
  const tLower = (a.topic || '').toLowerCase();
  return a.assessmentType === 'STS' || a.assessmentType === 'PTS' || /\bsts\b|\bpts\b|tengah semester/.test(tLower);
};

const isSasRecord = (a: KnowledgeAssessment) => {
  const tLower = (a.topic || '').toLowerCase();
  return a.assessmentType === 'SAS' || a.assessmentType === 'PAS' || /\bsas\b|\bpas\b|akhir semester/.test(tLower);
};

const normalizeName = (str: string) =>
  str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const parseScoreCell = (raw: unknown): number | null => {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str || str === '-') return null;
  const num = parseFloat(str.replace(',', '.'));
  if (Number.isNaN(num) || num < 0 || num > 100) return null;
  return Math.round(num * 10) / 10;
};

export const StsSasAssessmentView: React.FC<StsSasAssessmentViewProps> = ({
  students,
  classes,
  settings,
  existingAssessments,
  onSaveAssessmentBatch,
  onDeleteAssessment,
  onBatchDeleteAssessments,
  onNavigateToDashboard,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];

  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [subject, setSubject] = useState<string>(settings.subject || 'PJOK');
  const [assessmentDate, setAssessmentDate] = useState<string>(todayStr);
  const [stsTopic, setStsTopic] = useState<string>('Sumatif Tengah Semester (STS)');
  const [sasTopic, setSasTopic] = useState<string>('Sumatif Akhir Semester (SAS)');

  const [entriesMap, setEntriesMap] = useState<Record<string, StudentStsSasEntry>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [importTarget, setImportTarget] = useState<'STS' | 'SAS' | null>(null);

  // Template & Multi-class Excel upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showTemplateDropdown, setShowTemplateDropdown] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploadPreview, setUploadPreview] = useState<BatchUploadPreviewItem[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isApplyingUpload, setIsApplyingUpload] = useState(false);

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

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId]
  );

  const activeStudents = useMemo(
    () => students.filter((s) => s.isActive),
    [students]
  );

  const resolveClassItem = (rawClassIdOrName: string): ClassItem | undefined => {
    const raw = (rawClassIdOrName || '').trim();
    if (!raw) return undefined;
    const exact = classes.find((c) => c.id === raw || c.name.toLowerCase() === raw.toLowerCase());
    if (exact) return exact;
    const key = normalizeClassKey(raw);
    return classes.find(
      (c) => normalizeClassKey(c.name) === key || normalizeClassKey(c.id) === key
    );
  };

  const isSameClassMatch = (aId: string, bIdOrName: string) => {
    if (aId === bIdOrName) return true;
    return normalizeClassKey(aId) === normalizeClassKey(bIdOrName);
  };

  const isSameClass = (recordClassId: string) => {
    if (recordClassId === selectedClassId) return true;
    if (!currentClass) return false;
    if (recordClassId.toLowerCase() === currentClass.name.toLowerCase()) return true;
    return (
      normalizeClassKey(recordClassId) === normalizeClassKey(currentClass.name) ||
      normalizeClassKey(recordClassId) === normalizeClassKey(currentClass.id)
    );
  };

  const classStudents = useMemo(() => {
    return activeStudents
      .filter((s) => isSameClass(s.classId))
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [activeStudents, selectedClassId, currentClass]);

  const findExistingForStudentInClass = (
    studentId: string,
    classItemOrId: ClassItem | string,
    kind: 'STS' | 'SAS'
  ) => {
    const cId = typeof classItemOrId === 'string' ? classItemOrId : classItemOrId.id;
    const cName = typeof classItemOrId === 'string' ? classItemOrId : classItemOrId.name;

    const matches = existingAssessments.filter(
      (a) =>
        (isSameClassMatch(a.classId, cId) || isSameClassMatch(a.classId, cName)) &&
        (!a.academicYear || !settings.academicYear || a.academicYear === settings.academicYear) &&
        (!a.semester || !settings.semester || a.semester === settings.semester) &&
        a.studentId === studentId &&
        (kind === 'STS' ? isStsRecord(a) : isSasRecord(a))
    );
    if (matches.length === 0) return undefined;
    const subjectMatch = matches.find((m) => m.subject.toLowerCase() === subject.toLowerCase());
    return subjectMatch || matches[matches.length - 1];
  };

  const findExistingForStudent = (studentId: string, kind: 'STS' | 'SAS') => {
    if (!currentClass) return findExistingForStudentInClass(studentId, selectedClassId, kind);
    return findExistingForStudentInClass(studentId, currentClass, kind);
  };

  // Load saved STS & SAS scores whenever class, subject, or saved assessments change
  useEffect(() => {
    const map: Record<string, StudentStsSasEntry> = {};
    classStudents.forEach((st) => {
      const foundSts = findExistingForStudent(st.id, 'STS');
      const foundSas = findExistingForStudent(st.id, 'SAS');
      map[st.id] = {
        sts: foundSts ? String(foundSts.score) : '',
        sas: foundSas ? String(foundSas.score) : '',
        notes: foundSas?.notes || foundSts?.notes || '',
      };
    });
    setEntriesMap(map);
    setSelectedStudentIds([]);
  }, [selectedClassId, subject, classStudents, existingAssessments, settings.academicYear, settings.semester]);

  const sanitizeScoreInput = (raw: string): string => {
    if (raw.trim() === '') return '';
    const num = Number(raw);
    if (Number.isNaN(num)) return '';
    const clamped = Math.min(100, Math.max(0, num));
    return String(Math.round(clamped * 10) / 10);
  };

  const handleScoreChange = (studentId: string, field: 'sts' | 'sas', rawValue: string) => {
    setEntriesMap((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { sts: '', sas: '', notes: '' }),
        [field]: rawValue === '' ? '' : sanitizeScoreInput(rawValue),
      },
    }));
  };

  const handleNotesChange = (studentId: string, notes: string) => {
    setEntriesMap((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { sts: '', sas: '', notes: '' }),
        notes,
      },
    }));
  };

  const displayedStudents = useMemo(
    () =>
      classStudents.filter((s) =>
        s.name.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [classStudents, searchTerm]
  );

  // Live statistics
  const stats = useMemo(() => {
    const stsNums: number[] = [];
    const sasNums: number[] = [];

    classStudents.forEach((st) => {
      const entry = entriesMap[st.id];
      if (!entry) return;
      if (entry.sts !== '' && !Number.isNaN(Number(entry.sts))) {
        stsNums.push(Number(entry.sts));
      }
      if (entry.sas !== '' && !Number.isNaN(Number(entry.sas))) {
        sasNums.push(Number(entry.sas));
      }
    });

    const avgSts =
      stsNums.length > 0
        ? Math.round((stsNums.reduce((a, b) => a + b, 0) / stsNums.length) * 10) / 10
        : null;
    const avgSas =
      sasNums.length > 0
        ? Math.round((sasNums.reduce((a, b) => a + b, 0) / sasNums.length) * 10) / 10
        : null;

    return {
      stsCount: stsNums.length,
      sasCount: sasNums.length,
      avgSts,
      avgSas,
    };
  }, [classStudents, entriesMap]);

  const isAllSelected =
    displayedStudents.length > 0 &&
    displayedStudents.every((s) => selectedStudentIds.includes(s.id));
  const isSomeSelected = selectedStudentIds.length > 0 && !isAllSelected;

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(displayedStudents.map((s) => s.id));
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleDeleteSelected = async () => {
    if (selectedStudentIds.length === 0) return;
    const count = selectedStudentIds.length;
    if (!confirm(`Hapus/kosongkan nilai STS & SAS untuk ${count} murid yang dicentang?`)) {
      return;
    }

    const idsToDelete: string[] = [];
    selectedStudentIds.forEach((studentId) => {
      const existingSts = findExistingForStudent(studentId, 'STS');
      const existingSas = findExistingForStudent(studentId, 'SAS');
      if (existingSts) idsToDelete.push(existingSts.id);
      if (existingSas) idsToDelete.push(existingSas.id);
    });

    if (idsToDelete.length > 0) {
      if (onBatchDeleteAssessments) {
        await onBatchDeleteAssessments(idsToDelete);
      } else {
        for (const id of idsToDelete) {
          await onDeleteAssessment(id);
        }
      }
    }

    setEntriesMap((prev) => {
      const next = { ...prev };
      selectedStudentIds.forEach((sid) => {
        next[sid] = { sts: '', sas: '', notes: '' };
      });
      return next;
    });

    setSelectedStudentIds([]);
    setSaveSuccessMsg(`Nilai STS & SAS untuk ${count} murid berhasil dikosongkan.`);
  };

  // --- DOWNLOAD FORMAT TEMPLATE EXCEL (SEMUA KELAS / PER KELAS, TANPA NIS) ---
  const handleDownloadTemplate = (scope: 'all_classes' | 'single_class') => {
    setShowTemplateDropdown(false);

    const headers = ['No', 'Kelas', 'Nama Siswa', 'Nilai STS (0-100)', 'Nilai SAS (0-100)', 'Catatan'];
    const rows: (string | number)[][] = [headers];

    if (scope === 'all_classes') {
      const sortedAll = [...activeStudents].sort((a, b) => {
        const clsA = resolveClassItem(a.classId)?.name || a.classId;
        const clsB = resolveClassItem(b.classId)?.name || b.classId;
        const cmpClass = clsA.localeCompare(clsB, 'id-ID', { numeric: true });
        if (cmpClass !== 0) return cmpClass;
        return a.name.localeCompare(b.name, 'id-ID');
      });

      sortedAll.forEach((st, idx) => {
        const clsObj = resolveClassItem(st.classId);
        const clsLabel = clsObj?.name || st.classId;
        const foundSts = findExistingForStudentInClass(st.id, clsObj || st.classId, 'STS');
        const foundSas = findExistingForStudentInClass(st.id, clsObj || st.classId, 'SAS');
        rows.push([
          idx + 1,
          clsLabel,
          st.name,
          foundSts ? foundSts.score : '',
          foundSas ? foundSas.score : '',
          foundSas?.notes || foundSts?.notes || '',
        ]);
      });
    } else {
      const clsLabel = currentClass?.name || '';
      classStudents.forEach((st, idx) => {
        const entry = entriesMap[st.id];
        rows.push([
          idx + 1,
          clsLabel,
          st.name,
          entry?.sts !== undefined && entry.sts !== '' ? Number(entry.sts) : '',
          entry?.sas !== undefined && entry.sas !== '' ? Number(entry.sas) : '',
          entry?.notes || '',
        ]);
      });
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },  // No
      { wch: 14 }, // Kelas
      { wch: 34 }, // Nama Siswa
      { wch: 18 }, // Nilai STS
      { wch: 18 }, // Nilai SAS
      { wch: 28 }, // Catatan
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nilai STS SAS');

    const safeYear = (settings.academicYear || '2025').replace(/[/\\?%*:|"<>]/g, '-');
    const fileName =
      scope === 'all_classes'
        ? `Format_STS_SAS_Semua_Kelas_${safeYear}.xlsx`
        : `Format_STS_SAS_${(currentClass?.name || 'Kelas').replace(/[/\\?%*:|"<>]/g, '_')}_${safeYear}.xlsx`;

    XLSX.writeFile(wb, fileName);
  };

  // --- UPLOAD EXCEL STS & SAS (MENDUKUNG SEMUA KELAS SEKALIGUS) ---
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadFileName(file.name);
    setUploadError(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!buffer) throw new Error('Gagal membaca berkas.');

        const wb = XLSX.read(buffer, { type: 'array' });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          throw new Error('File Excel tidak memiliki lembar kerja (sheet).');
        }

        const parsedItems: BatchUploadPreviewItem[] = [];

        // Parse each non-empty sheet (supports both single combined sheet & multi-tab workbooks)
        wb.SheetNames.forEach((sheetName) => {
          const ws = wb.Sheets[sheetName];
          const rawData: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
          if (!rawData || rawData.length === 0) return;

          let headerRowIdx = -1;
          let colClass = -1;
          let colName = -1;
          let colSts = -1;
          let colSas = -1;
          let colNotes = -1;

          for (let r = 0; r < Math.min(10, rawData.length); r++) {
            const row = rawData[r] || [];
            const lowerRow = Array.from(row, (c) => String(c ?? '').toLowerCase().trim());

            const iClass = lowerRow.findIndex(
              (c = '') => c === 'kelas' || c === 'class' || c === 'rombel' || c.includes('nama kelas')
            );
            const iName = lowerRow.findIndex(
              (c = '') => c.includes('nama') || c.includes('siswa') || c.includes('murid') || c.includes('peserta')
            );
            const iSts = lowerRow.findIndex((c = '') => /\bsts\b|\bpts\b|tengah\s*semester/.test(c));
            const iSas = lowerRow.findIndex((c = '') => /\bsas\b|\bpas\b|akhir\s*semester/.test(c));
            const iNotes = lowerRow.findIndex(
              (c = '') => c.includes('catatan') || c.includes('keterangan') || c.includes('notes')
            );

            if (iName !== -1 && (iSts !== -1 || iSas !== -1)) {
              headerRowIdx = r;
              colClass = iClass;
              colName = iName;
              colSts = iSts;
              colSas = iSas;
              colNotes = iNotes;
              break;
            }
          }

          // Fallback to standard template [No, Kelas, Nama Siswa, STS, SAS, Catatan]
          if (headerRowIdx === -1) {
            const first = rawData[0] || [];
            if (first.length >= 5) {
              headerRowIdx = 0;
              colClass = 1;
              colName = 2;
              colSts = 3;
              colSas = 4;
              colNotes = 5;
            } else {
              return;
            }
          }

          const sheetClassFallback = resolveClassItem(sheetName);

          for (let r = headerRowIdx + 1; r < rawData.length; r++) {
            const row = rawData[r];
            if (!row || row.length === 0) continue;

            const rawClass = colClass !== -1 && row[colClass] !== undefined ? String(row[colClass]).trim() : '';
            const rawName = colName !== -1 && row[colName] !== undefined ? String(row[colName]).trim() : '';
            const rawNotes = colNotes !== -1 && row[colNotes] !== undefined ? String(row[colNotes]).trim() : '';

            if (!rawName) continue;

            const stsRaw = colSts !== -1 ? row[colSts] : undefined;
            const sasRaw = colSas !== -1 ? row[colSas] : undefined;
            const stsVal = parseScoreCell(stsRaw);
            const sasVal = parseScoreCell(sasRaw);

            const hasRawSts = stsRaw !== undefined && String(stsRaw).trim() !== '' && String(stsRaw).trim() !== '-';
            const hasRawSas = sasRaw !== undefined && String(sasRaw).trim() !== '' && String(sasRaw).trim() !== '-';

            if (!hasRawSts && !hasRawSas) {
              // Skip rows with no STS or SAS values entered yet
              continue;
            }

            // Determine target class
            let targetClass: ClassItem | undefined = rawClass
              ? resolveClassItem(rawClass)
              : sheetClassFallback || currentClass;

            const cleanTargetName = normalizeName(rawName);
            let matchedStudent: Student | undefined;

            if (targetClass) {
              const candidates = activeStudents.filter(
                (s) =>
                  isSameClassMatch(s.classId, targetClass!.id) ||
                  isSameClassMatch(s.classId, targetClass!.name)
              );
              matchedStudent = candidates.find((s) => normalizeName(s.name) === cleanTargetName);
              if (!matchedStudent && cleanTargetName.length >= 3) {
                const partials = candidates.filter((s) => {
                  const cs = normalizeName(s.name);
                  return cs.includes(cleanTargetName) || cleanTargetName.includes(cs);
                });
                if (partials.length === 1) matchedStudent = partials[0];
              }
            } else if (!rawClass) {
              // Search across active students only if unique match
              const exactMatches = activeStudents.filter((s) => normalizeName(s.name) === cleanTargetName);
              if (exactMatches.length === 1) {
                matchedStudent = exactMatches[0];
                targetClass = resolveClassItem(matchedStudent.classId);
              }
            }

            if (!matchedStudent || !targetClass) {
              parsedItems.push({
                rawClass: rawClass || sheetName,
                rawName,
                sts: stsVal,
                sas: sasVal,
                notes: rawNotes,
                status: 'not_found',
                message: rawClass
                  ? `Siswa / Kelas "${rawClass}" tidak ditemukan`
                  : 'Siswa tidak ditemukan',
              });
            } else if ((hasRawSts && stsVal === null) || (hasRawSas && sasVal === null)) {
              parsedItems.push({
                rawClass: targetClass.name,
                rawName,
                sts: stsVal,
                sas: sasVal,
                notes: rawNotes,
                matchedStudent,
                matchedClass: targetClass,
                status: 'invalid_score',
                message: 'Nilai harus berupa angka 0–100',
              });
            } else {
              parsedItems.push({
                rawClass: targetClass.name,
                rawName,
                sts: stsVal,
                sas: sasVal,
                notes: rawNotes,
                matchedStudent,
                matchedClass: targetClass,
                status: 'matched',
                message: 'Siap disimpan',
              });
            }
          }
        });

        if (parsedItems.length === 0) {
          throw new Error(
            'Tidak ada baris nilai STS/SAS terisi yang ditemukan. Pastikan kolom Kelas, Nama Siswa, dan Nilai STS/SAS sudah diisi.'
          );
        }

        // Deduplicate duplicate student rows by taking the HIGHEST STS and HIGHEST SAS score
        const bestMap = new Map<
          string,
          { firstIdx: number; maxSts: number | null; maxSas: number | null; count: number; notes: string }
        >();
        parsedItems.forEach((item, idx) => {
          if (item.status !== 'matched' || !item.matchedStudent) return;
          const sid = item.matchedStudent.id;
          const prev = bestMap.get(sid);
          if (!prev) {
            bestMap.set(sid, {
              firstIdx: idx,
              maxSts: item.sts,
              maxSas: item.sas,
              count: 1,
              notes: item.notes,
            });
          } else {
            bestMap.set(sid, {
              firstIdx: prev.firstIdx,
              maxSts:
                prev.maxSts !== null && item.sts !== null
                  ? Math.max(prev.maxSts, item.sts)
                  : item.sts ?? prev.maxSts,
              maxSas:
                prev.maxSas !== null && item.sas !== null
                  ? Math.max(prev.maxSas, item.sas)
                  : item.sas ?? prev.maxSas,
              count: prev.count + 1,
              notes: prev.notes || item.notes,
            });
          }
        });

        bestMap.forEach((meta, sid) => {
          if (meta.count <= 1) return;
          parsedItems.forEach((item, idx) => {
            if (item.status !== 'matched' || item.matchedStudent?.id !== sid) return;
            if (idx === meta.firstIdx) {
              item.sts = meta.maxSts;
              item.sas = meta.maxSas;
              item.notes = meta.notes;
              item.message = `Duplikat (${meta.count}x) — Diambil nilai tertinggi`;
            } else {
              item.status = 'duplicate_merged';
              item.message = 'Digabung ke nilai tertinggi murid ini';
            }
          });
        });

        setUploadPreview(parsedItems);
        setShowUploadModal(true);
      } catch (err: any) {
        setUploadError(err.message || 'Gagal memproses file Excel/CSV.');
      }
    };

    reader.onerror = () => setUploadError('Gagal membaca berkas.');
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Save ALL matched students across ALL classes directly from Excel upload
  const handleConfirmBatchUpload = async () => {
    const matchedRows = uploadPreview.filter(
      (i) => i.status === 'matched' && i.matchedStudent && i.matchedClass && (i.sts !== null || i.sas !== null)
    );
    if (matchedRows.length === 0) return;

    setIsApplyingUpload(true);
    try {
      const recordsToSave: KnowledgeAssessment[] = [];
      const classSet = new Set<string>();

      matchedRows.forEach((item) => {
        const student = item.matchedStudent!;
        const cls = item.matchedClass!;
        classSet.add(cls.name);

        if (item.sts !== null) {
          const existingSts = findExistingForStudentInClass(student.id, cls, 'STS');
          recordsToSave.push({
            id: existingSts ? existingSts.id : `kn-sts-${cls.id}-${student.id}`,
            date: assessmentDate,
            classId: cls.id,
            subject,
            topic: stsTopic.trim() || 'Sumatif Tengah Semester (STS)',
            assessmentType: 'STS',
            studentId: student.id,
            studentName: student.name,
            score: item.sts,
            notes: item.notes,
            academicYear: settings.academicYear,
            semester: settings.semester,
          });
        }

        if (item.sas !== null) {
          const existingSas = findExistingForStudentInClass(student.id, cls, 'SAS');
          recordsToSave.push({
            id: existingSas ? existingSas.id : `kn-sas-${cls.id}-${student.id}`,
            date: assessmentDate,
            classId: cls.id,
            subject,
            topic: sasTopic.trim() || 'Sumatif Akhir Semester (SAS)',
            assessmentType: 'SAS',
            studentId: student.id,
            studentName: student.name,
            score: item.sas,
            notes: item.notes,
            academicYear: settings.academicYear,
            semester: settings.semester,
          });
        }
      });

      if (recordsToSave.length > 0) {
        await onSaveAssessmentBatch(recordsToSave);
      }

      // Also sync current visible class inputs immediately
      setEntriesMap((prev) => {
        const next = { ...prev };
        matchedRows.forEach((item) => {
          if (item.matchedClass && currentClass && item.matchedClass.id === currentClass.id && item.matchedStudent) {
            const cur = next[item.matchedStudent.id] || { sts: '', sas: '', notes: '' };
            next[item.matchedStudent.id] = {
              sts: item.sts !== null ? String(item.sts) : cur.sts,
              sas: item.sas !== null ? String(item.sas) : cur.sas,
              notes: item.notes || cur.notes,
            };
          }
        });
        return next;
      });

      setShowUploadModal(false);
      setSaveSuccessMsg(
        `Berhasil mengimpor & menyimpan nilai STS/SAS untuk ${matchedRows.length} murid pada ${classSet.size} kelas (${Array.from(classSet).join(', ')}) dari "${uploadFileName}". Data otomatis tersinkron ke Rekap Nilai!`
      );
    } catch (err: any) {
      alert('Gagal menyimpan hasil upload Excel: ' + (err?.message || 'Error'));
    } finally {
      setIsApplyingUpload(false);
    }
  };

  const handleApplyExternalImport = (
    items: ImportedGradeItem[],
    sourceLabel: string,
    missingBehavior: MissingStudentBehavior = 'blank'
  ) => {
    if (!importTarget) return;
    const field = importTarget === 'STS' ? 'sts' : 'sas';
    const importedMap = new Map<string, ImportedGradeItem>();
    items.forEach((item) => importedMap.set(item.studentId, item));

    let missingCount = 0;

    setEntriesMap((prev) => {
      const next = { ...prev };
      classStudents.forEach((student) => {
        const current = next[student.id] || { sts: '', sas: '', notes: '' };
        const matched = importedMap.get(student.id);
        if (matched) {
          next[student.id] = {
            ...current,
            [field]: String(matched.score),
            notes: matched.notes || current.notes,
          };
        } else {
          missingCount++;
          next[student.id] = {
            ...current,
            [field]: missingBehavior === 'zero' ? '0' : '',
          };
        }
      });
      return next;
    });

    const missingText =
      missingCount > 0
        ? ` (${missingCount} murid yang tidak ada di spreadsheet ${
            missingBehavior === 'zero' ? 'diisi 0' : 'dikosongkan'
          })`
        : '';

    setSaveSuccessMsg(
      `Berhasil mengambil ${items.length} nilai ${importTarget} dari "${sourceLabel}"${missingText}. Klik "Simpan Nilai STS & SAS" untuk menyimpan permanen.`
    );
    setImportTarget(null);
  };

  const handleSave = async () => {
    if (classStudents.length === 0) {
      alert('Tidak ada murid pada kelas ini.');
      return;
    }

    setIsSaving(true);
    setSaveSuccessMsg(null);

    try {
      const recordsToSave: KnowledgeAssessment[] = [];
      const idsToDelete: string[] = [];

      classStudents.forEach((student) => {
        const entry = entriesMap[student.id] || { sts: '', sas: '', notes: '' };
        const existingSts = findExistingForStudent(student.id, 'STS');
        const existingSas = findExistingForStudent(student.id, 'SAS');

        if (entry.sts !== '' && !Number.isNaN(Number(entry.sts))) {
          recordsToSave.push({
            id: existingSts ? existingSts.id : `kn-sts-${selectedClassId}-${student.id}`,
            date: assessmentDate,
            classId: selectedClassId,
            subject,
            topic: stsTopic.trim() || 'Sumatif Tengah Semester (STS)',
            assessmentType: 'STS',
            studentId: student.id,
            studentName: student.name,
            score: Math.min(100, Math.max(0, Number(entry.sts))),
            notes: entry.notes,
            academicYear: settings.academicYear,
            semester: settings.semester,
          });
        } else if (existingSts) {
          idsToDelete.push(existingSts.id);
        }

        if (entry.sas !== '' && !Number.isNaN(Number(entry.sas))) {
          recordsToSave.push({
            id: existingSas ? existingSas.id : `kn-sas-${selectedClassId}-${student.id}`,
            date: assessmentDate,
            classId: selectedClassId,
            subject,
            topic: sasTopic.trim() || 'Sumatif Akhir Semester (SAS)',
            assessmentType: 'SAS',
            studentId: student.id,
            studentName: student.name,
            score: Math.min(100, Math.max(0, Number(entry.sas))),
            notes: entry.notes,
            academicYear: settings.academicYear,
            semester: settings.semester,
          });
        } else if (existingSas) {
          idsToDelete.push(existingSas.id);
        }
      });

      if (recordsToSave.length === 0 && idsToDelete.length === 0) {
        alert('Silakan isi atau impor minimal satu nilai STS atau SAS terlebih dahulu.');
        setIsSaving(false);
        return;
      }

      if (idsToDelete.length > 0) {
        if (onBatchDeleteAssessments) {
          await onBatchDeleteAssessments(idsToDelete);
        } else {
          for (const id of idsToDelete) {
            await onDeleteAssessment(id);
          }
        }
      }

      if (recordsToSave.length > 0) {
        await onSaveAssessmentBatch(recordsToSave);
      }

      setSaveSuccessMsg(
        `Nilai STS & SAS kelas ${currentClass?.name || ''} berhasil disimpan dan otomatis tersinkron ke Rekap Nilai Akhir! Mengalihkan ke dashboard...`
      );
      if (onNavigateToDashboard) {
        setTimeout(() => {
          onNavigateToDashboard();
        }, 1200);
      }
    } catch (e: any) {
      alert('Gagal menyimpan nilai STS & SAS: ' + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const matchedUploadCount = uploadPreview.filter((i) => i.status === 'matched').length;
  const detectedClassesInUpload = useMemo(() => {
    const set = new Set<string>();
    uploadPreview.forEach((i) => {
      if (i.status === 'matched' && i.matchedClass) set.add(i.matchedClass.name);
    });
    return Array.from(set);
  }, [uploadPreview]);

  return (
    <div className="space-y-5">
      {/* Hidden file input for multi-class Excel upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx, .xls, .csv"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            Penilaian STS &amp; SAS
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola nilai STS &amp; SAS per kelas atau unggah file Excel semua kelas sekaligus agar otomatis menyesuaikan kelas &amp; nama murid di rekapan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start xl:self-auto">
          {/* Format Template Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowTemplateDropdown((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Format Excel</span>
            </button>

            {showTemplateDropdown && (
              <div
                className="absolute left-0 sm:left-auto sm:right-0 mt-1 w-72 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-1.5 z-20 text-xs"
                onMouseLeave={() => setShowTemplateDropdown(false)}
              >
                <div className="px-2.5 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Unduh Format Template STS &amp; SAS
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('all_classes')}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-bold">Format Semua Kelas ({activeStudents.length} Murid)</div>
                    <div className="text-[10px] text-slate-500">Ada kolom Kelas + Nama + STS + SAS</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('single_class')}
                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <div className="font-semibold">Format Kelas {currentClass?.name || ''} Saja</div>
                    <div className="text-[10px] text-slate-500">{classStudents.length} murid pada kelas aktif</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={activeStudents.length === 0}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold shadow-2xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Excel (Semua Kelas)</span>
          </button>

          <button
            type="button"
            disabled={classStudents.length === 0}
            onClick={() => setImportTarget('STS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 border border-cyan-300 dark:border-cyan-800 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 text-xs font-semibold shadow-2xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Ambil STS (Spreadsheet)</span>
          </button>

          <button
            type="button"
            disabled={classStudents.length === 0}
            onClick={() => setImportTarget('SAS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-300 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-semibold shadow-2xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Ambil SAS (Spreadsheet)</span>
          </button>

          <button
            type="button"
            disabled={isSaving || classStudents.length === 0}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Menyimpan...' : 'Simpan Nilai STS & SAS'}
          </button>
        </div>
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-900/60 text-xs text-cyan-950 dark:text-cyan-200">
        <Info className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-bold">Impor Multi-Kelas Sekaligus &amp; Spreadsheet Luar:</span>{' '}
          Unduh <strong>Format Excel → Format Semua Kelas</strong> untuk mengisi nilai STS &amp; SAS seluruh kelas dalam satu berkas (dilengkapi kolom <strong>Kelas</strong>), lalu unggah kembali melalui <strong>Upload Excel (Semua Kelas)</strong> agar sistem otomatis mencocokkan kelas &amp; nama murid ke Rekap Nilai. Atau gunakan <strong>Ambil STS / SAS (Spreadsheet)</strong> untuk impor langsung dari link Google Spreadsheet.
        </div>
      </div>

      {uploadError && (
        <div className="flex items-center justify-between p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-800 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-rose-600 hover:text-rose-800 dark:text-rose-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {saveSuccessMsg && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* Filter / Parameter Box */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Parameter Penilaian STS &amp; SAS
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Kelas
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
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
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Mata Pelajaran
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Label STS
            </label>
            <input
              type="text"
              value={stsTopic}
              onChange={(e) => setStsTopic(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Label SAS
            </label>
            <input
              type="text"
              value={sasTopic}
              onChange={(e) => setSasTopic(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Tanggal Penilaian
            </label>
            <input
              type="date"
              value={assessmentDate}
              onChange={(e) => setAssessmentDate(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-900/60 rounded-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-cyan-800 dark:text-cyan-300 uppercase tracking-wider block">
              Rata-rata STS (Bobot 10%)
            </span>
            <span className="text-xs text-cyan-700 dark:text-cyan-400">
              {stats.stsCount} dari {classStudents.length} murid terisi
            </span>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-cyan-950 dark:text-white">
            {stats.avgSts !== null ? stats.avgSts : '-'}
          </span>
        </div>

        <div className="p-4 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/60 rounded-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider block">
              Rata-rata SAS (Bobot 20%)
            </span>
            <span className="text-xs text-indigo-700 dark:text-indigo-400">
              {stats.sasCount} dari {classStudents.length} murid terisi
            </span>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-indigo-950 dark:text-white">
            {stats.avgSas !== null ? stats.avgSas : '-'}
          </span>
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider block">
              Kelas Aktif
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {currentClass?.name || '-'} · {subject}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-900 dark:text-white">
            <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="text-2xl font-bold font-mono tabular-nums">
              {classStudents.length}
            </span>
          </div>
        </div>
      </div>

      {/* Bulk Clear Bar */}
      {selectedStudentIds.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-rose-900 dark:text-rose-200">
              {selectedStudentIds.length} murid dicentang
            </span>
            <span className="text-slate-400">·</span>
            <button
              type="button"
              onClick={() => setSelectedStudentIds([])}
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline font-medium"
            >
              Batal Pilihan
            </button>
          </div>
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg shadow-xs transition-colors text-xs cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Kosongkan Nilai STS &amp; SAS ({selectedStudentIds.length})
          </button>
        </div>
      )}

      {/* STS & SAS Input Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-white">
              Daftar Nilai STS &amp; SAS Murid
            </span>
            <span className="text-[11px] text-slate-500 font-normal">
              ({classStudents.length} murid)
            </span>
          </div>

          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Cari nama murid..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-hidden dark:placeholder-slate-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
            <thead className="bg-slate-50/80 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = isSomeSelected;
                    }}
                    onChange={handleToggleSelectAll}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer accent-blue-600"
                  />
                </th>
                <th className="py-2.5 px-3 w-12 text-center">No</th>
                <th className="py-2.5 px-4 min-w-[200px]">Nama Murid</th>
                <th className="py-2.5 px-4 w-36 text-center text-cyan-700 dark:text-cyan-300">
                  Nilai STS (0-100)
                </th>
                <th className="py-2.5 px-4 w-36 text-center text-indigo-700 dark:text-indigo-300">
                  Nilai SAS (0-100)
                </th>
                <th className="py-2.5 px-4">Catatan / Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayedStudents.length > 0 ? (
                displayedStudents.map((student, idx) => {
                  const entry = entriesMap[student.id] || { sts: '', sas: '', notes: '' };
                  const isSelected = selectedStudentIds.includes(student.id);
                  const stsLow = entry.sts !== '' && Number(entry.sts) < 75;
                  const sasLow = entry.sas !== '' && Number(entry.sas) < 75;

                  return (
                    <tr
                      key={student.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(student.id)}
                          className="w-4 h-4 rounded text-blue-600 border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer accent-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {student.name}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          placeholder="-"
                          value={entry.sts}
                          onChange={(e) => handleScoreChange(student.id, 'sts', e.target.value)}
                          className={`w-24 text-center font-mono font-bold text-xs px-2 py-1.5 border rounded-lg focus:ring-2 focus:ring-cyan-500 tabular-nums ${
                            stsLow
                              ? 'border-rose-300 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          placeholder="-"
                          value={entry.sas}
                          onChange={(e) => handleScoreChange(student.id, 'sas', e.target.value)}
                          className={`w-24 text-center font-mono font-bold text-xs px-2 py-1.5 border rounded-lg focus:ring-2 focus:ring-indigo-500 tabular-nums ${
                            sasLow
                              ? 'border-rose-300 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          }`}
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={entry.notes}
                          onChange={(e) => handleNotesChange(student.id, e.target.value)}
                          placeholder="Catatan opsional..."
                          className="w-full text-xs px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-blue-500 bg-slate-50/50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-white dark:placeholder-slate-500"
                        />
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                    Tidak ada murid pada kelas ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {classStudents.length > 0 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-4">
              <span>
                Rata-rata STS:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {stats.avgSts !== null ? stats.avgSts : '-'}
                </strong>
              </span>
              <span>
                Rata-rata SAS:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">
                  {stats.avgSas !== null ? stats.avgSas : '-'}
                </strong>
              </span>
            </div>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Menyimpan...' : 'Simpan Nilai STS & SAS'}
            </button>
          </div>
        )}
      </div>

      {/* Multi-Class Excel Upload Preview & Confirm Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-lg">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Konfirmasi Upload Nilai STS &amp; SAS (Multi-Kelas)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Berkas: <span className="font-medium text-slate-700 dark:text-slate-300">{uploadFileName}</span> · {detectedClassesInUpload.length} kelas terdeteksi ({detectedClassesInUpload.join(', ') || '-'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                  <span className="text-emerald-700 dark:text-emerald-400 block font-medium">Siap Disimpan</span>
                  <span className="text-lg font-bold text-emerald-900 dark:text-white font-mono">
                    {matchedUploadCount} Murid
                  </span>
                </div>
                <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl">
                  <span className="text-blue-700 dark:text-blue-400 block font-medium">Kelas Terdeteksi</span>
                  <span className="text-lg font-bold text-blue-900 dark:text-white font-mono">
                    {detectedClassesInUpload.length} Kelas
                  </span>
                </div>
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl">
                  <span className="text-rose-700 dark:text-rose-400 block font-medium">Tidak Cocok / Error</span>
                  <span className="text-lg font-bold text-rose-900 dark:text-white font-mono">
                    {uploadPreview.filter((i) => i.status === 'not_found' || i.status === 'invalid_score').length} Baris
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 sticky top-0 uppercase">
                      <tr>
                        <th className="py-2 px-3">No</th>
                        <th className="py-2 px-3">Kelas</th>
                        <th className="py-2 px-3">Nama Murid</th>
                        <th className="py-2 px-3 text-center">STS</th>
                        <th className="py-2 px-3 text-center">SAS</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {uploadPreview.map((item, idx) => {
                        const isOk = item.status === 'matched';
                        const isDup = item.status === 'duplicate_merged';
                        return (
                          <tr
                            key={idx}
                            className={
                              isOk
                                ? 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                : isDup
                                ? 'bg-amber-50/30 dark:bg-amber-950/10 opacity-75'
                                : 'bg-rose-50/30 dark:bg-rose-950/20'
                            }
                          >
                            <td className="py-2 px-3 font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-2 px-3 font-bold text-blue-700 dark:text-blue-300">
                              {item.matchedClass?.name || item.rawClass || '-'}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                              {item.matchedStudent?.name || item.rawName}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold text-cyan-700 dark:text-cyan-300">
                              {item.sts !== null ? item.sts : '-'}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold text-indigo-700 dark:text-indigo-300">
                              {item.sas !== null ? item.sas : '-'}
                            </td>
                            <td className="py-2 px-3">
                              {isOk ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  <Check className="w-3.5 h-3.5" />
                                  {item.message}
                                </span>
                              ) : (
                                <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                                  {item.message}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                disabled={matchedUploadCount === 0 || isApplyingUpload}
                onClick={handleConfirmBatchUpload}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {isApplyingUpload
                  ? 'Menyimpan ke Semua Kelas...'
                  : `Simpan Nilai (${matchedUploadCount} Murid / ${detectedClassesInUpload.length} Kelas)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* External Spreadsheet Import Modal */}
      <ExternalSpreadsheetImportModal
        isOpen={importTarget !== null}
        title={
          importTarget === 'STS'
            ? 'Ambil Nilai STS dari Spreadsheet Lain'
            : 'Ambil Nilai SAS dari Spreadsheet Lain'
        }
        classNameLabel={currentClass?.name || ''}
        students={classStudents}
        targetLabel={importTarget || undefined}
        onClose={() => setImportTarget(null)}
        onApply={handleApplyExternalImport}
      />
    </div>
  );
};
