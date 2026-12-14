import React, { useMemo, useState } from 'react';
import {
  doc,
  increment,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BookOpen,
  Calendar,
  MapPin,
  Plus,
  QrCode,
  Sparkles,
  Users,
  Video,
  CheckCircle2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  authFetch,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import { t } from '../i18n/translations.ts';
import { GoogleClassroomCard } from './GoogleClassroomCard.tsx';
import {
  isAdminUser,
  isStaffOrAdminUser,
  type Community,
  type EventRegistration,
  type Group,
  type IpsfEvent,
  type Language,
  type NotifyFn,
  type OrgUnit,
  type UserProfile,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  events: IpsfEvent[];
  registrations: EventRegistration[];
  orgUnits: OrgUnit[];
  communities: Community[];
  groups: Group[];
  userProfile: UserProfile;
  onConnectWorkspace: () => Promise<boolean>;
  onNotify: NotifyFn;
}

export const EventsView: React.FC<Props> = ({
  lang,
  events,
  registrations,
  orgUnits,
  communities,
  groups,
  userProfile,
  onConnectWorkspace,
  onNotify,
}) => {
  const [modeFilter, setModeFilter] = useState<'all' | 'in_person' | 'online' | 'hybrid'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descAr, setDescAr] = useState('');
  const [descEn, setDescEn] = useState('');
  const [mode, setMode] = useState<'in_person' | 'online' | 'hybrid'>('in_person');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState(60);
  const [hoursValue, setHoursValue] = useState(4);
  const [branchId, setBranchId] = useState(userProfile.orgBranchId || '');
  const [deptId, setDeptId] = useState(userProfile.orgDepartmentId || '');
  const [startAt, setStartAt] = useState('2026-12-28T10:00');
  const [createMeetSpace, setCreateMeetSpace] = useState(false);
  const [confirmMeetCreate, setConfirmMeetCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedClassroomEventId, setExpandedClassroomEventId] = useState<string | null>(null);

  const [qrModal, setQrModal] = useState<{
    event: IpsfEvent;
    qrDataUrl: string;
    regId?: string;
  } | null>(null);
  const [qrInputCode, setQrInputCode] = useState('');
  const [aiAdvice, setAiAdvice] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const canCreate = isStaffOrAdminUser(userProfile);
  const isAdmin = isAdminUser(userProfile);

  const branchOptions = useMemo(() => {
    if (communities.length > 0) {
      return communities.map((c) => ({ id: c.id, label: c.name }));
    }
    return orgUnits
      .filter((u) => u.type === 'branch')
      .map((u) => ({ id: u.id, label: lang === 'ar' ? u.nameAr : u.nameEn }));
  }, [communities, orgUnits, lang]);

  const groupOptions = useMemo(() => {
    if (groups.length > 0) {
      return groups
        .filter((g) => !branchId || g.community_id === branchId)
        .map((g) => ({ id: g.id, label: g.name }));
    }
    return orgUnits
      .filter((u) => u.type === 'department')
      .map((u) => ({ id: u.id, label: lang === 'ar' ? u.nameAr : u.nameEn }));
  }, [groups, orgUnits, branchId, lang]);

  const filteredEvents = useMemo(
    () =>
      events.filter((ev) => {
        if (modeFilter !== 'all' && ev.mode !== modeFilter) return false;
        return true;
      }),
    [events, modeFilter],
  );

  const myRegistrationsByEvent = useMemo(() => {
    const map = new Map<string, EventRegistration>();
    registrations
      .filter((r) => r.userId === userProfile.uid)
      .forEach((r) => map.set(r.eventId, r));
    return map;
  }, [registrations, userProfile.uid]);

  const executeCreateEvent = async () => {
    if (!titleAr.trim() || !titleEn.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    const id = `evt-${Date.now()}`;
    const selectedBranch = branchId || branchOptions[0]?.id || 'comm-mena';
    const qrCode = `IPSF-QR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    try {
      let meetUri = '';
      let meetSpaceName = '';
      if (createMeetSpace && (mode === 'online' || mode === 'hybrid')) {
        if (!getGoogleAccessToken()) {
          await onConnectWorkspace();
        }
        const meetRes = await authFetch(
          '/api/meet/spaces',
          {
            method: 'POST',
            body: JSON.stringify({ accessType: 'TRUSTED' }),
          },
          true,
        );
        const meetData = await meetRes.json();
        if (!meetRes.ok) {
          throw new Error(meetData.error || 'Could not create Google Meet space.');
        }
        meetUri = meetData.meetingUri || '';
        meetSpaceName = meetData.name || '';
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'events', id), {
        id,
        titleAr: titleAr.trim().slice(0, 200),
        titleEn: titleEn.trim().slice(0, 200),
        descriptionAr: descAr.trim().slice(0, 2000),
        descriptionEn: descEn.trim().slice(0, 2000),
        mode,
        location: location.trim().slice(0, 240) || (meetUri ? 'Google Meet' : 'Regional Hub'),
        meetUri,
        meetSpaceName,
        google_classroom_id: '',
        google_classroom_link: '',
        capacity: Math.max(1, Number(capacity) || 50),
        registeredCount: 0,
        orgBranchId: selectedBranch,
        orgDepartmentId: deptId,
        orgSectionId: userProfile.orgSectionId || '',
        qrCheckInCode: qrCode,
        startAt,
        endAt: startAt,
        hoursValue: Math.max(0.5, Number(hoursValue) || 2),
        status: 'upcoming',
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (meetUri) {
        const roomId = `room-${Date.now()}`;
        batch.set(doc(db, 'meetingRooms', roomId), {
          id: roomId,
          titleAr: titleAr.trim().slice(0, 200),
          titleEn: titleEn.trim().slice(0, 200),
          meetUri,
          meetSpaceName,
          meetingCode: meetUri.split('/').pop() || '',
          accessType: 'TRUSTED',
          waitingRoomEnabled: true,
          passcodeHash: '',
          orgBranchId: selectedBranch,
          orgDepartmentId: deptId,
          hostUid: userProfile.uid,
          hostName: userProfile.displayName,
          status: 'scheduled',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setTitleAr('');
      setTitleEn('');
      setDescAr('');
      setDescEn('');
      setLocation('');
      setShowCreate(false);
      setConfirmMeetCreate(false);
      onNotify(
        'success',
        lang === 'ar' ? 'تم إنشاء الفعالية التدريبية بنجاح.' : 'Event created successfully.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create event.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (createMeetSpace && (mode === 'online' || mode === 'hybrid')) {
      setConfirmMeetCreate(true);
      return;
    }
    void executeCreateEvent();
  };

  const handleRegister = async (ev: IpsfEvent) => {
    if (ev.registeredCount >= ev.capacity) return;
    setErrorMsg(null);
    const regId = `reg-${ev.id}-${userProfile.uid}`.slice(0, 120);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'registrations', regId), {
        id: regId,
        eventId: ev.id,
        eventTitle: lang === 'ar' ? ev.titleAr : ev.titleEn,
        userId: userProfile.uid,
        userName: userProfile.displayName,
        orgBranchId: ev.orgBranchId,
        orgDepartmentId: ev.orgDepartmentId || '',
        orgSectionId: ev.orgSectionId || '',
        status: 'registered',
        hoursLogged: ev.hoursValue,
        hoursStatus: 'pending',
        qrVerified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'events', ev.id), {
        registeredCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      onNotify(
        'success',
        lang === 'ar' ? 'تم تسجيلك في الفعالية بنجاح.' : 'Registered for event.',
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `registrations/${regId}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Registration failed.');
      }
    }
  };

  const openQrModal = async (ev: IpsfEvent, regId?: string) => {
    const payload = JSON.stringify({
      eventId: ev.id,
      code: ev.qrCheckInCode,
      regId: regId || 'supervisor-pass',
    });
    const url = await QRCode.toDataURL(payload, { width: 220, margin: 1 });
    setQrInputCode('');
    setQrModal({ event: ev, qrDataUrl: url, regId });
  };

  const handleVerifyCheckIn = async () => {
    if (!qrModal || !qrModal.regId) return;
    if (qrInputCode.trim().toUpperCase() !== qrModal.event.qrCheckInCode.toUpperCase()) {
      setErrorMsg(
        lang === 'ar'
          ? 'رمز التحقق غير مطابق لرمز الفعالية.'
          : 'Check-in code does not match this event QR token.',
      );
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'registrations', qrModal.regId), {
        status: 'checked_in',
        qrVerified: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setQrModal(null);
      setErrorMsg(null);
      onNotify('success', lang === 'ar' ? 'تم تأكيد الحضور برمز QR.' : 'QR Check-in verified.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${qrModal.regId}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Check-in failed.');
      }
    }
  };

  const handleRecommendEvents = async () => {
    setAiLoading(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/gemini/analyze', {
        method: 'POST',
        body: JSON.stringify({
          task: 'event_recommendations',
          language: lang,
          payload: {
            volunteerRole: userProfile.role,
            branch: userProfile.orgBranchId || 'Global',
            skills: userProfile.skills || ['Logistics', 'Training', 'Relief'],
            events: events.slice(0, 10).map((e) => ({
              id: e.id,
              title: lang === 'ar' ? e.titleAr : e.titleEn,
              mode: e.mode,
              hoursValue: e.hoursValue,
              branch: e.orgBranchId,
            })),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to get AI recommendations.');
      setAiAdvice(data.result || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recommendation request failed.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['all', 'in_person', 'online', 'hybrid'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeFilter(m)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                modeFilter === m
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {m === 'all'
                ? lang === 'ar'
                  ? 'الكل'
                  : 'All'
                : m === 'in_person'
                  ? lang === 'ar'
                    ? 'حضوري'
                    : 'In-Person'
                  : m === 'online'
                    ? lang === 'ar'
                      ? 'عن بُعد'
                      : 'Online'
                    : lang === 'ar'
                      ? 'هجين'
                      : 'Hybrid'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleRecommendEvents()}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {aiLoading
                ? t(lang, 'analyzing')
                : lang === 'ar'
                  ? 'ترشيح فعاليات بـ Gemini'
                  : 'Smart Match (Gemini)'}
            </span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'createEvent')}</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {aiAdvice && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-700 dark:text-teal-400">
              <Sparkles className="w-4 h-4" />
              <span>
                {lang === 'ar' ? 'ترشيحات Gemini الذكية لك' : 'Gemini Personalized Event Matches'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAiAdvice('')}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
            {aiAdvice}
          </p>
        </div>
      )}

      {/* Create Event Form */}
      {showCreate && canCreate && (
        <form
          onSubmit={handleFormSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'createEvent')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان الفعالية بالعربية' : 'Event Title (Arabic)'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="text"
              required
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان الفعالية بالإنجليزية' : 'Event Title (English)'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <textarea
              value={descAr}
              onChange={(e) => setDescAr(e.target.value)}
              placeholder={lang === 'ar' ? 'الوصف بالعربية' : 'Description (Arabic)'}
              rows={2}
              className="p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <textarea
              value={descEn}
              onChange={(e) => setDescEn(e.target.value)}
              placeholder={lang === 'ar' ? 'الوصف بالإنجليزية' : 'Description (English)'}
              rows={2}
              className="p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'in_person' | 'online' | 'hybrid')}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="in_person">{lang === 'ar' ? 'فعالية حضورية' : 'In-Person'}</option>
              <option value="online">{lang === 'ar' ? 'عن بُعد (رقمي)' : 'Online'}</option>
              <option value="hybrid">{lang === 'ar' ? 'هجين' : 'Hybrid'}</option>
            </select>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={lang === 'ar' ? 'الموقع أو المركز' : 'Location / Hub'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">{lang === 'ar' ? 'اختر الفرع (المجتمع)' : 'Select Branch'}</option>
              {branchOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
            <select
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">{lang === 'ar' ? 'اختر الدائرة / المجموعة (اختياري)' : 'Group (Optional)'}</option>
              {groupOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              placeholder={lang === 'ar' ? 'السعة الاستيعابية' : 'Capacity'}
              className="h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={hoursValue}
              onChange={(e) => setHoursValue(Number(e.target.value))}
              placeholder={lang === 'ar' ? 'عدد الساعات المعتمدة' : 'Service Hours'}
              className="h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              className="h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            {(mode === 'online' || mode === 'hybrid') && (
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createMeetSpace}
                  onChange={(e) => setCreateMeetSpace(e.target.checked)}
                  className="w-4 h-4 accent-teal-700"
                />
                <span>
                  {lang === 'ar'
                    ? 'إنشاء قاعة Google Meet مدمجة تلقائياً'
                    : 'Auto-provision Google Meet space'}
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {submitting ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Confirmation Modal for Google Meet Space Creation */}
      {confirmMeetCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'confirmActionTitle')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {lang === 'ar'
                ? `سيتم إنشاء قاعة Google Meet جديدة في حسابك وربطها بفعالية "${titleAr}". هل ترغب في المتابعة؟`
                : `This will create a new Google Meet conference space in your Workspace account and attach it to "${titleEn}". Proceed?`}
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmMeetCreate(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeCreateEvent()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {submitting ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Events Grid */}
      {filteredEvents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
          {t(lang, 'noData')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredEvents.map((ev, index) => {
            const myReg = myRegistrationsByEvent.get(ev.id);
            const branchObj = branchOptions.find((b) => b.id === ev.orgBranchId);
            const imgPath =
              index % 2 === 0
                ? '/src/assets/images/ipsf_relief_event_1797196982731.jpg'
                : '/src/assets/images/ipsf_training_summit_1797196982549.jpg';
            const classroomExpanded = expandedClassroomEventId === ev.id;

            return (
              <article
                key={ev.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
                    <img
                      src={imgPath}
                      alt={lang === 'ar' ? ev.titleAr : ev.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        {ev.mode === 'in_person'
                          ? lang === 'ar'
                            ? 'حضوري'
                            : 'In-Person'
                          : ev.mode === 'online'
                            ? lang === 'ar'
                              ? 'عن بُعد'
                              : 'Online'
                            : lang === 'ar'
                              ? 'هجين'
                              : 'Hybrid'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{branchObj ? branchObj.label : ev.orgBranchId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                        {ev.hoursValue} h
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {lang === 'ar' ? ev.titleAr : ev.titleEn}
                    </h3>

                    {(ev.descriptionAr || ev.descriptionEn) && (
                      <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">
                        {lang === 'ar' ? ev.descriptionAr : ev.descriptionEn}
                      </p>
                    )}

                    <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{ev.location || 'IPSF Hub'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {ev.registeredCount}/{ev.capacity}
                        </span>
                      </span>
                      {ev.startAt && (
                        <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{ev.startAt.replace('T', ' ')}</span>
                        </span>
                      )}
                    </div>

                    {classroomExpanded && (isAdmin || Boolean(myReg) || Boolean(ev.google_classroom_id)) && (
                      <div className="pt-3">
                        <GoogleClassroomCard
                          lang={lang}
                          entityLabel={lang === 'ar' ? ev.titleAr : ev.titleEn}
                          defaultSectionName={branchObj?.label || 'IPSF Training'}
                          courseId={ev.google_classroom_id}
                          courseLink={ev.google_classroom_link}
                          canManage={isAdmin}
                          onConnectWorkspace={onConnectWorkspace}
                          onNotify={onNotify}
                          onSaveLink={async (clsId, clsLink) => {
                            await updateDoc(doc(db, 'events', ev.id), {
                              google_classroom_id: clsId,
                              google_classroom_link: clsLink,
                              updatedAt: serverTimestamp(),
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {!myReg ? (
                      <button
                        type="button"
                        disabled={ev.registeredCount >= ev.capacity}
                        onClick={() => void handleRegister(ev)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                      >
                        {ev.registeredCount >= ev.capacity
                          ? lang === 'ar'
                            ? 'مكتمل'
                            : 'Full'
                          : t(lang, 'registerEvent')}
                      </button>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {myReg.qrVerified
                              ? lang === 'ar'
                                ? 'تم تأكيد الحضور'
                                : 'Checked In'
                              : t(lang, 'registered')}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void openQrModal(ev, myReg.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>{t(lang, 'qrPass')}</span>
                        </button>
                      </>
                    )}

                    {canCreate && (
                      <button
                        type="button"
                        onClick={() => void openQrModal(ev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'رمز المشرف' : 'Host QR'}</span>
                      </button>
                    )}

                    {(isAdmin || Boolean(myReg) || Boolean(ev.google_classroom_id)) && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedClassroomEventId(classroomExpanded ? null : ev.id)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Classroom</span>
                      </button>
                    )}
                  </div>

                  {ev.meetUri && (
                    <a
                      href={ev.meetUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>{t(lang, 'launchMeet')}</span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* QR Check-In Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'qrPass')}
              </h3>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col items-center p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
              <img
                src={qrModal.qrDataUrl}
                alt="Event QR Code"
                referrerPolicy="no-referrer"
                className="w-44 h-44 object-contain"
              />
              <div className="mt-2 text-xs font-mono-tabular font-bold text-slate-700 dark:text-slate-300">
                {qrModal.event.qrCheckInCode}
              </div>
            </div>

            {qrModal.regId && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'أدخل رمز الفعالية المعروض لدى المشرف لتأكيد حضورك الميداني:'
                    : 'Enter the event QR code shown by the section lead to verify check-in:'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qrInputCode}
                    onChange={(e) => setQrInputCode(e.target.value)}
                    placeholder={qrModal.event.qrCheckInCode}
                    className="flex-1 h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => void handleVerifyCheckIn()}
                    className="px-4 h-10 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    {t(lang, 'verifyQrCheckIn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
