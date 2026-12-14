export type Language = 'ar' | 'en';

export type UserRole =
  | 'admin'
  | 'staff'
  | 'volunteer'
  | 'section_lead'
  | 'department_manager'
  | 'branch_director'
  | 'super_admin';

export type CanonicalRole = 'admin' | 'staff' | 'volunteer';

export function isAdminUser(
  profile?: { role?: UserRole; is_approved_bypass?: boolean } | null,
): boolean {
  if (!profile) return false;
  return (
    profile.role === 'admin' ||
    profile.role === 'super_admin' ||
    profile.is_approved_bypass === true
  );
}

export function isStaffOrAdminUser(
  profile?: { role?: UserRole; is_approved_bypass?: boolean } | null,
): boolean {
  if (!profile) return false;
  if (isAdminUser(profile)) return true;
  return ['staff', 'branch_director', 'department_manager', 'section_lead'].includes(
    profile.role || '',
  );
}

export type OrgUnitType = 'global_hq' | 'branch' | 'department' | 'section';
export type GroupType = 'department' | 'section';
export type MembershipTargetType = 'community' | 'group';
export type MembershipStatus = 'pending' | 'approved' | 'rejected';

export type NavTab =
  | 'home'
  | 'communities'
  | 'events'
  | 'hours'
  | 'certificates'
  | 'meetings'
  | 'dashboard'
  | 'admin'
  | 'verify';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export type NotifyFn = (type: ToastMessage['type'], message: string) => void;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  is_approved_bypass?: boolean;
  orgBranchId?: string;
  orgDepartmentId?: string;
  orgSectionId?: string;
  country?: string;
  phone?: string;
  preferredLanguage?: Language;
  skills?: string[];
  verifiedHours: number;
  pendingHours: number;
  twoFactorEnabled: boolean;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  is_approved_bypass?: boolean;
  orgBranchId?: string;
  orgDepartmentId?: string;
  orgSectionId?: string;
  verifiedHours: number;
  badgesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Community {
  id: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  description: string;
  location: string;
  google_classroom_id?: string;
  google_classroom_link?: string;
  created_by: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface Group {
  id: string;
  community_id: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  type: GroupType;
  description: string;
  google_classroom_id?: string;
  google_classroom_link?: string;
  created_by: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface MembershipRequest {
  id: string;
  user_id: string;
  user_name: string;
  target_type: MembershipTargetType;
  target_id: string;
  community_id?: string;
  status: MembershipStatus;
  reviewed_by?: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface Post {
  id: string;
  author_id: string;
  author_name: string;
  author_role?: string;
  community_id?: string;
  group_id?: string;
  is_global: boolean;
  content: string;
  created_at?: unknown;
  updated_at?: unknown;
}

export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  descriptionHeading?: string;
  description?: string;
  room?: string;
  alternateLink?: string;
  enrollmentCode?: string;
  courseState?: string;
}

export interface ClassroomDetails {
  course: ClassroomCourse;
  announcements: {
    id: string;
    text?: string;
    alternateLink?: string;
    updateTime?: string;
  }[];
  courseWork: {
    id: string;
    title?: string;
    description?: string;
    alternateLink?: string;
    maxPoints?: number;
    state?: string;
  }[];
  courseWorkMaterials: {
    id: string;
    title?: string;
    description?: string;
    alternateLink?: string;
  }[];
}

export interface OrgUnit {
  id: string;
  nameAr: string;
  nameEn: string;
  type: OrgUnitType;
  parentId?: string;
  region?: string;
  code: string;
  leadName?: string;
  memberCount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IpsfEvent {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  mode: 'in_person' | 'online' | 'hybrid';
  location?: string;
  meetUri?: string;
  meetSpaceName?: string;
  google_classroom_id?: string;
  google_classroom_link?: string;
  capacity: number;
  registeredCount: number;
  orgBranchId: string;
  orgDepartmentId?: string;
  orgSectionId?: string;
  qrCheckInCode: string;
  startAt?: string;
  endAt?: string;
  hoursValue: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  eventTitle: string;
  userId: string;
  userName: string;
  orgBranchId?: string;
  orgDepartmentId?: string;
  orgSectionId?: string;
  status: 'registered' | 'checked_in' | 'completed' | 'cancelled';
  hoursLogged: number;
  hoursStatus: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  qrVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicCertificate {
  verificationId: string;
  userId: string;
  recipientName: string;
  eventId?: string;
  eventTitleAr: string;
  eventTitleEn: string;
  branchNameAr?: string;
  branchNameEn?: string;
  hours: number;
  status: 'valid' | 'revoked';
  issuedBy?: string;
  issuedAt?: unknown;
}

export interface MeetingRoom {
  id: string;
  titleAr: string;
  titleEn: string;
  meetUri: string;
  meetSpaceName?: string;
  meetingCode?: string;
  accessType: 'TRUSTED' | 'RESTRICTED' | 'OPEN';
  waitingRoomEnabled: boolean;
  passcodeHash?: string;
  orgBranchId?: string;
  orgDepartmentId?: string;
  hostUid: string;
  hostName: string;
  status: 'scheduled' | 'live' | 'ended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetPath: string;
  summary: string;
  createdAt?: unknown;
}
