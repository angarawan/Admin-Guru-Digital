import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Link2,
  ClipboardPaste,
  Upload,
  FileSpreadsheet,
  Check,
  AlertCircle,
  Loader2,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Student } from '../../types';
import { normalizeClassKey } from '../../services/storage';
import {
  getSavedExternalSheetUrl,
  loadExternalGoogleSheet,
  pickBestWorkbookSheet,
  saveExternalSheetUrl,
} from '../../services/googleSheetClient';

export type MissingStudentBehavior = 'blank' | 'zero';

export interface ImportedGradeItem {
  studentId: string;
  studentName: string;
  score: number;
  notes: string;
}

interface ExternalSpreadsheetImportModalProps {
  isOpen: boolean;
  title: string;
  classNameLabel: string;
  students: Student[];
  /** Nomor TP aktif (1-5) untuk pencocokan otomatis kolom/isi TP pada Google Spreadsheet */
  targetTp?: number;
  /** Label target asesmen (misal: "TP 1", "STS", "SAS") */
  targetLabel?: string;
  onClose: () => void;
  onApply: (
    items: ImportedGradeItem[],
    sourceLabel: string,
    missingBehavior?: MissingStudentBehavior
  ) => void;
}

type SourceTab = 'gsheet' | 'paste' | 'file';

const colToLetter = (idx: number): string => {
  let n = idx;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
};

const normalizeName = (str: string) =>
  str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const parseExternalScore = (raw: unknown): number | null => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (Number.isNaN(raw)) return null;
    return Math.round(Math.min(100, Math.max(0, raw)) * 10) / 10;
  }

  const str = String(raw).trim().replace('%', '');
  if (!str) return null;

  // Handle Google Forms format: "85 / 100" or "40 / 50"
  const fractionMatch = str.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
  if (fractionMatch) {
    const num = parseFloat(fractionMatch[1].replace(',', '.'));
    const den = parseFloat(fractionMatch[2].replace(',', '.'));
    if (!Number.isNaN(num) && !Number.isNaN(den) && den > 0) {
      const scaled = (num / den) * 100;
      return Math.round(Math.min(100, Math.max(0, scaled)) * 10) / 10;
    }
  }

  const parsed = parseFloat(str.replace(',', '.'));
  if (Number.isNaN(parsed)) return null;
  return Math.round(Math.min(100, Math.max(0, parsed)) * 10) / 10;
};

const scoreNameHeader = (h: string): number => {
  if (!h) return -1;
  if (h.includes('nama lengkap') || h.includes('nama siswa') || h.includes('nama murid') || h.includes('nama peserta')) {
    return 100;
  }
  if (h === 'nama' || h === 'name' || h === 'full name') return 90;
  if (h.includes('nama') || h.includes('name')) return 75;
  if (h.includes('siswa') || h.includes('murid') || h.includes('peserta')) return 40;
  return -1;
};

const scoreTopicHeader = (h: string): number => {
  if (!h) return -1;
  if (h === 'materi' || h === 'tp' || h === 'topik' || h === 'tujuan pembelajaran') return 100;
  if (h.includes('materi') || h.includes('topik') || h.includes('tujuan pembelajaran')) return 85;
  if (h === 'paket' || h === 'ujian' || h === 'jenis' || h === 'kategori' || h === 'tema') return 60;
  return -1;
};

const scoreColumnRelevance = (
  header: string,
  targetTp?: number,
  targetLabel?: string,
  populatedScoreCount = 0
): number => {
  const h = header.toLowerCase().trim();
  if (!h) return -1;

  // Skip metadata / non-score columns (including "No Abesn" / "No Absen" / "Status" / "Materi")
  if (
    h === 'no' ||
    h === 'no.' ||
    h === 'nomor' ||
    h.includes('absen') ||
    h.includes('abesn') ||
    h.includes('timestamp') ||
    h.includes('cap waktu') ||
    h.includes('status') ||
    h.includes('materi') ||
    h.includes('email') ||
    h.includes('nis') ||
    h.includes('kelas') ||
    h.includes('rombel') ||
    h.includes('nama') ||
    h.includes('catatan') ||
    h.includes('keterangan') ||
    h.startsWith('jawaban')
  ) {
    return -1;
  }

  let pts = 0;
  const tpMatch = h.match(/(?:^|[^a-z0-9])(?:tp|tujuan\s*pembelajaran)\s*[-_.: ]*0?(\d+)(?:[^0-9]|$)/i);
  const hasScoreWord =
    h.includes('nilai') ||
    h.includes('skor') ||
    h.includes('score') ||
    h.includes('poin') ||
    h.includes('point') ||
    h.includes('hasil') ||
    h.includes('formatif') ||
    h.includes('sumatif') ||
    h === 'sts' ||
    h === 'sas' ||
    h === 'pts' ||
    h === 'pas';

  if (typeof targetTp === 'number' && tpMatch) {
    if (Number(tpMatch[1]) === targetTp) {
      pts = 120 + (hasScoreWord ? 20 : 0);
    } else {
      pts = hasScoreWord ? 5 : 1;
    }
  } else {
    const labelLower = (targetLabel || '').toLowerCase().trim();
    if ((labelLower === 'sts' || labelLower === 'pts') && /\bsts\b|\bpts\b|tengah\s*semester/.test(h)) {
      pts = 130 + (hasScoreWord ? 15 : 0);
    } else if ((labelLower === 'sas' || labelLower === 'pas') && /\bsas\b|\bpas\b|akhir\s*semester/.test(h)) {
      pts = 130 + (hasScoreWord ? 15 : 0);
    } else if (h === 'nilai' || h === 'score' || h === 'skor' || h === 'total score' || h === 'nilai akhir') {
      pts = 70;
    } else if (h.includes('nilai') || h.includes('skor') || h.includes('score')) {
      pts = 60;
    } else if (h.includes('poin') || h.includes('point') || h.includes('hasil') || h.includes('formatif') || h.includes('sumatif')) {
      pts = 45;
    } else if (h === 'sts' || h === 'sas' || h === 'pts' || h === 'pas') {
      pts = 40;
    } else {
      return -1;
    }
  }

  if (populatedScoreCount > 0) {
    pts += 50;
  } else {
    pts -= 45;
  }

  return pts;
};

/**
 * Mencocokkan nilai kolom "Materi" di Google Sheet dengan target TP / STS / SAS.
 * Mendukung format seperti "TP 1", "Formatif 1 - Permainan Bola Voli", "Formatif 2 - ...", "STS", "SAS".
 */
const matchesTargetMateri = (cellValue: string, targetTp?: number, targetLabel?: string): boolean => {
  const clean = cellValue.toLowerCase().trim();
  if (!clean) return false;

  if (typeof targetTp === 'number') {
    const regex = new RegExp(
      `(^|[^a-z0-9])(tp|tujuan\\s*pembelajaran|formatif|pertemuan|penilaian|kd)\\s*[-_.: ]*0?${targetTp}([^0-9]|$)`,
      'i'
    );
    if (regex.test(clean)) return true;
    if (clean === String(targetTp)) return true;
  }

  const labelLower = (targetLabel || '').toLowerCase().trim();
  if (labelLower === 'sts' || labelLower === 'pts') {
    return /\bsts\b|\bpts\b|tengah\s*semester/.test(clean);
  }
  if (labelLower === 'sas' || labelLower === 'pas') {
    return /\bsas\b|\bpas\b|akhir\s*semester/.test(clean);
  }
  if (labelLower && (clean === labelLower || clean.includes(labelLower))) {
    return true;
  }

  return false;
};

export const ExternalSpreadsheetImportModal: React.FC<ExternalSpreadsheetImportModalProps> = ({
  isOpen,
  title,
  classNameLabel,
  students,
  targetTp,
  targetLabel,
  onClose,
  onApply,
}) => {
  const [sourceTab, setSourceTab] = useState<SourceTab>('gsheet');
  const [sheetUrl, setSheetUrl] = useState(() => getSavedExternalSheetUrl());
  const [targetSheetName, setTargetSheetName] = useState('Jawaban');
  const [pastedText, setPastedText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');

  // Workbook / Raw rows state
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [workbookRef, setWorkbookRef] = useState<XLSX.WorkBook | null>(null);
  const [rawRows, setRawRows] = useState<any[][]>([]);

  // Detected/overridable column indexes (0-indexed -> Kolom A=0, B=1, C=2, ...)
  const [headerRowIdx, setHeaderRowIdx] = useState<number>(0);
  const [colNameIdx, setColNameIdx] = useState<number>(0);
  const [colScoreIdx, setColScoreIdx] = useState<number>(1);
  const [colClassIdx, setColClassIdx] = useState<number>(-1);
  const [colTopicIdx, setColTopicIdx] = useState<number>(-1);
  const [topicFilterVal, setTopicFilterVal] = useState<string>('ALL');
  const [colNotesIdx, setColNotesIdx] = useState<number>(-1);
  const [colNisIdx, setColNisIdx] = useState<number>(-1);
  const [missingBehavior, setMissingBehavior] = useState<MissingStudentBehavior>('blank');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pre-fill saved Google Spreadsheet link from Pengaturan / previous import whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (rawRows.length === 0) {
      const saved = getSavedExternalSheetUrl();
      if (saved && saved !== sheetUrl) {
        setSheetUrl(saved);
      }
    }
  }, [isOpen]);

  const countPopulatedScoresInCol = (rows: any[][], startRow: number, colIdx: number): number => {
    let count = 0;
    for (let r = startRow; r < Math.min(rows.length, startRow + 5000); r++) {
      if (parseExternalScore(rows[r]?.[colIdx]) !== null) {
        count++;
      }
    }
    return count;
  };

  // Distinct values inside the chosen Materi / TP column
  const availableTopicValues = useMemo(() => {
    if (rawRows.length === 0 || colTopicIdx < 0) return [];
    const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
    const set = new Set<string>();
    for (let r = startIdx; r < rawRows.length; r++) {
      const val = rawRows[r]?.[colTopicIdx] !== undefined ? String(rawRows[r][colTopicIdx]).trim() : '';
      if (val) set.add(val);
    }
    return Array.from(set);
  }, [rawRows, headerRowIdx, colTopicIdx]);

  const hasAutoMatchingTopics = useMemo(
    () => availableTopicValues.some((v) => matchesTargetMateri(v, targetTp, targetLabel)),
    [availableTopicValues, targetTp, targetLabel]
  );

  // Re-evaluate best target score & Materi filter when selected TP/target changes
  useEffect(() => {
    if (!isOpen || rawRows.length === 0 || headerRowIdx < 0) return;
    const headerRow = rawRows[headerRowIdx];
    if (!headerRow) return;
    const lower = Array.from(headerRow, (c) => String(c ?? '').toLowerCase().trim());

    let bestScoreIdx = -1;
    let bestScorePts = -999;
    lower.forEach((h, idx) => {
      if (idx === colNameIdx) return;
      const pop = countPopulatedScoresInCol(rawRows, headerRowIdx + 1, idx);
      const pts = scoreColumnRelevance(h, targetTp, targetLabel, pop);
      if (pts > bestScorePts) {
        bestScorePts = pts;
        bestScoreIdx = idx;
      }
    });
    if (bestScoreIdx !== -1 && bestScorePts > 0) {
      setColScoreIdx(bestScoreIdx);
    }

    if (colTopicIdx >= 0 && availableTopicValues.length > 0) {
      setTopicFilterVal(hasAutoMatchingTopics ? 'TARGET_AUTO' : 'ALL');
    }
  }, [isOpen, targetTp, targetLabel]);

  const applyRawGrid = (rows: any[][], label: string) => {
    const cleanRows = rows.filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''));
    if (cleanRows.length === 0) {
      setErrorMsg('Data pada sheet ini kosong.');
      setRawRows([]);
      return;
    }

    // Auto-detect header row & columns within first 10 rows
    let detectedHeader = -1;
    let dName = -1;
    let dScore = -1;
    let dClass = -1;
    let dTopic = -1;
    let dNotes = -1;
    let dNis = -1;

    for (let r = 0; r < Math.min(10, cleanRows.length); r++) {
      const lower = Array.from(cleanRows[r] || [], (c) => String(c ?? '').toLowerCase().trim());

      let bestNameIdx = -1;
      let bestNameScore = 0;
      lower.forEach((h, idx) => {
        const s = scoreNameHeader(h || '');
        if (s > bestNameScore) {
          bestNameScore = s;
          bestNameIdx = idx;
        }
      });

      let bestTopicIdx = -1;
      let bestTopicPts = 0;
      lower.forEach((h, idx) => {
        const s = scoreTopicHeader(h || '');
        if (s > bestTopicPts) {
          bestTopicPts = s;
          bestTopicIdx = idx;
        }
      });

      let bestScoreIdx = -1;
      let bestScorePts = -999;
      lower.forEach((h, idx) => {
        if (idx === bestNameIdx || idx === bestTopicIdx) return;
        const pop = countPopulatedScoresInCol(cleanRows, r + 1, idx);
        const pts = scoreColumnRelevance(h || '', targetTp, targetLabel, pop);
        if (pts > bestScorePts) {
          bestScorePts = pts;
          bestScoreIdx = idx;
        }
      });

      const iClass = lower.findIndex((c = '') => c === 'kelas' || c === 'class' || c === 'rombel' || c.includes('nama kelas'));
      const iNotes = lower.findIndex(
        (c = '') => c.includes('catatan') || c.includes('keterangan') || c.includes('notes') || c.includes('umpan balik')
      );
      const iNis = lower.findIndex((c = '') => c === 'nis' || c === 'nisn' || c.includes('nomor induk'));

      if (bestNameIdx !== -1 && bestScoreIdx !== -1 && bestScorePts > 0) {
        detectedHeader = r;
        dName = bestNameIdx;
        dScore = bestScoreIdx;
        dClass = iClass;
        dTopic = bestTopicIdx;
        dNotes = iNotes;
        dNis = iNis;
        break;
      }
    }

    if (detectedHeader === -1) {
      const firstRow = cleanRows[0] || [];
      const firstHasScore = parseExternalScore(firstRow[1]) !== null || parseExternalScore(firstRow[2]) !== null;
      if (firstHasScore) {
        detectedHeader = -1;
        dName = parseExternalScore(firstRow[1]) !== null ? 0 : 1;
        dScore = parseExternalScore(firstRow[1]) !== null ? 1 : 2;
      } else {
        detectedHeader = 0;
        dName = firstRow.length >= 3 ? 1 : 0;
        dScore = firstRow.length >= 3 ? 2 : 1;
      }
    }

    let initialTopicFilter = 'ALL';
    if (dTopic >= 0) {
      const startIdx = detectedHeader >= 0 ? detectedHeader + 1 : 0;
      const distinctVals = new Set<string>();
      for (let r = startIdx; r < cleanRows.length; r++) {
        const val = cleanRows[r]?.[dTopic] !== undefined ? String(cleanRows[r][dTopic]).trim() : '';
        if (val) distinctVals.add(val);
      }
      if (Array.from(distinctVals).some((v) => matchesTargetMateri(v, targetTp, targetLabel))) {
        initialTopicFilter = 'TARGET_AUTO';
      }
    }

    setRawRows(cleanRows);
    setHeaderRowIdx(detectedHeader);
    setColNameIdx(Math.max(0, dName));
    setColScoreIdx(Math.max(0, dScore));
    setColClassIdx(dClass);
    setColTopicIdx(dTopic);
    setTopicFilterVal(initialTopicFilter);
    setColNotesIdx(dNotes);
    setColNisIdx(dNis);
    setSourceLabel(label);
    setErrorMsg(null);
  };

  // Fetch from external Google Sheets URL — tries full .xlsx workbook, CSV fetch, and JSONP CORS-bypass fallback
  const handleFetchGoogleSheet = async () => {
    setErrorMsg(null);
    const trimmedUrl = sheetUrl.trim();
    if (!trimmedUrl) {
      setErrorMsg('Silakan tempel link atau ID Google Spreadsheet terlebih dahulu.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await loadExternalGoogleSheet(trimmedUrl, targetSheetName, scoreNameHeader);
      saveExternalSheetUrl(trimmedUrl);
      setWorkbookRef(result.workbook);
      setSheetNames(result.sheetNames);
      setSelectedSheet(result.selectedSheet);
      applyRawGrid(result.rows, `Google Spreadsheet (${result.selectedSheet})`);
    } catch (err: any) {
      if (err?.message === 'INVALID_URL') {
        setErrorMsg(
          'Link atau ID Google Spreadsheet tidak valid. Tempel link Google Sheets (https://docs.google.com/spreadsheets/d/...) atau ID Spreadsheet-nya.'
        );
      } else if (err?.message === 'PRIVATE_SHEET') {
        setErrorMsg(
          'Spreadsheet tujuan masih dibatasi / privat (meminta login). Di Google Sheets klik "Bagikan" → ubah Akses Umum menjadi "Siapa saja yang memiliki link (Pelihat)", lalu coba lagi atau gunakan tab "Tempel (Copy–Paste)".'
        );
      } else {
        setErrorMsg(
          'Gagal mengambil data dari link tersebut. Pastikan akses Google Spreadsheet sudah diubah ke "Siapa saja yang memiliki link (Pelihat)" — khusus akun belajar.id pastikan tidak dibatasi hanya internal kementerian — atau gunakan tab "Tempel (Copy–Paste)" / "Upload File Excel".'
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Parse pasted spreadsheet rows (TSV / CSV)
  const handleParsePastedText = () => {
    setErrorMsg(null);
    const trimmed = pastedText.trim();
    if (!trimmed) {
      setErrorMsg('Silakan tempel (Ctrl+V) data dari Google Sheets atau Excel terlebih dahulu.');
      return;
    }

    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() !== '');
    const rows = lines.map((line) => {
      if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
      if (line.includes(';')) return line.split(';').map((c) => c.trim());
      return line.split(',').map((c) => c.trim());
    });

    setWorkbookRef(null);
    setSheetNames([]);
    applyRawGrid(rows, 'Tempel Spreadsheet');
  };

  // Parse uploaded Excel/CSV file
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!buffer) throw new Error('Berkas gagal dibaca.');
        const wb = XLSX.read(buffer, { type: 'array' });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          throw new Error('File tidak memiliki sheet.');
        }
        setWorkbookRef(wb);
        setSheetNames(wb.SheetNames);
        const chosen = pickBestWorkbookSheet(wb, targetSheetName, scoreNameHeader);
        setSelectedSheet(chosen);
        const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[chosen], { header: 1, defval: '' });
        applyRawGrid(rows, `${file.name} (${chosen})`);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Gagal membaca file Excel/CSV.');
      }
    };
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleChangeWorkbookSheet = (sheetName: string) => {
    setSelectedSheet(sheetName);
    if (!workbookRef) return;
    const rows: any[][] = XLSX.utils.sheet_to_json(workbookRef.Sheets[sheetName], { header: 1, defval: '' });
    applyRawGrid(rows, `Google Spreadsheet (${sheetName})`);
  };

  // Column options labeled with Spreadsheet column letters: "Kolom A — Timestamp", "Kolom C — Nilai", ...
  const columnOptions = useMemo(() => {
    if (rawRows.length === 0) return [];
    const maxCols = Math.max(...rawRows.slice(0, 12).map((r) => r.length));
    const headerSource = headerRowIdx >= 0 ? rawRows[headerRowIdx] : [];
    return Array.from({ length: maxCols }, (_, idx) => {
      const letter = colToLetter(idx);
      const headerName = headerSource?.[idx] ? String(headerSource[idx]).trim() : '';
      return {
        idx,
        letter,
        label: headerName ? `Kolom ${letter} — ${headerName}` : `Kolom ${letter}`,
      };
    });
  }, [rawRows, headerRowIdx]);

  // Match preview items against class students AND filter by Kelas & Materi/TP AND keep HIGHEST score on duplicate names
  const { previewItems, duplicateResolvedCount } = useMemo(() => {
    if (rawRows.length === 0) {
      return { previewItems: [], duplicateResolvedCount: 0 };
    }
    const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
    const targetClassNorm = normalizeClassKey(classNameLabel || '');

    type PreviewStatus =
      | 'matched'
      | 'duplicate_lower'
      | 'other_class'
      | 'other_topic'
      | 'not_found'
      | 'invalid_score';

    interface RawPreviewItem {
      rawName: string;
      rawClass: string;
      rawTopic: string;
      score: number | null;
      notes: string;
      matchedStudent?: Student;
      status: PreviewStatus;
      message: string;
    }

    const items: RawPreviewItem[] = [];

    for (let r = startIdx; r < rawRows.length; r++) {
      const row = rawRows[r] || [];
      const rawName = row[colNameIdx] !== undefined ? String(row[colNameIdx]).trim() : '';
      const rawClass = colClassIdx >= 0 && row[colClassIdx] !== undefined ? String(row[colClassIdx]).trim() : '';
      const rawTopic = colTopicIdx >= 0 && row[colTopicIdx] !== undefined ? String(row[colTopicIdx]).trim() : '';
      const rawNis = colNisIdx >= 0 && row[colNisIdx] !== undefined ? String(row[colNisIdx]).trim() : '';
      const rawScore = row[colScoreIdx];
      const rawNotes = colNotesIdx >= 0 && row[colNotesIdx] !== undefined ? String(row[colNotesIdx]).trim() : '';

      if (!rawName && !rawNis) continue;

      const parsedScore = parseExternalScore(rawScore);

      // Filter by Materi / TP column if active
      if (colTopicIdx >= 0 && topicFilterVal !== 'ALL') {
        const passesTopic =
          topicFilterVal === 'TARGET_AUTO'
            ? matchesTargetMateri(rawTopic, targetTp, targetLabel)
            : rawTopic.toLowerCase() === topicFilterVal.toLowerCase();

        if (!passesTopic) {
          items.push({
            rawName: rawName || rawNis,
            rawClass,
            rawTopic,
            score: parsedScore,
            notes: rawNotes,
            status: 'other_topic',
            message: rawTopic ? `Materi lain (${rawTopic})` : 'Materi kosong',
          });
          continue;
        }
      }

      // Filter out rows from other classes when Kolom Kelas is selected
      if (colClassIdx >= 0 && rawClass && targetClassNorm) {
        const rowClassNorm = normalizeClassKey(rawClass);
        if (rowClassNorm && rowClassNorm !== targetClassNorm) {
          items.push({
            rawName: rawName || rawNis,
            rawClass,
            rawTopic,
            score: parsedScore,
            notes: rawNotes,
            status: 'other_class',
            message: `Kelas berbeda (${rawClass})`,
          });
          continue;
        }
      }

      let matched: Student | undefined;
      if (rawNis) {
        matched = students.find((s) => s.nis.trim() === rawNis || (s.nisn && s.nisn.trim() === rawNis));
      }
      if (!matched && rawName) {
        const cleanRaw = normalizeName(rawName);
        matched = students.find((s) => normalizeName(s.name) === cleanRaw);
        if (!matched && cleanRaw.length >= 3) {
          const partialMatches = students.filter((s) => {
            const cleanSt = normalizeName(s.name);
            return cleanSt.includes(cleanRaw) || cleanRaw.includes(cleanSt);
          });
          if (partialMatches.length === 1) {
            matched = partialMatches[0];
          }
        }
      }

      if (!matched) {
        items.push({
          rawName: rawName || rawNis,
          rawClass,
          rawTopic,
          score: parsedScore,
          notes: rawNotes,
          status: 'not_found',
          message: 'Nama murid tidak cocok di kelas ini',
        });
      } else if (parsedScore === null) {
        items.push({
          rawName: rawName || matched.name,
          rawClass,
          rawTopic,
          score: null,
          notes: rawNotes,
          matchedStudent: matched,
          status: 'invalid_score',
          message: 'Nilai kosong / bukan angka (0–100)',
        });
      } else {
        items.push({
          rawName: rawName || matched.name,
          rawClass,
          rawTopic,
          score: parsedScore,
          notes: rawNotes,
          matchedStudent: matched,
          status: 'matched',
          message: 'Siap diterapkan',
        });
      }
    }

    // Deduplicate duplicate student entries: keep HIGHEST score (Math.max)
    const bestByStudentId = new Map<string, { bestIdx: number; bestScore: number; totalCount: number }>();
    items.forEach((item, idx) => {
      if (item.status !== 'matched' || !item.matchedStudent || item.score === null) return;
      const sid = item.matchedStudent.id;
      const prev = bestByStudentId.get(sid);
      if (!prev) {
        bestByStudentId.set(sid, { bestIdx: idx, bestScore: item.score, totalCount: 1 });
      } else {
        const nextCount = prev.totalCount + 1;
        if (item.score > prev.bestScore) {
          bestByStudentId.set(sid, { bestIdx: idx, bestScore: item.score, totalCount: nextCount });
        } else {
          bestByStudentId.set(sid, { bestIdx: prev.bestIdx, bestScore: prev.bestScore, totalCount: nextCount });
        }
      }
    });

    let dupStudentsCount = 0;
    bestByStudentId.forEach((meta, sid) => {
      if (meta.totalCount > 1) {
        dupStudentsCount++;
      }
      items.forEach((item, idx) => {
        if (item.status !== 'matched' || item.matchedStudent?.id !== sid) return;
        if (idx === meta.bestIdx) {
          if (meta.totalCount > 1) {
            item.message = `Duplikat (${meta.totalCount}x) — Diambil tertinggi (${meta.bestScore})`;
          }
        } else {
          item.status = 'duplicate_lower';
          item.message = `Duplikat diabaikan (diambil nilai lebih tinggi: ${meta.bestScore})`;
        }
      });
    });

    return { previewItems: items, duplicateResolvedCount: dupStudentsCount };
  }, [
    rawRows,
    headerRowIdx,
    colNameIdx,
    colScoreIdx,
    colClassIdx,
    colTopicIdx,
    topicFilterVal,
    colNotesIdx,
    colNisIdx,
    students,
    classNameLabel,
    targetTp,
    targetLabel,
  ]);

  const sortedPreviewForDisplay = useMemo(() => {
    const rank = (s: string) =>
      s === 'matched' ? 0 : s === 'duplicate_lower' ? 1 : s === 'not_found' || s === 'invalid_score' ? 2 : 3;
    return [...previewItems].sort((a, b) => rank(a.status) - rank(b.status));
  }, [previewItems]);

  if (!isOpen) return null;

  const matchedItems = previewItems.filter((i) => i.status === 'matched' && i.matchedStudent && i.score !== null);
  const matchedStudentIds = new Set(matchedItems.map((i) => i.matchedStudent!.id));
  const missingStudentsCount = students.filter((s) => !matchedStudentIds.has(s.id)).length;

  const handleConfirmApply = () => {
    if (matchedItems.length === 0) return;
    onApply(
      matchedItems.map((i) => ({
        studentId: i.matchedStudent!.id,
        studentName: i.matchedStudent!.name,
        score: i.score!,
        notes: i.notes,
      })),
      sourceLabel || 'Spreadsheet Eksternal',
      missingBehavior
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-lg">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>{title}</span>
                {targetLabel && (
                  <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-200 text-[11px] font-bold">
                    Target: {targetLabel}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kelas: <strong className="text-slate-700 dark:text-slate-300">{classNameLabel}</strong> · Memuat semua tab Google Sheets, memilih kolom (A, B, C...), &amp; mengambil nilai tertinggi jika nama ganda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Method Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSourceTab('gsheet')}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                sourceTab === 'gsheet'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 shadow-2xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
              }`}
            >
              <Link2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="font-bold">1. Link Google Spreadsheet</div>
                <div className="text-[10px] opacity-80">Membaca semua tab &amp; pilih Jawaban</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSourceTab('paste')}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                sourceTab === 'paste'
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-700 text-blue-900 dark:text-blue-200 shadow-2xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
              }`}
            >
              <ClipboardPaste className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <div>
                <div className="font-bold">2. Tempel (Copy–Paste)</div>
                <div className="text-[10px] opacity-80">Blok tabel dari Sheet lalu Ctrl+V</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSourceTab('file')}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                sourceTab === 'file'
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200 shadow-2xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="font-bold">3. Upload File Excel / CSV</div>
                <div className="text-[10px] opacity-80">Format .xlsx, .xls, atau .csv</div>
              </div>
            </button>
          </div>

          {/* Method 1: Google Sheet Link + Sheet Name */}
          {sourceTab === 'gsheet' && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Link / ID Google Spreadsheet:
                  </label>
                  <input
                    type="text"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="Tempel link https://docs.google.com/spreadsheets/d/... atau ID Spreadsheet"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1">
                    Prioritas Tab Sheet:
                  </label>
                  <input
                    type="text"
                    value={targetSheetName}
                    onChange={(e) => setTargetSheetName(e.target.value)}
                    placeholder="Jawaban"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <HelpCircle className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                  <span>
                    Aplikasi memuat semua tab dari spreadsheet Anda dan otomatis memilih tab <strong>Jawaban</strong> (bukan <em>Pengaturan</em>). Anda juga bisa mengganti tab lewat pilihan <strong>Pilih Sheet</strong> di bawah setelah data diambil.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isLoading || !sheetUrl.trim()}
                  onClick={handleFetchGoogleSheet}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                  {isLoading ? 'Mengambil...' : 'Ambil Data Nilai'}
                </button>
              </div>
            </div>
          )}

          {/* Method 2: Copy-Paste */}
          {sourceTab === 'paste' && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <label className="block font-bold text-slate-800 dark:text-slate-200">
                Blok baris tabel di sheet Jawaban (termasuk baris header), lalu tempel (Ctrl+V) di bawah ini:
              </label>
              <textarea
                rows={5}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={'Contoh:\nNilai\tMateri\tKelas\tNama\n80\tTP 1\tXI-1\tAditya Pratama'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePastedText}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  <ClipboardPaste className="w-4 h-4" />
                  Proses Data Tempelan
                </button>
              </div>
            </div>
          )}

          {/* Method 3: File Upload */}
          {sourceTab === 'file' && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-800 dark:text-slate-200">
                  Pilih file Excel atau CSV unduhan dari Google Spreadsheet:
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika ada sheet bernama <strong>Jawaban</strong>, sistem otomatis memilihnya dan Anda bebas memilih kolom A, B, C, dst.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer shrink-0"
              >
                <Upload className="w-4 h-4" />
                Pilih File Excel / CSV
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Column Mapping Panel (Sheet picker + Kolom A, B, C...) & Preview Table */}
          {rawRows.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Sheet Aktif: <span className="text-blue-700 dark:text-blue-300">{selectedSheet || sourceLabel}</span> · Atur Kolom (A, B, C...)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Cocok: {matchedItems.length} murid
                    </span>
                    {missingStudentsCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-[11px]">
                        Tidak ada di spreadsheet: {missingStudentsCount} murid
                      </span>
                    )}
                    {duplicateResolvedCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                        <Sparkles className="w-3 h-3" />
                        {duplicateResolvedCount} nama ganda diambil nilai terbesar
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {sheetNames.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                        Pilih Sheet / Tab ({sheetNames.length} tab):
                      </label>
                      <select
                        value={selectedSheet}
                        onChange={(e) => handleChangeWorkbookSheet(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 text-xs font-bold"
                      >
                        {sheetNames.map((s) => (
                          <option key={s} value={s}>
                            Tab: {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <span>Kolom Nama Murid:</span>
                      <span
                        className="relative group inline-flex items-center cursor-help text-blue-500"
                        title="Pilih kolom berisi nama lengkap siswa (mis. Kolom F — Nama). Jika nama muncul ganda, nilai tertinggi otomatis diambil."
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-0 bottom-full mb-1.5 z-30 w-56 p-2 rounded-lg bg-slate-900 text-white text-[10px] font-normal leading-snug shadow-lg">
                          Pilih kolom berisi nama siswa (mis. <strong>Kolom F — Nama</strong>). Jika ada nama ganda, nilai paling besar otomatis diambil.
                        </span>
                      </span>
                    </label>
                    <select
                      value={colNameIdx}
                      onChange={(e) => setColNameIdx(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold"
                    >
                      {columnOptions.map((c) => (
                        <option key={c.idx} value={c.idx}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <span>Kolom Nilai{targetLabel ? ` (${targetLabel})` : ''}:</span>
                      <span
                        className="relative group inline-flex items-center cursor-help text-emerald-500"
                        title="Pilih kolom angka nilai yang terisi (mis. Kolom C — Nilai). Hindari kolom Nilai duplikat yang kosong."
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-0 bottom-full mb-1.5 z-30 w-56 p-2 rounded-lg bg-slate-900 text-white text-[10px] font-normal leading-snug shadow-lg">
                          Pilih kolom <strong>Nilai</strong> yang berisi angka (mis. <strong>Kolom C</strong>), bukan kolom duplikat kosong di kanan.
                        </span>
                      </span>
                    </label>
                    <select
                      value={colScoreIdx}
                      onChange={(e) => setColScoreIdx(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold"
                    >
                      {columnOptions.map((c) => (
                        <option key={c.idx} value={c.idx}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <span>Kolom Kelas:</span>
                      <span
                        className="relative group inline-flex items-center cursor-help text-amber-500"
                        title="Pilih kolom kelas (mis. Kolom E — Kelas) agar hanya siswa kelas ini yang cocok."
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-0 bottom-full mb-1.5 z-30 w-56 p-2 rounded-lg bg-slate-900 text-white text-[10px] font-normal leading-snug shadow-lg">
                          Pilih kolom <strong>Kelas</strong> (mis. <strong>Kolom E</strong>) untuk menyaring siswa sesuai kelas aktif (format XI-1 / XI 1 otomatis cocok).
                        </span>
                      </span>
                    </label>
                    <select
                      value={colClassIdx}
                      onChange={(e) => setColClassIdx(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                    >
                      <option value={-1}>- Abaikan Filter Kelas -</option>
                      {columnOptions.map((c) => (
                        <option key={c.idx} value={c.idx}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <span>Kolom Materi / TP:</span>
                      <span
                        className="relative group inline-flex items-center cursor-help text-violet-500"
                        title="Pilih kolom Materi (mis. Kolom D — Materi) untuk memfilter TP 1, TP 2, STS, atau SAS."
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-0 bottom-full mb-1.5 z-30 w-56 p-2 rounded-lg bg-slate-900 text-white text-[10px] font-normal leading-snug shadow-lg">
                          Pilih kolom <strong>Materi</strong> (mis. <strong>Kolom D</strong>) agar aplikasi otomatis mengambil baris sesuai TP / ujian yang dipilih.
                        </span>
                      </span>
                    </label>
                    <select
                      value={colTopicIdx}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        setColTopicIdx(idx);
                        setTopicFilterVal('ALL');
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                    >
                      <option value={-1}>- Tanpa Filter Materi/TP -</option>
                      {columnOptions.map((c) => (
                        <option key={c.idx} value={c.idx}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {colTopicIdx >= 0 && availableTopicValues.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-blue-700 dark:text-blue-300 mb-1">
                        Filter Isi Materi / TP:
                      </label>
                      <select
                        value={topicFilterVal}
                        onChange={(e) => setTopicFilterVal(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100 text-xs font-semibold"
                      >
                        {hasAutoMatchingTopics && (
                          <option value="TARGET_AUTO">
                            Otomatis Sesuai {targetLabel || `TP ${targetTp}`}
                          </option>
                        )}
                        <option value="ALL">Semua Materi ({availableTopicValues.length})</option>
                        {availableTopicValues.map((val) => (
                          <option key={val} value={val}>
                            Hanya: {val}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 sticky top-0 uppercase">
                      <tr>
                        <th className="py-2 px-3">No</th>
                        <th className="py-2 px-3">Data Spreadsheet (Kelas · Materi · Nama)</th>
                        <th className="py-2 px-3">Murid Terdeteksi</th>
                        <th className="py-2 px-3 text-center">Nilai</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sortedPreviewForDisplay.map((item, idx) => {
                        const isOk = item.status === 'matched';
                        const isDupIgnored = item.status === 'duplicate_lower';
                        const isFilteredOut = item.status === 'other_class' || item.status === 'other_topic';
                        return (
                          <tr
                            key={idx}
                            className={
                              isOk
                                ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                : isDupIgnored || isFilteredOut
                                ? 'bg-slate-50/70 dark:bg-slate-800/30 opacity-70'
                                : 'bg-rose-50/40 dark:bg-rose-950/20'
                            }
                          >
                            <td className="py-2 px-3 font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-2 px-3 font-medium">
                              <span>{item.rawName}</span>
                              {item.rawClass && (
                                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                                  {item.rawClass}
                                </span>
                              )}
                              {item.rawTopic && (
                                <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold">
                                  {item.rawTopic}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                              {item.matchedStudent?.name || '-'}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold">
                              {item.score !== null ? item.score : '-'}
                            </td>
                            <td className="py-2 px-3">
                              {isOk ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                  {item.message}
                                </span>
                              ) : isDupIgnored ? (
                                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                  {item.message}
                                </span>
                              ) : isFilteredOut ? (
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
              {/* Setting for students missing from spreadsheet */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60">
                <div className="text-[11px] text-amber-900 dark:text-amber-200 leading-snug">
                  <span className="font-bold">
                    Jika nama murid tidak ada di spreadsheet
                    {missingStudentsCount > 0 ? ` (${missingStudentsCount} murid)` : ''}:
                  </span>{' '}
                  <span className="opacity-85">kemungkinan murid tidak mengikuti asesmen.</span>
                </div>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMissingBehavior('blank')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      missingBehavior === 'blank'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    Kosongkan (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMissingBehavior('zero')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      missingBehavior === 'zero'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    Isi 0 (Nol)
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Batal
          </button>

          <button
            type="button"
            disabled={matchedItems.length === 0}
            onClick={handleConfirmApply}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Terapkan {matchedItems.length} Nilai ke Tabel
          </button>
        </div>
      </div>
    </div>
  );
};
