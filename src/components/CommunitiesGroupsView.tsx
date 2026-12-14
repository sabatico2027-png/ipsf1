import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Clock,
  Layers,
  Lock,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { GROUP_TYPE_LABELS, t } from '../i18n/translations.ts';
import { GoogleClassroomCard } from './GoogleClassroomCard.tsx';
import {
  isAdminUser,
  isStaffOrAdminUser,
  type Community,
  type Group,
  type GroupType,
  type Language,
  type MembershipRequest,
  type NotifyFn,
  type Post,
  type UserProfile,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  userProfile: UserProfile;
  communities: Community[];
  groups: Group[];
  membershipRequests: MembershipRequest[];
  posts: Post[];
  selectedCommunityId: string | null;
  onSelectCommunity: (communityId: string | null) => void;
  onConnectWorkspace: () => Promise<boolean>;
  onSeedOrg: () => Promise<void>;
  seeding: boolean;
  onNotify: NotifyFn;
}

export const CommunitiesGroupsView: React.FC<Props> = ({
  lang,
  userProfile,
  communities,
  groups,
  membershipRequests,
  posts,
  selectedCommunityId,
  onSelectCommunity,
  onConnectWorkspace,
  onSeedOrg,
  seeding,
  onNotify,
}) => {
  const isAdmin = isAdminUser(userProfile);
  const isStaff = isStaffOrAdminUser(userProfile);

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [showCreateCommunity, setShowCreateCommunity] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [confirmDeleteCommunity, setConfirmDeleteCommunity] = useState<Community | null>(null);

  // Create Community Form
  const [commName, setCommName] = useState('');
  const [commLocation, setCommLocation] = useState('');
  const [commDesc, setCommDesc] = useState('');

  // Create Group Form
  const [grpName, setGrpName] = useState('');
  const [grpType, setGrpType] = useState<GroupType>('department');
  const [grpDesc, setGrpDesc] = useState('');

  // Post inside Community / Group
  const [newPostContent, setNewPostContent] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedCommunity = useMemo(
    () => communities.find((c) => c.id === selectedCommunityId) || null,
    [communities, selectedCommunityId],
  );

  const childGroups = useMemo(
    () => groups.filter((g) => g.community_id === selectedCommunityId),
    [groups, selectedCommunityId],
  );

  const selectedGroup = useMemo(
    () => childGroups.find((g) => g.id === selectedGroupId) || null,
    [childGroups, selectedGroupId],
  );

  // Helper: Resolve effective membership status with Admin Bypass rule
  const getMembershipStatus = (
    targetType: 'community' | 'group',
    targetId: string,
  ): { status: 'approved' | 'pending' | 'rejected' | 'none'; request?: MembershipRequest } => {
    if (isAdmin) {
      return { status: 'approved' };
    }
    const found = membershipRequests.find(
      (r) =>
        r.user_id === userProfile.uid &&
        r.target_type === targetType &&
        r.target_id === targetId,
    );
    if (!found) return { status: 'none' };
    return { status: found.status, request: found };
  };

  const communityMembership = selectedCommunity
    ? getMembershipStatus('community', selectedCommunity.id)
    : { status: 'none' as const };
  const canAccessCommunity = isAdmin || communityMembership.status === 'approved';
  const canModerateCommunity =
    isAdmin || (isStaff && communityMembership.status === 'approved');

  const handleRequestJoin = async (
    targetType: 'community' | 'group',
    targetId: string,
    communityId: string,
    targetLabel: string,
  ) => {
    if (isAdmin) return;
    const reqId = `${userProfile.uid}_${targetType}_${targetId}`;
    setBusyId(reqId);
    try {
      const existing = membershipRequests.find((r) => r.id === reqId);
      if (existing && existing.status === 'rejected') {
        await updateDoc(doc(db, 'membership_requests', reqId), {
          status: 'pending',
          updated_at: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'membership_requests', reqId), {
          id: reqId,
          user_id: userProfile.uid,
          user_name: userProfile.displayName,
          target_type: targetType,
          target_id: targetId,
          community_id: communityId,
          status: 'pending',
          reviewed_by: '',
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }
      onNotify(
        'info',
        lang === 'ar'
          ? `تم إرسال طلب الانضمام إلى "${targetLabel}" وهو بانتظار موافقة المشرف.`
          : `Join request sent for "${targetLabel}" (Pending approval).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit join request.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.WRITE, `membership_requests/${reqId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    setBusyId(reqId);
    try {
      await deleteDoc(doc(db, 'membership_requests', reqId));
      onNotify('info', lang === 'ar' ? 'تم سحب طلب الانضمام.' : 'Join request withdrawn.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to withdraw request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewMembership = async (
    reqItem: MembershipRequest,
    decision: 'approved' | 'rejected',
  ) => {
    setBusyId(reqItem.id);
    try {
      await updateDoc(doc(db, 'membership_requests', reqItem.id), {
        status: decision,
        reviewed_by: userProfile.uid,
        updated_at: serverTimestamp(),
      });
      onNotify(
        'success',
        decision === 'approved'
          ? lang === 'ar'
            ? `تمت الموافقة على عضوية ${reqItem.user_name}.`
            : `Approved ${reqItem.user_name}.`
          : lang === 'ar'
            ? `تم رفض طلب ${reqItem.user_name}.`
            : `Rejected ${reqItem.user_name}.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Review update failed.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.UPDATE, `membership_requests/${reqItem.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !commName.trim()) return;
    setBusyId('create-comm');
    const id = `comm-${Date.now()}`;
    try {
      await setDoc(doc(db, 'communities', id), {
        id,
        name: commName.trim().slice(0, 150),
        nameAr: commName.trim().slice(0, 150),
        nameEn: commName.trim().slice(0, 150),
        description: commDesc.trim().slice(0, 2000),
        location: commLocation.trim().slice(0, 200) || 'Global',
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: userProfile.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setCommName('');
      setCommLocation('');
      setCommDesc('');
      setShowCreateCommunity(false);
      onNotify(
        'success',
        lang === 'ar' ? 'تم إنشاء الفرع (المجتمع) بنجاح.' : 'Branch community created.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create community.');
      handleFirestoreError(err, OperationType.CREATE, `communities/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !selectedCommunity || !grpName.trim()) return;
    setBusyId('create-grp');
    const id = `grp-${Date.now()}`;
    try {
      await setDoc(doc(db, 'groups', id), {
        id,
        community_id: selectedCommunity.id,
        name: grpName.trim().slice(0, 150),
        nameAr: grpName.trim().slice(0, 150),
        nameEn: grpName.trim().slice(0, 150),
        type: grpType,
        description: grpDesc.trim().slice(0, 2000),
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: userProfile.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setGrpName('');
      setGrpDesc('');
      setShowCreateGroup(false);
      onNotify(
        'success',
        lang === 'ar' ? 'تم إنشاء المجموعة (الدائرة/القسم) بنجاح.' : 'Group created.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create group.');
      handleFirestoreError(err, OperationType.CREATE, `groups/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  // ON DELETE CASCADE emulation: Atomically delete Community + child Groups + MembershipRequests + Posts
  const handleCascadeDeleteCommunity = async (community: Community) => {
    if (!isAdmin) return;
    setBusyId(`del-${community.id}`);
    try {
      const batch = writeBatch(db);
      const relatedGroups = groups.filter((g) => g.community_id === community.id);
      const relatedGroupIds = new Set(relatedGroups.map((g) => g.id));

      relatedGroups.forEach((g) => {
        batch.delete(doc(db, 'groups', g.id));
      });

      membershipRequests
        .filter(
          (r) =>
            (r.target_type === 'community' && r.target_id === community.id) ||
            (r.target_type === 'group' && relatedGroupIds.has(r.target_id)) ||
            r.community_id === community.id,
        )
        .forEach((r) => {
          batch.delete(doc(db, 'membership_requests', r.id));
        });

      posts
        .filter((p) => p.community_id === community.id)
        .forEach((p) => {
          batch.delete(doc(db, 'posts', p.id));
        });

      batch.delete(doc(db, 'communities', community.id));
      await batch.commit();

      setConfirmDeleteCommunity(null);
      if (selectedCommunityId === community.id) {
        onSelectCommunity(null);
        setSelectedGroupId(null);
      }
      onNotify(
        'success',
        lang === 'ar'
          ? `تم حذف فرع "${community.name}" مع كافة المجموعات والمنشورات المرتبطة به.`
          : `Deleted "${community.name}" and cascaded ${relatedGroups.length} child groups.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cascade delete failed.');
      handleFirestoreError(err, OperationType.DELETE, `communities/${community.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateScopedPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCommunity || !newPostContent.trim()) return;
    setBusyId('post-scoped');
    const id = `post-${Date.now()}`;
    try {
      await setDoc(doc(db, 'posts', id), {
        id,
        author_id: userProfile.uid,
        author_name: userProfile.displayName,
        author_role: userProfile.role,
        community_id: selectedCommunity.id,
        group_id: selectedGroup ? selectedGroup.id : '',
        is_global: false,
        content: newPostContent.trim().slice(0, 4000),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setNewPostContent('');
      onNotify('success', lang === 'ar' ? 'تم نشر المنشور في هذا النطاق.' : 'Scoped post published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to publish post.');
      handleFirestoreError(err, OperationType.CREATE, `posts/${id}`);
    } finally {
      setBusyId(null);
    }
  };

  const communityPosts = useMemo(() => {
    if (!selectedCommunity) return [];
    return posts.filter((p) => {
      if (selectedGroup) {
        return p.group_id === selectedGroup.id;
      }
      return p.community_id === selectedCommunity.id && !p.group_id;
    });
  }, [posts, selectedCommunity, selectedGroup]);

  const communityRequests = useMemo(() => {
    if (!selectedCommunity) return [];
    const childIds = new Set(childGroups.map((g) => g.id));
    return membershipRequests.filter(
      (r) =>
        (r.target_type === 'community' && r.target_id === selectedCommunity.id) ||
        (r.target_type === 'group' && childIds.has(r.target_id)),
    );
  }, [membershipRequests, selectedCommunity, childGroups]);

  // =============================================
  // COMMUNITY DETAIL VIEW (Branch + Nested Groups)
  // =============================================
  if (selectedCommunity) {
    const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;
    const selectedGroupMembership = selectedGroup
      ? getMembershipStatus('group', selectedGroup.id)
      : { status: 'none' as const };
    const canAccessSelectedGroup =
      selectedGroup && (isAdmin || selectedGroupMembership.status === 'approved');

    return (
      <div className="space-y-6">
        {/* Community Header */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onSelectCommunity(null);
                setSelectedGroupId(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <BackIcon className="w-4 h-4" />
              <span>
                {lang === 'ar' ? 'العودة إلى قائمة الفروع والمجتمعات' : 'All Branch Communities'}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowCreateGroup((s) => !s)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t(lang, 'addGroupAction')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCommunity(selectedCommunity)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'حذف الفرع' : 'Delete Branch'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>{selectedCommunity.location}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {childGroups.length} {lang === 'ar' ? 'دوائر وأقسام' : 'Groups'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-teal-700 dark:text-teal-400">
                {isAdmin
                  ? lang === 'ar'
                    ? 'دخول المشرف المباشر'
                    : 'Admin Bypass Active'
                  : communityMembership.status === 'approved'
                    ? t(lang, 'approvedMemberLabel')
                    : communityMembership.status === 'pending'
                      ? t(lang, 'pendingApprovalLabel')
                      : lang === 'ar'
                        ? 'غير منضم'
                        : 'Not Joined'}
              </span>
            </div>

            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {selectedCommunity.name}
            </h2>
            {selectedCommunity.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedCommunity.description}
              </p>
            )}
          </div>
        </div>

        {/* Create Group Form (Admin) */}
        {showCreateGroup && isAdmin && (
          <form
            onSubmit={(e) => void handleCreateGroup(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'addGroupAction')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input
                type="text"
                required
                value={grpName}
                onChange={(e) => setGrpName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الدائرة أو القسم' : 'Department / Section Name'}
                className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <select
                value={grpType}
                onChange={(e) => setGrpType(e.target.value as GroupType)}
                className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="department">{GROUP_TYPE_LABELS.department[lang]}</option>
                <option value="section">{GROUP_TYPE_LABELS.section[lang]}</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={grpDesc}
              onChange={(e) => setGrpDesc(e.target.value)}
              placeholder={lang === 'ar' ? 'وصف المجموعة ومهامها' : 'Group description'}
              className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={busyId === 'create-grp'}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                {busyId === 'create-grp' ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateGroup(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
            </div>
          </form>
        )}

        {/* Membership Gate when Staff/Volunteer is NOT Approved */}
        {!canAccessCommunity ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4 max-w-xl mx-auto">
            <Lock className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {communityMembership.status === 'pending'
                ? lang === 'ar'
                  ? 'طلبك بانتظار الموافقة'
                  : 'Membership Pending Approval'
                : communityMembership.status === 'rejected'
                  ? lang === 'ar'
                    ? 'تم رفض طلب الانضمام السابق'
                    : 'Previous Join Request Rejected'
                  : lang === 'ar'
                    ? 'هذا المجتمع مخصص للأعضاء المعتمدين'
                    : 'Approved Membership Required'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'ar'
                ? 'لا تظهر منشورات الفرع، المجموعات الداخلية، أو روابط Google Classroom إلا بعد موافقة المشرف أو مدير الفرع.'
                : 'Community posts, internal groups, and Google Classroom links remain hidden until an Admin or branch manager approves your request.'}
            </p>

            {communityMembership.status === 'pending' ? (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <span className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg">
                  <Clock className="w-4 h-4" />
                  <span>{t(lang, 'pendingApprovalLabel')}</span>
                </span>
                {communityMembership.request && (
                  <button
                    type="button"
                    onClick={() => void handleCancelRequest(communityMembership.request!.id)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء الطلب' : 'Withdraw Request'}
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() =>
                  void handleRequestJoin(
                    'community',
                    selectedCommunity.id,
                    selectedCommunity.id,
                    selectedCommunity.name,
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {communityMembership.status === 'rejected'
                    ? lang === 'ar'
                      ? 'إعادة إرسال طلب الانضمام'
                      : 'Re-submit Join Request'
                    : t(lang, 'requestJoinBtn')}
                </span>
              </button>
            )}
          </div>
        ) : (
          /* Approved Member or Admin Content */
          <div className="space-y-6">
            {/* Community Google Classroom Card */}
            <GoogleClassroomCard
              lang={lang}
              entityLabel={selectedCommunity.name}
              defaultSectionName={selectedCommunity.location || 'IPSF Branch'}
              courseId={selectedCommunity.google_classroom_id}
              courseLink={selectedCommunity.google_classroom_link}
              canManage={isAdmin}
              onConnectWorkspace={onConnectWorkspace}
              onNotify={onNotify}
              onSaveLink={async (clsId, clsLink) => {
                await updateDoc(doc(db, 'communities', selectedCommunity.id), {
                  google_classroom_id: clsId,
                  google_classroom_link: clsLink,
                  updated_at: serverTimestamp(),
                });
              }}
            />

            {/* Nested Groups (Departments & Sections) inside this Community */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>
                    {lang === 'ar'
                      ? 'الدوائر والأقسام داخل هذا الفرع (المجموعات)'
                      : 'Departments & Sections (Groups)'}
                  </span>
                </div>
                {selectedGroup && (
                  <button
                    type="button"
                    onClick={() => setSelectedGroupId(null)}
                    className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    {lang === 'ar' ? 'عرض ساحة الفرع العامة' : 'Back to Community Stream'}
                  </button>
                )}
              </div>

              {childGroups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'لا توجد دوائر أو أقسام مضافة داخل هذا الفرع بعد.'
                    : 'No departments or sections added under this branch yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {childGroups.map((grp) => {
                    const gm = getMembershipStatus('group', grp.id);
                    const isSelected = selectedGroupId === grp.id;
                    const canEnterGroup = isAdmin || gm.status === 'approved';
                    return (
                      <div
                        key={grp.id}
                        className={`p-4 rounded-xl border transition-colors space-y-3 ${
                          isSelected
                            ? 'bg-teal-50/50 dark:bg-teal-950/30 border-teal-300 dark:border-teal-700'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {GROUP_TYPE_LABELS[grp.type][lang]}
                          </span>
                          <span>
                            {isAdmin
                              ? lang === 'ar'
                                ? 'دخول مباشر'
                                : 'Admin'
                              : gm.status === 'approved'
                                ? t(lang, 'approvedMemberLabel')
                                : gm.status === 'pending'
                                  ? t(lang, 'pendingApprovalLabel')
                                  : gm.status === 'rejected'
                                    ? t(lang, 'rejectedMemberLabel')
                                    : lang === 'ar'
                                      ? 'غير منضم'
                                      : 'Not Joined'}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {grp.name}
                          </h4>
                          {grp.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                              {grp.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          {canEnterGroup ? (
                            <button
                              type="button"
                              onClick={() => setSelectedGroupId(isSelected ? null : grp.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                            >
                              {isSelected
                                ? lang === 'ar'
                                  ? 'إغلاق المجموعة'
                                  : 'Close Group'
                                : lang === 'ar'
                                  ? 'دخول المجموعة'
                                  : 'Open Group'}
                            </button>
                          ) : gm.status === 'pending' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                              <Clock className="w-3.5 h-3.5" />
                              <span>{t(lang, 'pendingApprovalLabel')}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                void handleRequestJoin(
                                  'group',
                                  grp.id,
                                  selectedCommunity.id,
                                  grp.name,
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>{t(lang, 'requestJoinBtn')}</span>
                            </button>
                          )}

                          {canEnterGroup && grp.google_classroom_link && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              <BookOpen className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                              <span>Classroom</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Group Google Classroom Card (only if approved or admin) */}
            {selectedGroup && canAccessSelectedGroup && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>
                    {lang === 'ar'
                      ? `مجموعة: ${selectedGroup.name}`
                      : `Group Workspace: ${selectedGroup.name}`}
                  </span>
                </div>
                <GoogleClassroomCard
                  lang={lang}
                  entityLabel={`${selectedCommunity.name} — ${selectedGroup.name}`}
                  defaultSectionName={GROUP_TYPE_LABELS[selectedGroup.type][lang]}
                  courseId={selectedGroup.google_classroom_id}
                  courseLink={selectedGroup.google_classroom_link}
                  canManage={isAdmin}
                  onConnectWorkspace={onConnectWorkspace}
                  onNotify={onNotify}
                  onSaveLink={async (clsId, clsLink) => {
                    await updateDoc(doc(db, 'groups', selectedGroup.id), {
                      google_classroom_id: clsId,
                      google_classroom_link: clsLink,
                      updated_at: serverTimestamp(),
                    });
                  }}
                />
              </div>
            )}

            {/* Scoped Posts + Composer (Community or Group) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className={canModerateCommunity ? 'lg:col-span-8 space-y-4' : 'lg:col-span-12 space-y-4'}>
                <form
                  onSubmit={(e) => void handleCreateScopedPost(e)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {selectedGroup
                      ? lang === 'ar'
                        ? `نشر منشور داخل مجموعة "${selectedGroup.name}"`
                        : `Post inside "${selectedGroup.name}"`
                      : lang === 'ar'
                        ? `نشر منشور داخل فرع "${selectedCommunity.name}"`
                        : `Post inside "${selectedCommunity.name}"`}
                  </div>
                  <textarea
                    rows={2}
                    value={newPostContent}
                    onChange={(e) => setNewPostContent(e.target.value)}
                    placeholder={
                      lang === 'ar'
                        ? 'شارك تحديثاً أو تكليفاً مع أعضاء هذا النطاق...'
                        : 'Share an update with members of this scope...'
                    }
                    className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busyId === 'post-scoped' || !newPostContent.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t(lang, 'publishPostAction')}</span>
                    </button>
                  </div>
                </form>

                {communityPosts.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
                    {t(lang, 'noData')}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {communityPosts.map((p) => (
                      <div
                        key={p.id}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {p.author_name}
                          </span>
                          {(isAdmin || p.author_id === userProfile.uid) && (
                            <button
                              type="button"
                              onClick={() => void deleteDoc(doc(db, 'posts', p.id))}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                          {p.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Membership Requests Review Panel (Admin / Branch Staff) */}
              {canModerateCommunity && (
                <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                    <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>
                      {lang === 'ar' ? 'طلبات الانضمام والعضوية' : 'Membership Requests'}
                    </span>
                  </div>

                  {communityRequests.length === 0 ? (
                    <p className="text-xs text-slate-500">{t(lang, 'noData')}</p>
                  ) : (
                    <div className="space-y-2.5 max-h-96 overflow-y-auto">
                      {communityRequests.map((reqItem) => {
                        const targetGroup =
                          reqItem.target_type === 'group'
                            ? childGroups.find((g) => g.id === reqItem.target_id)
                            : null;
                        return (
                          <div
                            key={reqItem.id}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-slate-100">
                                {reqItem.user_name}
                              </span>
                              <span
                                className={
                                  reqItem.status === 'approved'
                                    ? 'text-teal-700 dark:text-teal-400 font-semibold'
                                    : reqItem.status === 'rejected'
                                      ? 'text-red-600 font-semibold'
                                      : 'text-amber-600 font-semibold'
                                }
                              >
                                {reqItem.status === 'approved'
                                  ? t(lang, 'approvedMemberLabel')
                                  : reqItem.status === 'rejected'
                                    ? t(lang, 'rejectedMemberLabel')
                                    : t(lang, 'pendingApprovalLabel')}
                              </span>
                            </div>

                            <div className="text-slate-500">
                              {targetGroup
                                ? `${lang === 'ar' ? 'المجموعة:' : 'Group:'} ${targetGroup.name}`
                                : lang === 'ar'
                                  ? 'عضوية الفرع الرئيسي'
                                  : 'Branch Community Membership'}
                            </div>

                            {reqItem.status === 'pending' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyId === reqItem.id}
                                  onClick={() => void handleReviewMembership(reqItem, 'approved')}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{t(lang, 'approveBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === reqItem.id}
                                  onClick={() => void handleReviewMembership(reqItem, 'rejected')}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>{t(lang, 'rejectBtn')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Cascade Delete Confirmation Modal */}
        {confirmDeleteCommunity && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {lang === 'ar' ? 'تأكيد حذف الفرع (حذف متسلسل)' : 'Confirm Cascade Delete'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'ar'
                  ? `سيتم حذف فرع "${confirmDeleteCommunity.name}" مع حذف جميع الدوائر والأقسام التابعة له (${childGroups.length}) وطلبات الانضمام والمنشورات المرتبطة به نهائياً.`
                  : `Deleting "${confirmDeleteCommunity.name}" will cascade-delete all ${childGroups.length} child groups, membership requests, and posts.`}
              </p>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCommunity(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => void handleCascadeDeleteCommunity(confirmDeleteCommunity)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  {busyId ? t(lang, 'loading') : lang === 'ar' ? 'تأكيد الحذف النهائي' : 'Delete Forever'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =============================================
  // COMMUNITIES LIST VIEW (All Branches)
  // =============================================
  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'الفروع (المجتمعات) والدوائر والأقسام (المجموعات)' : 'Branch Communities & Groups'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'كل فرع يمثل مجتمعاً مستقلاً يضم الدوائر والأقسام الخاصة به مع بوابة موافقة وربط Google Classroom.'
              : 'Each branch is an independent community containing departments & sections with membership approvals and Google Classroom.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {communities.length === 0 && isAdmin && (
            <button
              type="button"
              onClick={() => void onSeedOrg()}
              disabled={seeding}
              className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 cursor-pointer"
            >
              {seeding ? t(lang, 'seeding') : t(lang, 'seedOrgBtn')}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowCreateCommunity((s) => !s)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'addBranchAction')}</span>
            </button>
          )}
        </div>
      </div>

      {showCreateCommunity && isAdmin && (
        <form
          onSubmit={(e) => void handleCreateCommunity(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'addBranchAction')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={commName}
              onChange={(e) => setCommName(e.target.value)}
              placeholder={lang === 'ar' ? 'اسم الفرع / المجتمع' : 'Community / Branch Name'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
            <input
              type="text"
              value={commLocation}
              onChange={(e) => setCommLocation(e.target.value)}
              placeholder={lang === 'ar' ? 'الموقع / المدينة' : 'Location'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <textarea
            rows={2}
            value={commDesc}
            onChange={(e) => setCommDesc(e.target.value)}
            placeholder={lang === 'ar' ? 'وصف المجتمع وأهدافه' : 'Community description'}
            className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={busyId === 'create-comm'}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              {busyId === 'create-comm' ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateCommunity(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {communities.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {communities.map((comm) => {
            const commGroups = groups.filter((g) => g.community_id === comm.id);
            const m = getMembershipStatus('community', comm.id);
            return (
              <div
                key={comm.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>{comm.location}</span>
                    </span>
                    <span className="font-mono-tabular">
                      {commGroups.length} {lang === 'ar' ? 'مجموعات' : 'groups'}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {comm.name}
                  </h3>

                  {comm.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {comm.description}
                    </p>
                  )}

                  {commGroups.length > 0 && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <Users className="w-3.5 h-3.5 inline me-1" />
                      <span>
                        {commGroups
                          .slice(0, 3)
                          .map((g) => g.name)
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectCommunity(comm.id)}
                    className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    {isAdmin || m.status === 'approved'
                      ? lang === 'ar'
                        ? 'دخول المجتمع'
                        : 'Enter Community'
                      : m.status === 'pending'
                        ? t(lang, 'pendingApprovalLabel')
                        : lang === 'ar'
                          ? 'عرض / طلب انضمام'
                          : 'View & Join'}
                  </button>

                  {!isAdmin && m.status === 'none' && (
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() =>
                        void handleRequestJoin('community', comm.id, comm.id, comm.name)
                      }
                      className="px-3 py-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 rounded-lg cursor-pointer"
                    >
                      {t(lang, 'requestJoinBtn')}
                    </button>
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
