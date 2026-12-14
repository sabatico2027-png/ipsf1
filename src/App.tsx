import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Award,
  BarChart3,
  Bot,
  Building2,
  Calendar,
  Clock,
  Home,
  Languages,
  LogOut,
  MailCheck,
  Menu,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  Video,
  X,
} from 'lucide-react';
import {
  connectGoogleWorkspace,
  db,
  getGoogleAccessToken,
  handleFirestoreError,
  initWorkspaceAuthListener,
  logoutUser,
  OperationType,
  registerWithEmail,
  resendVerificationEmail,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
} from './lib/firebase.ts';
import { initializeIpsfOrganization } from './lib/seedData.ts';
import { ROLE_LABELS, t } from './i18n/translations.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingPortal, type OnboardingDraft } from './components/LandingPortal.tsx';
import { HomeFeedView } from './components/HomeFeedView.tsx';
import { CommunitiesGroupsView } from './components/CommunitiesGroupsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { EventsView } from './components/EventsView.tsx';
import { HoursCertificatesView } from './components/HoursCertificatesView.tsx';
import { MeetingsView } from './components/MeetingsView.tsx';
import { GovernanceAdminView } from './components/GovernanceAdminView.tsx';
import { PublicVerifyPortal } from './components/PublicVerifyPortal.tsx';
import { GeminiAssistantDrawer } from './components/GeminiAssistantDrawer.tsx';
import { ToastContainer } from './components/ToastContainer.tsx';
import {
  isAdminUser,
  isStaffOrAdminUser,
  type AuditLog,
  type Community,
  type EventRegistration,
  type Group,
  type IpsfEvent,
  type Language,
  type MeetingRoom,
  type MembershipRequest,
  type NavTab,
  type NotifyFn,
  type OrgUnit,
  type Post,
  type PublicCertificate,
  type ToastMessage,
  type UserProfile,
  type UserPublicProfile,
} from './types/ipsf.ts';

const BOOTSTRAP_SUPER_ADMIN_EMAILS = [
  'saba.ti.co.2027@gmail.com',
  'ipsfcga@gmail.com',
];

function MainApp() {
  const [lang, setLang] = useState<Language>('ar');
  const [dark, setDark] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);
  const [hasWorkspaceToken, setHasWorkspaceToken] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [onboardingDraft, setOnboardingDraft] = useState<OnboardingDraft>({});
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [membershipRequests, setMembershipRequests] = useState<MembershipRequest[]>([]);
  const [globalPosts, setGlobalPosts] = useState<Post[]>([]);
  const [ownPosts, setOwnPosts] = useState<Post[]>([]);
  const [communityPosts, setCommunityPosts] = useState<Post[]>([]);
  const [groupPosts, setGroupPosts] = useState<Post[]>([]);

  const [orgUnits, setOrgUnits] = useState<OrgUnit[]>([]);
  const [events, setEvents] = useState<IpsfEvent[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [certificates, setCertificates] = useState<PublicCertificate[]>([]);
  const [meetingRooms, setMeetingRooms] = useState<MeetingRoom[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<UserPublicProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Home / Feed is the primary landing screen after login (including Admin)
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);
  const [verifyParamId, setVerifyParamId] = useState<string>('');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify: NotifyFn = useCallback((type, message) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Sync HTML dir/lang and theme
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (dark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [dark]);

  // Check URL ?verify= parameter or hash route
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verify = params.get('verify');
    if (verify) {
      setVerifyParamId(verify);
      setActiveTab('verify');
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = initWorkspaceAuthListener((user, workspaceTokenAvailable) => {
      setFirebaseUser(user);
      setEmailVerifiedFlag(Boolean(user?.emailVerified));
      setHasWorkspaceToken(workspaceTokenAvailable);
      setAuthReady(true);
      if (!user) {
        setUserProfile(null);
      }
    });
    return unsub;
  }, []);

  // Ensure user profile exists & subscribe to user profile (only after emailVerified)
  useEffect(() => {
    if (!authReady || !firebaseUser || !emailVerifiedFlag) return;

    let cancelled = false;
    let unsubProfile: (() => void) | undefined;

    const initAndSubscribeProfile = async () => {
      try {
        const tokenResult = await firebaseUser.getIdTokenResult();
        if (!tokenResult.claims.email_verified) {
          await firebaseUser.getIdToken(true);
        }
        if (cancelled) return;

        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);
        const emailLower = (firebaseUser.email || '').toLowerCase();
        const isSuper =
          BOOTSTRAP_SUPER_ADMIN_EMAILS.includes(emailLower) &&
          firebaseUser.emailVerified;

        if (!snap.exists() && !cancelled) {
          const initialRole = isSuper ? 'admin' : 'volunteer';
          const defaultBootstrapName =
            emailLower === 'ipsfcga@gmail.com' ? 'العز عبدالسلام السبئي' : '';
          const displayName =
            onboardingDraft.fullName?.trim() ||
            firebaseUser.displayName ||
            defaultBootstrapName ||
            firebaseUser.email?.split('@')[0] ||
            'IPSF Member';

          const batch = writeBatch(db);
          batch.set(userRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: displayName.slice(0, 120),
            role: initialRole,
            is_approved_bypass: isSuper,
            orgBranchId: '',
            orgDepartmentId: '',
            orgSectionId: '',
            country: (onboardingDraft.country || '').trim().slice(0, 80),
            phone: '',
            preferredLanguage: lang,
            skills: ['Coordination'],
            verifiedHours: 0,
            pendingHours: 0,
            twoFactorEnabled: false,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'userPublicProfiles', firebaseUser.uid), {
            uid: firebaseUser.uid,
            displayName: displayName.slice(0, 120),
            role: initialRole,
            is_approved_bypass: isSuper,
            orgBranchId: '',
            orgDepartmentId: '',
            orgSectionId: '',
            verifiedHours: 0,
            badgesCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else if (snap.exists() && !cancelled && isSuper) {
          const existingProfile = snap.data() as UserProfile;
          if (
            (existingProfile.role !== 'admin' && existingProfile.role !== 'super_admin') ||
            existingProfile.is_approved_bypass !== true
          ) {
            const batch = writeBatch(db);
            batch.update(userRef, {
              role: 'admin',
              is_approved_bypass: true,
              updatedAt: serverTimestamp(),
            });
            batch.update(doc(db, 'userPublicProfiles', firebaseUser.uid), {
              role: 'admin',
              is_approved_bypass: true,
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          }
        }

        if (cancelled) return;

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              setUserProfile(docSnap.data() as UserProfile);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`),
        );
      } catch (err) {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
        }
      }
    };

    void initAndSubscribeProfile();

    return () => {
      cancelled = true;
      if (unsubProfile) unsubProfile();
    };
  }, [authReady, firebaseUser, emailVerifiedFlag, lang, onboardingDraft]);

  // Core Firestore subscriptions gated on userProfile readiness
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;

    const isAdmin = isAdminUser(userProfile);
    const isStaff = isStaffOrAdminUser(userProfile);
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'communities'),
          where('created_by', '>', ''),
          limit(60),
        ),
        (snap) => setCommunities(snap.docs.map((d) => d.data() as Community)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'communities'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'groups'),
          where('type', 'in', ['department', 'section']),
          limit(150),
        ),
        (snap) => setGroups(snap.docs.map((d) => d.data() as Group)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'groups'),
      ),
    );

    const membershipQuery = isStaff
      ? query(collection(db, 'membership_requests'), orderBy('created_at', 'desc'), limit(200))
      : query(
          collection(db, 'membership_requests'),
          where('user_id', '==', userProfile.uid),
          limit(100),
        );

    unsubs.push(
      onSnapshot(
        membershipQuery,
        (snap) => setMembershipRequests(snap.docs.map((d) => d.data() as MembershipRequest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'membership_requests'),
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'posts'), orderBy('created_at', 'desc'), limit(80)),
          (snap) => {
            setGlobalPosts(snap.docs.map((d) => d.data() as Post));
            setOwnPosts([]);
            setCommunityPosts([]);
            setGroupPosts([]);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'posts'),
        ),
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'posts'), where('is_global', '==', true), limit(50)),
          (snap) => setGlobalPosts(snap.docs.map((d) => d.data() as Post)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'posts/global'),
        ),
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'posts'), where('author_id', '==', userProfile.uid), limit(30)),
          (snap) => setOwnPosts(snap.docs.map((d) => d.data() as Post)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'posts/own'),
        ),
      );
    }

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'orgUnits'),
          where('type', 'in', ['global_hq', 'branch', 'department', 'section']),
          limit(80),
        ),
        (snap) => setOrgUnits(snap.docs.map((d) => d.data() as OrgUnit)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'orgUnits'),
      ),
    );

    const toMillis = (val: unknown) => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'events'),
          where('status', 'in', ['upcoming', 'ongoing', 'completed', 'cancelled']),
          limit(50),
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as IpsfEvent);
          list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setEvents(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'events'),
      ),
    );

    const regQuery = isStaff
      ? query(collection(db, 'registrations'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'registrations'),
          where('userId', '==', userProfile.uid),
          limit(50),
        );

    unsubs.push(
      onSnapshot(
        regQuery,
        (snap) => setRegistrations(snap.docs.map((d) => d.data() as EventRegistration)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'registrations'),
      ),
    );

    const certQuery = isStaff
      ? query(collection(db, 'publicCertificates'), orderBy('issuedAt', 'desc'), limit(50))
      : query(
          collection(db, 'publicCertificates'),
          where('userId', '==', userProfile.uid),
          limit(50),
        );

    unsubs.push(
      onSnapshot(
        certQuery,
        (snap) => setCertificates(snap.docs.map((d) => d.data() as PublicCertificate)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'publicCertificates'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'meetingRooms'),
          where('status', 'in', ['scheduled', 'live', 'ended']),
          limit(30),
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as MeetingRoom);
          list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setMeetingRooms(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'meetingRooms'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'userPublicProfiles'),
          where('role', 'in', [
            'admin',
            'staff',
            'volunteer',
            'section_lead',
            'department_manager',
            'branch_director',
            'super_admin',
          ]),
          limit(100),
        ),
        (snap) => setPublicProfiles(snap.docs.map((d) => d.data() as UserPublicProfile)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'userPublicProfiles'),
      ),
    );

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs'),
        ),
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, userProfile]);

  // Non-admin approved community & group post subscriptions
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;
    if (isAdminUser(userProfile)) return;

    const approvedCommIds = membershipRequests
      .filter(
        (r) =>
          r.user_id === userProfile.uid &&
          r.target_type === 'community' &&
          r.status === 'approved',
      )
      .map((r) => r.target_id)
      .slice(0, 10);

    const approvedGrpIds = membershipRequests
      .filter(
        (r) =>
          r.user_id === userProfile.uid &&
          r.target_type === 'group' &&
          r.status === 'approved',
      )
      .map((r) => r.target_id)
      .slice(0, 10);

    const unsubs: (() => void)[] = [];

    if (approvedCommIds.length > 0) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'posts'),
            where('community_id', 'in', approvedCommIds),
            where('group_id', '==', ''),
            limit(40),
          ),
          (snap) => setCommunityPosts(snap.docs.map((d) => d.data() as Post)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'posts/community'),
        ),
      );
    } else {
      setCommunityPosts([]);
    }

    if (approvedGrpIds.length > 0) {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'posts'),
            where('group_id', 'in', approvedGrpIds),
            limit(40),
          ),
          (snap) => setGroupPosts(snap.docs.map((d) => d.data() as Post)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'posts/group'),
        ),
      );
    } else {
      setGroupPosts([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, userProfile, membershipRequests]);

  const allPosts = useMemo(() => {
    const map = new Map<string, Post>();
    [...globalPosts, ...ownPosts, ...communityPosts, ...groupPosts].forEach((p) => {
      map.set(p.id, p);
    });
    const toMs = (val: unknown) => {
      if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
        return (val as { toMillis: () => number }).toMillis();
      }
      return 0;
    };
    return Array.from(map.values()).sort((a, b) => toMs(b.created_at) - toMs(a.created_at));
  }, [globalPosts, ownPosts, communityPosts, groupPosts]);

  const formatAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : 'Authentication failed.';
    if (raw.includes('auth/popup-closed-by-user')) {
      return lang === 'ar'
        ? 'تم إغلاق نافذة المصادقة قبل إتمام تسجيل الدخول.'
        : 'The sign-in popup was closed before completion.';
    }
    if (raw.includes('auth/cancelled-popup-request')) {
      return lang === 'ar'
        ? 'تم إلغاء طلب المصادقة السابق.'
        : 'Sign-in request was cancelled.';
    }
    if (raw.includes('auth/account-exists-with-different-credential')) {
      return lang === 'ar'
        ? 'هذا البريد مسجل بالفعل بطريقة دخول أخرى (مثل Google أو Apple أو البريد). يرجى استخدام الطريقة المرتبطة بالحساب.'
        : 'An account already exists with the same email using a different sign-in method.';
    }
    if (raw.includes('auth/operation-not-allowed')) {
      return lang === 'ar'
        ? 'طريقة الدخول المختارة غير مفعّلة حالياً في إعدادات Firebase.'
        : 'The selected sign-in provider is not enabled in Firebase Console.';
    }
    if (
      raw.includes('auth/invalid-credential') ||
      raw.includes('auth/wrong-password') ||
      raw.includes('auth/user-not-found')
    ) {
      return lang === 'ar'
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Invalid email or password.';
    }
    if (raw.includes('auth/weak-password')) {
      return lang === 'ar'
        ? 'كلمة المرور ضعيفة جداً. يجب أن تكون 6 أحرف على الأقل.'
        : 'Password is too weak. It must be at least 6 characters.';
    }
    if (raw.includes('auth/email-already-in-use')) {
      return lang === 'ar'
        ? 'هذا البريد مسجل بالفعل. يرجى الانتقال إلى تبويب تسجيل الدخول.'
        : 'This email is already registered. Please switch to Sign In.';
    }
    return raw;
  };

  const handleSignInGoogle = async (draft?: OnboardingDraft) => {
    setSigningIn(true);
    setAuthError(null);
    if (draft) setOnboardingDraft(draft);
    try {
      const result = await signInWithGoogle();
      setHasWorkspaceToken(Boolean(result.accessToken));
      setActiveTab('home');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleConnectWorkspace = async (): Promise<boolean> => {
    if (getGoogleAccessToken()) {
      setHasWorkspaceToken(true);
      return true;
    }
    try {
      const result = await connectGoogleWorkspace();
      const ok = Boolean(result.accessToken);
      setHasWorkspaceToken(ok);
      if (ok) {
        notify(
          'success',
          lang === 'ar'
            ? 'تم ربط Google Classroom و Google Meet بنجاح.'
            : 'Google Workspace (Classroom & Meet) connected.',
        );
      }
      return ok;
    } catch (err) {
      const msg = formatAuthError(err);
      notify('error', msg);
      return false;
    }
  };

  const handleSignInApple = async (draft?: OnboardingDraft) => {
    setSigningIn(true);
    setAuthError(null);
    if (draft) setOnboardingDraft(draft);
    try {
      await signInWithApple();
      setActiveTab('home');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignInEmail = async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithEmail(email, password);
      setActiveTab('home');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleRegisterEmail = async (
    email: string,
    password: string,
    fullName: string,
    country: string,
  ) => {
    setSigningIn(true);
    setAuthError(null);
    setOnboardingDraft({ fullName, country });
    try {
      await registerWithEmail(email, password, fullName);
      setActiveTab('home');
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSeedOrg = async () => {
    if (!userProfile) return;
    setSeeding(true);
    try {
      await initializeIpsfOrganization(userProfile.uid, userProfile.displayName);
      notify(
        'success',
        lang === 'ar'
          ? 'تمت تهيئة الفروع والمجتمعات والمجموعات الافتراضية بنجاح.'
          : 'Default branch communities and groups initialized.',
      );
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        {t(lang, 'loading')}
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LandingPortal
        lang={lang}
        dark={dark}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onToggleTheme={() => setDark((d) => !d)}
        onSignInGoogle={handleSignInGoogle}
        onSignInApple={handleSignInApple}
        onSignInEmail={handleSignInEmail}
        onRegisterEmail={handleRegisterEmail}
        signingIn={signingIn}
        authError={authError}
        initialVerifyId={verifyParamId}
      />
    );
  }

  if (!emailVerifiedFlag) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-teal-700 dark:text-teal-400">
            <MailCheck className="w-6 h-6" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'تأكيد البريد الإلكتروني' : 'Verify Your Email'}
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {lang === 'ar'
              ? `تم إرسال رابط تفعيل إلى ${firebaseUser.email}. افتح الرابط ثم اضغط "تم التفعيل" للمتابعة.`
              : `A verification link was sent to ${firebaseUser.email}. Please verify your inbox, then click Continue.`}
          </p>
          {verifyFeedback && (
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200">
              {verifyFeedback}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                if (firebaseUser.emailVerified) {
                  await firebaseUser.getIdToken(true);
                }
                setEmailVerifiedFlag(firebaseUser.emailVerified);
                if (!firebaseUser.emailVerified) {
                  setVerifyFeedback(
                    lang === 'ar'
                      ? 'لم يتم تأكيد البريد بعد. تحقق من بريدك الوارد.'
                      : 'Email not verified yet. Please check your inbox.',
                  );
                }
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {lang === 'ar' ? 'تم التفعيل — متابعة' : "I've Verified — Continue"}
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail(firebaseUser);
                setVerifyFeedback(
                  lang === 'ar' ? 'تمت إعادة إرسال رابط التفعيل.' : 'Verification link resent.',
                );
              }}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              {lang === 'ar' ? 'إعادة إرسال الرابط' : 'Resend Link'}
            </button>
            <button
              type="button"
              onClick={() => void logoutUser()}
              className="px-3 py-2 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              {t(lang, 'signOut')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        {t(lang, 'loading')}
      </div>
    );
  }

  const primaryNavItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t(lang, 'homeNav'), icon: Home },
    { id: 'communities', label: t(lang, 'communitiesNav'), icon: Building2 },
    { id: 'events', label: t(lang, 'eventsNav'), icon: Calendar },
    { id: 'hours', label: t(lang, 'hoursNav'), icon: Clock },
    { id: 'certificates', label: t(lang, 'certificatesNav'), icon: Award },
    { id: 'meetings', label: t(lang, 'meetingsNav'), icon: Video },
    { id: 'verify', label: t(lang, 'verifyPortalNav'), icon: QrCode },
  ];

  const secondaryNavItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'dashboard', label: t(lang, 'overviewNav'), icon: BarChart3 },
    { id: 'admin', label: t(lang, 'adminNav'), icon: ShieldCheck },
  ];

  const allNavItems = [...primaryNavItems, ...secondaryNavItems];
  const activeLabel = allNavItems.find((n) => n.id === activeTab)?.label || '';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
            <span className="text-xl font-bold tracking-tight text-teal-800 dark:text-teal-400">
              {t(lang, 'brandName')}
            </span>
          </div>

          <nav className="p-3 space-y-1">
            {primaryNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id !== 'communities') setSelectedCommunityId(null);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}

            <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              {lang === 'ar' ? 'الإحصائيات والحوكمة' : 'Reports & Governance'}
            </div>

            {secondaryNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
              {userProfile.displayName}
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[userProfile.role]?.[lang] || userProfile.role}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logoutUser()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 flex">
          <aside className="w-64 bg-white dark:bg-slate-900 h-full flex flex-col justify-between p-4 overflow-y-auto">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <span className="text-lg font-bold text-teal-800 dark:text-teal-400">
                  {t(lang, 'brandName')}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {allNavItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg ${
                      activeTab === item.id
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </nav>
            </div>
            <button
              type="button"
              onClick={() => void logoutUser()}
              className="mt-4 flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t(lang, 'signOut')}</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ms-2 text-slate-600 dark:text-slate-300"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">IPSF</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-bold text-slate-900 dark:text-slate-100 truncate">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{t(lang, 'switchLang')}</span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>{t(lang, 'aiAssistant')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'home' && (
            <HomeFeedView
              lang={lang}
              userProfile={userProfile}
              communities={communities}
              groups={groups}
              posts={allPosts}
              membershipRequests={membershipRequests}
              onOpenCommunity={(communityId) => {
                setSelectedCommunityId(communityId);
                setActiveTab('communities');
              }}
              onSeedOrg={handleSeedOrg}
              seeding={seeding}
              onNotify={notify}
            />
          )}

          {activeTab === 'communities' && (
            <CommunitiesGroupsView
              lang={lang}
              userProfile={userProfile}
              communities={communities}
              groups={groups}
              membershipRequests={membershipRequests}
              posts={allPosts}
              selectedCommunityId={selectedCommunityId}
              onSelectCommunity={setSelectedCommunityId}
              onConnectWorkspace={handleConnectWorkspace}
              onSeedOrg={handleSeedOrg}
              seeding={seeding}
              onNotify={notify}
            />
          )}

          {activeTab === 'events' && (
            <EventsView
              lang={lang}
              events={events}
              registrations={registrations}
              orgUnits={orgUnits}
              communities={communities}
              groups={groups}
              userProfile={userProfile}
              onConnectWorkspace={handleConnectWorkspace}
              onNotify={notify}
            />
          )}

          {(activeTab === 'hours' || activeTab === 'certificates') && (
            <HoursCertificatesView
              lang={lang}
              mode={activeTab}
              registrations={registrations}
              events={events}
              orgUnits={orgUnits}
              communities={communities}
              certificates={certificates}
              userProfile={userProfile}
              onOpenVerify={(certId) => {
                setVerifyParamId(certId);
                setActiveTab('verify');
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'meetings' && (
            <MeetingsView
              lang={lang}
              rooms={meetingRooms}
              orgUnits={orgUnits}
              userProfile={userProfile}
              hasMeetToken={hasWorkspaceToken}
              onReconnectMeet={handleConnectWorkspace}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              lang={lang}
              orgUnits={orgUnits}
              communities={communities}
              groups={groups}
              events={events}
              registrations={registrations}
              profiles={publicProfiles}
              certificates={certificates}
              canSeed={isAdminUser(userProfile)}
              onSeedOrg={handleSeedOrg}
              seeding={seeding}
            />
          )}

          {activeTab === 'verify' && (
            <PublicVerifyPortal lang={lang} initialVerificationId={verifyParamId} />
          )}

          {activeTab === 'admin' && (
            <GovernanceAdminView
              lang={lang}
              userProfile={userProfile}
              profiles={publicProfiles}
              orgUnits={orgUnits}
              communities={communities}
              auditLogs={auditLogs}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <GeminiAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        lang={lang}
        userProfile={userProfile}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
