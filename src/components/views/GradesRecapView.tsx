import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart3,
  Download,
  Printer,
  GraduationCap,
  Award,
  HeartHandshake,
  Layers,
  Info,
  Pencil,
  Save,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  Student,
  ClassItem,
  KnowledgeAssessment,
  SkillAssessment,
  AttitudeAssessment,
  AttendanceRecord,
  AppSettings,
} from '../../types';
import { normalizeClassKey } from '../../services/storage';
import { SchoolKopHeader } from '../ui/SchoolKopHeader';

interface GradesRecapViewProps {
  students: Student[];
  classes: ClassItem[];
  knowledgeAssessments: KnowledgeAssessment[];
  skillAssessments: SkillAssessment[];
  attitudeAssessments: AttitudeAssessment[];
  attendance?: AttendanceRecord[];
  settings: AppSettings;
  onSaveKnowledgeBatch?: (records: KnowledgeAssessment[]) => Promise<void>;
  onBatchDeleteKnowledge?: (ids: string[]) => Promise<void>;
  onSaveSkillBatch?: (records: SkillAssessment[]) => Promise<void>;
  onBatchDeleteSkills?: (ids: string[]) => Promise<void>;
}

interface TPDefinition {
  tpNumber: number;
  label: string;
  praktekTopic: string | null;
  formatifTopic: string | null;
  praktekRecords: SkillAssessment[];
  formatifRecords: KnowledgeAssessment[];
}

export const GradesRecapView: React.FC<GradesRecapViewProps> = ({
  students,
  classes,
  knowledgeAssessments,
  skillAssessments,
  attitudeAssessments,
  attendance = [],
  settings,
  onSaveKnowledgeBatch,
  onBatchDeleteKnowledge,
  onSaveSkillBatch,
  onBatchDeleteSkills,
}) => {
  // Default tab is Rekap Nilai Akhir (TP 1, 2..., STS, SAS, Kehadiran, Nilai Akhir, Predikat, Deskripsi)
  const [activeTab, setActiveTab] = useState<'akhir' | 'pengetahuan' | 'keterampilan' | 'sikap'>('akhir');

  // Filter States
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [academicYear, setAcademicYear] = useState<string>(settings.academicYear);
  const [semester, setSemester] = useState<string>(settings.semester);
  const [selectedTopic, setSelectedTopic] = useState<string>('all');

  // Manual Edit Mode States (for Rekap Nilai Akhir)
  const [isEditMode, setIsEditMode] = useState(false);
  const [manualDraft, setManualDraft] = useState<Record<string, string>>({});
  const [isSavingEdits, setIsSavingEdits] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setIsEditMode(false);
    setManualDraft({});
  }, [selectedClassId, academicYear, semester, activeTab]);

  // Keep selectedClassId synchronized when classes prop changes
  useEffect(() => {
    if (classes.length > 0 && (!selectedClassId || !classes.some((c) => c.id === selectedClassId))) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId);

  const isSameClass = (recordClassId: string) => {
    if (recordClassId === selectedClassId) return true;
    if (!activeClass) return false;
    if (recordClassId.toLowerCase() === activeClass.name.toLowerCase()) return true;
    return (
      normalizeClassKey(recordClassId) === normalizeClassKey(activeClass.name) ||
      normalizeClassKey(recordClassId) === normalizeClassKey(activeClass.id)
    );
  };

  // Active students for selected class
  const classStudents = useMemo(() => {
    return students
      .filter((s) => s.isActive && isSameClass(s.classId))
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [students, selectedClassId, activeClass]);

  // Filtered assessments & attendance for class + year + semester
  const classKnowledge = useMemo(() => {
    return knowledgeAssessments.filter(
      (k) =>
        isSameClass(k.classId) &&
        (!academicYear || !k.academicYear || k.academicYear === academicYear) &&
        (!semester || !k.semester || k.semester === semester)
    );
  }, [knowledgeAssessments, selectedClassId, activeClass, academicYear, semester]);

  const classSkills = useMemo(() => {
    return skillAssessments.filter(
      (s) =>
        isSameClass(s.classId) &&
        (!academicYear || !s.academicYear || s.academicYear === academicYear) &&
        (!semester || !s.semester || s.semester === semester)
    );
  }, [skillAssessments, selectedClassId, activeClass, academicYear, semester]);

  const classAttitudes = useMemo(() => {
    return attitudeAssessments.filter(
      (a) =>
        isSameClass(a.classId) &&
        (!academicYear || !a.academicYear || a.academicYear === academicYear) &&
        (!semester || !a.semester || a.semester === semester)
    );
  }, [attitudeAssessments, selectedClassId, activeClass, academicYear, semester]);

  const classAttendance = useMemo(() => {
    return attendance.filter(
      (a) =>
        isSameClass(a.classId) &&
        (!academicYear || !a.academicYear || a.academicYear === academicYear) &&
        (!semester || !a.semester || a.semester === semester)
    );
  }, [attendance, selectedClassId, activeClass, academicYear, semester]);

  // Separate Knowledge into STS, SAS, and Formatif/TP
  const { stsRecords, sasRecords, formativeRecords } = useMemo(() => {
    const sts: KnowledgeAssessment[] = [];
    const sas: KnowledgeAssessment[] = [];
    const form: KnowledgeAssessment[] = [];

    classKnowledge.forEach((k) => {
      const tLower = (k.topic || '').toLowerCase();
      const type = k.assessmentType;
      if (type === 'STS' || type === 'PTS' || /\bsts\b|\bpts\b|tengah semester/.test(tLower)) {
        sts.push(k);
      } else if (type === 'SAS' || type === 'PAS' || /\bsas\b|\bpas\b|akhir semester/.test(tLower)) {
        sas.push(k);
      } else {
        form.push(k);
      }
    });

    return { stsRecords: sts, sasRecords: sas, formativeRecords: form };
  }, [classKnowledge]);

  // Build TP 1..5 structured columns by prioritizing explicit tpNumber (1..5), with fallback for legacy untagged records
  const tpDefinitions = useMemo<TPDefinition[]>(() => {
    const normTopic = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
    const extractTp = (rec: { tpNumber?: number; topic?: string }): number | null => {
      if (typeof rec.tpNumber === 'number' && rec.tpNumber >= 1 && rec.tpNumber <= 10) {
        return rec.tpNumber;
      }
      const match = (rec.topic || '').match(/\bTP\s*([1-5])\b/i);
      return match ? Number(match[1]) : null;
    };

    const tpBuckets = new Map<
      number,
      { praktek: SkillAssessment[]; formatif: KnowledgeAssessment[] }
    >();
    const ensureBucket = (tp: number) => {
      let b = tpBuckets.get(tp);
      if (!b) {
        b = { praktek: [], formatif: [] };
        tpBuckets.set(tp, b);
      }
      return b;
    };

    const untaggedSkills: SkillAssessment[] = [];
    classSkills.forEach((rec) => {
      const tp = extractTp(rec);
      if (tp !== null) {
        ensureBucket(tp).praktek.push(rec);
      } else {
        untaggedSkills.push(rec);
      }
    });

    const untaggedFormative: KnowledgeAssessment[] = [];
    formativeRecords.forEach((rec) => {
      const tp = extractTp(rec);
      if (tp !== null) {
        ensureBucket(tp).formatif.push(rec);
      } else {
        untaggedFormative.push(rec);
      }
    });

    // Pair any legacy untagged records by topic/chronology and place in free TP slots
    if (untaggedSkills.length > 0 || untaggedFormative.length > 0) {
      const praktekMap = new Map<string, { topic: string; earliestDate: string; records: SkillAssessment[] }>();
      untaggedSkills.forEach((rec) => {
        const raw = (rec.topic || 'Praktik').trim();
        const key = normTopic(raw);
        const existing = praktekMap.get(key);
        if (existing) {
          existing.records.push(rec);
          if (rec.date && rec.date < existing.earliestDate) existing.earliestDate = rec.date;
        } else {
          praktekMap.set(key, { topic: raw, earliestDate: rec.date || '9999-99-99', records: [rec] });
        }
      });
      const praktekGroups = Array.from(praktekMap.values()).sort((a, b) =>
        a.earliestDate.localeCompare(b.earliestDate)
      );

      const formatifMap = new Map<string, { topic: string; earliestDate: string; records: KnowledgeAssessment[] }>();
      untaggedFormative.forEach((rec) => {
        const raw = (rec.topic || 'Formatif').trim();
        const key = normTopic(raw);
        const existing = formatifMap.get(key);
        if (existing) {
          existing.records.push(rec);
          if (rec.date && rec.date < existing.earliestDate) existing.earliestDate = rec.date;
        } else {
          formatifMap.set(key, { topic: raw, earliestDate: rec.date || '9999-99-99', records: [rec] });
        }
      });
      const formatifGroups = Array.from(formatifMap.values()).sort((a, b) =>
        a.earliestDate.localeCompare(b.earliestDate)
      );

      const usedFormatif = new Set<number>();
      const paired: Array<{
        p?: (typeof praktekGroups)[0];
        f?: (typeof formatifGroups)[0];
        sortDate: string;
      }> = [];
      const unmatchedPraktek: (typeof praktekGroups)[0][] = [];

      praktekGroups.forEach((p) => {
        const pKey = normTopic(p.topic);
        const fIdx = formatifGroups.findIndex((f, idx) => !usedFormatif.has(idx) && normTopic(f.topic) === pKey);
        if (fIdx !== -1) {
          usedFormatif.add(fIdx);
          const f = formatifGroups[fIdx];
          paired.push({
            p,
            f,
            sortDate: p.earliestDate <= f.earliestDate ? p.earliestDate : f.earliestDate,
          });
        } else {
          unmatchedPraktek.push(p);
        }
      });

      const unmatchedFormatif = formatifGroups.filter((_, idx) => !usedFormatif.has(idx));
      const maxRem = Math.max(unmatchedPraktek.length, unmatchedFormatif.length);
      for (let i = 0; i < maxRem; i++) {
        const p = unmatchedPraktek[i];
        const f = unmatchedFormatif[i];
        const sortDate = p && f
          ? (p.earliestDate <= f.earliestDate ? p.earliestDate : f.earliestDate)
          : (p?.earliestDate || f?.earliestDate || '9999-99-99');
        paired.push({ p, f, sortDate });
      }

      paired.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

      let nextTp = 1;
      paired.forEach((item) => {
        while (tpBuckets.has(nextTp)) {
          nextTp++;
        }
        const bucket = ensureBucket(nextTp);
        if (item.p) bucket.praktek.push(...item.p.records);
        if (item.f) bucket.formatif.push(...item.f.records);
        nextTp++;
      });
    }

    const activeTpNumbers = Array.from(tpBuckets.keys()).sort((a, b) => a - b);
    const tpNumbersToRender = activeTpNumbers.length > 0 ? activeTpNumbers : [1];

    const result: TPDefinition[] = tpNumbersToRender.map((tp) => {
      const bucket = tpBuckets.get(tp);
      const praktekTopics = Array.from(
        new Set((bucket?.praktek || []).map((r) => (r.topic || '').trim()).filter(Boolean))
      );
      const formatifTopics = Array.from(
        new Set((bucket?.formatif || []).map((r) => (r.topic || '').trim()).filter(Boolean))
      );
      return {
        tpNumber: tp,
        label: `TP ${tp}`,
        praktekTopic: praktekTopics.length > 0 ? praktekTopics.join(', ') : null,
        formatifTopic: formatifTopics.length > 0 ? formatifTopics.join(', ') : null,
        praktekRecords: bucket?.praktek || [],
        formatifRecords: bucket?.formatif || [],
      };
    });

    return result;
  }, [classSkills, formativeRecords]);

  // Positive feedback generator based on Nilai Akhir & student strengths
  const buildPositiveFeedback = (params: {
    hasData: boolean;
    finalScore: number;
    avgPraktek: number | null;
    avgFormatif: number | null;
    attendanceScore: number;
    totalAttendance: number;
  }): string => {
    const { hasData, finalScore, avgPraktek, avgFormatif, attendanceScore, totalAttendance } = params;
    if (!hasData) {
      return 'Siap mengikuti rangkaian asesmen pembelajaran; data nilai TP, STS, SAS, dan kehadiran akan otomatis terakumulasi.';
    }

    let strengthNote = '';
    if (avgPraktek !== null && avgFormatif !== null) {
      if (avgPraktek - avgFormatif >= 5) {
        strengthNote = ' Sangat menonjol pada keterampilan praktik lapangan.';
      } else if (avgFormatif - avgPraktek >= 5) {
        strengthNote = ' Memiliki pemahaman konsep dan pengetahuan formatif yang kuat.';
      } else {
        strengthNote = ' Seimbang dalam penguasaan konsep maupun praktik.';
      }
    } else if (avgPraktek !== null) {
      strengthNote = ' Aktif dan terampil dalam pelaksanaan praktik.';
    } else if (avgFormatif !== null) {
      strengthNote = ' Menunjukkan pemahaman materi formatif yang baik.';
    }

    const attNote =
      totalAttendance > 0 && attendanceScore >= 95
        ? ' Kedisiplinan kehadiran sangat membanggakan.'
        : '';

    if (finalScore >= 90) {
      return `Luar biasa! Menunjukkan capaian belajar yang sangat optimal dan konsisten.${strengthNote}${attNote} Pertahankan prestasi hebat ini.`;
    }
    if (finalScore >= 80) {
      return `Capaian sangat baik! Menunjukkan penguasaan kompetensi dengan sangat baik.${strengthNote}${attNote} Terus pertahankan semangat belajar untuk hasil puncak.`;
    }
    if (finalScore >= 70) {
      return `Menunjukkan perkembangan belajar yang positif dan baik.${strengthNote}${attNote} Dengan latihan berkelanjutan, capaian akan semakin meningkat.`;
    }
    return `Menunjukkan sikap positif dan kemauan kuat untuk terus berkembang.${strengthNote} Terus berlatih bertahap bersama guru dan jaga kehadiran agar hasilnya semakin maksimal.`;
  };

  // Helpers for manual draft keys
  const tpPraktekKey = (studentId: string, tpNumber: number) => `${studentId}::tp${tpNumber}::praktek`;
  const tpFormatifKey = (studentId: string, tpNumber: number) => `${studentId}::tp${tpNumber}::formatif`;
  const stsDraftKey = (studentId: string) => `${studentId}::sts`;
  const sasDraftKey = (studentId: string) => `${studentId}::sas`;

  const parseDraftScore = (key: string, storedValue: number | null): number | null => {
    if (!isEditMode || !(key in manualDraft)) return storedValue;
    const raw = manualDraft[key].trim();
    if (raw === '') return null;
    const num = Number(raw);
    if (Number.isNaN(num)) return storedValue;
    return Math.round(Math.min(100, Math.max(0, num)) * 10) / 10;
  };

  // Main Comprehensive Recap Data (Rekap Nilai Akhir: TP 1, 2..., STS, SAS, Kehadiran, Nilai Akhir, Predikat, Deskripsi)
  const finalRecapData = useMemo(() => {
    return classStudents.map((st) => {
      const tpScores = tpDefinitions.map((tp) => {
        const pRecs = tp.praktekRecords.filter((r) => r.studentId === st.id);
        const fRecs = tp.formatifRecords.filter((r) => r.studentId === st.id);

        const storedPraktek =
          pRecs.length > 0
            ? Math.round((pRecs.reduce((sum, r) => sum + (r.finalScore || 0), 0) / pRecs.length) * 10) / 10
            : null;
        const storedFormatif =
          fRecs.length > 0
            ? Math.round((fRecs.reduce((sum, r) => sum + (r.score || 0), 0) / fRecs.length) * 10) / 10
            : null;

        const praktek = parseDraftScore(tpPraktekKey(st.id, tp.tpNumber), storedPraktek);
        const formatif = parseDraftScore(tpFormatifKey(st.id, tp.tpNumber), storedFormatif);

        let tpAvg: number | null = null;
        if (praktek !== null && formatif !== null) {
          tpAvg = Math.round(((praktek + formatif) / 2) * 10) / 10;
        } else if (praktek !== null) {
          tpAvg = praktek;
        } else if (formatif !== null) {
          tpAvg = formatif;
        }

        return { praktek, formatif, tpAvg };
      });

      const validTpAvgs = tpScores.map((t) => t.tpAvg).filter((v): v is number => v !== null);
      const rataTP =
        validTpAvgs.length > 0
          ? Math.round((validTpAvgs.reduce((a, b) => a + b, 0) / validTpAvgs.length) * 10) / 10
          : null;

      const validPraktek = tpScores.map((t) => t.praktek).filter((v): v is number => v !== null);
      const avgPraktek =
        validPraktek.length > 0 ? validPraktek.reduce((a, b) => a + b, 0) / validPraktek.length : null;

      const validFormatif = tpScores.map((t) => t.formatif).filter((v): v is number => v !== null);
      const avgFormatif =
        validFormatif.length > 0 ? validFormatif.reduce((a, b) => a + b, 0) / validFormatif.length : null;

      // STS & SAS
      const stSts = stsRecords.filter((r) => r.studentId === st.id);
      const storedSts =
        stSts.length > 0
          ? Math.round((stSts.reduce((sum, r) => sum + (r.score || 0), 0) / stSts.length) * 10) / 10
          : null;
      const stsScore = parseDraftScore(stsDraftKey(st.id), storedSts);

      const stSas = sasRecords.filter((r) => r.studentId === st.id);
      const storedSas =
        stSas.length > 0
          ? Math.round((stSas.reduce((sum, r) => sum + (r.score || 0), 0) / stSas.length) * 10) / 10
          : null;
      const sasScore = parseDraftScore(sasDraftKey(st.id), storedSas);

      // Kehadiran: [(H×1,00) + (S×0,90) + (I×0,80) + (A×0,00)] / Total Pertemuan × 100
      const attRecs = classAttendance.filter((a) => a.studentId === st.id);
      const h = attRecs.filter((a) => a.status === 'H').length;
      const t = attRecs.filter((a) => a.status === 'T').length;
      const s = attRecs.filter((a) => a.status === 'S').length;
      const i = attRecs.filter((a) => a.status === 'I').length;
      const a = attRecs.filter((a) => a.status === 'A').length;
      const totalAtt = h + t + s + i + a;

      const attendanceScore =
        totalAtt > 0
          ? Math.round((((h + t) * 1.0 + s * 0.9 + i * 0.8 + a * 0.0) / totalAtt) * 1000) / 10
          : 0;

      const hasData = rataTP !== null || stsScore !== null || sasScore !== null || totalAtt > 0;

      // Nilai Akhir: (rata2 TP x 60%) + (STS x 10%) + (SAS x 20%) + (Kehadiran x 10%)
      const nilaiAkhir = hasData
        ? Math.round(
            ((rataTP ?? 0) * 0.6 +
              (stsScore ?? 0) * 0.1 +
              (sasScore ?? 0) * 0.2 +
              attendanceScore * 0.1) *
              10
          ) / 10
        : 0;

      const predicate = !hasData
        ? '-'
        : nilaiAkhir >= 90
        ? 'A'
        : nilaiAkhir >= 80
        ? 'B'
        : nilaiAkhir >= 70
        ? 'C'
        : 'D';

      const description = buildPositiveFeedback({
        hasData,
        finalScore: nilaiAkhir,
        avgPraktek,
        avgFormatif,
        attendanceScore,
        totalAttendance: totalAtt,
      });

      return {
        student: st,
        tpScores,
        rataTP,
        stsScore,
        sasScore,
        attendanceScore: totalAtt > 0 ? attendanceScore : null,
        totalAtt,
        nilaiAkhir: hasData ? nilaiAkhir : null,
        predicate,
        description,
      };
    });
  }, [classStudents, tpDefinitions, stsRecords, sasRecords, classAttendance, isEditMode, manualDraft]);

  const handleDraftScoreChange = (key: string, rawVal: string) => {
    setEditSuccessMsg(null);
    if (rawVal.trim() === '') {
      setManualDraft((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    const parsed = Number(rawVal);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.min(100, Math.max(0, parsed));
    setManualDraft((prev) => ({ ...prev, [key]: String(clamped) }));
  };

  const handleStartEditMode = () => {
    setEditSuccessMsg(null);
    setManualDraft({});
    setIsEditMode(true);
  };

  const handleCancelEditMode = () => {
    setManualDraft({});
    setIsEditMode(false);
  };

  const handleSaveManualEdits = async () => {
    const modifiedKeys = Object.keys(manualDraft);
    if (modifiedKeys.length === 0) {
      setIsEditMode(false);
      return;
    }

    setIsSavingEdits(true);
    setEditSuccessMsg(null);

    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const semValue: 'Ganjil' | 'Genap' = semester === 'Genap' ? 'Genap' : 'Ganjil';
      const targetClassId = activeClass?.id || selectedClassId;
      const targetYear = academicYear || settings.academicYear;

      const knowledgeToSave: KnowledgeAssessment[] = [];
      const knowledgeIdsToDelete: string[] = [];
      const skillsToSave: SkillAssessment[] = [];
      const skillIdsToDelete: string[] = [];

      classStudents.forEach((st) => {
        tpDefinitions.forEach((tp) => {
          const pKey = tpPraktekKey(st.id, tp.tpNumber);
          if (pKey in manualDraft) {
            const raw = manualDraft[pKey].trim();
            const existingList = tp.praktekRecords.filter((r) => r.studentId === st.id);
            if (raw === '') {
              existingList.forEach((r) => skillIdsToDelete.push(r.id));
            } else {
              const num = Math.min(100, Math.max(0, Number(raw) || 0));
              if (existingList.length > 0) {
                skillsToSave.push({
                  ...existingList[0],
                  finalScore: num,
                });
                existingList.slice(1).forEach((r) => skillIdsToDelete.push(r.id));
              } else {
                skillsToSave.push({
                  id: `sk-${targetClassId}-tp${tp.tpNumber}-${st.id}`,
                  date: todayStr,
                  classId: targetClassId,
                  subject: settings.subject || 'PJOK',
                  topic: tp.praktekTopic || tp.formatifTopic || `Materi TP ${tp.tpNumber}`,
                  tpNumber: tp.tpNumber,
                  practiceType: 'Penilaian Praktik',
                  studentId: st.id,
                  studentName: st.name,
                  indicators: [
                    { name: 'Capaian Praktik', score: num, weight: 1, minScore: 0, maxScore: 100 },
                  ],
                  finalScore: num,
                  notes: 'Diperbarui dari Rekap Nilai',
                  feedback: '',
                  academicYear: targetYear,
                  semester: semValue,
                });
              }
            }
          }

          const fKey = tpFormatifKey(st.id, tp.tpNumber);
          if (fKey in manualDraft) {
            const raw = manualDraft[fKey].trim();
            const existingList = tp.formatifRecords.filter((r) => r.studentId === st.id);
            if (raw === '') {
              existingList.forEach((r) => knowledgeIdsToDelete.push(r.id));
            } else {
              const num = Math.min(100, Math.max(0, Number(raw) || 0));
              if (existingList.length > 0) {
                knowledgeToSave.push({
                  ...existingList[0],
                  score: num,
                });
                existingList.slice(1).forEach((r) => knowledgeIdsToDelete.push(r.id));
              } else {
                knowledgeToSave.push({
                  id: `kn-${targetClassId}-tp${tp.tpNumber}-Formatif-${st.id}`,
                  date: todayStr,
                  classId: targetClassId,
                  subject: settings.subject || 'PJOK',
                  topic: tp.formatifTopic || tp.praktekTopic || `Materi TP ${tp.tpNumber}`,
                  tpNumber: tp.tpNumber,
                  assessmentType: 'Formatif',
                  studentId: st.id,
                  studentName: st.name,
                  score: num,
                  notes: 'Diperbarui dari Rekap Nilai',
                  academicYear: targetYear,
                  semester: semValue,
                });
              }
            }
          }
        });

        const stsKey = stsDraftKey(st.id);
        if (stsKey in manualDraft) {
          const raw = manualDraft[stsKey].trim();
          const existingList = stsRecords.filter((r) => r.studentId === st.id);
          if (raw === '') {
            existingList.forEach((r) => knowledgeIdsToDelete.push(r.id));
          } else {
            const num = Math.min(100, Math.max(0, Number(raw) || 0));
            if (existingList.length > 0) {
              knowledgeToSave.push({
                ...existingList[0],
                score: num,
              });
              existingList.slice(1).forEach((r) => knowledgeIdsToDelete.push(r.id));
            } else {
              knowledgeToSave.push({
                id: `kn-${targetClassId}-STS-${st.id}`,
                date: todayStr,
                classId: targetClassId,
                subject: settings.subject || 'PJOK',
                topic: 'Sumatif Tengah Semester (STS)',
                assessmentType: 'STS',
                studentId: st.id,
                studentName: st.name,
                score: num,
                notes: 'Diperbarui dari Rekap Nilai',
                academicYear: targetYear,
                semester: semValue,
              });
            }
          }
        }

        const sasKey = sasDraftKey(st.id);
        if (sasKey in manualDraft) {
          const raw = manualDraft[sasKey].trim();
          const existingList = sasRecords.filter((r) => r.studentId === st.id);
          if (raw === '') {
            existingList.forEach((r) => knowledgeIdsToDelete.push(r.id));
          } else {
            const num = Math.min(100, Math.max(0, Number(raw) || 0));
            if (existingList.length > 0) {
              knowledgeToSave.push({
                ...existingList[0],
                score: num,
              });
              existingList.slice(1).forEach((r) => knowledgeIdsToDelete.push(r.id));
            } else {
              knowledgeToSave.push({
                id: `kn-${targetClassId}-SAS-${st.id}`,
                date: todayStr,
                classId: targetClassId,
                subject: settings.subject || 'PJOK',
                topic: 'Sumatif Akhir Semester (SAS)',
                assessmentType: 'SAS',
                studentId: st.id,
                studentName: st.name,
                score: num,
                notes: 'Diperbarui dari Rekap Nilai',
                academicYear: targetYear,
                semester: semValue,
              });
            }
          }
        }
      });

      if (skillIdsToDelete.length > 0 && onBatchDeleteSkills) {
        await onBatchDeleteSkills(skillIdsToDelete);
      }
      if (skillsToSave.length > 0 && onSaveSkillBatch) {
        await onSaveSkillBatch(skillsToSave);
      }
      if (knowledgeIdsToDelete.length > 0 && onBatchDeleteKnowledge) {
        await onBatchDeleteKnowledge(knowledgeIdsToDelete);
      }
      if (knowledgeToSave.length > 0 && onSaveKnowledgeBatch) {
        await onSaveKnowledgeBatch(knowledgeToSave);
      }

      setManualDraft({});
      setIsEditMode(false);
      setEditSuccessMsg(
        `Berhasil menyimpan ${modifiedKeys.length} perubahan nilai manual. Nilai Akhir, Predikat, dan data penilaian telah diperbarui otomatis!`
      );
    } catch (err: any) {
      alert('Gagal menyimpan perubahan nilai: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsSavingEdits(false);
    }
  };

  // Distinct topics for detail tabs
  const knowledgeTopics = useMemo(() => {
    const set = new Set<string>();
    classKnowledge.forEach((k) => set.add(k.topic));
    return Array.from(set);
  }, [classKnowledge]);

  const skillTopics = useMemo(() => {
    const set = new Set<string>();
    classSkills.forEach((s) => set.add(s.topic));
    return Array.from(set);
  }, [classSkills]);

  // Knowledge Aggregation (detail tab, without NIS)
  const knowledgeRecapData = useMemo(() => {
    return classStudents.map((st) => {
      const records = classKnowledge.filter(
        (k) => k.studentId === st.id && (selectedTopic === 'all' || k.topic === selectedTopic)
      );

      const scores = records.map((r) => r.score);
      const avg =
        scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;

      const formatif = records.filter((r) => r.assessmentType === 'Formatif').map((r) => r.score);
      const sumatif = records
        .filter((r) => r.assessmentType === 'Sumatif' || r.assessmentType === 'STS' || r.assessmentType === 'SAS')
        .map((r) => r.score);
      const tugas = records.filter((r) => r.assessmentType === 'Tugas').map((r) => r.score);

      const avgFormatif =
        formatif.length > 0 ? Math.round(formatif.reduce((a, b) => a + b, 0) / formatif.length) : '-';
      const avgSumatif =
        sumatif.length > 0 ? Math.round(sumatif.reduce((a, b) => a + b, 0) / sumatif.length) : '-';
      const avgTugas = tugas.length > 0 ? Math.round(tugas.reduce((a, b) => a + b, 0) / tugas.length) : '-';

      return {
        student: st,
        recordsCount: records.length,
        avgFormatif,
        avgSumatif,
        avgTugas,
        finalAverage: avg !== null ? avg : '-',
        predicate: avg !== null ? (avg >= 90 ? 'A' : avg >= 80 ? 'B' : avg >= 70 ? 'C' : 'D') : '-',
      };
    });
  }, [classStudents, classKnowledge, selectedTopic]);

  // Skill Aggregation (detail tab, without NIS)
  const skillRecapData = useMemo(() => {
    return classStudents.map((st) => {
      const records = classSkills.filter(
        (s) => s.studentId === st.id && (selectedTopic === 'all' || s.topic === selectedTopic)
      );

      const scores = records.map((r) => r.finalScore);
      const avg =
        scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;

      return {
        student: st,
        recordsCount: records.length,
        finalAverage: avg !== null ? avg : '-',
        predicate: avg !== null ? (avg >= 90 ? 'A' : avg >= 80 ? 'B' : avg >= 70 ? 'C' : 'D') : '-',
        recentFeedback: records[records.length - 1]?.feedback || '-',
      };
    });
  }, [classStudents, classSkills, selectedTopic]);

  // Attitude Aggregation (detail tab, without NIS)
  const attitudeRecapData = useMemo(() => {
    return classStudents.map((st) => {
      const records = classAttitudes.filter((a) => a.studentId === st.id);

      let avgDis = 0;
      let avgResp = 0;
      let avgCoop = 0;
      let avgSport = 0;
      let avgConf = 0;

      if (records.length > 0) {
        records.forEach((r) => {
          avgDis += r.scores.discipline || 3;
          avgResp += r.scores.responsibility || 3;
          avgCoop += r.scores.cooperation || 3;
          avgSport += r.scores.sportsmanship || 3;
          avgConf += r.scores.confidence || 3;
        });

        const len = records.length;
        avgDis = Math.round((avgDis / len) * 10) / 10;
        avgResp = Math.round((avgResp / len) * 10) / 10;
        avgCoop = Math.round((avgCoop / len) * 10) / 10;
        avgSport = Math.round((avgSport / len) * 10) / 10;
        avgConf = Math.round((avgConf / len) * 10) / 10;
      }

      const totalScore = (avgDis + avgResp + avgCoop + avgSport + avgConf) / 5;
      const category =
        records.length === 0
          ? 'Belum Dinilai'
          : totalScore >= 3.5
          ? 'Sangat Berkembang (SB)'
          : totalScore >= 2.6
          ? 'Berkembang Sesuai Harapan (BSH)'
          : totalScore >= 1.8
          ? 'Mulai Berkembang (MB)'
          : 'Perlu Bimbingan (PB)';

      const notes = records[records.length - 1]?.behaviorNotes || '-';

      return {
        student: st,
        recordsCount: records.length,
        avgDis: records.length > 0 ? avgDis : '-',
        avgResp: records.length > 0 ? avgResp : '-',
        avgCoop: records.length > 0 ? avgCoop : '-',
        avgSport: records.length > 0 ? avgSport : '-',
        avgConf: records.length > 0 ? avgConf : '-',
        category,
        notes,
      };
    });
  }, [classStudents, classAttitudes]);

  // Export CSV (TANPA NIS di semua tab)
  const handleExportCsv = () => {
    let headers: string[] = [];
    let rows: any[] = [];
    let title = '';

    if (activeTab === 'akhir') {
      title = `REKAPAN NILAI AKHIR KELAS ${activeClass?.name || ''}`;
      headers = [
        'No',
        'Nama Murid',
        ...tpDefinitions.flatMap((tp) => [`${tp.label} - Praktek`, `${tp.label} - Formatif`]),
        'Rata-rata TP (60%)',
        'Nilai STS (10%)',
        'Nilai SAS (20%)',
        'Nilai Kehadiran (10%)',
        'Nilai Akhir',
        'Predikat',
        'Deskripsi Umpan Balik Positif',
      ];
      rows = finalRecapData.map((d, i) => [
        i + 1,
        `"${d.student.name}"`,
        ...d.tpScores.flatMap((tp) => [tp.praktek ?? '-', tp.formatif ?? '-']),
        d.rataTP ?? '-',
        d.stsScore ?? '-',
        d.sasScore ?? '-',
        d.attendanceScore ?? '-',
        d.nilaiAkhir ?? '-',
        d.predicate,
        `"${d.description.replace(/"/g, '""')}"`,
      ]);
    } else if (activeTab === 'pengetahuan') {
      title = `REKAPAN NILAI PENGETAHUAN KELAS ${activeClass?.name || ''}`;
      headers = ['No', 'Nama Murid', 'Rata Formatif', 'Rata Sumatif', 'Rata Tugas', 'Nilai Akhir', 'Predikat'];
      rows = knowledgeRecapData.map((d, i) => [
        i + 1,
        `"${d.student.name}"`,
        d.avgFormatif,
        d.avgSumatif,
        d.avgTugas,
        d.finalAverage,
        d.predicate,
      ]);
    } else if (activeTab === 'keterampilan') {
      title = `REKAPAN NILAI KETERAMPILAN KELAS ${activeClass?.name || ''}`;
      headers = ['No', 'Nama Murid', 'Jumlah Asesmen', 'Nilai Akhir (0-100)', 'Predikat', 'Catatan/Feedback'];
      rows = skillRecapData.map((d, i) => [
        i + 1,
        `"${d.student.name}"`,
        d.recordsCount,
        d.finalAverage,
        d.predicate,
        `"${d.recentFeedback.replace(/"/g, '""')}"`,
      ]);
    } else {
      title = `REKAPAN NILAI SIKAP KELAS ${activeClass?.name || ''}`;
      headers = [
        'No',
        'Nama Murid',
        'Disiplin',
        'Tanggung Jawab',
        'Kerja Sama',
        'Sportivitas',
        'Percaya Diri',
        'Kategori Sikap',
        'Catatan Perilaku',
      ];
      rows = attitudeRecapData.map((d, i) => [
        i + 1,
        `"${d.student.name}"`,
        d.avgDis,
        d.avgResp,
        d.avgCoop,
        d.avgSport,
        d.avgConf,
        `"${d.category}"`,
        `"${d.notes.replace(/"/g, '""')}"`,
      ]);
    }

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [`"${title}"`, `"Tahun Ajaran: ${academicYear} (${semester})"`, headers.join(','), ...rows.map((r) => r.join(','))].join(
        '\n'
      );

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Rekap_${activeTab}_${activeClass?.name || 'Kelas'}_${academicYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const getPredicateBadgeClass = (predicate: string) => {
    if (predicate === 'A') return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300';
    if (predicate === 'B') return 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300';
    if (predicate === 'C') return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';
    if (predicate === 'D') return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300';
    return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4 no-print">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Rekapan Nilai Murid
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekap nilai otomatis per TP (Praktek & Formatif), STS, SAS, Kehadiran, Nilai Akhir, Predikat, dan Umpan Balik Positif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {activeTab === 'akhir' && onSaveKnowledgeBatch && onSaveSkillBatch && (
            !isEditMode ? (
              <button
                type="button"
                onClick={handleStartEditMode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/60 shadow-2xs transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Nilai Manual
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCancelEditMode}
                  disabled={isSavingEdits}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Batal Edit
                </button>
                <button
                  type="button"
                  onClick={handleSaveManualEdits}
                  disabled={isSavingEdits || Object.keys(manualDraft).length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSavingEdits
                    ? 'Menyimpan...'
                    : `Simpan Perubahan (${Object.keys(manualDraft).length})`}
                </button>
              </>
            )
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak PDF / Print
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl max-w-fit no-print">
        <button
          type="button"
          onClick={() => setActiveTab('akhir')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'akhir'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Layers className="w-4 h-4" />
          Rekap Nilai Akhir (TP · STS · SAS)
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pengetahuan')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'pengetahuan'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          Rincian Pengetahuan
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('keterampilan')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'keterampilan'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Award className="w-4 h-4" />
          Rincian Keterampilan
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sikap')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'sikap'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <HeartHandshake className="w-4 h-4" />
          Rekap Sikap
        </button>
      </div>

      {/* Filter Parameters */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3 no-print">
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${activeTab === 'pengetahuan' || activeTab === 'keterampilan' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Kelas</label>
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
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Tahun Ajaran</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>

          {(activeTab === 'pengetahuan' || activeTab === 'keterampilan') && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Filter Materi</label>
              <select
                value={selectedTopic}
                onChange={(e) => setSelectedTopic(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">Semua Materi (Rata-rata Semester)</option>
                {(activeTab === 'pengetahuan' ? knowledgeTopics : skillTopics).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Formula & TP Mapping Info Banner (for Tab Akhir) */}
      {activeTab === 'akhir' && (
        <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 rounded-xl p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5 no-print">
          <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-blue-200">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Rumus Perhitungan Otomatis dari Data Aplikasi</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5 text-[11px]">
            <div>
              <strong>Nilai Akhir:</strong> (Rata² TP × 60%) + (STS × 10%) + (SAS × 20%) + (Kehadiran × 10%)
            </div>
            <div>
              <strong>Nilai Kehadiran:</strong> [(H×1,00) + (S×0,90) + (I×0,80) + (A×0,00)] / Total Pertemuan × 100
            </div>
          </div>
          {tpDefinitions.some((tp) => tp.praktekTopic || tp.formatifTopic) && (
            <div className="pt-1 border-t border-blue-200/70 dark:border-blue-800/50 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
              {tpDefinitions.map((tp) => (
                <span key={tp.tpNumber}>
                  <strong className="text-blue-800 dark:text-blue-300">{tp.label}:</strong>{' '}
                  Praktek ({tp.praktekTopic || '-'}) · Formatif ({tp.formatifTopic || '-'})
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Mode Banner & Success Feedback */}
      {editSuccessMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-medium no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{editSuccessMsg}</span>
        </div>
      )}

      {isEditMode && activeTab === 'akhir' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs no-print">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Mode Edit Nilai Manual Aktif:</strong> Ubah nilai Praktek, Formatif, STS, atau SAS langsung pada tabel. <strong>Rata² TP, Nilai Akhir, Predikat, dan Deskripsi</strong> akan langsung berubah otomatis, lalu klik <strong>Simpan Perubahan</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCancelEditMode}
              disabled={isSavingEdits}
              className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveManualEdits}
              disabled={isSavingEdits || Object.keys(manualDraft).length === 0}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {isSavingEdits ? 'Menyimpan...' : `Simpan (${Object.keys(manualDraft).length})`}
            </button>
          </div>
        </div>
      )}

      {/* Printable Area Wrapper */}
      <div className="printable-area bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-4 sm:p-6 space-y-4">
        {/* Printable Official Header (Kop Sekolah) */}
        <SchoolKopHeader
          title={`LEMBAR REKAPITULASI NILAI ${
            activeTab === 'akhir'
              ? 'AKHIR'
              : activeTab === 'pengetahuan'
              ? 'PENGETAHUAN'
              : activeTab === 'keterampilan'
              ? 'KETERAMPILAN'
              : 'SIKAP & KARAKTER'
          }`}
        />

        {/* Aligned Metadata Block */}
        <div className="pb-2.5 border-b border-slate-200 dark:border-slate-700">
          <table className="text-xs text-slate-800 dark:text-slate-200">
            <tbody>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Nama Sekolah</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{settings.schoolName || '-'}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Mata Pelajaran</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{settings.subject || '-'}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Kelas</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{activeClass?.name || '-'}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Semester</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{semester}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Tahun Ajaran</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{academicYear}</td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Guru</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{settings.teacherName || '-'}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* TAB 0: REKAP NILAI AKHIR (NO, NAMA, TP 1..N [PRAKTEK & FORMATIF], STS, SAS, KEHADIRAN, NILAI AKHIR, PREDIKAT, DESKRIPSI) */}
        {activeTab === 'akhir' && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs text-slate-800 dark:text-slate-200 border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider border-b border-slate-300 dark:border-slate-700">
                <tr className="border-b border-slate-200 dark:border-slate-700">
                  <th rowSpan={2} className="py-2 px-2.5 text-center w-10 border-r border-slate-200 dark:border-slate-700 align-middle">
                    No
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-slate-100 dark:bg-slate-800 py-2 px-3 min-w-[165px] sm:min-w-[205px] border-r border-slate-300 dark:border-slate-600 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)] align-middle"
                  >
                    Nama Murid
                  </th>
                  {tpDefinitions.map((tp) => (
                    <th
                      key={tp.tpNumber}
                      colSpan={2}
                      title={`Praktek: ${tp.praktekTopic || '-'} | Formatif: ${tp.formatifTopic || '-'}`}
                      className="py-1.5 px-2 text-center border-r border-slate-300 dark:border-slate-600 bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-200"
                    >
                      {tp.label}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    className="py-2 px-2.5 text-center w-20 border-r border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 align-middle"
                    title="Rata-rata seluruh TP (Bobot 60%)"
                  >
                    Rata² TP<br /><span className="text-[9px] font-normal">(60%)</span>
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2 px-2.5 text-center w-16 border-r border-slate-200 dark:border-slate-700 align-middle"
                    title="Sumatif Tengah Semester (Bobot 10%)"
                  >
                    STS<br /><span className="text-[9px] font-normal">(10%)</span>
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2 px-2.5 text-center w-16 border-r border-slate-200 dark:border-slate-700 align-middle"
                    title="Sumatif Akhir Semester (Bobot 20%)"
                  >
                    SAS<br /><span className="text-[9px] font-normal">(20%)</span>
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2 px-2.5 text-center w-20 border-r border-slate-200 dark:border-slate-700 align-middle"
                    title="Nilai Kehadiran: [(H×1,00)+(S×0,90)+(I×0,80)+(A×0,00)] / Total Pertemuan × 100 (Bobot 10%)"
                  >
                    Kehadiran<br /><span className="text-[9px] font-normal">(10%)</span>
                  </th>
                  <th
                    rowSpan={2}
                    className="py-2 px-2.5 text-center w-20 border-r border-slate-200 dark:border-slate-700 bg-blue-100/70 dark:bg-blue-950/50 text-blue-950 dark:text-blue-200 align-middle"
                  >
                    Nilai Akhir
                  </th>
                  <th rowSpan={2} className="py-2 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700 align-middle">
                    Predikat
                  </th>
                  <th rowSpan={2} className="py-2 px-3 min-w-[260px] align-middle">
                    Deskripsi Umpan Balik Positif
                  </th>
                </tr>
                <tr>
                  {tpDefinitions.map((tp) => (
                    <React.Fragment key={`sub-${tp.tpNumber}`}>
                      <th
                        title={tp.praktekTopic || 'Nilai Praktek'}
                        className="py-1.5 px-2 text-center w-16 text-[10px] border-r border-slate-200 dark:border-slate-700 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300"
                      >
                        Praktek
                      </th>
                      <th
                        title={tp.formatifTopic || 'Nilai Formatif'}
                        className="py-1.5 px-2 text-center w-16 text-[10px] border-r border-slate-300 dark:border-slate-600 bg-sky-50/50 dark:bg-sky-950/20 text-sky-800 dark:text-sky-300"
                      >
                        Formatif
                      </th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {finalRecapData.length > 0 ? (
                  finalRecapData.map((d, idx) => (
                    <tr key={d.student.id} className="group hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                      <td className="py-2 px-2.5 text-center font-mono text-slate-400 dark:text-slate-500 tabular-nums border-r border-slate-200 dark:border-slate-700">
                        {idx + 1}
                      </td>
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/95 py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-300 dark:border-slate-600 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)]">
                        {d.student.name}
                      </td>

                      {d.tpScores.map((tp, tIdx) => {
                        const tpDef = tpDefinitions[tIdx];
                        const pKey = tpPraktekKey(d.student.id, tpDef.tpNumber);
                        const fKey = tpFormatifKey(d.student.id, tpDef.tpNumber);
                        const pDraftVal = pKey in manualDraft ? manualDraft[pKey] : tp.praktek !== null ? String(tp.praktek) : '';
                        const fDraftVal = fKey in manualDraft ? manualDraft[fKey] : tp.formatif !== null ? String(tp.formatif) : '';

                        return (
                          <React.Fragment key={`val-${tIdx}`}>
                            <td className="py-1.5 px-1.5 text-center font-mono text-emerald-800 dark:text-emerald-300 bg-emerald-50/15 dark:bg-emerald-950/10 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                              {isEditMode ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  placeholder="-"
                                  value={pDraftVal}
                                  onChange={(e) => handleDraftScoreChange(pKey, e.target.value)}
                                  className={`w-14 text-center font-mono font-bold text-xs px-1 py-0.5 border rounded focus:ring-2 focus:ring-blue-500 tabular-nums ${
                                    pKey in manualDraft
                                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-emerald-900 dark:text-emerald-200'
                                  }`}
                                />
                              ) : tp.praktek !== null ? (
                                tp.praktek
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="py-1.5 px-1.5 text-center font-mono text-sky-800 dark:text-sky-300 bg-sky-50/15 dark:bg-sky-950/10 border-r border-slate-300 dark:border-slate-600 tabular-nums">
                              {isEditMode ? (
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  placeholder="-"
                                  value={fDraftVal}
                                  onChange={(e) => handleDraftScoreChange(fKey, e.target.value)}
                                  className={`w-14 text-center font-mono font-bold text-xs px-1 py-0.5 border rounded focus:ring-2 focus:ring-blue-500 tabular-nums ${
                                    fKey in manualDraft
                                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sky-900 dark:text-sky-200'
                                  }`}
                                />
                              ) : tp.formatif !== null ? (
                                tp.formatif
                              ) : (
                                '-'
                              )}
                            </td>
                          </React.Fragment>
                        );
                      })}

                      <td className="py-2 px-2 text-center font-mono font-semibold text-slate-800 dark:text-slate-200 bg-slate-50/60 dark:bg-slate-800/40 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {d.rataTP !== null ? d.rataTP : '-'}
                      </td>
                      <td className="py-1.5 px-1.5 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {isEditMode ? (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            placeholder="-"
                            value={
                              stsDraftKey(d.student.id) in manualDraft
                                ? manualDraft[stsDraftKey(d.student.id)]
                                : d.stsScore !== null
                                ? String(d.stsScore)
                                : ''
                            }
                            onChange={(e) => handleDraftScoreChange(stsDraftKey(d.student.id), e.target.value)}
                            className={`w-14 text-center font-mono font-bold text-xs px-1 py-0.5 border rounded focus:ring-2 focus:ring-blue-500 tabular-nums ${
                              stsDraftKey(d.student.id) in manualDraft
                                ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                            }`}
                          />
                        ) : d.stsScore !== null ? (
                          d.stsScore
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-1.5 px-1.5 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {isEditMode ? (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            placeholder="-"
                            value={
                              sasDraftKey(d.student.id) in manualDraft
                                ? manualDraft[sasDraftKey(d.student.id)]
                                : d.sasScore !== null
                                ? String(d.sasScore)
                                : ''
                            }
                            onChange={(e) => handleDraftScoreChange(sasDraftKey(d.student.id), e.target.value)}
                            className={`w-14 text-center font-mono font-bold text-xs px-1 py-0.5 border rounded focus:ring-2 focus:ring-blue-500 tabular-nums ${
                              sasDraftKey(d.student.id) in manualDraft
                                ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                            }`}
                          />
                        ) : d.sasScore !== null ? (
                          d.sasScore
                        ) : (
                          '-'
                        )}
                      </td>
                      <td
                        className="py-2 px-2 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums"
                        title={d.totalAtt > 0 ? `Dari ${d.totalAtt} pertemuan` : 'Belum ada data absensi'}
                      >
                        {d.attendanceScore !== null ? d.attendanceScore : '-'}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-extrabold text-sm text-blue-950 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/25 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {d.nilaiAkhir !== null ? d.nilaiAkhir : '-'}
                      </td>
                      <td className="py-2 px-2 text-center font-bold border-r border-slate-200 dark:border-slate-700">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] ${getPredicateBadgeClass(d.predicate)}`}>
                          {d.predicate}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                        {d.description}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9 + tpDefinitions.length * 2} className="py-8 text-center text-slate-400 dark:text-slate-500">
                      Tidak ada data murid aktif pada kelas ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 1: Knowledge Recap Table (TANPA NIS) */}
        {activeTab === 'pengetahuan' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-800 dark:text-slate-200 border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider border-y border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12 border-r border-slate-200 dark:border-slate-700">No</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 dark:border-slate-700">Nama Murid</th>
                  <th className="py-2.5 px-3 text-center w-24 border-r border-slate-200 dark:border-slate-700">Formatif</th>
                  <th className="py-2.5 px-3 text-center w-24 border-r border-slate-200 dark:border-slate-700">Sumatif</th>
                  <th className="py-2.5 px-3 text-center w-24 border-r border-slate-200 dark:border-slate-700">Tugas</th>
                  <th className="py-2.5 px-3 text-center w-28 border-r border-slate-200 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-950/30">Nilai Akhir</th>
                  <th className="py-2.5 px-3 text-center w-20">Predikat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {knowledgeRecapData.map((d, idx) => (
                  <tr key={d.student.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="py-2 px-3 text-center font-mono text-slate-400 dark:text-slate-500 tabular-nums border-r border-slate-200 dark:border-slate-700">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-700">
                      {d.student.name}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.avgFormatif}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.avgSumatif}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.avgTugas}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-sm text-blue-950 dark:text-blue-300 bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.finalAverage}
                    </td>
                    <td className="py-2 px-3 text-center font-bold">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] ${getPredicateBadgeClass(d.predicate)}`}>
                        {d.predicate}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Skill Recap Table (TANPA NIS) */}
        {activeTab === 'keterampilan' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-800 dark:text-slate-200 border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider border-y border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12 border-r border-slate-200 dark:border-slate-700">No</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 dark:border-slate-700">Nama Murid</th>
                  <th className="py-2.5 px-3 text-center w-28 border-r border-slate-200 dark:border-slate-700">Jml Praktik</th>
                  <th className="py-2.5 px-3 text-center w-32 border-r border-slate-200 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-950/30">Nilai Akhir (0-100)</th>
                  <th className="py-2.5 px-3 text-center w-20 border-r border-slate-200 dark:border-slate-700">Predikat</th>
                  <th className="py-2.5 px-3">Umpan Balik Guru</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {skillRecapData.map((d, idx) => (
                  <tr key={d.student.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="py-2 px-3 text-center font-mono text-slate-400 dark:text-slate-500 tabular-nums border-r border-slate-200 dark:border-slate-700">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-700">
                      {d.student.name}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.recordsCount}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-sm text-blue-950 dark:text-blue-300 bg-blue-50/30 dark:bg-blue-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                      {d.finalAverage}
                    </td>
                    <td className="py-2 px-3 text-center font-bold border-r border-slate-200 dark:border-slate-700">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] ${getPredicateBadgeClass(d.predicate)}`}>
                        {d.predicate}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 italic">
                      {d.recentFeedback}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Attitude Recap Table (TANPA NIS) */}
        {activeTab === 'sikap' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-800 dark:text-slate-200 border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider border-y border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12 border-r border-slate-200 dark:border-slate-700">No</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 dark:border-slate-700">Nama Murid</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700">Disiplin</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700">T.Jawab</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700">Kerjasama</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700">Sportif</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200 dark:border-slate-700">P.Diri</th>
                  <th className="py-2.5 px-3 text-center w-36 border-r border-slate-200 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-950/30">Kategori</th>
                  <th className="py-2.5 px-3">Catatan Observasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {attitudeRecapData.map((d, idx) => (
                  <tr key={d.student.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="py-2 px-3 text-center font-mono text-slate-400 dark:text-slate-500 tabular-nums border-r border-slate-200 dark:border-slate-700">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-200 dark:border-slate-700">
                      {d.student.name}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-200 dark:border-slate-700 tabular-nums text-slate-700 dark:text-slate-300">
                      {d.avgDis}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-200 dark:border-slate-700 tabular-nums text-slate-700 dark:text-slate-300">
                      {d.avgResp}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-200 dark:border-slate-700 tabular-nums text-slate-700 dark:text-slate-300">
                      {d.avgCoop}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-200 dark:border-slate-700 tabular-nums text-slate-700 dark:text-slate-300">
                      {d.avgSport}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-semibold border-r border-slate-200 dark:border-slate-700 tabular-nums text-slate-700 dark:text-slate-300">
                      {d.avgConf}
                    </td>
                    <td className="py-2 px-3 text-center border-r border-slate-200 dark:border-slate-700">
                      <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-300">
                        {d.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                      {d.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Predicate & Formula Footer Note */}
        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
          <span>
            <strong>Predikat:</strong> A (90–100) · B (80–89) · C (70–79) · D (&lt;70)
          </span>
          {activeTab === 'akhir' && (
            <span>
              <strong>Rumus Nilai Akhir:</strong> (Rata² TP × 60%) + (STS × 10%) + (SAS × 20%) + (Kehadiran × 10%)
            </span>
          )}
        </div>

        {/* Printable Teacher Signature Area */}
        <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex justify-between gap-6 text-xs text-slate-800 dark:text-slate-200">
          <div className="text-left min-w-[200px]">
            <p className="text-slate-500 dark:text-slate-400">Mengetahui,</p>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Kepala Sekolah</p>
            <div className="h-16" />
            <p className="font-bold underline uppercase text-slate-900 dark:text-white">
              {settings.principalName || 'Dr. H. Ahmad Dahlan, M.Pd'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. .....................'}
            </p>
          </div>

          <div className="text-left min-w-[220px]">
            <p className="text-slate-500 dark:text-slate-400">
              Tejakula,{' '}
              {new Date().toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Guru Pengajar</p>
            <div className="h-16" />
            <p className="font-bold underline uppercase text-slate-900 dark:text-white">{settings.teacherName || 'Guru Pengajar'}</p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">NIP. {settings.teacherNip || '.....................'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
