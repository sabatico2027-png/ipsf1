import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  FileText,
  Megaphone,
  FolderOpen,
} from 'lucide-react';
import { authFetch, getGoogleAccessToken } from '../lib/firebase.ts';
import { t } from '../i18n/translations.ts';
import type {
  ClassroomCourse,
  ClassroomDetails,
  Language,
  NotifyFn,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  entityLabel: string;
  defaultSectionName?: string;
  courseId?: string;
  courseLink?: string;
  canManage: boolean;
  onSaveLink: (classroomId: string, classroomLink: string) => Promise<void>;
  onConnectWorkspace: () => Promise<boolean>;
  onNotify: NotifyFn;
}

export const GoogleClassroomCard: React.FC<Props> = ({
  lang,
  entityLabel,
  defaultSectionName = 'IPSF',
  courseId,
  courseLink,
  canManage,
  onSaveLink,
  onConnectWorkspace,
  onNotify,
}) => {
  const [hasToken, setHasToken] = useState(Boolean(getGoogleAccessToken()));
  const [details, setDetails] = useState<ClassroomDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [availableCourses, setAvailableCourses] = useState<ClassroomCourse[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showCreateConfirm, setShowCreateConfirm] = useState(false);
  const [manualCourseId, setManualCourseId] = useState('');
  const [manualCourseLink, setManualCourseLink] = useState('');
  const [newCourseName, setNewCourseName] = useState(entityLabel);
  const [newCourseSection, setNewCourseSection] = useState(defaultSectionName);
  const [newAnnouncement, setNewAnnouncement] = useState('');
  const [confirmAnnounce, setConfirmAnnounce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNewCourseName(entityLabel);
  }, [entityLabel]);

  const ensureWorkspaceToken = async (): Promise<boolean> => {
    if (getGoogleAccessToken()) {
      setHasToken(true);
      return true;
    }
    const connected = await onConnectWorkspace();
    setHasToken(connected);
    return connected;
  };

  const loadCourseDetails = async () => {
    if (!courseId) return;
    setLoadingDetails(true);
    setErrorMsg(null);
    try {
      const ok = await ensureWorkspaceToken();
      if (!ok) return;
      const res = await authFetch(
        `/api/classroom/courses/${encodeURIComponent(courseId)}/details`,
        {},
        true,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch Classroom details.');
      }
      setDetails(data as ClassroomDetails);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Classroom stream.');
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (courseId && getGoogleAccessToken()) {
      void loadCourseDetails();
    } else {
      setDetails(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const handleLoadCourses = async () => {
    setLoadingCourses(true);
    setErrorMsg(null);
    try {
      const ok = await ensureWorkspaceToken();
      if (!ok) return;
      const res = await authFetch('/api/classroom/courses', {}, true);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to list Classroom courses.');
      setAvailableCourses(data.courses || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load courses.');
    } finally {
      setLoadingCourses(false);
    }
  };

  const handleCreateClassroom = async () => {
    if (!newCourseName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const ok = await ensureWorkspaceToken();
      if (!ok) return;
      const res = await authFetch(
        '/api/classroom/courses',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newCourseName.trim(),
            section: newCourseSection.trim(),
            descriptionHeading: entityLabel,
            room: 'IPSF Platform',
          }),
        },
        true,
      );
      const created = (await res.json()) as ClassroomCourse & { error?: string };
      if (!res.ok) throw new Error(created.error || 'Failed to create Google Classroom.');
      await onSaveLink(created.id, created.alternateLink || `https://classroom.google.com/c/${created.id}`);
      setShowCreateConfirm(false);
      onNotify(
        'success',
        lang === 'ar'
          ? `تم إنشاء فصل Google Classroom "${created.name}" وربطه بنجاح.`
          : `Google Classroom "${created.name}" created and linked.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create Classroom.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectExistingCourse = async (course: ClassroomCourse) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onSaveLink(
        course.id,
        course.alternateLink || `https://classroom.google.com/c/${course.id}`,
      );
      setShowLinkModal(false);
      onNotify(
        'success',
        lang === 'ar'
          ? `تم ربط فصل Google Classroom "${course.name}" بنجاح.`
          : `Linked Google Classroom "${course.name}".`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to link course.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCourseId.trim() && !manualCourseLink.trim()) return;
    setBusy(true);
    try {
      const idVal = manualCourseId.trim() || `cls-${Date.now()}`;
      const linkVal =
        manualCourseLink.trim() || `https://classroom.google.com/c/${encodeURIComponent(idVal)}`;
      await onSaveLink(idVal, linkVal);
      setShowLinkModal(false);
      setManualCourseId('');
      setManualCourseLink('');
      onNotify(
        'success',
        lang === 'ar' ? 'تم حفظ رابط Google Classroom بنجاح.' : 'Google Classroom link saved.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePostAnnouncement = async () => {
    if (!courseId || !newAnnouncement.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const ok = await ensureWorkspaceToken();
      if (!ok) return;
      const res = await authFetch(
        `/api/classroom/courses/${encodeURIComponent(courseId)}/announcements`,
        {
          method: 'POST',
          body: JSON.stringify({ text: newAnnouncement.trim() }),
        },
        true,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish announcement.');
      setNewAnnouncement('');
      setConfirmAnnounce(false);
      onNotify(
        'success',
        lang === 'ar'
          ? 'تم نشر الإعلان في Google Classroom.'
          : 'Announcement published to Google Classroom.',
      );
      await loadCourseDetails();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Announcement failed.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Google Classroom
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {courseId
                ? lang === 'ar'
                  ? `معرّف الفصل: ${courseId}`
                  : `Course ID: ${courseId}`
                : lang === 'ar'
                  ? 'غير مرتبط بفصل دراسي بعد'
                  : 'No Classroom course linked yet'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {courseLink && (
            <a
              href={courseLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'فتح الفصل' : 'Open Classroom'}</span>
            </a>
          )}

          {courseId && (
            <button
              type="button"
              disabled={loadingDetails}
              onClick={() => void loadCourseDetails()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDetails ? 'animate-spin' : ''}`} />
              <span>
                {hasToken
                  ? lang === 'ar'
                    ? 'تحديث الواجبات والمواد'
                    : 'Sync Stream'
                  : lang === 'ar'
                    ? 'عرض الواجبات والمواد'
                    : 'Load Classroom'}
              </span>
            </button>
          )}

          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setShowCreateConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إنشاء فصل Classroom' : 'Create Classroom'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLinkModal((s) => !s);
                  if (!showLinkModal && getGoogleAccessToken()) {
                    void handleLoadCourses();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'ربط فصل حالي' : 'Link Existing'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Link Existing Course Panel */}
      {showLinkModal && canManage && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'اختر من فصول Google Classroom الخاصة بك' : 'Select from your Google Classroom courses'}
            </span>
            <button
              type="button"
              onClick={() => void handleLoadCourses()}
              disabled={loadingCourses}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              {loadingCourses
                ? t(lang, 'loading')
                : lang === 'ar'
                  ? 'جلب الفصول من حساب Google'
                  : 'Fetch Google Courses'}
            </button>
          </div>

          {availableCourses.length > 0 && (
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {availableCourses.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {c.name}
                    </div>
                    {c.section && (
                      <div className="text-slate-500 truncate">{c.section}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSelectExistingCourse(c)}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {lang === 'ar' ? 'ربط' : 'Link'}
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleManualSave(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <input
              type="text"
              value={manualCourseId}
              onChange={(e) => setManualCourseId(e.target.value)}
              placeholder={lang === 'ar' ? 'معرّف الفصل (ID)' : 'Course ID'}
              className="h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="url"
              value={manualCourseLink}
              onChange={(e) => setManualCourseLink(e.target.value)}
              placeholder="https://classroom.google.com/c/..."
              className="h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {lang === 'ar' ? 'حفظ الربط اليدوي' : 'Save Manual Link'}
            </button>
          </form>
        </div>
      )}

      {/* Loaded Classroom Content (Announcements, Assignments, Materials) */}
      {details && (
        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {details.course.name}
            </span>
            {details.course.enrollmentCode && (
              <span className="font-mono-tabular">
                {lang === 'ar' ? 'رمز الانضمام:' : 'Join Code:'} {details.course.enrollmentCode}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                <Megaphone className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>{lang === 'ar' ? 'التنويهات' : 'Announcements'}</span>
              </div>
              {details.announcements.length === 0 ? (
                <p className="text-slate-400">
                  {lang === 'ar' ? 'لا توجد تنويهات حالياً.' : 'No announcements yet.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {details.announcements.slice(0, 4).map((a) => (
                    <li key={a.id} className="text-slate-600 dark:text-slate-300 line-clamp-2">
                      {a.text || 'Announcement'}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>{lang === 'ar' ? 'الواجبات والمهام' : 'Assignments'}</span>
              </div>
              {details.courseWork.length === 0 ? (
                <p className="text-slate-400">
                  {lang === 'ar' ? 'لا توجد واجبات حالياً.' : 'No coursework yet.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {details.courseWork.slice(0, 4).map((cw) => (
                    <li key={cw.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {cw.title || 'Assignment'}
                      </span>
                      {cw.alternateLink && (
                        <a
                          href={cw.alternateLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-700 dark:text-teal-400 shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                <FolderOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>{lang === 'ar' ? 'المواد التدريبية' : 'Materials'}</span>
              </div>
              {details.courseWorkMaterials.length === 0 ? (
                <p className="text-slate-400">
                  {lang === 'ar' ? 'لا توجد مواد مضافة.' : 'No materials yet.'}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {details.courseWorkMaterials.slice(0, 4).map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {m.title || 'Material'}
                      </span>
                      {m.alternateLink && (
                        <a
                          href={m.alternateLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-700 dark:text-teal-400 shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {canManage && (
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={newAnnouncement}
                onChange={(e) => setNewAnnouncement(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'إرسال إعلان مباشر إلى Google Classroom...'
                    : 'Post an announcement to Google Classroom...'
                }
                className="flex-1 h-9 px-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <button
                type="button"
                disabled={!newAnnouncement.trim() || busy}
                onClick={() => setConfirmAnnounce(true)}
                className="h-9 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lang === 'ar' ? 'نشر في Classroom' : 'Post to Classroom'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Explicit Confirmation Dialog: Create Google Classroom */}
      {showCreateConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'confirmActionTitle')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lang === 'ar'
                ? 'سيتم إنشاء فصل Google Classroom جديد في حسابك المرتبط وربطه تلقائياً بهذا النطاق.'
                : 'This will create a new Google Classroom course in your Workspace account and attach it here.'}
            </p>
            <div className="space-y-2.5">
              <input
                type="text"
                value={newCourseName}
                onChange={(e) => setNewCourseName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الفصل' : 'Course Name'}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <input
                type="text"
                value={newCourseSection}
                onChange={(e) => setNewCourseSection(e.target.value)}
                placeholder={lang === 'ar' ? 'القسم / الشعبة' : 'Section'}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreateConfirm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={busy || !newCourseName.trim()}
                onClick={() => void handleCreateClassroom()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {busy ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Dialog: Post Classroom Announcement */}
      {confirmAnnounce && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'confirmActionTitle')}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {lang === 'ar'
                ? 'هل تؤكد نشر هذا الإعلان مباشرة في ساحة المشاركات لصفحة Google Classroom؟'
                : 'Confirm publishing this announcement to the Google Classroom course stream?'}
            </p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
              {newAnnouncement}
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmAnnounce(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePostAnnouncement()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {busy ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
