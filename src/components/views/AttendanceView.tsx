import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarCheck,
  Users,
  Calendar,
  Clock,
  Save,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import {
  Student,
  ClassItem,
  PeriodTime,
  AttendanceRecord,
  AttendanceStatus,
  AppSettings,
} from '../../types';
import { normalizeClassKey } from '../../services/storage';

interface AttendanceViewProps {
  students: Student[];
  classes: ClassItem[];
  periods: PeriodTime[];
  settings: AppSettings;
  existingAttendance: AttendanceRecord[];
  onSaveAttendanceBatch: (records: AttendanceRecord[]) => Promise<void>;
  onDeleteAttendanceBatch?: (ids: string[]) => Promise<void>;
  onNavigateToDashboard?: () => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  students,
  classes,
  periods,
  settings,
  existingAttendance,
  onSaveAttendanceBatch,
  onDeleteAttendanceBatch,
  onNavigateToDashboard,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [subject, setSubject] = useState<string>(settings.subject || 'PJOK');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(1);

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

  // Active attendance state for students in selected class (supports '' for neutral/unselected)
  const [studentStatuses, setStudentStatuses] = useState<
    Record<string, { status: AttendanceStatus | ''; notes: string }>
  >({});
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter students by active & class with fallback name match to guarantee sync
  const classStudents = useMemo(() => {
    const curCls = classes.find((c) => c.id === selectedClassId);
    return students
      .filter((s) => {
        if (!s.isActive) return false;
        if (s.classId === selectedClassId) return true;
        if (curCls) {
          if (s.classId.toLowerCase() === curCls.name.toLowerCase()) return true;
          return (
            normalizeClassKey(s.classId) === normalizeClassKey(curCls.name) ||
            normalizeClassKey(s.classId) === normalizeClassKey(curCls.id)
          );
        }
        return false;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [students, selectedClassId, classes]);

  // When date, class, or period changes, load existing records if already saved
  useEffect(() => {
    const initialMap: Record<string, { status: AttendanceStatus | ''; notes: string }> = {};

    classStudents.forEach((student) => {
      // Find if record exists for this date, class, period, and student
      const existing = existingAttendance.find(
        (a) =>
          a.date === selectedDate &&
          a.classId === selectedClassId &&
          a.period === selectedPeriod &&
          a.studentId === student.id
      );

      if (existing) {
        initialMap[student.id] = {
          status: existing.status,
          notes: existing.notes || '',
        };
      } else {
        // Neutral initial state: allow selecting one by one without forcing all to 'H'
        initialMap[student.id] = {
          status: '',
          notes: '',
        };
      }
    });

    setStudentStatuses(initialMap);
    setSaveSuccessMessage(null);
  }, [selectedDate, selectedClassId, selectedPeriod, classStudents, existingAttendance]);

  // Mark All Present (Hadirkan Semua Murid)
  const handleMarkAllPresent = () => {
    const updated: Record<string, { status: AttendanceStatus | ''; notes: string }> = {};
    classStudents.forEach((s) => {
      updated[s.id] = {
        status: 'H',
        notes: studentStatuses[s.id]?.notes || '',
      };
    });
    setStudentStatuses(updated);
  };

  // Reset / Clear All (Kosongkan Pilihan Semua)
  const handleClearAll = () => {
    const updated: Record<string, { status: AttendanceStatus | ''; notes: string }> = {};
    classStudents.forEach((s) => {
      updated[s.id] = {
        status: '',
        notes: studentStatuses[s.id]?.notes || '',
      };
    });
    setStudentStatuses(updated);
  };

  // Toggle status for individual student: clicking the same active status deselects it!
  const handleStatusChange = (studentId: string, status: AttendanceStatus) => {
    setStudentStatuses((prev) => {
      const current = prev[studentId];
      const nextStatus: AttendanceStatus | '' = current?.status === status ? '' : status;
      return {
        ...prev,
        [studentId]: {
          status: nextStatus,
          notes: current?.notes || '',
        },
      };
    });
  };

  const handleNotesChange = (studentId: string, notes: string) => {
    setStudentStatuses((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status || '',
        notes,
      },
    }));
  };

  // Compute live statistics for current session
  const stats = useMemo(() => {
    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    let terlambat = 0;
    let belum = 0;

    classStudents.forEach((s) => {
      const st = studentStatuses[s.id]?.status;
      if (st === 'H') hadir++;
      else if (st === 'S') sakit++;
      else if (st === 'I') izin++;
      else if (st === 'A') alpa++;
      else if (st === 'T') terlambat++;
      else belum++;
    });

    const total = classStudents.length;
    const persentase = total > 0 ? Math.round(((hadir + terlambat) / total) * 100) : 0;

    return { total, hadir, sakit, izin, alpa, terlambat, belum, persentase };
  }, [classStudents, studentStatuses]);

  // Compute cumulative H, S, I, A, T counts per student across all saved sessions + live current selection
  const studentHistoryCounts = useMemo(() => {
    const map: Record<string, { H: number; S: number; I: number; A: number; T: number }> = {};

    classStudents.forEach((student) => {
      let H = 0;
      let S = 0;
      let I = 0;
      let A = 0;
      let T = 0;

      // Count historical saved records excluding the currently edited date+class+period slot
      existingAttendance.forEach((rec) => {
        if (rec.studentId !== student.id) return;
        const isCurrentSlot =
          rec.date === selectedDate &&
          rec.classId === selectedClassId &&
          rec.period === selectedPeriod;
        if (isCurrentSlot) return;

        if (rec.status === 'H') H++;
        else if (rec.status === 'S') S++;
        else if (rec.status === 'I') I++;
        else if (rec.status === 'A') A++;
        else if (rec.status === 'T') T++;
      });

      // Add live status for the current slot
      const currentStatus = studentStatuses[student.id]?.status;
      if (currentStatus === 'H') H++;
      else if (currentStatus === 'S') S++;
      else if (currentStatus === 'I') I++;
      else if (currentStatus === 'A') A++;
      else if (currentStatus === 'T') T++;

      map[student.id] = { H, S, I, A, T };
    });

    return map;
  }, [classStudents, existingAttendance, studentStatuses, selectedDate, selectedClassId, selectedPeriod]);

  // Save Attendance Handler
  const handleSaveAttendance = async () => {
    if (classStudents.length === 0) {
      alert('Tidak ada murid dalam kelas yang dipilih.');
      return;
    }

    setIsSubmitting(true);
    setSaveSuccessMessage(null);

    try {
      const recordsToSave: AttendanceRecord[] = [];
      const recordsToDeleteIds: string[] = [];
      let countH = 0;
      let countS = 0;
      let countI = 0;
      let countA = 0;
      let countT = 0;

      classStudents.forEach((student) => {
        const item = studentStatuses[student.id];
        const status = item?.status || '';

        const existing = existingAttendance.find(
          (a) =>
            a.date === selectedDate &&
            a.classId === selectedClassId &&
            a.period === selectedPeriod &&
            a.studentId === student.id
        );

        if (status) {
          if (status === 'H') countH++;
          else if (status === 'S') countS++;
          else if (status === 'I') countI++;
          else if (status === 'A') countA++;
          else if (status === 'T') countT++;

          recordsToSave.push({
            id: existing ? existing.id : `att-${selectedDate}-${selectedClassId}-${selectedPeriod}-${student.id}`,
            date: selectedDate,
            classId: selectedClassId,
            subject,
            period: selectedPeriod,
            studentId: student.id,
            studentName: student.name,
            status: status,
            notes: item?.notes || '',
            academicYear: settings.academicYear,
            semester: settings.semester,
          });
        } else if (existing) {
          // Jika murid dikosongkan tandanya dan sebelumnya ada catatan presensi tersimpan, hapus
          recordsToDeleteIds.push(existing.id);
        }
      });

      if (recordsToDeleteIds.length > 0 && onDeleteAttendanceBatch) {
        await onDeleteAttendanceBatch(recordsToDeleteIds);
      }

      if (recordsToSave.length > 0) {
        await onSaveAttendanceBatch(recordsToSave);
      }

      const className = classes.find((c) => c.id === selectedClassId)?.name || selectedClassId;
      const totalMarked = recordsToSave.length;
      if (totalMarked === 0) {
        setSaveSuccessMessage(`Presensi kelas ${className} tanggal ${selectedDate} telah dikosongkan.`);
      } else {
        const detailParts: string[] = [];
        if (countH > 0) detailParts.push(`${countH} Hadir`);
        if (countS > 0) detailParts.push(`${countS} Sakit`);
        if (countI > 0) detailParts.push(`${countI} Izin`);
        if (countA > 0) detailParts.push(`${countA} Alpa`);
        if (countT > 0) detailParts.push(`${countT} Terlambat`);
        setSaveSuccessMessage(
          `Presensi tanggal ${selectedDate} kelas ${className} berhasil disimpan: ${detailParts.join(', ')} (${totalMarked} dari ${classStudents.length} murid). Mengalihkan ke menu dashboard...`
        );
      }

      if (onNavigateToDashboard) {
        setTimeout(() => {
          onNavigateToDashboard();
        }, 1200);
      }
    } catch (err: any) {
      alert('Gagal menyimpan absensi: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Absensi Murid
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Catat kehadiran murid secara terpadu. Sistem otomatis mencegah data ganda pada sesi yang sama.
          </p>
        </div>

        <button
          type="button"
          disabled={isSubmitting || classStudents.length === 0}
          onClick={handleSaveAttendance}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors self-start sm:self-auto"
        >
          <Save className="w-4 h-4" />
          {isSubmitting ? 'Menyimpan...' : 'Simpan Absensi'}
        </button>
      </div>

      {/* Success Notification Alert */}
      {saveSuccessMessage && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      {/* Session Filter Form */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Pilih Parameter Pembelajaran
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Tanggal Pembelajaran
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
            />
          </div>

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
              placeholder="Contoh: Matematika"
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 dark:placeholder-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Attendance Form & Students Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-x-clip">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 gap-2.5 rounded-t-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-800 dark:text-white">
              Daftar Murid Kelas {classes.find((c) => c.id === selectedClassId)?.name}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">({classStudents.length} murid)</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
              title="Kosongkan semua tanda status agar bisa memilih satu per satu"
            >
              Kosongkan Pilihan
            </button>
            <button
              type="button"
              onClick={handleMarkAllPresent}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
              title="Set seluruh murid menjadi Hadir (H)"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Hadirkan Semua
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
            <thead className="bg-slate-50/95 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20 shadow-2xs">
              <tr className="border-b border-slate-200/70 dark:border-slate-700/70">
                <th
                  rowSpan={2}
                  className="py-2 px-2.5 sm:px-4 sticky left-0 z-30 bg-slate-50 dark:bg-slate-800 w-[134px] min-w-[134px] max-w-[134px] sm:w-[220px] sm:min-w-[220px] sm:max-w-[220px] border-r border-slate-200 dark:border-slate-700 shadow-[3px_0_8px_-2px_rgba(0,0,0,0.08)] align-middle"
                >
                  Nama Murid
                </th>
                <th colSpan={5} className="py-1 px-1 text-center text-[10px] font-bold text-slate-500 dark:text-slate-400 tracking-wider">
                  Absensi
                </th>
                <th colSpan={5} className="py-1 px-1 text-center text-[10px] font-bold text-slate-600 dark:text-slate-300 tracking-wider border-l-2 border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/90">
                  Rekap Jumlah <span className="sm:hidden font-normal">(Geser →)</span>
                </th>
              </tr>
              <tr>
                <th className="py-1.5 px-0.5 sm:px-1 w-8 sm:w-11 text-center text-emerald-700 dark:text-emerald-400 font-bold shrink-0" title="Hadir (H)">
                  H
                </th>
                <th className="py-1.5 px-0.5 sm:px-1 w-8 sm:w-11 text-center text-blue-700 dark:text-blue-400 font-bold shrink-0" title="Sakit (S)">
                  S
                </th>
                <th className="py-1.5 px-0.5 sm:px-1 w-8 sm:w-11 text-center text-amber-700 dark:text-amber-400 font-bold shrink-0" title="Izin (I)">
                  I
                </th>
                <th className="py-1.5 px-0.5 sm:px-1 w-8 sm:w-11 text-center text-rose-700 dark:text-rose-400 font-bold shrink-0" title="Alpa (A)">
                  A
                </th>
                <th className="py-1.5 px-0.5 sm:px-1 w-8 sm:w-11 text-center text-purple-700 dark:text-purple-400 font-bold shrink-0" title="Terlambat (T)">
                  T
                </th>

                <th className="py-1.5 px-1 w-9 sm:w-11 text-center text-emerald-700 dark:text-emerald-400 font-bold shrink-0 border-l-2 border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/90" title="Jumlah Hadir (H)">
                  H
                </th>
                <th className="py-1.5 px-1 w-9 sm:w-11 text-center text-blue-700 dark:text-blue-400 font-bold shrink-0 bg-slate-100/70 dark:bg-slate-800/90" title="Jumlah Sakit (S)">
                  S
                </th>
                <th className="py-1.5 px-1 w-9 sm:w-11 text-center text-amber-700 dark:text-amber-400 font-bold shrink-0 bg-slate-100/70 dark:bg-slate-800/90" title="Jumlah Izin (I)">
                  I
                </th>
                <th className="py-1.5 px-1 w-9 sm:w-11 text-center text-rose-700 dark:text-rose-400 font-bold shrink-0 bg-slate-100/70 dark:bg-slate-800/90" title="Jumlah Alpa (A)">
                  A
                </th>
                <th className="py-1.5 px-1 w-9 sm:w-11 text-center text-purple-700 dark:text-purple-400 font-bold shrink-0 bg-slate-100/70 dark:bg-slate-800/90" title="Jumlah Terlambat (T)">
                  T
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {classStudents.length > 0 ? (
                classStudents.map((student, idx) => {
                  const current = studentStatuses[student.id] || { status: '', notes: '' };
                  const hist = studentHistoryCounts[student.id] || { H: 0, S: 0, I: 0, A: 0, T: 0 };
                  return (
                    <tr
                      key={student.id}
                      className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-2.5 px-2.5 sm:px-4 font-semibold text-xs sm:text-sm text-slate-900 dark:text-white leading-snug sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/95 w-[134px] min-w-[134px] max-w-[134px] sm:w-[220px] sm:min-w-[220px] sm:max-w-[220px] border-r border-slate-200 dark:border-slate-700 shadow-[3px_0_8px_-2px_rgba(0,0,0,0.08)]">
                        <div className="flex items-start gap-1.5">
                          <span className="font-mono text-[11px] sm:text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0 mt-0.5">
                            {idx + 1}.
                          </span>
                          <span className="break-words min-w-0">{student.name}</span>
                        </div>
                      </td>

                      {/* Kolom Terkunci: H (Hadir) */}
                      <td className="py-2.5 px-0.5 sm:px-1 text-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'H')}
                          title={`${student.name}: Hadir (H)`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md font-bold text-xs inline-flex items-center justify-center transition-all cursor-pointer ${
                            current.status === 'H'
                              ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300 dark:ring-emerald-700 font-black scale-105'
                              : 'text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          H
                        </button>
                      </td>

                      {/* Kolom Terkunci: S (Sakit) */}
                      <td className="py-2.5 px-0.5 sm:px-1 text-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'S')}
                          title={`${student.name}: Sakit (S)`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md font-bold text-xs inline-flex items-center justify-center transition-all cursor-pointer ${
                            current.status === 'S'
                              ? 'bg-blue-600 text-white shadow-xs ring-2 ring-blue-300 dark:ring-blue-700 font-black scale-105'
                              : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          S
                        </button>
                      </td>

                      {/* Kolom Terkunci: I (Izin) */}
                      <td className="py-2.5 px-0.5 sm:px-1 text-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'I')}
                          title={`${student.name}: Izin (I)`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md font-bold text-xs inline-flex items-center justify-center transition-all cursor-pointer ${
                            current.status === 'I'
                              ? 'bg-amber-500 text-white shadow-xs ring-2 ring-amber-300 dark:ring-amber-700 font-black scale-105'
                              : 'text-slate-400 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          I
                        </button>
                      </td>

                      {/* Kolom Terkunci: A (Alpa) */}
                      <td className="py-2.5 px-0.5 sm:px-1 text-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'A')}
                          title={`${student.name}: Alpa (A)`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md font-bold text-xs inline-flex items-center justify-center transition-all cursor-pointer ${
                            current.status === 'A'
                              ? 'bg-rose-600 text-white shadow-xs ring-2 ring-rose-300 dark:ring-rose-700 font-black scale-105'
                              : 'text-slate-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          A
                        </button>
                      </td>

                      {/* Kolom Terkunci: T (Terlambat) */}
                      <td className="py-2.5 px-0.5 sm:px-1 text-center shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(student.id, 'T')}
                          title={`${student.name}: Terlambat (T)`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md font-bold text-xs inline-flex items-center justify-center transition-all cursor-pointer ${
                            current.status === 'T'
                              ? 'bg-purple-600 text-white shadow-xs ring-2 ring-purple-300 dark:ring-purple-700 font-black scale-105'
                              : 'text-slate-400 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          T
                        </button>
                      </td>

                      {/* Kolom Rekap Geser Kanan: H, S, I, A, T */}
                      <td className="py-2.5 px-1 text-center shrink-0 border-l-2 border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/20">
                        <span
                          title={`Total Hadir: ${hist.H} kali`}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-md font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60"
                        >
                          {hist.H}
                        </span>
                      </td>
                      <td className="py-2.5 px-1 text-center shrink-0 bg-slate-50/40 dark:bg-slate-800/20">
                        <span
                          title={`Total Sakit: ${hist.S} kali`}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-md font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60"
                        >
                          {hist.S}
                        </span>
                      </td>
                      <td className="py-2.5 px-1 text-center shrink-0 bg-slate-50/40 dark:bg-slate-800/20">
                        <span
                          title={`Total Izin: ${hist.I} kali`}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-md font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60"
                        >
                          {hist.I}
                        </span>
                      </td>
                      <td className="py-2.5 px-1 text-center shrink-0 bg-slate-50/40 dark:bg-slate-800/20">
                        <span
                          title={`Total Alpa: ${hist.A} kali`}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-md font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60"
                        >
                          {hist.A}
                        </span>
                      </td>
                      <td className="py-2.5 px-1 text-center shrink-0 bg-slate-50/40 dark:bg-slate-800/20">
                        <span
                          title={`Total Terlambat: ${hist.T} kali`}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-md font-mono font-bold text-xs inline-flex items-center justify-center tabular-nums bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/60"
                        >
                          {hist.T}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400 dark:text-slate-500">
                    <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                    Belum ada murid aktif yang terdaftar di kelas ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {classStudents.length > 0 && (
          <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-col md:flex-row items-center justify-between gap-3.5">
            {/* 5 Rekap Status: Jumlah di atas, Keterangan Hadir/Sakit/Izin/Alpa/Terlambat di bawah */}
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 w-full md:w-auto">
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 min-w-[52px] sm:min-w-[62px]">
                <span className="text-sm sm:text-base font-black tabular-nums leading-tight">{stats.hadir}</span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight">Hadir</span>
              </div>
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-blue-100/80 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 text-blue-800 dark:text-blue-300 min-w-[52px] sm:min-w-[62px]">
                <span className="text-sm sm:text-base font-black tabular-nums leading-tight">{stats.sakit}</span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight">Sakit</span>
              </div>
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 min-w-[52px] sm:min-w-[62px]">
                <span className="text-sm sm:text-base font-black tabular-nums leading-tight">{stats.izin}</span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight">Izin</span>
              </div>
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 min-w-[52px] sm:min-w-[62px]">
                <span className="text-sm sm:text-base font-black tabular-nums leading-tight">{stats.alpa}</span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight">Alpa</span>
              </div>
              <div className="flex flex-col items-center justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-purple-100/80 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800/70 text-purple-800 dark:text-purple-300 min-w-[52px] sm:min-w-[62px]">
                <span className="text-sm sm:text-base font-black tabular-nums leading-tight">{stats.terlambat}</span>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-tight">Terlambat</span>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Hadirkan Semua
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveAttendance}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 transition-colors justify-center cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {isSubmitting ? 'Menyimpan...' : 'Simpan Absensi'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
