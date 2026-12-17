import React, { useState } from 'react';
import {
  Settings,
  Save,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  Plus,
  Trash2,
  Edit2,
  Clock,
  Building2,
  Layers,
  Database,
  Cloud,
  FileCode,
  RefreshCw,
  HelpCircle,
  Sun,
  Moon,
  Smartphone,
  Upload,
  Image as ImageIcon,
  Link as LinkIcon,
  Sparkles,
  FileImage,
  Info,
  FileSpreadsheet,
} from 'lucide-react';
import {
  AppSettings,
  ClassItem,
  PeriodTime,
} from '../../types';
import { GOOGLE_APPS_SCRIPT_CODE } from '../../services/googleAppsScriptCode';
import { pingAppsScript, runSetupSpreadsheetRemote } from '../../services/api';
import {
  extractGoogleSheetInfo,
  loadExternalGoogleSheet,
  saveExternalSheetUrl,
  toGoogleSpreadsheetOpenUrl,
} from '../../services/googleSheetClient';
import { Modal } from '../ui/Modal';
import { useTheme } from '../../context/ThemeContext';
import { PWAInstallButton } from '../ui/PWAInstallModal';

interface SettingsViewProps {
  settings: AppSettings;
  classes: ClassItem[];
  periods: PeriodTime[];
  onSaveSettings: (settings: AppSettings) => Promise<{ success: boolean; message?: string }>;
  onSaveClass: (item: ClassItem) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  onSavePeriods: (periods: PeriodTime[]) => Promise<void>;
  onSyncAllClasses?: () => Promise<{ studentsSynced: number; journalsSynced: number }>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  classes,
  periods,
  onSaveSettings,
  onSaveClass,
  onDeleteClass,
  onSavePeriods,
  onSyncAllClasses,
}) => {
  const { isDarkMode, toggleDarkMode, setDarkMode } = useTheme();

  // Tab within Settings
  const [activeTab, setActiveTab] = useState<'umum' | 'kelas_jam' | 'gas_setup'>('umum');

  // General Settings State
  const [formData, setFormData] = useState<AppSettings>({ ...settings, darkMode: isDarkMode });
  const [saveStatus, setSaveStatus] = useState<{ message: string; isError: boolean } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Class Management State
  const [newClassName, setNewClassName] = useState('');
  const [newClassLevel, setNewClassLevel] = useState('X');
  const [newClassHomeroom, setNewClassHomeroom] = useState('');
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [syncClassStatus, setSyncClassStatus] = useState<string | null>(null);

  // Periods State
  const [localPeriods, setLocalPeriods] = useState<PeriodTime[]>([...periods]);

  // Google Apps Script Testing State
  const [isTestingConn, setIsTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{ status: 'idle' | 'success' | 'error'; message: string }>({
    status: 'idle',
    message: '',
  });
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Interactive Visual Guide & Tooltip State for External Spreadsheet Import
  const [activeGuideCol, setActiveGuideCol] = useState<'C' | 'D' | 'E' | 'F' | 'G' | 'TAB'>('F');
  const [activeRuleTooltip, setActiveRuleTooltip] = useState<string | null>(null);

  // External Spreadsheet Link Testing State
  const [isTestingSheet, setIsTestingSheet] = useState(false);
  const [sheetTestResult, setSheetTestResult] = useState<{
    status: 'idle' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // Logo Input Mode (Upload File vs Isi URL)
  const [logoInputMode, setLogoInputMode] = useState<'upload' | 'url'>('upload');

  // Tut Wuri Handayani Official Vector Preset
  const TUT_WURI_HANDAYANI_SVG =
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="95" fill="%230b5cad"/><circle cx="100" cy="100" r="86" fill="none" stroke="%23f9d616" stroke-width="5"/><polygon points="100,20 120,70 175,70 130,105 148,160 100,128 52,160 70,105 25,70 80,70" fill="%23f9d616"/><circle cx="100" cy="100" r="28" fill="%23ffffff"/><polygon points="100,78 106,94 122,94 109,104 114,120 100,111 86,120 91,104 78,94 94,94" fill="%23d9222a"/><path d="M70,145 Q100,165 130,145" stroke="%23ffffff" stroke-width="6" fill="none" stroke-linecap="round"/><text x="100" y="180" font-family="sans-serif" font-size="11" font-weight="bold" fill="%23ffffff" text-anchor="middle">TUT WURI HANDAYANI</text></svg>';

  // Handle Logo Upload from Local Device (File / Foto)
  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Mohon pilih file gambar yang valid (PNG, JPG, JPEG, SVG, WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;

      // If image is large (> 400KB) and not SVG, resize via canvas to ensure localStorage stays fast
      if (file.size > 400 * 1024 && !file.type.includes('svg')) {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_DIM = 400;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_DIM) {
              height = Math.round((height * MAX_DIM) / width);
              width = MAX_DIM;
            }
          } else {
            if (height > MAX_DIM) {
              width = Math.round((width * MAX_DIM) / height);
              height = MAX_DIM;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/png', 0.9);
            setFormData((prev) => ({ ...prev, schoolLogo: compressed }));
          } else {
            setFormData((prev) => ({ ...prev, schoolLogo: result }));
          }
        };
        img.src = result;
      } else {
        setFormData((prev) => ({ ...prev, schoolLogo: result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    setFormData((prev) => ({ ...prev, schoolLogo: '' }));
  };

  const handleSetTutWuriPreset = () => {
    setFormData((prev) => ({ ...prev, schoolLogo: TUT_WURI_HANDAYANI_SVG }));
  };

  // Save General Settings
  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveStatus(null);
    try {
      const cleanedAppsScriptUrl = (formData.appsScriptUrl || '').trim();
      const rawSheetInput = (formData.spreadsheetId || '').trim();
      const parsedSheet = extractGoogleSheetInfo(rawSheetInput);
      const normalizedSheetId = parsedSheet.sheetId || rawSheetInput;
      const updatedSettings: AppSettings = {
        ...formData,
        appsScriptUrl: cleanedAppsScriptUrl,
        spreadsheetId: normalizedSheetId,
        darkMode: isDarkMode,
      };
      setFormData(updatedSettings);
      if (rawSheetInput) {
        saveExternalSheetUrl(rawSheetInput);
      }
      const res = await onSaveSettings(updatedSettings);
      setSaveStatus({
        message: res.message || 'Pengaturan berhasil disimpan!',
        isError: !res.success,
      });
    } catch (e: any) {
      setSaveStatus({
        message: 'Gagal menyimpan: ' + e.message,
        isError: true,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Add Class
  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;

    const item: ClassItem = {
      id: `cls-${Date.now()}`,
      name: newClassName.trim(),
      level: newClassLevel,
      homeroomTeacher: newClassHomeroom.trim() || undefined,
    };

    await onSaveClass(item);
    setNewClassName('');
    setNewClassHomeroom('');
  };

  const handleDeleteClass = async (cls: ClassItem) => {
    if (confirm(`Hapus kelas ${cls.name}? Pastikan tidak ada murid aktif yang tertinggal.`)) {
      await onDeleteClass(cls.id);
    }
  };

  const handleOpenEditClass = (cls: ClassItem) => {
    setEditingClass(cls);
    setIsEditModalOpen(true);
  };

  const handleSaveEditClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.name.trim()) return;

    await onSaveClass(editingClass);
    setIsEditModalOpen(false);
    setEditingClass(null);
    setSyncClassStatus(`Kelas "${editingClass.name}" berhasil diubah dan disinkronkan ke seluruh fitur!`);
    setTimeout(() => setSyncClassStatus(null), 4000);
  };

  const handleSyncClasses = async () => {
    if (onSyncAllClasses) {
      const res = await onSyncAllClasses();
      setSyncClassStatus(`Sinkronisasi selesai! Data kelas diselaraskan ke seluruh fitur.`);
      setTimeout(() => setSyncClassStatus(null), 4000);
    }
  };

  // Periods change
  const handlePeriodTimeChange = (periodIndex: number, field: 'startTime' | 'endTime', value: string) => {
    const updated = localPeriods.map((p) => {
      if (p.period === periodIndex) {
        return { ...p, [field]: value };
      }
      return p;
    });
    setLocalPeriods(updated);
  };

  const handleSavePeriods = async () => {
    await onSavePeriods(localPeriods);
    alert('Jadwal jam pelajaran 0 sampai 10 berhasil diperbarui!');
  };

  // Test GAS Connection
  const handleTestConnection = async () => {
    if (!formData.appsScriptUrl) {
      setTestResult({
        status: 'error',
        message: 'Masukkan URL Google Apps Script terlebih dahulu.',
      });
      return;
    }

    setIsTestingConn(true);
    setTestResult({ status: 'idle', message: 'Menghubungi Google Apps Script Web App...' });

    const res = await pingAppsScript(formData.appsScriptUrl);
    setIsTestingConn(false);

    if (res.status === 'success') {
      setTestResult({
        status: 'success',
        message: 'Koneksi Berhasil! API merespons dengan status 200 OK.',
      });
    } else {
      setTestResult({
        status: 'error',
        message: res.message || 'Gagal terhubung ke URL Web App. Periksa apakah deployment sudah diset "Anyone".',
      });
    }
  };

  // Test & Link External Google Spreadsheet URL / ID
  const handleTestSpreadsheetLink = async () => {
    const raw = (formData.spreadsheetId || '').trim();
    if (!raw) {
      setSheetTestResult({
        status: 'error',
        message: 'Tempel link atau ID Google Spreadsheet terlebih dahulu.',
      });
      return;
    }

    setIsTestingSheet(true);
    setSheetTestResult({ status: 'idle', message: 'Menghubungkan ke Google Spreadsheet...' });
    try {
      const result = await loadExternalGoogleSheet(raw, 'Jawaban');
      saveExternalSheetUrl(raw);
      const parsed = extractGoogleSheetInfo(raw);
      if (parsed.sheetId) {
        setFormData((prev) => ({ ...prev, spreadsheetId: parsed.sheetId || raw }));
      }
      const tabsText =
        result.sheetNames.length > 0
          ? `Ditemukan ${result.sheetNames.length} tab (${result.sheetNames.join(', ')}). Tab aktif otomatis: "${result.selectedSheet}" (${result.rows.length} baris).`
          : `Berhasil membaca sheet "${result.selectedSheet}" (${result.rows.length} baris).`;

      setSheetTestResult({
        status: 'success',
        message: `Link Google Spreadsheet terhubung! ${tabsText} Link ini otomatis siap dipakai di menu Impor Nilai.`,
      });
    } catch (err: any) {
      const msg =
        err?.message === 'INVALID_URL'
          ? 'Format link atau ID Google Spreadsheet tidak valid. Contoh: https://docs.google.com/spreadsheets/d/.../edit'
          : err?.message === 'PRIVATE_SHEET'
            ? 'Spreadsheet masih privat / meminta login. Ubah akses Google Sheets menjadi "Siapa saja yang memiliki link (Pelihat)".'
            : 'Gagal menghubungkan Spreadsheet. Pastikan akses Google Sheets sudah diset "Siapa saja yang memiliki link (Pelihat)" dan tidak dibatasi domain internal.';
      setSheetTestResult({ status: 'error', message: msg });
    } finally {
      setIsTestingSheet(false);
    }
  };

  // Run Remote Setup Spreadsheet
  const handleRunRemoteSetup = async () => {
    if (!formData.appsScriptUrl) {
      alert('Masukkan URL Google Apps Script terlebih dahulu.');
      return;
    }

    if (!confirm('Apakah Anda ingin menginisialisasi seluruh sheet (13 sheet) otomatis di Google Spreadsheet Anda?')) {
      return;
    }

    setIsTestingConn(true);
    try {
      const res = await runSetupSpreadsheetRemote(formData.appsScriptUrl);
      if (res.status === 'success') {
        alert('Berhasil! Seluruh sheet dan header telah dibuat otomatis di Spreadsheet Anda.');
      } else {
        alert('Gagal inisialisasi: ' + res.message);
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setIsTestingConn(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_CODE);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            Pengaturan Aplikasi & Integrasi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Konfigurasi profil guru, preferensi tema, struktur jam pelajaran, daftar kelas, dan integrasi Google Apps Script & Spreadsheet.
          </p>
        </div>
      </div>

      {saveStatus && (
        <div
          className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs font-semibold ${
            saveStatus.isError
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {saveStatus.isError ? (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span>{saveStatus.message}</span>
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800/80 rounded-xl max-w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('umum')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === 'umum'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4" />
          Profil & Tema
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('kelas_jam')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === 'kelas_jam'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Clock className="w-4 h-4" />
          Kelas & Jam Pelajaran
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('gas_setup')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === 'gas_setup'
              ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-blue-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Cloud className="w-4 h-4" />
          Google Spreadsheet &amp; Apps Script
        </button>
      </div>

      {/* TAB 1: UMUM / PROFIL & TEMA */}
      {activeTab === 'umum' && (
        <form onSubmit={handleSaveGeneral} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-6 space-y-6">
          {/* Theme Preferences Card */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  {isDarkMode ? <Moon className="w-4 h-4 text-blue-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  Tema Tampilan Aplikasi (Dark Mode / Light Mode)
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih mode gelap untuk kenyamanan mata saat menginput nilai dan administrasi pada malam hari. Preferensi otomatis tersimpan permanen di peramban (localStorage).
                </p>
              </div>

              <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setDarkMode(false)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                    !isDarkMode
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Terang
                </button>
                <button
                  type="button"
                  onClick={() => setDarkMode(true)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all ${
                    isDarkMode
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Gelap
                </button>
              </div>
            </div>
          </div>

          {/* PWA Mobile Installation Card */}
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-wider flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Instalasi Aplikasi di HP (Progressive Web App)
                </h4>
                <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
                  Pasang aplikasi di layar beranda ponsel (Android / iPhone) agar dapat diakses cepat layaknya aplikasi Play Store / App Store tanpa bilah alamat browser.
                </p>
              </div>
              <div className="shrink-0">
                <PWAInstallButton />
              </div>
            </div>
          </div>

          {/* Section: Profil Guru */}
          <div className="space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Profil Guru Mata Pelajaran
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Identitas guru yang akan tercantum pada tanda tangan dan lembar administrasi.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap Guru (dengan Gelar) *
                </label>
                <input
                  type="text"
                  required
                  value={formData.teacherName}
                  onChange={(e) => setFormData({ ...formData, teacherName: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  NIP Guru (Nomor Induk Pegawai - Opsional)
                </label>
                <input
                  type="text"
                  value={formData.teacherNip}
                  onChange={(e) => setFormData({ ...formData, teacherNip: e.target.value })}
                  placeholder="Contoh: 19780512 200501 2 004"
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Section: Kepala Sekolah (Diisi Manual) */}
          <div className="space-y-4 pt-2">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Kepala Sekolah / Pimpinan Satuan Pendidikan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nama dan NIP Kepala Sekolah akan tercantum secara otomatis pada kolom pengesahan & tanda tangan &quot;Mengetahui&quot; di seluruh dokumen cetak / PDF.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Kepala Sekolah (dengan Gelar) *
                </label>
                <input
                  type="text"
                  value={formData.principalName || ''}
                  onChange={(e) => setFormData({ ...formData, principalName: e.target.value })}
                  placeholder="Contoh: Dr. H. Ahmad Dahlan, M.Pd"
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  NIP Kepala Sekolah (Opsional)
                </label>
                <input
                  type="text"
                  value={formData.principalNip || ''}
                  onChange={(e) => setFormData({ ...formData, principalNip: e.target.value })}
                  placeholder="Contoh: 19680315 199303 1 002"
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Section: Identitas Satuan Pendidikan & Periode */}
          <div className="space-y-4 pt-2">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">Satuan Pendidikan & Periode Akademik</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Informasi nama sekolah dan semester aktif pada kop surat.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Sekolah / Instansi *
                </label>
                <input
                  type="text"
                  required
                  value={formData.schoolName}
                  onChange={(e) => setFormData({ ...formData, schoolName: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mata Pelajaran yang Diampu *
                </label>
                <input
                  type="text"
                  required
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tahun Ajaran Aktif *
                </label>
                <input
                  type="text"
                  required
                  value={formData.academicYear}
                  onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                  placeholder="2024/2025"
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Semester Aktif *
                </label>
                <select
                  value={formData.semester}
                  onChange={(e) => setFormData({ ...formData, semester: e.target.value as any })}
                  className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-medium"
                >
                  <option value="Ganjil">Semester Ganjil</option>
                  <option value="Genap">Semester Genap</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section: Logo Sekolah (Upload Manual / Isi Manual) */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Logo Resmi Sekolah (Kop Surat & Laporan Cetak)
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Bisa di-upload manual dari perangkat (file gambar) atau diisi manual berupa tautan / URL gambar web.
                </p>
              </div>

              {/* Mode Selector Tab: Upload vs URL */}
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 self-start sm:self-auto text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setLogoInputMode('upload')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-all ${
                    logoInputMode === 'upload'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setLogoInputMode('url')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-all ${
                    logoInputMode === 'url'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  Isi URL Web
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start pt-1">
              {/* Input Area (2 cols) */}
              <div className="md:col-span-2 space-y-2.5">
                {logoInputMode === 'upload' ? (
                  <div>
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 rounded-xl p-4 bg-white dark:bg-slate-900 cursor-pointer transition-colors group">
                      <div className="p-2.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 group-hover:scale-110 transition-transform">
                        <Upload className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-2">
                        Pilih Gambar Logo dari Perangkat (HP / Laptop)
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        Mendukung format PNG, JPG, JPEG, SVG, WebP (Maks. 2MB)
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                        onChange={handleLogoFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Ketik / Tempel URL Gambar Logo
                    </label>
                    <div className="relative">
                      <input
                        type="url"
                        value={formData.schoolLogo || ''}
                        onChange={(e) => setFormData({ ...formData, schoolLogo: e.target.value })}
                        placeholder="https://example.com/logo-sekolah.png"
                        className="w-full text-xs pl-8 pr-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                      <LinkIcon className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                    </div>
                  </div>
                )}

                {/* Preset & Action Options */}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Pilihan Cepat:</span>
                  <button
                    type="button"
                    onClick={handleSetTutWuriPreset}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-400 text-[11px] font-medium text-slate-700 dark:text-slate-300 transition-colors shadow-2xs"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Gunakan Logo Tut Wuri Handayani
                  </button>
                  {formData.schoolLogo && (
                    <button
                      type="button"
                      onClick={handleClearLogo}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-100 text-[11px] font-medium text-rose-700 dark:text-rose-300 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      Hapus Logo
                    </button>
                  )}
                </div>
              </div>

              {/* Preview Box (1 col) */}
              <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-center min-h-[120px]">
                {formData.schoolLogo ? (
                  <div className="space-y-2">
                    <div className="w-20 h-20 mx-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1 flex items-center justify-center overflow-hidden shadow-2xs">
                      <img
                        src={formData.schoolLogo}
                        alt="Pratinjau Logo Sekolah"
                        className="max-w-full max-h-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    </div>
                    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      Logo Terpasang
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1 text-slate-400 dark:text-slate-500 py-2">
                    <FileImage className="w-8 h-8 mx-auto stroke-1" />
                    <p className="text-[11px]">Belum ada logo</p>
                    <p className="text-[10px] text-slate-400">Pratinjau akan muncul di sini</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: KELAS & JAM PELAJARAN 0-10 */}
      {activeTab === 'kelas_jam' && (
        <div className="space-y-6">
          {/* Class Management Section */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">Manajemen Rombel / Kelas</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tambah, edit nama, atau hapus kelas yang Anda ajar. Perubahan tersinkron ke seluruh fitur.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onSyncAllClasses && (
                  <button
                    type="button"
                    onClick={handleSyncClasses}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Sinkronkan ke Semua Fitur
                  </button>
                )}
                <span className="text-xs font-mono font-bold px-2.5 py-1 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 rounded-md">
                  {classes.length} Kelas Terdaftar
                </span>
              </div>
            </div>

            {syncClassStatus && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{syncClassStatus}</span>
              </div>
            )}

            {/* Form Tambah Kelas */}
            <form onSubmit={handleAddClass} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Nama Kelas *</label>
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="Contoh: X-1, XI-1, XII-1"
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Tingkat</label>
                <select
                  value={newClassLevel}
                  onChange={(e) => setNewClassLevel(e.target.value)}
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="X">Kelas X</option>
                  <option value="XI">Kelas XI</option>
                  <option value="XII">Kelas XII</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">Wali Kelas (Opsional)</label>
                <input
                  type="text"
                  value={newClassHomeroom}
                  onChange={(e) => setNewClassHomeroom(e.target.value)}
                  placeholder="Nama wali kelas..."
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Kelas
                </button>
              </div>
            </form>

            {/* Daftar Kelas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {classes.map((cls) => (
                <div key={cls.id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white text-xs block">{cls.name}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tingkat: {cls.level} {cls.homeroomTeacher ? `· Wali: ${cls.homeroomTeacher}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEditClass(cls)}
                      className="p-1.5 text-slate-400 hover:text-blue-600 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                      title="Ubah Nama Kelas"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClass(cls)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Hapus Kelas"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Edit Class Modal */}
            <Modal
              isOpen={isEditModalOpen}
              onClose={() => setIsEditModalOpen(false)}
              title={editingClass ? `Ubah Data Kelas: ${editingClass.name}` : 'Ubah Kelas'}
              maxWidth="md"
            >
              {editingClass && (
                <form onSubmit={handleSaveEditClass} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nama Kelas *
                    </label>
                    <input
                      type="text"
                      required
                      value={editingClass.name}
                      onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                      className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Tingkat *
                    </label>
                    <select
                      value={editingClass.level}
                      onChange={(e) => setEditingClass({ ...editingClass, level: e.target.value })}
                      className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="X">Kelas X</option>
                      <option value="XI">Kelas XI</option>
                      <option value="XII">Kelas XII</option>
                      <option value="Lainnya">Lainnya</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Wali Kelas
                    </label>
                    <input
                      type="text"
                      value={editingClass.homeroomTeacher || ''}
                      onChange={(e) => setEditingClass({ ...editingClass, homeroomTeacher: e.target.value })}
                      className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsEditModalOpen(false)}
                      className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs"
                    >
                      Simpan Perubahan
                    </button>
                  </div>
                </form>
              )}
            </Modal>
          </div>

          {/* Period Times 0 - 10 Setup (Mandatory Section 4 & 15) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-6 space-y-4">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                  Pengaturan Jam Pelajaran Ke-0 Sampai Ke-10
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tentukan waktu mulai dan selesai untuk masing-masing jam pelajaran sekolah Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSavePeriods}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Waktu Jam Pelajaran
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
                <thead className="bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3 w-20 text-center">Jam Ke-</th>
                    <th className="py-2 px-3">Keterangan / Sesi</th>
                    <th className="py-2 px-3 w-40 text-center">Waktu Mulai</th>
                    <th className="py-2 px-3 w-40 text-center">Waktu Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {localPeriods.map((p) => (
                    <tr key={p.period} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 text-center font-mono font-bold text-blue-700 dark:text-blue-400">
                        {p.period}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800 dark:text-slate-200">
                        {p.name}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="time"
                          value={p.startTime}
                          onChange={(e) => handlePeriodTimeChange(p.period, 'startTime', e.target.value)}
                          className="font-mono text-xs px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-center"
                        />
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="time"
                          value={p.endTime}
                          onChange={(e) => handlePeriodTimeChange(p.period, 'endTime', e.target.value)}
                          className="font-mono text-xs px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-center"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GOOGLE APPS SCRIPT & DATABASE (Spreadsheet & Drive) */}
      {activeTab === 'gas_setup' && (
        <div className="space-y-6">
          {/* Endpoint Configuration Box */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-white">Konfigurasi Google Apps Script Web App</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Satu sumber database permanen: Google Spreadsheet & Google Drive untuk tanda tangan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCodeModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/60"
              >
                <FileCode className="w-3.5 h-3.5" />
                Lihat & Salin Kode Apps Script
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  URL Google Apps Script Web App (Wajib untuk Penyimpanan Permanen) *
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={formData.appsScriptUrl}
                    onChange={(e) => setFormData({ ...formData, appsScriptUrl: e.target.value })}
                    placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                    className="flex-1 text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                  <button
                    type="button"
                    disabled={isTestingConn || !formData.appsScriptUrl}
                    onClick={handleTestConnection}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {isTestingConn ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Uji Koneksi
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  URL didapat setelah Anda melakukan <em>Deploy {'>'} New deployment {'>'} Web app</em> di editor Apps Script Google Sheets.
                </p>
              </div>

              {testResult.message && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    testResult.status === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {testResult.message}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Link / ID Google Spreadsheet (Sumber Nilai &amp; Catatan)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={formData.spreadsheetId || ''}
                      onChange={(e) => {
                        setFormData({ ...formData, spreadsheetId: e.target.value });
                        if (sheetTestResult.status !== 'idle') {
                          setSheetTestResult({ status: 'idle', message: '' });
                        }
                      }}
                      placeholder="Tempel link https://docs.google.com/spreadsheets/d/... atau ID"
                      className="flex-1 min-w-0 text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                    <button
                      type="button"
                      disabled={isTestingSheet || !formData.spreadsheetId}
                      onClick={handleTestSpreadsheetLink}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 shrink-0 cursor-pointer"
                      title="Uji akses Google Spreadsheet & simpan link otomatis ke menu Impor Nilai"
                    >
                      {isTestingSheet ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LinkIcon className="w-3.5 h-3.5" />
                      )}
                      Uji Link
                    </button>
                    {toGoogleSpreadsheetOpenUrl(formData.spreadsheetId || '') && (
                      <a
                        href={toGoogleSpreadsheetOpenUrl(formData.spreadsheetId || '')!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold shrink-0"
                        title="Buka Google Spreadsheet di tab baru"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Anda boleh menempel link lengkap atau ID Spreadsheet saja. Klik <strong>Uji Link</strong> untuk memverifikasi tab <em>Jawaban</em>.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Folder ID Google Drive (Untuk Tanda Tangan Digital)
                  </label>
                  <input
                    type="text"
                    value={formData.driveFolderId || ''}
                    onChange={(e) => setFormData({ ...formData, driveFolderId: e.target.value })}
                    placeholder="Kosongkan jika ingin dibuat otomatis di Drive root"
                    className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
              </div>

              {sheetTestResult.message && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    sheetTestResult.status === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : sheetTestResult.status === 'error'
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                        : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                  }`}
                >
                  {sheetTestResult.message}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!formData.appsScriptUrl || isTestingConn}
                  onClick={handleRunRemoteSetup}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-semibold disabled:opacity-40"
                >
                  <Database className="w-3.5 h-3.5" />
                  Inisialisasi Seluruh 13 Sheet Otomatis
                </button>

                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveGeneral}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Menyimpan...' : 'Simpan URL Integrasi'}
                </button>
              </div>
            </div>
          </div>

          {/* Step-by-Step Deployment Guide Box (Section 1 & 19) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-800 dark:text-white">
              Petunjuk Langkah Demi Langkah Setup Backend Google Apps Script & Spreadsheet
            </h3>

            <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  1
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Buat Google Spreadsheet Baru:</strong>
                  Buka peramban Anda dan kunjungi{' '}
                  <a
                    href="https://sheets.new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-0.5"
                  >
                    sheets.new
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  . Beri nama file Spreadsheet, misalnya <em>"Database Administrasi Guru Digital"</em>.
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  2
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Buka Editor Apps Script:</strong>
                  Pada menu bar Google Spreadsheet, klik menu <strong>Ekstensi</strong> {'>'}{' '}
                  <strong>Apps Script</strong>.
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  3
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Tempel (Paste) Kode Script:</strong>
                  Hapus semua kode bawaan di file <code>Code.gs</code>, kemudian klik tombol{' '}
                  <button
                    type="button"
                    onClick={() => setIsCodeModalOpen(true)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-bold"
                  >
                    "Lihat & Salin Kode Apps Script"
                  </button>{' '}
                  di atas dan tempelkan ke editor. Tekan Ctrl+S (Simpan).
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  4
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Jalankan fungsi setupSpreadsheet():</strong>
                  Pilih fungsi <code>setupSpreadsheet</code> pada dropdown di bagian atas editor Apps Script,
                  lalu klik tombol <strong>Jalankan (Run)</strong>. Setujui izin akses Google. Seluruh 13 sheet dan
                  format header warna navy blue akan otomatis terbuat!
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  5
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Deploy sebagai Web App:</strong>
                  Klik tombol biru <strong>Deploy</strong> {'>'} <strong>New deployment</strong>.
                  Pilih tipe: <strong>Web app</strong>. Isi:
                  <ul className="list-disc ml-4 mt-1 space-y-0.5 text-slate-600 dark:text-slate-400">
                    <li>Execute as: <strong>Me (email Anda)</strong></li>
                    <li>Who has access: <strong>Anyone (Siapa saja)</strong> <em>(Penting agar aplikasi web dapat mengirimkan data)</em></li>
                  </ul>
                  Klik <strong>Deploy</strong>, lalu salin (copy) <strong>Web App URL</strong> yang dihasilkan.
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  6
                </span>
                <div>
                  <strong className="text-slate-900 dark:text-white block">Tempelkan URL ke Aplikasi:</strong>
                  Tempelkan URL Web App pada kolom di atas, lalu klik <strong>Uji Koneksi</strong> dan{' '}
                  <strong>Simpan URL Integrasi</strong>. Selesai!
                </div>
              </div>
            </div>
          </div>

          {/* Visual Guide & Interactive Tooltips: External Google Spreadsheet Column Configuration */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 shadow-2xs p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                    Panduan Visual Konfigurasi Kolom Google Spreadsheet (Impor Nilai)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Arahkan kursor atau klik kolom berwarna &amp; ikon <Info className="w-3 h-3 inline text-blue-500" /> di bawah untuk melihat cara mengatur kolom <strong>Nama</strong>, <strong>Kelas</strong>, <strong>Nilai</strong>, dan <strong>Materi/TP</strong> saat impor dari Spreadsheet luar (menu Pengetahuan / STS &amp; SAS).
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold shrink-0 self-start">
                Tab Wajib: Jawaban
              </span>
            </div>

            {/* Interactive Column Detail Callout Banner */}
            {(() => {
              const colGuideDetails: Record<
                'C' | 'D' | 'E' | 'F' | 'G' | 'TAB',
                {
                  badge: string;
                  title: string;
                  mappingField: string;
                  summary: string;
                  tip: string;
                  tone: string;
                }
              > = {
                F: {
                  badge: 'Kolom F — Nama',
                  title: 'Konfigurasi Kolom Nama Murid',
                  mappingField: 'Pilih di Dropdown: "Kolom Nama Murid" → Kolom F — Nama',
                  summary:
                    'Aplikasi mencocokkan teks pada kolom ini dengan daftar nama siswa di kelas aktif. Urutan huruf besar/kecil dan spasi ganda otomatis dinormalisasi.',
                  tip: 'Jika seorang siswa mengisi kuis lebih dari 1 kali (nama ganda di banyak baris), aplikasi otomatis memilih nilai yang paling besar.',
                  tone: 'border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100',
                },
                E: {
                  badge: 'Kolom E — Kelas',
                  title: 'Konfigurasi Kolom Kelas',
                  mappingField: 'Pilih di Dropdown: "Kolom Kelas" → Kolom E — Kelas',
                  summary:
                    'Menyaring baris siswa agar hanya siswa dari kelas yang sedang dibuka (misal XI-1 atau XI 1) yang ikut dicocokkan dan tidak tertukar antar kelas.',
                  tip: 'Format tanda hubung/spasi seperti "XI-1", "XI 1", atau "XI.1" dikenali sama secara otomatis. Untuk upload 1 kelas saja, Anda juga bisa memilih "- Abaikan Filter Kelas -".',
                  tone: 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100',
                },
                C: {
                  badge: 'Kolom C — Nilai',
                  title: 'Konfigurasi Kolom Nilai (Pastikan Bukan Kolom Kosong)',
                  mappingField: 'Pilih di Dropdown: "Kolom Nilai" → Kolom C — Nilai',
                  summary:
                    'Berisi angka skor hasil asesmen (misalnya 80, 82, 86, 90). Sistem otomatis memprioritaskan kolom "Nilai" yang berisi angka dibanding header kembar yang kosong.',
                  tip: 'Jika Spreadsheet Anda memiliki dua kolom bernama "Nilai" (seperti Kolom C berisi angka dan Kolom G kosong), pastikan dropdown "Kolom Nilai" mengarah ke Kolom C.',
                  tone: 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100',
                },
                D: {
                  badge: 'Kolom D — Materi',
                  title: 'Konfigurasi Kolom Materi / TP / STS / SAS',
                  mappingField: 'Pilih di Dropdown: "Kolom Materi / TP" → Kolom D — Materi',
                  summary:
                    'Digunakan untuk menyaring baris nilai sesuai TP atau ujian yang sedang dibuka (contoh isi: "TP 1", "Formatif 1 - Permainan Bola Voli", "STS", atau "SAS").',
                  tip: 'Saat Anda mengimpor di Pengetahuan TP 1, baris lain seperti TP 2 atau SAS otomatis tersaring agar tidak ikut masuk.',
                  tone: 'border-violet-200 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/40 text-violet-950 dark:text-violet-100',
                },
                G: {
                  badge: 'Kolom G — Nilai (Kosong)',
                  title: 'Waspadai Kolom Header Kembar Tanpa Isi',
                  mappingField: 'Jangan pilih Kolom G jika sel datanya kosong',
                  summary:
                    'Beberapa template Google Form/Apps Script membuat kolom "Nilai" kedua di sebelah kanan yang isinya kosong. Memilih kolom ini akan menghasilkan nilai kosong saat pratinjau.',
                  tip: 'Aplikasi sudah mendeteksi otomatis jumlah angka di tiap kolom dan menampilkan huruf kolom (Kolom C vs Kolom G) agar mudah dibedakan.',
                  tone: 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100',
                },
                TAB: {
                  badge: 'Tab Sheet: Jawaban',
                  title: 'Pemilihan Tab Sheet Otomatis & Prioritas Tab',
                  mappingField: 'Isi "Prioritas Tab Sheet" → Jawaban (atau pilih via "Pilih Sheet / Tab")',
                  summary:
                    'Spreadsheet asesmen biasanya memiliki beberapa tab: "Pengaturan", "Datasiswa", "Soal", dan "Jawaban". Nilai murid berada di tab "Jawaban", bukan tab pertama.',
                  tip: 'Cukup tempel URL Google Spreadsheet apa adanya. Sistem mengunduh seluruh tab dan langsung memilih "Jawaban". Anda tetap dapat mengganti tab lewat dropdown "Pilih Sheet / Tab".',
                  tone: 'border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100',
                },
              };

              const activeInfo = colGuideDetails[activeGuideCol];

              return (
                <div className={`p-4 rounded-xl border transition-colors ${activeInfo.tone}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/80 border border-current/20 text-[11px] font-bold">
                        {activeInfo.badge}
                      </span>
                      <h4 className="text-xs font-bold">{activeInfo.title}</h4>
                    </div>
                    <span className="text-[11px] font-mono font-semibold opacity-90">
                      {activeInfo.mappingField}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed opacity-90">{activeInfo.summary}</p>
                  <p className="text-[11px] mt-1.5 font-medium opacity-85">
                    <strong>Tip:</strong> {activeInfo.tip}
                  </p>
                </div>
              );
            })()}

            {/* Interactive Miniature Google Sheets Mockup */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Simulasi Tata Letak Google Spreadsheet (Arahkan / Klik Header Kolom):
                </span>
                <span>Contoh: Asesmen Formatif · Sheet Jawaban</span>
              </div>

              <div className="rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-950 shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px] font-mono">
                    <thead>
                      {/* Spreadsheet Column Letters A..G */}
                      <tr className="bg-slate-100 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-300 dark:border-slate-700">
                        <th className="w-10 px-2 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 text-[10px]">
                          &nbsp;
                        </th>
                        <th className="px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-semibold">
                          A
                        </th>
                        <th className="px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-semibold">
                          B
                        </th>
                        <th
                          onMouseEnter={() => setActiveGuideCol('C')}
                          onClick={() => setActiveGuideCol('C')}
                          className={`px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-bold cursor-pointer transition-colors ${
                            activeGuideCol === 'C'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                          }`}
                          title="Klik untuk panduan Kolom C (Nilai)"
                        >
                          <span className="inline-flex items-center gap-1">
                            C <HelpCircle className="w-3 h-3" />
                          </span>
                        </th>
                        <th
                          onMouseEnter={() => setActiveGuideCol('D')}
                          onClick={() => setActiveGuideCol('D')}
                          className={`px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-bold cursor-pointer transition-colors ${
                            activeGuideCol === 'D'
                              ? 'bg-violet-600 text-white'
                              : 'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60'
                          }`}
                          title="Klik untuk panduan Kolom D (Materi / TP)"
                        >
                          <span className="inline-flex items-center gap-1">
                            D <HelpCircle className="w-3 h-3" />
                          </span>
                        </th>
                        <th
                          onMouseEnter={() => setActiveGuideCol('E')}
                          onClick={() => setActiveGuideCol('E')}
                          className={`px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-bold cursor-pointer transition-colors ${
                            activeGuideCol === 'E'
                              ? 'bg-amber-500 text-white'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                          }`}
                          title="Klik untuk panduan Kolom E (Kelas)"
                        >
                          <span className="inline-flex items-center gap-1">
                            E <HelpCircle className="w-3 h-3" />
                          </span>
                        </th>
                        <th
                          onMouseEnter={() => setActiveGuideCol('F')}
                          onClick={() => setActiveGuideCol('F')}
                          className={`px-2.5 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-bold cursor-pointer transition-colors ${
                            activeGuideCol === 'F'
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                          }`}
                          title="Klik untuk panduan Kolom F (Nama)"
                        >
                          <span className="inline-flex items-center gap-1">
                            F <HelpCircle className="w-3 h-3" />
                          </span>
                        </th>
                        <th
                          onMouseEnter={() => setActiveGuideCol('G')}
                          onClick={() => setActiveGuideCol('G')}
                          className={`px-2.5 py-1.5 text-center font-bold cursor-pointer transition-colors ${
                            activeGuideCol === 'G'
                              ? 'bg-rose-600 text-white'
                              : 'bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                          }`}
                          title="Klik untuk penjelasan Kolom G (Nilai kosong)"
                        >
                          <span className="inline-flex items-center gap-1">
                            G <Info className="w-3 h-3" />
                          </span>
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-sans">
                      {/* Row 1: Header row */}
                      <tr className="bg-slate-50/90 dark:bg-slate-900 font-bold text-slate-800 dark:text-slate-200">
                        <td className="px-2 py-1.5 text-center bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-700 font-mono text-[10px] text-slate-500">
                          1
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 text-slate-400">
                          Timestamp
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 text-slate-400">
                          Status
                        </td>
                        <td
                          onClick={() => setActiveGuideCol('C')}
                          className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                            activeGuideCol === 'C'
                              ? 'bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200'
                              : ''
                          }`}
                        >
                          Nilai
                        </td>
                        <td
                          onClick={() => setActiveGuideCol('D')}
                          className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                            activeGuideCol === 'D'
                              ? 'bg-violet-100/80 dark:bg-violet-950/60 text-violet-900 dark:text-violet-200'
                              : ''
                          }`}
                        >
                          Materi
                        </td>
                        <td
                          onClick={() => setActiveGuideCol('E')}
                          className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                            activeGuideCol === 'E'
                              ? 'bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                              : ''
                          }`}
                        >
                          Kelas
                        </td>
                        <td
                          onClick={() => setActiveGuideCol('F')}
                          className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                            activeGuideCol === 'F'
                              ? 'bg-blue-100/80 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200'
                              : ''
                          }`}
                        >
                          Nama
                        </td>
                        <td
                          onClick={() => setActiveGuideCol('G')}
                          className={`px-2.5 py-1.5 cursor-pointer text-slate-400 ${
                            activeGuideCol === 'G' ? 'bg-rose-100/70 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200' : ''
                          }`}
                        >
                          Nilai (kosong)
                        </td>
                      </tr>

                      {/* Sample Data Rows */}
                      {[
                        { row: 228, score: '80', topic: 'TP 1', cls: 'XI-1', name: 'Aditya Pratama' },
                        { row: 229, score: '82', topic: 'TP 1', cls: 'XI-1', name: 'Alya Syahrani Putri' },
                        { row: 230, score: '86', topic: 'TP 1', cls: 'XI-1', name: 'Bagas Wicaksono' },
                      ].map((item) => (
                        <tr key={item.row} className="text-slate-700 dark:text-slate-300">
                          <td className="px-2 py-1.5 text-center bg-slate-100 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-700 font-mono text-[10px] text-slate-500">
                            {item.row}
                          </td>
                          <td className="px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 text-slate-300 dark:text-slate-600">
                            —
                          </td>
                          <td className="px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 text-slate-300 dark:text-slate-600">
                            —
                          </td>
                          <td
                            onClick={() => setActiveGuideCol('C')}
                            className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 text-right font-mono font-semibold cursor-pointer ${
                              activeGuideCol === 'C' ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300' : ''
                            }`}
                          >
                            {item.score}
                          </td>
                          <td
                            onClick={() => setActiveGuideCol('D')}
                            className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                              activeGuideCol === 'D' ? 'bg-violet-50/70 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 font-semibold' : ''
                            }`}
                          >
                            {item.topic}
                          </td>
                          <td
                            onClick={() => setActiveGuideCol('E')}
                            className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                              activeGuideCol === 'E' ? 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 font-semibold' : ''
                            }`}
                          >
                            {item.cls}
                          </td>
                          <td
                            onClick={() => setActiveGuideCol('F')}
                            className={`px-2.5 py-1.5 border-r border-slate-200 dark:border-slate-800 cursor-pointer ${
                              activeGuideCol === 'F' ? 'bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200 font-semibold' : ''
                            }`}
                          >
                            {item.name}
                          </td>
                          <td
                            onClick={() => setActiveGuideCol('G')}
                            className={`px-2.5 py-1.5 text-slate-300 dark:text-slate-600 cursor-pointer ${
                              activeGuideCol === 'G' ? 'bg-rose-50/60 dark:bg-rose-950/30' : ''
                            }`}
                          >
                            —
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Bottom Sheet Tab Strip */}
                <div className="bg-slate-100 dark:bg-slate-800/90 border-t border-slate-300 dark:border-slate-700 px-3 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400 mr-1 font-medium">Tab Sheet:</span>
                  <span className="px-2.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400 line-through">
                    Pengaturan
                  </span>
                  <span className="px-2.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400">
                    Datasiswa
                  </span>
                  <span className="px-2.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400">
                    Soal
                  </span>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveGuideCol('TAB')}
                    onClick={() => setActiveGuideCol('TAB')}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-bold border transition-colors cursor-pointer ${
                      activeGuideCol === 'TAB'
                        ? 'bg-teal-600 text-white border-teal-700'
                        : 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    Jawaban
                    <CheckCircle2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Checklist Cards with Click/Hover Tooltips */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  id: 'share',
                  title: '1. Pengaturan Berbagi Link Google Sheets',
                  highlight: 'Siapa saja yang memiliki link (Pelihat)',
                  tooltip:
                    'Di Google Spreadsheet klik tombol "Bagikan" (kanan atas) → Ubah Akses Umum menjadi "Siapa saja yang memiliki link" dengan peran "Pelihat / Viewer", lalu salin URL-nya.',
                },
                {
                  id: 'mapping',
                  title: '2. Cara Pilih Kolom Nama, Kelas & Nilai',
                  highlight: 'Sesuai huruf kolom (Kolom A, B, C, ...)',
                  tooltip:
                    'Setelah menekan "Ambil Data Nilai", periksa panel pemetaan. Pastikan "Kolom Nama Murid" menunjuk ke Kolom Nama (mis. F), "Kolom Kelas" ke Kolom Kelas (mis. E), dan "Kolom Nilai" ke Kolom Nilai yang berisi angka (mis. C).',
                },
                {
                  id: 'materi',
                  title: '3. Filter Otomatis Materi / TP / STS / SAS',
                  highlight: 'Cocokkan Kolom Materi/TP (mis. TP 1)',
                  tooltip:
                    'Jika satu tab Jawaban berisi gabungan TP 1, TP 2, STS, dan SAS, arahkan "Kolom Materi / TP" ke kolom Materi (mis. D). Sistem otomatis memilih baris sesuai TP yang sedang Anda buka.',
                },
                {
                  id: 'duplicate',
                  title: '4. Penanganan Nama Siswa Ganda (Remedial)',
                  highlight: 'Nilai paling besar otomatis dipilih',
                  tooltip:
                    'Jika satu siswa mengerjakan lebih dari satu kali pada materi yang sama, aplikasi membandingkan seluruh baris siswa tersebut dan memasukkan skor tertinggi ke daftar nilai.',
                },
              ].map((rule) => {
                const isOpenTip = activeRuleTooltip === rule.id;
                return (
                  <div
                    key={rule.id}
                    className="relative p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-white">{rule.title}</div>
                        <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                          {rule.highlight}
                        </div>
                      </div>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveRuleTooltip(rule.id)}
                        onMouseLeave={() => setActiveRuleTooltip((prev) => (prev === rule.id ? null : prev))}
                        onClick={() => setActiveRuleTooltip((prev) => (prev === rule.id ? null : rule.id))}
                        aria-label={`Tooltip ${rule.title}`}
                        className={`p-1 rounded-md border transition-colors shrink-0 cursor-pointer ${
                          isOpenTip
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-blue-600'
                        }`}
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {isOpenTip ? (
                      <div className="mt-1.5 p-2.5 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-100 text-[11px] leading-relaxed border border-slate-700 shadow-sm">
                        {rule.tooltip}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {rule.tooltip}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Code Modal */}
      <Modal
        isOpen={isCodeModalOpen}
        onClose={() => setIsCodeModalOpen(false)}
        title="Kode Lengkap Google Apps Script (Code.gs)"
        maxWidth="4xl"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-600">
              Salin seluruh kode di bawah dan tempelkan ke editor Google Apps Script Anda.
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedCode ? 'Tersalin ke Clipboard!' : 'Salin Seluruh Kode'}
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto bg-slate-900 text-slate-200 p-4 rounded-lg font-mono text-xs border border-slate-800">
            <pre className="whitespace-pre">{GOOGLE_APPS_SCRIPT_CODE}</pre>
          </div>
        </div>
      </Modal>
    </div>
  );
};
