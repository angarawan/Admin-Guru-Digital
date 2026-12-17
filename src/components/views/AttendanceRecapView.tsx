import React, { useState, useMemo, useEffect } from 'react';
import {
  FileSpreadsheet,
  Download,
  Printer,
  Filter,
  Calendar,
  Users,
} from 'lucide-react';
import {
  Student,
  ClassItem,
  AttendanceRecord,
  AppSettings,
} from '../../types';
import { normalizeClassKey } from '../../services/storage';
import { SchoolKopHeader } from '../ui/SchoolKopHeader';

interface AttendanceRecapViewProps {
  students: Student[];
  classes: ClassItem[];
  attendance: AttendanceRecord[];
  settings: AppSettings;
}

export const AttendanceRecapView: React.FC<AttendanceRecapViewProps> = ({
  students,
  classes,
  attendance,
  settings,
}) => {
  // Filter States
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [academicYear, setAcademicYear] = useState<string>(settings.academicYear);
  const [semester, setSemester] = useState<string>(settings.semester);

  // Keep selectedClassId synchronized when classes prop changes or if current id is not in classes
  useEffect(() => {
    if (classes.length > 0 && (!selectedClassId || !classes.some((c) => c.id === selectedClassId))) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  // Default date range: all dates in selected academic year & semester (user can narrow with inputs)
  const formattedToday = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const activeClass = classes.find((c) => c.id === selectedClassId);

  // Filter students with class name and normalized key fallback
  const classStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (!s.isActive) return false;
        if (s.classId === selectedClassId) return true;
        if (activeClass) {
          if (s.classId.toLowerCase() === activeClass.name.toLowerCase()) return true;
          return (
            normalizeClassKey(s.classId) === normalizeClassKey(activeClass.name) ||
            normalizeClassKey(s.classId) === normalizeClassKey(activeClass.id)
          );
        }
        return false;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
  }, [students, selectedClassId, activeClass]);

  // Filter attendance records by range, class, and semester
  const filteredAttendance = useMemo(() => {
    return attendance.filter((a) => {
      const matchClass =
        a.classId === selectedClassId ||
        (activeClass && (
          a.classId.toLowerCase() === activeClass.name.toLowerCase() ||
          normalizeClassKey(a.classId) === normalizeClassKey(activeClass.name) ||
          normalizeClassKey(a.classId) === normalizeClassKey(activeClass.id)
        ));
      const matchDate = (!startDate || a.date >= startDate) && (!endDate || a.date <= endDate);
      const matchYear = !academicYear || a.academicYear === academicYear;
      const matchSem = !semester || a.semester === semester;
      return matchClass && matchDate && matchYear && matchSem;
    });
  }, [attendance, selectedClassId, activeClass, startDate, endDate, academicYear, semester]);

  // Unique chronological dates recorded in filteredAttendance
  const uniqueDates = useMemo(() => {
    const dateSet = new Set<string>();
    filteredAttendance.forEach((r) => {
      if (r.date) dateSet.add(r.date);
    });
    return Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  }, [filteredAttendance]);

  const formatDateShort = (dateStr: string) => {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}`;
    }
    return dateStr;
  };

  // Aggregate attendance per student including per-date map and weighted score
  // Rumus nilai kehadiran: [(H×1,00) + (S×0,90) + (I×0,80) + (A×0,00)] / Total Pertemuan × 100
  // Status T (Terlambat) dihitung hadir (bobot 1,00) dalam komponen H/kehadiran
  const studentStats = useMemo(() => {
    return classStudents.map((st) => {
      const records = filteredAttendance.filter((a) => a.studentId === st.id);
      const byDate: Record<string, string> = {};

      uniqueDates.forEach((d) => {
        const dayRecords = records.filter((r) => r.date === d);
        if (dayRecords.length > 0) {
          const uniqueStatuses = Array.from(new Set(dayRecords.map((r) => r.status)));
          byDate[d] = uniqueStatuses.join('/');
        }
      });

      const h = records.filter((r) => r.status === 'H').length;
      const s = records.filter((r) => r.status === 'S').length;
      const i = records.filter((r) => r.status === 'I').length;
      const a = records.filter((r) => r.status === 'A').length;
      const t = records.filter((r) => r.status === 'T').length;
      const total = h + s + i + a + t;

      const weightedPoints = (h + t) * 1.0 + s * 0.9 + i * 0.8 + a * 0.0;
      const percentage = total > 0 ? Math.round((weightedPoints / total) * 1000) / 10 : 0;

      return {
        student: st,
        byDate,
        h,
        s,
        i,
        a,
        t,
        total,
        percentage,
      };
    });
  }, [classStudents, filteredAttendance, uniqueDates]);

  // Class overall totals & per-date summaries
  const classTotals = useMemo(() => {
    let sumH = 0;
    let sumS = 0;
    let sumI = 0;
    let sumA = 0;
    let sumT = 0;
    let sumTotal = 0;

    studentStats.forEach((st) => {
      sumH += st.h;
      sumS += st.s;
      sumI += st.i;
      sumA += st.a;
      sumT += st.t;
      sumTotal += st.total;
    });

    const perDateTotals: Record<string, { present: number; marked: number; detail: string }> = {};
    uniqueDates.forEach((d) => {
      const dayRecs = filteredAttendance.filter((r) => r.date === d);
      const dH = dayRecs.filter((r) => r.status === 'H').length;
      const dT = dayRecs.filter((r) => r.status === 'T').length;
      const dS = dayRecs.filter((r) => r.status === 'S').length;
      const dI = dayRecs.filter((r) => r.status === 'I').length;
      const dA = dayRecs.filter((r) => r.status === 'A').length;
      perDateTotals[d] = {
        present: dH + dT,
        marked: dayRecs.length,
        detail: `H:${dH} S:${dS} I:${dI} A:${dA} T:${dT}`,
      };
    });

    const weightedSum = (sumH + sumT) * 1.0 + sumS * 0.9 + sumI * 0.8;
    const avgRate = sumTotal > 0 ? Math.round((weightedSum / sumTotal) * 1000) / 10 : 0;

    return { sumH, sumS, sumI, sumA, sumT, sumTotal, avgRate, perDateTotals };
  }, [studentStats, uniqueDates, filteredAttendance]);

  // CSV Export (TANPA NIS, lengkap per tanggal & jumlah)
  const handleExportCsv = () => {
    const headers = [
      'No',
      'Nama Murid',
      ...uniqueDates.map((d) => d),
      'Hadir (H)',
      'Sakit (S)',
      'Izin (I)',
      'Alpa (A)',
      'Terlambat (T)',
      'Total Pertemuan',
      'Nilai Kehadiran (%)',
    ];

    const rows = studentStats.map((item, idx) => [
      idx + 1,
      `"${item.student.name}"`,
      ...uniqueDates.map((d) => item.byDate[d] || '-'),
      item.h,
      item.s,
      item.i,
      item.a,
      item.t,
      item.total,
      `${item.percentage}%`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [
        `"REKAPAN ABSENSI KELAS ${activeClass?.name || selectedClassId}"`,
        `"Periode: ${startDate || 'Awal'} s.d ${endDate || 'Sekarang'} | Tahun Ajaran ${academicYear} (${semester})"`,
        headers.join(','),
        ...rows.map((r) => r.join(',')),
      ].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Rekapan_Absensi_${activeClass?.name}_${startDate || 'Semua'}_sd_${endDate || 'Sekarang'}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const getDateTextClass = (status: string) => {
    if (status === 'H') return 'text-emerald-700 dark:text-emerald-400 font-bold';
    if (status === 'S') return 'text-blue-700 dark:text-blue-400 font-bold';
    if (status === 'I') return 'text-amber-700 dark:text-amber-400 font-bold';
    if (status === 'A') return 'text-rose-700 dark:text-rose-400 font-bold';
    if (status === 'T') return 'text-purple-700 dark:text-purple-400 font-bold';
    return 'text-slate-600 dark:text-slate-300 font-semibold';
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4 no-print">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Rekapitulasi Kehadiran Murid
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekap kehadiran per tanggal beserta jumlah keseluruhan H, S, I, A, T dan nilai kehadiran otomatis.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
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

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3 no-print">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Filter Rekapan Absensi
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Tanggal Mulai</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Tanggal Selesai</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Printable Area Wrapper */}
      <div className="printable-area bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-2xs p-4 sm:p-6 space-y-4">
        {/* Printable Official Header (Kop Sekolah) */}
        <SchoolKopHeader title="REKAPITULASI KEHADIRAN MURID" />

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
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Periode</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">
                  {startDate || 'Awal'} s.d {endDate || 'Sekarang'} ({uniqueDates.length} Pertemuan)
                </td>
              </tr>
              <tr>
                <td className="py-0.5 pr-3 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">Tahun Ajaran</td>
                <td className="py-0.5 pr-2 font-semibold">:</td>
                <td className="py-0.5 font-bold text-slate-900 dark:text-white">{academicYear}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Attendance Recap Table (Per Tanggal + Jumlah Semua, Tanpa NIS) */}
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left text-xs text-slate-800 dark:text-slate-200 border-collapse">
            <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider border-b border-slate-300 dark:border-slate-700">
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th rowSpan={2} className="py-2 px-2.5 text-center w-10 border-r border-slate-200 dark:border-slate-700 align-middle">
                  No
                </th>
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 bg-slate-100 dark:bg-slate-800 py-2 px-3 min-w-[160px] sm:min-w-[210px] border-r border-slate-300 dark:border-slate-600 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)] align-middle"
                >
                  Nama Murid
                </th>
                <th
                  colSpan={Math.max(1, uniqueDates.length)}
                  className="py-1.5 px-2 text-center border-r border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/80"
                >
                  Kehadiran Per Tanggal ({uniqueDates.length} Pertemuan)
                </th>
                <th colSpan={7} className="py-1.5 px-2 text-center bg-blue-50/60 dark:bg-blue-950/30">
                  Jumlah Keseluruhan
                </th>
              </tr>
              <tr>
                {uniqueDates.length > 0 ? (
                  uniqueDates.map((d) => (
                    <th
                      key={d}
                      title={`Tanggal: ${d}`}
                      className="py-1.5 px-1.5 text-center min-w-[44px] font-mono text-[10px] border-r border-slate-200 dark:border-slate-700 whitespace-nowrap"
                    >
                      {formatDateShort(d)}
                    </th>
                  ))
                ) : (
                  <th className="py-1.5 px-3 text-center text-[10px] font-normal text-slate-400 border-r border-slate-200 dark:border-slate-700">
                    Belum ada catatan tanggal
                  </th>
                )}
                <th className="py-1.5 px-2 text-center w-10 border-r border-slate-200 dark:border-slate-700 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300">
                  H
                </th>
                <th className="py-1.5 px-2 text-center w-10 border-r border-slate-200 dark:border-slate-700 bg-blue-50/60 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300">
                  S
                </th>
                <th className="py-1.5 px-2 text-center w-10 border-r border-slate-200 dark:border-slate-700 bg-amber-50/60 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300">
                  I
                </th>
                <th className="py-1.5 px-2 text-center w-10 border-r border-slate-200 dark:border-slate-700 bg-rose-50/60 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">
                  A
                </th>
                <th className="py-1.5 px-2 text-center w-10 border-r border-slate-200 dark:border-slate-700 bg-purple-50/60 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300">
                  T
                </th>
                <th className="py-1.5 px-2 text-center w-14 border-r border-slate-200 dark:border-slate-700">
                  Total
                </th>
                <th className="py-1.5 px-2.5 text-center w-20" title="[(H×1,00)+(S×0,90)+(I×0,80)+(A×0,00)] / Total × 100">
                  Nilai (%)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {studentStats.length > 0 ? (
                studentStats.map((item, idx) => {
                  const isWarning = item.percentage < 75 && item.total > 0;
                  return (
                    <tr key={item.student.id} className="group hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                      <td className="py-2 px-2.5 text-center font-mono text-slate-500 dark:text-slate-400 tabular-nums border-r border-slate-200 dark:border-slate-700">
                        {idx + 1}
                      </td>
                      <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800/95 py-2 px-3 font-semibold text-slate-900 dark:text-white border-r border-slate-300 dark:border-slate-600 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)]">
                        {item.student.name}
                      </td>

                      {/* Per-date cells: langsung hurufnya saja tanpa kotak */}
                      {uniqueDates.length > 0 ? (
                        uniqueDates.map((d) => {
                          const stVal = item.byDate[d];
                          return (
                            <td
                              key={d}
                              title={`${item.student.name} (${d}): ${stVal || 'Tidak ada catatan'}`}
                              className={`py-2 px-1.5 text-center font-mono text-xs border-r border-slate-200 dark:border-slate-700 ${
                                stVal ? getDateTextClass(stVal) : 'text-slate-300 dark:text-slate-600'
                              }`}
                            >
                              {stVal || '-'}
                            </td>
                          );
                        })
                      ) : (
                        <td className="py-2 px-3 text-center text-slate-400 border-r border-slate-200 dark:border-slate-700">
                          -
                        </td>
                      )}

                      {/* Totals H, S, I, A, T, Total, % */}
                      <td className="py-2 px-2 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {item.h}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-blue-700 dark:text-blue-400 bg-blue-50/20 dark:bg-blue-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {item.s}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-amber-700 dark:text-amber-400 bg-amber-50/20 dark:bg-amber-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {item.i}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-rose-700 dark:text-rose-400 bg-rose-50/20 dark:bg-rose-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums font-bold">
                        {item.a}
                      </td>
                      <td className="py-2 px-2 text-center font-mono text-purple-700 dark:text-purple-400 bg-purple-50/20 dark:bg-purple-950/20 border-r border-slate-200 dark:border-slate-700 tabular-nums font-bold">
                        {item.t}
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-semibold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                        {item.total}
                      </td>
                      <td className="py-2 px-2 text-center font-mono tabular-nums">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] ${
                            isWarning
                              ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 font-extrabold border border-rose-300 dark:border-rose-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {item.total > 0 ? `${item.percentage}%` : '-'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9 + Math.max(1, uniqueDates.length)} className="py-8 text-center text-slate-400 dark:text-slate-500">
                    Tidak ada data murid pada kelas ini.
                  </td>
                </tr>
              )}
            </tbody>
            {studentStats.length > 0 && (
              <tfoot className="bg-slate-100/90 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-600 font-bold text-[11px]">
                <tr>
                  <td
                    colSpan={2}
                    className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 py-2.5 px-3 text-right uppercase tracking-wider text-slate-700 dark:text-slate-200 border-r border-slate-300 dark:border-slate-600 shadow-[3px_0_6px_-2px_rgba(0,0,0,0.08)]"
                  >
                    Jumlah Semua ({studentStats.length} Murid)
                  </td>
                  {uniqueDates.length > 0 ? (
                    uniqueDates.map((d) => {
                      const info = classTotals.perDateTotals[d];
                      return (
                        <td
                          key={d}
                          title={`${d}: ${info?.detail || '-'}`}
                          className="py-2 px-1 text-center font-mono text-[10px] text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 tabular-nums"
                        >
                          {info ? `${info.present}/${info.marked}` : '-'}
                        </td>
                      );
                    })
                  ) : (
                    <td className="py-2 px-2 text-center border-r border-slate-200 dark:border-slate-700">-</td>
                  )}
                  <td className="py-2 px-2 text-center font-mono text-emerald-700 dark:text-emerald-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumH}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-blue-700 dark:text-blue-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumS}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-amber-700 dark:text-amber-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumI}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-rose-700 dark:text-rose-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumA}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-purple-700 dark:text-purple-300 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumT}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-slate-800 dark:text-slate-100 border-r border-slate-200 dark:border-slate-700 tabular-nums">
                    {classTotals.sumTotal}
                  </td>
                  <td className="py-2 px-2 text-center font-mono text-blue-700 dark:text-blue-300 tabular-nums">
                    {classTotals.avgRate}%
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <strong>Keterangan Per Tanggal:</strong> H = Hadir · S = Sakit · I = Izin · A = Alpa · T = Terlambat
          </span>
          <span>
            <strong>Rumus Nilai Kehadiran:</strong> [(H×1,00) + (S×0,90) + (I×0,80) + (A×0,00)] / Total Pertemuan × 100
          </span>
        </div>

        {/* Counter Summary Strip (Paling Bawah di Atas TTD Guru dan Kepsek) */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center text-xs pt-2">
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
            <span className="text-lg font-bold text-emerald-950 dark:text-emerald-200 font-mono tabular-nums block">
              {classTotals.sumH}
            </span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400 text-[11px]">Hadir (H)</span>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60">
            <span className="text-lg font-bold text-blue-950 dark:text-blue-200 font-mono tabular-nums block">
              {classTotals.sumS}
            </span>
            <span className="font-semibold text-blue-700 dark:text-blue-400 text-[11px]">Sakit (S)</span>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
            <span className="text-lg font-bold text-amber-950 dark:text-amber-200 font-mono tabular-nums block">
              {classTotals.sumI}
            </span>
            <span className="font-semibold text-amber-700 dark:text-amber-400 text-[11px]">Izin (I)</span>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
            <span className="text-lg font-bold text-rose-950 dark:text-rose-200 font-mono tabular-nums block">
              {classTotals.sumA}
            </span>
            <span className="font-semibold text-rose-700 dark:text-rose-400 text-[11px]">Alpa (A)</span>
          </div>
          <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60">
            <span className="text-lg font-bold text-purple-950 dark:text-purple-200 font-mono tabular-nums block">
              {classTotals.sumT}
            </span>
            <span className="font-semibold text-purple-700 dark:text-purple-400 text-[11px]">Terlambat (T)</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white border border-slate-800 dark:border-slate-700">
            <span className="text-lg font-bold text-white font-mono tabular-nums block">
              {classTotals.avgRate}%
            </span>
            <span className="font-medium text-slate-300 text-[11px]">Rata-rata Hadir</span>
          </div>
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
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. .....................'}
            </p>
          </div>

          <div className="text-left min-w-[220px]">
            <p className="text-slate-500 dark:text-slate-400">Tejakula, {formattedToday}</p>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Guru Pengajar / Wali Kelas</p>
            <div className="h-16" />
            <p className="font-bold underline uppercase text-slate-900 dark:text-white">{settings.teacherName || 'Guru Pengajar'}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">NIP. {settings.teacherNip || '.....................'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
