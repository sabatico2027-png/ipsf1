import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ExternalLink, Lock, Plus, RefreshCw, Shield, Video, Users } from 'lucide-react';
import {
  authFetch,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import { t } from '../i18n/translations.ts';
import { isAdminUser, type Language, type MeetingRoom, type OrgUnit, type UserProfile } from '../types/ipsf.ts';

interface Props {
  lang: Language;
  rooms: MeetingRoom[];
  orgUnits: OrgUnit[];
  userProfile: UserProfile;
  hasMeetToken: boolean;
  onReconnectMeet: () => Promise<boolean | void>;
}

type PendingMeetAction =
  | { type: 'create' }
  | { type: 'update_access'; room: MeetingRoom; newAccess: 'TRUSTED' | 'RESTRICTED' | 'OPEN' }
  | { type: 'end'; room: MeetingRoom };

export const MeetingsView: React.FC<Props> = ({
  lang,
  rooms,
  orgUnits,
  userProfile,
  hasMeetToken,
  onReconnectMeet,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [accessType, setAccessType] = useState<'TRUSTED' | 'RESTRICTED' | 'OPEN'>('TRUSTED');
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [branchId, setBranchId] = useState(userProfile.orgBranchId || '');

  const [pendingAction, setPendingAction] = useState<PendingMeetAction | null>(null);
  const [waitingGateRoom, setWaitingGateRoom] = useState<MeetingRoom | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const branches = orgUnits.filter((u) => u.type === 'branch');

  const hashPasscode = (raw: string) => {
    // Lightweight deterministic client check token for waiting room gate
    return raw.trim() ? btoa(unescape(encodeURIComponent(raw.trim()))).slice(0, 64) : '';
  };

  const executePendingMeetAction = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      if (!getGoogleAccessToken()) {
        await onReconnectMeet();
      }

      if (pendingAction.type === 'create') {
        const res = await authFetch(
          '/api/meet/spaces',
          {
            method: 'POST',
            body: JSON.stringify({ accessType }),
          },
          true,
        );
        const space = await res.json();
        if (!res.ok) {
          throw new Error(space.error || 'Failed to create Google Meet space.');
        }

        const roomId = `meet-${Date.now()}`;
        await setDoc(doc(db, 'meetingRooms', roomId), {
          id: roomId,
          titleAr: titleAr.trim().slice(0, 200),
          titleEn: titleEn.trim().slice(0, 200),
          meetUri: space.meetingUri || '',
          meetSpaceName: space.name || '',
          meetingCode: space.meetingCode || '',
          accessType,
          waitingRoomEnabled,
          passcodeHash: hashPasscode(passcode),
          orgBranchId: branchId,
          orgDepartmentId: userProfile.orgDepartmentId || '',
          hostUid: userProfile.uid,
          hostName: userProfile.displayName,
          status: 'live',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setTitleAr('');
        setTitleEn('');
        setPasscode('');
        setShowForm(false);
      } else if (pendingAction.type === 'update_access') {
        const spaceId = (pendingAction.room.meetSpaceName || '').replace(/^spaces\//, '');
        if (spaceId) {
          const res = await authFetch(
            `/api/meet/spaces/${encodeURIComponent(spaceId)}`,
            {
              method: 'PATCH',
              body: JSON.stringify({ accessType: pendingAction.newAccess }),
            },
            true,
          );
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to update Google Meet space.');
        }

        await updateDoc(doc(db, 'meetingRooms', pendingAction.room.id), {
          accessType: pendingAction.newAccess,
          updatedAt: serverTimestamp(),
        });
      } else if (pendingAction.type === 'end') {
        const spaceId = (pendingAction.room.meetSpaceName || '').replace(/^spaces\//, '');
        if (spaceId) {
          const res = await authFetch(
            `/api/meet/spaces/${encodeURIComponent(spaceId)}/end`,
            { method: 'POST', body: JSON.stringify({}) },
            true,
          );
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || 'Failed to end Google Meet conference.');
          }
        }
        await updateDoc(doc(db, 'meetingRooms', pendingAction.room.id), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        });
      }

      setPendingAction(null);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, 'meetingRooms');
      }
      setErrorMsg(err instanceof Error ? err.message : 'Google Meet operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = (room: MeetingRoom) => {
    if (room.waitingRoomEnabled || room.passcodeHash) {
      setPasscodeInput('');
      setErrorMsg(null);
      setWaitingGateRoom(room);
      return;
    }
    window.open(room.meetUri, '_blank', 'noopener,noreferrer');
  };

  const confirmWaitingRoomEntry = () => {
    if (!waitingGateRoom) return;
    if (
      waitingGateRoom.passcodeHash &&
      hashPasscode(passcodeInput) !== waitingGateRoom.passcodeHash
    ) {
      setErrorMsg(
        lang === 'ar' ? 'رمز الدخول الديناميكي غير صحيح.' : 'Incorrect dynamic room passcode.',
      );
      return;
    }
    const targetUri = waitingGateRoom.meetUri;
    setWaitingGateRoom(null);
    window.open(targetUri, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'meetingsNav')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'قاعات مؤتمرات صوتية ومرئية مدمجة عبر Google Meet مع غرف انتظار ورموز مرور ديناميكية.'
              : 'Integrated Google Meet spaces with IPSF waiting room gates, dynamic passcodes, and host moderation.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!hasMeetToken && (
            <button
              type="button"
              onClick={() => void onReconnectMeet()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t(lang, 'reconnectMeet')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t(lang, 'createMeetRoom')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPendingAction({ type: 'create' });
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'createMeetRoom')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان الاجتماع بالعربية' : 'Meeting Title (Arabic)'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="text"
              required
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان الاجتماع بالإنجليزية' : 'Meeting Title (English)'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <select
              value={accessType}
              onChange={(e) =>
                setAccessType(e.target.value as 'TRUSTED' | 'RESTRICTED' | 'OPEN')
              }
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="TRUSTED">
                {lang === 'ar' ? 'TRUSTED - أعضاء المؤسسة الموثوقين' : 'TRUSTED - Organization Members'}
              </option>
              <option value="RESTRICTED">
                {lang === 'ar' ? 'RESTRICTED - بموافقة المضيف فقط' : 'RESTRICTED - Invite & Knock Only'}
              </option>
              <option value="OPEN">
                {lang === 'ar' ? 'OPEN - مفتوح عبر الرابط' : 'OPEN - Anyone with Link'}
              </option>
            </select>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'كلمة مرور ديناميكية للغرفة (اختياري)'
                  : 'Dynamic Room Passcode (Optional)'
              }
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">{lang === 'ar' ? 'كامل الفروع' : 'All Branches'}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'ar' ? b.nameAr : b.nameEn}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={waitingRoomEnabled}
                onChange={(e) => setWaitingRoomEnabled(e.target.checked)}
                className="w-4 h-4 accent-teal-700"
              />
              <span>{t(lang, 'waitingRoomActive')}</span>
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {t(lang, 'createMeetRoom')}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Confirmation Modal for Google Meet Workspace API Mutations */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'confirmActionTitle')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {pendingAction.type === 'create'
                ? lang === 'ar'
                  ? `هل تؤكد إنشاء قاعة Google Meet جديدة باسم "${titleAr}" بإعدادات دخول (${accessType})؟`
                  : `Confirm creating a new Google Meet space "${titleEn}" with access policy ${accessType}?`
                : pendingAction.type === 'update_access'
                  ? lang === 'ar'
                    ? `هل تؤكد تغيير سياسة الدخول لقاعة Google Meet إلى ${pendingAction.newAccess}؟`
                    : `Confirm updating Google Meet access policy to ${pendingAction.newAccess}?`
                  : lang === 'ar'
                    ? 'هل تؤكد إنهاء الجلسة النشطة في Google Meet لجميع المشاركين؟'
                    : 'Confirm ending the active Google Meet conference for all participants?'}
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executePendingMeetAction()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {busy ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Waiting Room & Dynamic Passcode Gate */}
      {waitingGateRoom && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
              <Shield className="w-5 h-5" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'غرفة الانتظار الأمنية' : 'IPSF Secure Waiting Room'}
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {lang === 'ar'
                ? `أنت على وشك الانضمام إلى "${waitingGateRoom.titleAr}" بإشراف ${waitingGateRoom.hostName}. الاتصال محمي بتشفير النقل (DTLS-SRTP).`
                : `You are entering "${waitingGateRoom.titleEn}" hosted by ${waitingGateRoom.hostName}. Connection is transport-encrypted.`}
            </p>
            {waitingGateRoom.passcodeHash && (
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder={
                  lang === 'ar' ? 'أدخل كلمة مرور الغرفة' : 'Enter room passcode'
                }
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            )}
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setWaitingGateRoom(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={confirmWaitingRoomEntry}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t(lang, 'launchMeet')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rooms List */}
      {rooms.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Video className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {rooms.map((room) => {
            const isHostOrAdmin =
              room.hostUid === userProfile.uid || isAdminUser(userProfile);
            return (
              <div
                key={room.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                    {room.meetingCode || 'GOOGLE MEET'}
                  </span>
                  <span>
                    {room.accessType} · {room.status.toUpperCase()}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {lang === 'ar' ? room.titleAr : room.titleEn}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      <span>{room.hostName}</span>
                    </span>
                    {room.waitingRoomEnabled && (
                      <span className="inline-flex items-center gap-1">
                        <Shield className="w-3.5 h-3.5" />
                        <span>{t(lang, 'waitingRoomActive')}</span>
                      </span>
                    )}
                    {room.passcodeHash && (
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'محمية برمز' : 'Passcode'}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={room.status === 'ended'}
                    onClick={() => handleJoinRoom(room)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{t(lang, 'launchMeet')}</span>
                  </button>

                  {isHostOrAdmin && room.status !== 'ended' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAction({
                            type: 'update_access',
                            room,
                            newAccess:
                              room.accessType === 'TRUSTED' ? 'RESTRICTED' : 'TRUSTED',
                          })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                      >
                        {room.accessType === 'TRUSTED'
                          ? lang === 'ar'
                            ? 'تقييد الدخول'
                            : 'Restrict'
                          : lang === 'ar'
                            ? 'فتح للمؤسسة'
                            : 'Set Trusted'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ type: 'end', room })}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                      >
                        {lang === 'ar' ? 'إنهاء' : 'End'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
