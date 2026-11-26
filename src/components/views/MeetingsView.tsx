import React, { useMemo, useRef, useState } from 'react';
import { Paperclip, Plus, Search, Upload, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { uploadFileToDrive } from '../../lib/driveService';
import { connectGoogleDriveOAuth, getDriveAccessToken } from '../../lib/firebase';
import {
  convertMeetingToTask,
  deleteMeeting,
  saveDocumentRecord,
  saveMeeting,
} from '../../lib/firestoreService';
import { getTodayIso } from '../../lib/validation';
import {
  DIVISIONS,
  FIELD_LIMITS,
  getRoleCapabilities,
  type MeetingRecord,
  type MeetingStatus,
  type MeetingType,
  type UserProfile,
} from '../../types/gtms';

interface MeetingsViewProps {
  currentUser: UserProfile;
  meetings: MeetingRecord[];
}

export function MeetingsView({ currentUser, meetings }: MeetingsViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const todayIso = getTodayIso();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MeetingRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MeetingRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [meetingType, setMeetingType] = useState<MeetingType>('Rapat Pleno');
  const [date, setDate] = useState(todayIso);
  const [time, setTime] = useState('09:00 WIB');
  const [locationOrLink, setLocationOrLink] = useState('');
  const [leaderName, setLeaderName] = useState(currentUser.displayName);
  const [attendeesText, setAttendeesText] = useState('');
  const [agenda, setAgenda] = useState('');
  const [minutes, setMinutes] = useState('');
  const [decisions, setDecisions] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [picName, setPicName] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [status, setStatus] = useState<MeetingStatus>('Terjadwal');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter((m) =>
      [
        m.title,
        m.agenda,
        m.minutes,
        m.decisions,
        m.followUp,
        m.picName,
        m.attendees.join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [meetings, search]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setMeetingType('Rapat Pleno');
    setDate(todayIso);
    setTime('09:00 WIB');
    setLocationOrLink('Ruang Rapat Pusat');
    setLeaderName(currentUser.displayName);
    setAttendeesText('');
    setAgenda('');
    setMinutes('');
    setDecisions('');
    setFollowUp('');
    setPicName(currentUser.displayName);
    setFollowUpDate('');
    setDocumentUrl('');
    setStatus('Terjadwal');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (m: MeetingRecord) => {
    setEditing(m);
    setTitle(m.title);
    setMeetingType(m.meetingType);
    setDate(m.date);
    setTime(m.time);
    setLocationOrLink(m.locationOrLink);
    setLeaderName(m.leaderName);
    setAttendeesText(m.attendees.join(', '));
    setAgenda(m.agenda);
    setMinutes(m.minutes);
    setDecisions(m.decisions);
    setFollowUp(m.followUp || '');
    setPicName(m.picName || '');
    setFollowUpDate(m.followUpDate || '');
    setDocumentUrl(m.documentUrl || '');
    setStatus(m.status);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleDriveUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDrive(true);
    setErrorMsg(null);
    try {
      const token = getDriveAccessToken() || (await connectGoogleDriveOAuth());
      const uploaded = await uploadFileToDrive(token, file);
      if (uploaded.webViewLink) setDocumentUrl(uploaded.webViewLink);
      await saveDocumentRecord(
        {
          title: `Notula: ${title || file.name}`,
          category: 'Notulensi',
          division: DIVISIONS[0],
          description: `Dokumen notula rapat tanggal ${date || todayIso}`,
          fileName: uploaded.name,
          mimeType: uploaded.mimeType,
          fileSize: Number(uploaded.size) || file.size,
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink || '',
        },
        currentUser
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah notula ke Drive.');
    } finally {
      setUploadingDrive(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const attendees = attendeesText
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await saveMeeting(
        {
          id: editing?.id,
          title,
          meetingType,
          date,
          time,
          locationOrLink,
          leaderName,
          attendees,
          agenda,
          minutes,
          decisions,
          followUp,
          picName,
          followUpDate,
          documentUrl,
          convertedTaskId: editing?.convertedTaskId || '',
          status,
        },
        currentUser
      );
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan rapat.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (m: MeetingRecord) => {
    if (m.convertedTaskId || !caps.canWriteOperational) return;
    setConvertingId(m.id);
    try {
      await convertMeetingToTask(m, currentUser);
    } finally {
      setConvertingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteMeeting(confirmDelete, currentUser);
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Rapat dan Notula</h1>
      </div>

      {/* Toolbar matching Screenshot 9 */}
      <div className="flex flex-wrap items-center gap-3">
        {caps.canWriteOperational && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catat rapat</span>
          </button>
        )}
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari rapat, peserta, pembahasan..."
            className="w-full pl-9 pr-3 py-2 text-sm gtms-surface-alt border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#22c55e]"
          />
        </div>
      </div>

      {/* Rich Meeting Cards matching Screenshot 9 */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="gtms-surface border rounded-xl p-8 text-center text-xs text-[var(--text-muted)]">
            Belum ada catatan rapat & notula.
          </div>
        ) : (
          filtered.map((m) => {
            const canEdit =
              caps.canCreateProgramOrDirective ||
              (caps.canWriteOperational && m.status !== 'Selesai' && m.status !== 'Dibatalkan');
            const alreadyTask = Boolean(m.convertedTaskId);

            return (
              <article key={m.id} className="gtms-surface border rounded-xl p-5 space-y-2.5">
                <div className="text-sm font-semibold">
                  <span>{m.title}</span>
                  <span className="text-[var(--text-muted)] font-normal mx-1.5">·</span>
                  <span className="font-mono-tabular text-xs font-normal text-[var(--text-secondary)]">
                    {m.date || '—'}
                  </span>
                </div>

                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  <span className="font-semibold text-[var(--text-primary)]">Peserta:</span>{' '}
                  {m.attendees.length > 0
                    ? m.attendees.map((a, i) => `${i + 1}. ${a}`).join(' ')
                    : '—'}
                </div>

                <div className="text-xs leading-relaxed">
                  <span className="font-semibold">Agenda:</span>{' '}
                  <span className="text-[var(--text-secondary)] whitespace-pre-line">
                    {m.agenda || '—'}
                  </span>
                </div>

                <div className="text-xs leading-relaxed">
                  <span className="font-semibold">Pembahasan:</span>{' '}
                  <span className="text-[var(--text-secondary)] whitespace-pre-line">
                    {m.minutes || ''}
                  </span>
                </div>

                <div className="text-xs leading-relaxed">
                  <span className="font-semibold">Keputusan:</span>{' '}
                  <span className="text-[var(--text-secondary)] whitespace-pre-line">
                    {m.decisions || ''}
                  </span>
                </div>

                <div className="text-xs pt-1">
                  <span className="font-semibold">Tindak lanjut:</span>{' '}
                  <span className="text-[var(--text-secondary)]">
                    {m.followUp || ''} · PIC {m.picName || '—'} · {m.followUpDate || '—'}
                  </span>
                </div>

                <div className="text-xs">
                  <span className="font-semibold">Tautan dokumen:</span>{' '}
                  {m.documentUrl ? (
                    <a
                      href={m.documentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#60a5fa] hover:underline ml-1"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Buka dokumen Drive</span>
                    </a>
                  ) : (
                    <span className="text-[var(--text-muted)] ml-1">—</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {caps.canWriteOperational && (
                    <button
                      type="button"
                      disabled={alreadyTask || convertingId === m.id}
                      onClick={() => handleConvert(m)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                        alreadyTask
                          ? 'border-[#22c55e]/30 text-[#22c55e]/70 cursor-default'
                          : 'border-[#22c55e]/70 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer'
                      }`}
                    >
                      {convertingId === m.id
                        ? 'Memproses...'
                        : alreadyTask
                          ? 'Sudah jadi tugas'
                          : 'Jadikan tugas'}
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEdit(m)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
                    >
                      Ubah
                    </button>
                  )}
                  {caps.canDeleteProgramOrDirective && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(m)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Modal Form */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl gtms-surface border rounded-xl p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#22c55e]">
                {editing ? 'Ubah Catatan Rapat' : 'Catat Rapat & Notula'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Judul / Topik Rapat</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={FIELD_LIMITS.programTitle}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Jenis Rapat</label>
                  <select
                    value={meetingType}
                    onChange={(e) => setMeetingType(e.target.value as MeetingType)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Rapat Pleno">Rapat Pleno</option>
                    <option value="Rapat Harian">Rapat Harian</option>
                    <option value="Koordinasi Divisi">Koordinasi Divisi</option>
                    <option value="Evaluasi Khusus">Evaluasi Khusus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Waktu</label>
                  <input
                    type="text"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as MeetingStatus)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Terjadwal">Terjadwal</option>
                    <option value="Berlangsung">Berlangsung</option>
                    <option value="Selesai">Selesai</option>
                    <option value="Dibatalkan">Dibatalkan</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Lokasi / Tautan</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.locationOrLink}
                    value={locationOrLink}
                    onChange={(e) => setLocationOrLink(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Pimpinan Rapat</label>
                  <input
                    type="text"
                    required
                    value={leaderName}
                    onChange={(e) => setLeaderName(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Peserta (pisahkan dengan koma atau baris baru)</label>
                <textarea
                  rows={2}
                  value={attendeesText}
                  onChange={(e) => setAttendeesText(e.target.value)}
                  placeholder="Ketua Umum, Sekretaris Umum, Waketum Tata Kelola..."
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Agenda</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.description}
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Pembahasan</label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.minutes}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Keputusan</label>
                  <textarea
                    rows={3}
                    maxLength={FIELD_LIMITS.decisions}
                    value={decisions}
                    onChange={(e) => setDecisions(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tindak Lanjut</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.followUp}
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">PIC Tindak Lanjut</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.displayName}
                    value={picName}
                    onChange={(e) => setPicName(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tenggat Tindak Lanjut</label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Tautan Dokumen Notula (Drive)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    maxLength={FIELD_LIMITS.driveWebViewLink}
                    value={documentUrl}
                    onChange={(e) => setDocumentUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="flex-1 px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleDriveUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingDrive}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDrive ? 'Mengunggah...' : 'Unggah Drive'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium gtms-surface-alt border rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Rapat'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Rapat & Notula"
        description={`Yakin ingin menghapus catatan rapat "${confirmDelete?.title}" dari Firestore?`}
        confirmLabel="Hapus Rapat"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
