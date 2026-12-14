import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Building2,
  Check,
  Globe2,
  Layers,
  MessageSquarePlus,
  Send,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { GROUP_TYPE_LABELS, ROLE_LABELS, t } from '../i18n/translations.ts';
import {
  isAdminUser,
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
  posts: Post[];
  membershipRequests: MembershipRequest[];
  onOpenCommunity: (communityId: string) => void;
  onSeedOrg: () => Promise<void>;
  seeding: boolean;
  onNotify: NotifyFn;
}

export const HomeFeedView: React.FC<Props> = ({
  lang,
  userProfile,
  communities,
  groups,
  posts,
  membershipRequests,
  onOpenCommunity,
  onSeedOrg,
  seeding,
  onNotify,
}) => {
  const isAdmin = isAdminUser(userProfile);

  // Quick Action Modals / Panels for Admin
  const [activeModal, setActiveModal] = useState<'post' | 'branch' | 'group' | null>(null);

  // Post Composer State
  const [postContent, setPostContent] = useState('');
  const [postScope, setPostScope] = useState<'global' | 'community' | 'group'>('global');
  const [postCommunityId, setPostCommunityId] = useState('');
  const [postGroupId, setPostGroupId] = useState('');
  const [posting, setPosting] = useState(false);

  // Add Branch (Community) State
  const [branchName, setBranchName] = useState('');
  const [branchLocation, setBranchLocation] = useState('');
  const [branchDesc, setBranchDesc] = useState('');
  const [savingBranch, setSavingBranch] = useState(false);

  // Add Group (Department / Section) State
  const [groupCommunityId, setGroupCommunityId] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupType, setGroupType] = useState<GroupType>('department');
  const [groupDesc, setGroupDesc] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  const [processingReqId, setProcessingReqId] = useState<string | null>(null);

  // Approved memberships for current non-admin user
  const approvedCommunityIds = useMemo(() => {
    const set = new Set<string>();
    membershipRequests
      .filter(
        (r) =>
          r.user_id === userProfile.uid &&
          r.target_type === 'community' &&
          r.status === 'approved',
      )
      .forEach((r) => set.add(r.target_id));
    return set;
  }, [membershipRequests, userProfile.uid]);

  const approvedGroupIds = useMemo(() => {
    const set = new Set<string>();
    membershipRequests
      .filter(
        (r) =>
          r.user_id === userProfile.uid &&
          r.target_type === 'group' &&
          r.status === 'approved',
      )
      .forEach((r) => set.add(r.target_id));
    return set;
  }, [membershipRequests, userProfile.uid]);

  // Strict Feed Filtering
  const visiblePosts = useMemo(() => {
    return posts.filter((p) => {
      if (isAdmin) return true;
      if (p.is_global) return true;
      if (p.author_id === userProfile.uid) return true;
      if (p.group_id && approvedGroupIds.has(p.group_id)) return true;
      if (!p.group_id && p.community_id && approvedCommunityIds.has(p.community_id)) return true;
      return false;
    });
  }, [posts, isAdmin, userProfile.uid, approvedCommunityIds, approvedGroupIds]);

  const pendingRequests = useMemo(
    () => membershipRequests.filter((r) => r.status === 'pending'),
    [membershipRequests],
  );

  const groupsForPostCommunity = useMemo(
    () => groups.filter((g) => g.community_id === postCommunityId),
    [groups, postCommunityId],
  );

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim()) return;
    if (!isAdmin && postScope === 'global') return;
    if (postScope === 'community' && !postCommunityId) {
      onNotify(
        'error',
        lang === 'ar' ? 'يرجى اختيار الفرع (المجتمع) المستهدف.' : 'Please select a target branch.',
      );
      return;
    }
    if (postScope === 'group' && (!postCommunityId || !postGroupId)) {
      onNotify(
        'error',
        lang === 'ar'
          ? 'يرجى اختيار الفرع والدائرة/القسم المستهدف.'
          : 'Please select a branch and group.',
      );
      return;
    }

    setPosting(true);
    const id = `post-${Date.now()}`;
    try {
      await setDoc(doc(db, 'posts', id), {
        id,
        author_id: userProfile.uid,
        author_name: userProfile.displayName,
        author_role: userProfile.role,
        community_id: postScope === 'global' ? '' : postCommunityId,
        group_id: postScope === 'group' ? postGroupId : '',
        is_global: postScope === 'global',
        content: postContent.trim().slice(0, 4000),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setPostContent('');
      setActiveModal(null);
      onNotify(
        'success',
        lang === 'ar' ? 'تم نشر المنشور بنجاح.' : 'Post published successfully.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish post.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.CREATE, `posts/${id}`);
    } finally {
      setPosting(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !branchName.trim()) return;
    setSavingBranch(true);
    const id = `comm-${Date.now()}`;
    try {
      await setDoc(doc(db, 'communities', id), {
        id,
        name: branchName.trim().slice(0, 150),
        nameAr: branchName.trim().slice(0, 150),
        nameEn: branchName.trim().slice(0, 150),
        description: branchDesc.trim().slice(0, 2000),
        location: branchLocation.trim().slice(0, 200) || (lang === 'ar' ? 'فرع إقليمي' : 'Regional Hub'),
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: userProfile.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setBranchName('');
      setBranchLocation('');
      setBranchDesc('');
      setActiveModal(null);
      onNotify(
        'success',
        lang === 'ar'
          ? 'تم إنشاء الفرع (المجتمع) الجديد بنجاح.'
          : 'New branch community created successfully.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create branch.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.CREATE, `communities/${id}`);
    } finally {
      setSavingBranch(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCommunity = groupCommunityId || communities[0]?.id || '';
    if (!isAdmin || !groupName.trim() || !targetCommunity) return;
    setSavingGroup(true);
    const id = `grp-${Date.now()}`;
    try {
      await setDoc(doc(db, 'groups', id), {
        id,
        community_id: targetCommunity,
        name: groupName.trim().slice(0, 150),
        nameAr: groupName.trim().slice(0, 150),
        nameEn: groupName.trim().slice(0, 150),
        type: groupType,
        description: groupDesc.trim().slice(0, 2000),
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: userProfile.uid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
      setGroupName('');
      setGroupDesc('');
      setActiveModal(null);
      onNotify(
        'success',
        lang === 'ar'
          ? 'تم إضافة الدائرة / القسم داخل الفرع بنجاح.'
          : 'Group added inside the selected branch.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create group.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.CREATE, `groups/${id}`);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleReviewRequest = async (
    reqItem: MembershipRequest,
    decision: 'approved' | 'rejected',
  ) => {
    setProcessingReqId(reqItem.id);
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
            ? `تمت الموافقة على انضمام ${reqItem.user_name}.`
            : `Approved ${reqItem.user_name}'s membership.`
          : lang === 'ar'
            ? `تم رفض طلب انضمام ${reqItem.user_name}.`
            : `Rejected ${reqItem.user_name}'s request.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update membership request.';
      onNotify('error', msg);
      handleFirestoreError(err, OperationType.UPDATE, `membership_requests/${reqItem.id}`);
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', postId));
      onNotify('success', lang === 'ar' ? 'تم حذف المنشور.' : 'Post deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete post.');
    }
  };

  const formatTimestamp = (ts: unknown) => {
    if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return lang === 'ar' ? 'الآن' : 'Just now';
  };

  return (
    <div className="space-y-6">
      {/* Top Hero / Admin Quick Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? `مرحباً، ${userProfile.displayName}` : `Welcome, ${userProfile.displayName}`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isAdmin
                ? lang === 'ar'
                  ? 'صلاحية المشرف العام مفعّلة · وصول مباشر لكافة الفروع والمجتمعات والمجموعات دون انتظار موافقة'
                  : 'Admin Access Active · Instant bypass into all branches, communities, and groups'
                : lang === 'ar'
                  ? 'تصفح آخر المنشورات العامة وتابع أنشطة الفروع والدوائر المنضم إليها.'
                  : 'Browse global updates and posts from your approved branch communities and groups.'}
            </p>
          </div>

          {communities.length === 0 && isAdmin && (
            <button
              type="button"
              onClick={() => void onSeedOrg()}
              disabled={seeding}
              className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? t(lang, 'seeding') : t(lang, 'seedOrgBtn')}
            </button>
          )}
        </div>

        {/* Direct Quick Action Buttons for Admin */}
        {isAdmin && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setPostScope('global');
                setActiveModal('post');
              }}
              className="flex items-center justify-center gap-2.5 h-11 px-4 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              <span>{t(lang, 'publishPostAction')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('branch')}
              className="flex items-center justify-center gap-2.5 h-11 px-4 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{t(lang, 'addBranchAction')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!groupCommunityId && communities[0]) {
                  setGroupCommunityId(communities[0].id);
                }
                setActiveModal('group');
              }}
              disabled={communities.length === 0}
              className="flex items-center justify-center gap-2.5 h-11 px-4 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
              <span>{t(lang, 'addGroupAction')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Main 2-Column Workspace: Feed + Communities/Approvals Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Feed Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Quick Inline Composer for Approved Community/Group Members (non-admin) or Admin */}
          {(isAdmin || approvedCommunityIds.size > 0 || approvedGroupIds.size > 0) && (
            <form
              onSubmit={(e) => void handlePublishPost(e)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t(lang, 'publishPostAction')}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={postScope}
                    onChange={(e) => {
                      const next = e.target.value as 'global' | 'community' | 'group';
                      setPostScope(next);
                      if (next !== 'global' && !postCommunityId && communities[0]) {
                        setPostCommunityId(communities[0].id);
                      }
                    }}
                    className="h-8 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    {isAdmin && (
                      <option value="global">
                        {lang === 'ar' ? 'منشور عام في الرئيسية' : 'Global Home Feed'}
                      </option>
                    )}
                    <option value="community">
                      {lang === 'ar' ? 'موجه لفرع (مجتمع)' : 'Target Branch (Community)'}
                    </option>
                    <option value="group">
                      {lang === 'ar' ? 'موجه لدائرة / قسم (مجموعة)' : 'Target Group (Dept/Section)'}
                    </option>
                  </select>

                  {postScope !== 'global' && (
                    <select
                      value={postCommunityId}
                      onChange={(e) => {
                        setPostCommunityId(e.target.value);
                        setPostGroupId('');
                      }}
                      className="h-8 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <option value="">
                        {lang === 'ar' ? 'اختر الفرع...' : 'Select branch...'}
                      </option>
                      {communities
                        .filter((c) => isAdmin || approvedCommunityIds.has(c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  )}

                  {postScope === 'group' && (
                    <select
                      value={postGroupId}
                      onChange={(e) => setPostGroupId(e.target.value)}
                      className="h-8 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <option value="">
                        {lang === 'ar' ? 'اختر الدائرة / القسم...' : 'Select group...'}
                      </option>
                      {groupsForPostCommunity
                        .filter((g) => isAdmin || approvedGroupIds.has(g.id))
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              </div>

              <textarea
                rows={3}
                value={postContent}
                onChange={(e) => setPostContent(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'اكتب إعلاناً، تحديثاً ميدانياً، أو رسالة للفرع...'
                    : 'Share an announcement, field update, or branch notice...'
                }
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={posting || !postContent.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{posting ? t(lang, 'loading') : t(lang, 'publishPostAction')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Posts Stream */}
          {visiblePosts.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <Globe2 className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post) => {
                const targetComm = communities.find((c) => c.id === post.community_id);
                const targetGrp = groups.find((g) => g.id === post.group_id);
                const roleKey = (post.author_role || 'volunteer') as keyof typeof ROLE_LABELS;
                const roleLabel = ROLE_LABELS[roleKey]?.[lang] || post.author_role || '';

                return (
                  <article
                    key={post.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {post.author_name}
                          </span>
                          {roleLabel && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                                {roleLabel}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatTimestamp(post.created_at)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {post.is_global
                              ? lang === 'ar'
                                ? 'منشور عام'
                                : 'Global'
                              : targetGrp
                                ? `${targetComm?.name || ''} / ${targetGrp.name}`
                                : targetComm?.name || (lang === 'ar' ? 'فرع' : 'Branch')}
                          </span>
                        </div>
                      </div>

                      {(isAdmin || post.author_id === userProfile.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          aria-label="Delete post"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                      {post.content}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right/End Column: Pending Approvals (Admin) & Quick Branch Communities List */}
        <div className="lg:col-span-4 space-y-5">
          {isAdmin && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <UserCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>
                    {lang === 'ar' ? 'طلبات الانضمام المعلقة' : 'Pending Join Requests'}
                  </span>
                </div>
                <span className="text-xs font-mono-tabular font-bold text-teal-700 dark:text-teal-400">
                  {pendingRequests.length}
                </span>
              </div>

              {pendingRequests.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'ar'
                    ? 'لا توجد طلبات معلقة حالياً.'
                    : 'No pending join requests right now.'}
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto">
                  {pendingRequests.map((reqItem) => {
                    const targetObj =
                      reqItem.target_type === 'community'
                        ? communities.find((c) => c.id === reqItem.target_id)
                        : groups.find((g) => g.id === reqItem.target_id);
                    return (
                      <div
                        key={reqItem.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="text-xs">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {reqItem.user_name}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                            {reqItem.target_type === 'community'
                              ? lang === 'ar'
                                ? 'فرع:'
                                : 'Branch:'
                              : lang === 'ar'
                                ? 'مجموعة:'
                                : 'Group:'}{' '}
                            {targetObj?.name || reqItem.target_id}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingReqId === reqItem.id}
                            onClick={() => void handleReviewRequest(reqItem, 'approved')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{t(lang, 'approveBtn')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={processingReqId === reqItem.id}
                            onClick={() => void handleReviewRequest(reqItem, 'rejected')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{t(lang, 'rejectBtn')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Quick Directory of Branches (Communities) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>{t(lang, 'communitiesNav')}</span>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500">
                {communities.length}
              </span>
            </div>

            {communities.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
            ) : (
              <div className="space-y-2">
                {communities.map((comm) => {
                  const grpCount = groups.filter((g) => g.community_id === comm.id).length;
                  const req = membershipRequests.find(
                    (r) =>
                      r.user_id === userProfile.uid &&
                      r.target_type === 'community' &&
                      r.target_id === comm.id,
                  );
                  return (
                    <button
                      key={comm.id}
                      type="button"
                      onClick={() => onOpenCommunity(comm.id)}
                      className="w-full text-start p-3 rounded-lg bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {comm.name}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-teal-700 dark:text-teal-400 shrink-0">
                          {grpCount} {lang === 'ar' ? 'مجموعات' : 'groups'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                        <span className="truncate">{comm.location}</span>
                        <span>
                          {isAdmin
                            ? lang === 'ar'
                              ? 'دخول مباشر'
                              : 'Admin'
                            : req?.status === 'approved'
                              ? t(lang, 'approvedMemberLabel')
                              : req?.status === 'pending'
                                ? t(lang, 'pendingApprovalLabel')
                                : lang === 'ar'
                                  ? 'استعراض'
                                  : 'View'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: Publish Post */}
      {activeModal === 'post' && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handlePublishPost(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'publishPostAction')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={postScope}
                onChange={(e) => {
                  const next = e.target.value as 'global' | 'community' | 'group';
                  setPostScope(next);
                  if (next !== 'global' && !postCommunityId && communities[0]) {
                    setPostCommunityId(communities[0].id);
                  }
                }}
                className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {isAdmin && (
                  <option value="global">
                    {lang === 'ar' ? 'منشور عام (الرئيسية)' : 'Global Home Feed'}
                  </option>
                )}
                <option value="community">
                  {lang === 'ar' ? 'فرع (مجتمع محدد)' : 'Specific Branch (Community)'}
                </option>
                <option value="group">
                  {lang === 'ar' ? 'دائرة / قسم (مجموعة)' : 'Specific Group'}
                </option>
              </select>

              {postScope !== 'global' && (
                <select
                  value={postCommunityId}
                  onChange={(e) => {
                    setPostCommunityId(e.target.value);
                    setPostGroupId('');
                  }}
                  className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="">{lang === 'ar' ? 'اختر الفرع...' : 'Select Branch...'}</option>
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {postScope === 'group' && (
              <select
                value={postGroupId}
                onChange={(e) => setPostGroupId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">
                  {lang === 'ar' ? 'اختر الدائرة / القسم...' : 'Select Group...'}
                </option>
                {groupsForPostCommunity.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}

            <textarea
              required
              rows={4}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder={lang === 'ar' ? 'محتوى المنشور...' : 'Write your post content...'}
              className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={posting || !postContent.trim()}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {posting ? t(lang, 'loading') : t(lang, 'publishPostAction')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Branch (Create Community) */}
      {activeModal === 'branch' && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateBranch(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'addBranchAction')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                type="text"
                required
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الفرع / المجتمع الجديد' : 'Branch / Community Name'}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <input
                type="text"
                value={branchLocation}
                onChange={(e) => setBranchLocation(e.target.value)}
                placeholder={lang === 'ar' ? 'الموقع الجغرافي / الإقليم' : 'Location / Region'}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <textarea
                rows={3}
                value={branchDesc}
                onChange={(e) => setBranchDesc(e.target.value)}
                placeholder={lang === 'ar' ? 'وصف أهداف ومهام الفرع' : 'Branch mission & description'}
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingBranch || !branchName.trim()}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {savingBranch ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Group (Department / Section inside a Branch) */}
      {activeModal === 'group' && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateGroup(e)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'addGroupAction')}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <select
                required
                value={groupCommunityId}
                onChange={(e) => setGroupCommunityId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="">
                  {lang === 'ar' ? 'اختر الفرع (المجتمع)...' : 'Select Parent Branch...'}
                </option>
                {communities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={groupType}
                onChange={(e) => setGroupType(e.target.value as GroupType)}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="department">{GROUP_TYPE_LABELS.department[lang]}</option>
                <option value="section">{GROUP_TYPE_LABELS.section[lang]}</option>
              </select>

              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الدائرة أو القسم' : 'Department or Section Name'}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />

              <textarea
                rows={3}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                placeholder={lang === 'ar' ? 'وصف المهام والمسؤوليات' : 'Group description'}
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-lg cursor-pointer"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingGroup || !groupName.trim() || !groupCommunityId}
                className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {savingGroup ? t(lang, 'loading') : t(lang, 'confirm')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
