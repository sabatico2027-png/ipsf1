import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

export async function initializeIpsfOrganization(actorUid: string, actorName: string): Promise<void> {
  try {
    const batch = writeBatch(db);

    const communities = [
      {
        id: 'comm-mena',
        name: 'فرع الشرق الأوسط وشمال أفريقيا',
        nameAr: 'فرع الشرق الأوسط وشمال أفريقيا',
        nameEn: 'Middle East & North Africa Branch',
        description:
          'مجتمع تنسيق المبادرات التطوعية والإغاثية والتمكين الشبابي في منطقة الشرق الأوسط وشمال أفريقيا.',
        location: 'عمّان / الرياض / القاهرة',
      },
      {
        id: 'comm-europe',
        name: 'فرع أوروبا الإقليمي',
        nameAr: 'فرع أوروبا الإقليمي',
        nameEn: 'Europe Regional Branch',
        description:
          'مجتمع الفرق التطوعية والتقنية وبناء القدرات عبر الفروع الأوروبية والمقر الرئيسي في جنيف.',
        location: 'جنيف / برلين / باريس',
      },
    ];

    for (const c of communities) {
      batch.set(doc(db, 'communities', c.id), {
        ...c,
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: actorUid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    const groups = [
      {
        id: 'grp-relief',
        community_id: 'comm-mena',
        name: 'دائرة الإغاثة والطوارئ',
        nameAr: 'دائرة الإغاثة والطوارئ',
        nameEn: 'Relief & Emergency Department',
        type: 'department',
        description: 'إدارة القوافل الطبية والإغاثية والاستجابة الميدانية العاجلة.',
      },
      {
        id: 'grp-logistics',
        community_id: 'comm-mena',
        name: 'قسم الدعم اللوجستي والإمداد',
        nameAr: 'قسم الدعم اللوجستي والإمداد',
        nameEn: 'Logistics & Supply Chain Section',
        type: 'section',
        description: 'تجهيز المخازن، فرز الشحنات، وتتبع سلاسل الإمداد للمتطوعين.',
      },
      {
        id: 'grp-tech',
        community_id: 'comm-europe',
        name: 'دائرة التكنولوجيا والتحول الرقمي',
        nameAr: 'دائرة التكنولوجيا والتحول الرقمي',
        nameEn: 'Technology & Digital Operations',
        type: 'department',
        description: 'تطوير الأنظمة الذكية، التدريب الرقمي، وإدارة منصات التعليم.',
      },
      {
        id: 'grp-training',
        community_id: 'comm-europe',
        name: 'قسم التدريب وبناء القدرات',
        nameAr: 'قسم التدريب وبناء القدرات',
        nameEn: 'Training & Capacity Building Section',
        type: 'section',
        description: 'تنظيم البرامج التدريبية وورش القيادة عبر Google Classroom و Meet.',
      },
    ];

    for (const g of groups) {
      batch.set(doc(db, 'groups', g.id), {
        ...g,
        google_classroom_id: '',
        google_classroom_link: '',
        created_by: actorUid,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    const units = [
      {
        id: 'hq-global',
        nameAr: 'الإدارة المركزية العالمية - جنيف',
        nameEn: 'Global Headquarters - Geneva',
        type: 'global_hq',
        parentId: '',
        region: 'Global',
        code: 'IPSF-HQ',
        leadName: actorName,
        memberCount: 1420,
      },
      {
        id: 'comm-mena',
        nameAr: 'فرع الشرق الأوسط وشمال أفريقيا',
        nameEn: 'Middle East & North Africa Branch',
        type: 'branch',
        parentId: 'hq-global',
        region: 'MENA',
        code: 'BR-MENA',
        leadName: actorName,
        memberCount: 540,
      },
      {
        id: 'comm-europe',
        nameAr: 'فرع أوروبا الإقليمي',
        nameEn: 'Europe Regional Branch',
        type: 'branch',
        parentId: 'hq-global',
        region: 'Europe',
        code: 'BR-EUR',
        leadName: 'Marcus Weber',
        memberCount: 410,
      },
      {
        id: 'grp-relief',
        nameAr: 'دائرة الإغاثة والطوارئ',
        nameEn: 'Relief & Emergency Department',
        type: 'department',
        parentId: 'comm-mena',
        region: 'MENA',
        code: 'DEP-RLF',
        leadName: 'م. طارق العتيبي',
        memberCount: 220,
      },
      {
        id: 'grp-tech',
        nameAr: 'دائرة التكنولوجيا والتحول الرقمي',
        nameEn: 'Technology & Digital Operations',
        type: 'department',
        parentId: 'comm-europe',
        region: 'Europe',
        code: 'DEP-TECH',
        leadName: 'Elena Rostova',
        memberCount: 165,
      },
    ];

    for (const unit of units) {
      batch.set(doc(db, 'orgUnits', unit.id), {
        ...unit,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'posts', 'post-welcome-ipsf'), {
      id: 'post-welcome-ipsf',
      author_id: actorUid,
      author_name: actorName,
      author_role: 'admin',
      community_id: '',
      group_id: '',
      is_global: true,
      content:
        'مرحباً بكم في منصة IPSF الدولية للتطوع الذكي! يمكنكم الآن استعراض الفروع كـ مجتمعات مستقلة، طلب الانضمام إلى الدوائر والأقسام، ومتابعة الدورات عبر Google Classroom.',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    batch.set(doc(db, 'events', 'evt-relief-2026'), {
      id: 'evt-relief-2026',
      titleAr: 'حملة تجهيز قوافل الإغاثة الطبية العاجلة',
      titleEn: 'Emergency Medical Relief Logistics Mobilization',
      descriptionAr: 'تجهيز وفرز الإمدادات الطبية العاجلة وتوزيعها عبر مراكز الاستجابة الإقليمية بمشاركة فرق الدعم اللوجستي.',
      descriptionEn: 'Sorting, verifying, and dispatching urgent medical relief kits through regional response hubs with logistics teams.',
      mode: 'in_person',
      location: 'Amman Logistics Hub · MENA',
      capacity: 120,
      registeredCount: 1,
      orgBranchId: 'comm-mena',
      orgDepartmentId: 'grp-relief',
      orgSectionId: 'grp-logistics',
      qrCheckInCode: 'IPSF-QR-RLF2026',
      startAt: '2026-12-20T09:00',
      endAt: '2026-12-20T15:00',
      hoursValue: 6,
      status: 'upcoming',
      createdBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'events', 'evt-summit-2026'), {
      id: 'evt-summit-2026',
      titleAr: 'الملتقى الدولي لتدريب قادة التطوع الرقمي',
      titleEn: 'Global Digital Volunteering Leadership Workshop',
      descriptionAr: 'ورشة تدريبية تفاعلية عن بُعد حول تنسيق الفرق متعددة المناطق وأمن البيانات التطوعية.',
      descriptionEn: 'Interactive virtual workshop covering multi-region coordination, QR attendance governance, and humanitarian data security.',
      mode: 'online',
      location: 'Google Meet & Classroom',
      capacity: 250,
      registeredCount: 1,
      orgBranchId: 'comm-europe',
      orgDepartmentId: 'grp-tech',
      orgSectionId: 'grp-training',
      qrCheckInCode: 'IPSF-QR-TECH2026',
      startAt: '2026-12-22T14:00',
      endAt: '2026-12-22T17:00',
      hoursValue: 3,
      status: 'upcoming',
      createdBy: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'communities/groups/posts');
  }
}
