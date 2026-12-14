import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, type Content } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminApp = getAdminApps().length
  ? getAdminApp()
  : initializeAdminApp({
      projectId: firebaseConfig.projectId,
    });
const adminAuth = getAdminAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface AuthenticatedRequest extends Request {
  firebaseUser?: DecodedIdToken;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
    return;
  }
  try {
    req.firebaseUser = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Unauthorized: Invalid authentication token.' });
  }
}

interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'ipsf-platform', timestamp: new Date().toISOString() });
  });

  // Multi-turn Gemini AI Assistant for IPSF
  app.post('/api/gemini/chat', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const {
        message,
        history = [],
        mode = 'general',
        language = 'ar',
        userContext = {},
      } = req.body as {
        message?: string;
        history?: ChatTurnInput[];
        mode?: 'general' | 'fast';
        language?: 'ar' | 'en';
        userContext?: {
          role?: string;
          branch?: string;
          department?: string;
          verifiedHours?: number;
        };
      };

      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      if (message.length > 4000) {
        res.status(400).json({ error: 'Message exceeds maximum length of 4000 characters.' });
        return;
      }

      const selectedModel = mode === 'fast' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';

      const sanitizedHistory: Content[] = Array.isArray(history)
        ? history
            .slice(-16)
            .filter(
              (turn) =>
                turn &&
                (turn.role === 'user' || turn.role === 'model') &&
                typeof turn.text === 'string' &&
                turn.text.trim().length > 0,
            )
            .map((turn) => ({
              role: turn.role,
              parts: [{ text: turn.text.slice(0, 4000) }],
            }))
        : [];

      const systemInstruction =
        language === 'ar'
          ? `أنت المستشار الذكي لمنصة IPSF (المنصة الدولية للتطوع الذكي). تساعد المتطوعين وقادة الأقسام ومديري الدوائر والفروع في:
1) شرح الهيكل الهرمي للمنظمة (الإدارة العالمية -> الفروع -> الدوائر -> الأقسام) وآليات الصلاحيات (RBAC).
2) إرشاد المستخدمين حول الفعاليات، تسجيل الحضور برمز QR، اعتماد الساعات التطوعية، وإصدار الشهادات الرقمية القابلة للتحقق.
3) صياغة التعميمات الإدارية، خطط الطوارئ الإغاثية، وجداول الاجتماعات الآمنة عبر Google Meet.
معلومات المستخدم الحالي: الدور=${userContext.role || 'volunteer'}، الفرع=${userContext.branch || 'Global'}، الدائرة=${userContext.department || 'General'}، الساعات المعتمدة=${userContext.verifiedHours ?? 0}.
أجب بلغة عربية واضحة، مهنية، ومختصرة دون حشو.`
          : `You are the IPSF (International Platform for Smart Volunteering) intelligent operations advisor. You assist volunteers, section leads, department managers, and branch directors with:
1) Navigating the 4-tier organizational hierarchy (Global HQ -> Branches -> Departments -> Sections) and RBAC workflows.
2) Event coordination, QR attendance check-ins, volunteer hour verification, and tamper-proof digital certificates.
3) Drafting multilingual announcements, humanitarian logistics plans, and secure Google Meet briefings.
Current user context: role=${userContext.role || 'volunteer'}, branch=${userContext.branch || 'Global'}, department=${userContext.department || 'General'}, verifiedHours=${userContext.verifiedHours ?? 0}.
Respond concisely, professionally, and actionably.`;

      const chat = ai.chats.create({
        model: selectedModel,
        history: sanitizedHistory,
        config: {
          systemInstruction,
          ...(selectedModel === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const response = await chat.sendMessage({ message: message.trim() });
      res.json({
        reply: response.text ?? '',
        model: selectedModel,
      });
    } catch (error) {
      console.error('Gemini chat error:', error);
      const errMsg = error instanceof Error ? error.message : 'Failed to generate AI response.';
      res.status(500).json({ error: errMsg });
    }
  });

  // Gemini Intelligence Endpoints (Briefing Analytics, Announcement Bilingual Drafting, Event Matching)
  app.post('/api/gemini/analyze', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const { task, payload, language = 'ar' } = req.body as {
        task?: 'executive_briefing' | 'draft_announcement' | 'event_recommendations';
        payload?: Record<string, unknown>;
        language?: 'ar' | 'en';
      };

      if (!task) {
        res.status(400).json({ error: 'Analysis task is required.' });
        return;
      }

      const serializedPayload = JSON.stringify(payload ?? {}).slice(0, 8000);

      if (task === 'executive_briefing') {
        const prompt =
          language === 'ar'
            ? `حلل بيانات منصة IPSF التالية وقدم تقريراً تنفيذياً موجزاً من 3 فقرات قصيرة: (1) تقييم الأداء وتوزيع الساعات عبر الفروع، (2) المخاطر أو الاختناقات التشغيلية المحتملة، (3) توصيتان عمليتان فوريّتان.\nالبيانات: ${serializedPayload}`
            : `Analyze the following IPSF platform metrics and provide a concise 3-part executive briefing: (1) Branch performance & volunteer hours health, (2) Operational bottlenecks or gaps, (3) Two immediate actionable recommendations.\nData: ${serializedPayload}`;

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });
        res.json({ result: response.text ?? '', model: 'gemini-4-hydrogen' });
        return;
      }

      if (task === 'draft_announcement') {
        const prompt = `You are a bilingual communications director for IPSF. Given the user's draft idea or topic, generate a polished JSON object with exact keys: "titleAr", "titleEn", "bodyAr", "bodyEn". Keep each title under 120 characters and each body clear, formal, and structured in 2 short paragraphs. Topic & context: ${serializedPayload}`;

        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });
        res.json({ result: response.text ?? '{}', model: 'gemini-3.5-flash-lite' });
        return;
      }

      if (task === 'event_recommendations') {
        const prompt =
          language === 'ar'
            ? `بناءً على مهارات المتطوع وفرعه والفعاليات المتاحة، رشّح أفضل 3 فعاليات مع سبب واضح ومختصر لكل ترشيح.\nالبيانات: ${serializedPayload}`
            : `Based on the volunteer's skills, branch, and upcoming events, recommend the top 3 matching events with a concise rationale for each.\nData: ${serializedPayload}`;

        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: prompt,
        });
        res.json({ result: response.text ?? '', model: 'gemini-3.5-flash-lite' });
        return;
      }

      res.status(400).json({ error: 'Unsupported analysis task.' });
    } catch (error) {
      console.error('Gemini analyze error:', error);
      const errMsg = error instanceof Error ? error.message : 'Failed to analyze data with Gemini.';
      res.status(500).json({ error: errMsg });
    }
  });

  // Google Meet REST v2 Proxy (Verified Firebase User + User OAuth Access Token)
  app.post('/api/meet/spaces', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const oauthToken = req.headers['x-google-access-token'];
      if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
        res.status(401).json({
          error: 'Google Meet authorization token is missing. Please reconnect Google Meet.',
        });
        return;
      }

      const { accessType = 'TRUSTED' } = req.body as {
        accessType?: 'TRUSTED' | 'RESTRICTED' | 'OPEN';
      };
      const validAccessType = ['TRUSTED', 'RESTRICTED', 'OPEN'].includes(accessType)
        ? accessType
        : 'TRUSTED';

      const meetRes = await fetch('https://meet.googleapis.com/v2/spaces', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${oauthToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          config: {
            accessType: validAccessType,
            entryPointAccess: 'ALL',
          },
        }),
      });

      const data = await meetRes.json();
      if (!meetRes.ok) {
        res.status(meetRes.status).json({
          error: data?.error?.message || 'Failed to create Google Meet space.',
          details: data,
        });
        return;
      }

      res.json(data);
    } catch (error) {
      console.error('Create Google Meet space error:', error);
      res.status(500).json({ error: 'Failed to communicate with Google Meet API.' });
    }
  });

  app.patch('/api/meet/spaces/:spaceId', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const oauthToken = req.headers['x-google-access-token'];
      if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
        res.status(401).json({ error: 'Google Meet authorization token is missing.' });
        return;
      }

      const { spaceId } = req.params;
      if (!spaceId || !/^[a-zA-Z0-9_-]{3,80}$/.test(spaceId)) {
        res.status(400).json({ error: 'Invalid Google Meet space ID.' });
        return;
      }

      const { accessType, moderation } = req.body as {
        accessType?: 'TRUSTED' | 'RESTRICTED' | 'OPEN';
        moderation?: 'ON' | 'OFF';
      };

      const configPayload: Record<string, string> = {};
      const updateMaskFields: string[] = [];

      if (accessType && ['TRUSTED', 'RESTRICTED', 'OPEN'].includes(accessType)) {
        configPayload.accessType = accessType;
        updateMaskFields.push('config.accessType');
      }
      if (moderation && ['ON', 'OFF'].includes(moderation)) {
        configPayload.moderation = moderation;
        updateMaskFields.push('config.moderation');
      }

      if (updateMaskFields.length === 0) {
        res.status(400).json({ error: 'No valid Google Meet settings provided to update.' });
        return;
      }

      const url = `https://meet.googleapis.com/v2/spaces/${encodeURIComponent(spaceId)}?updateMask=${encodeURIComponent(updateMaskFields.join(','))}`;
      const meetRes = await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${oauthToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ config: configPayload }),
      });

      const data = await meetRes.json();
      if (!meetRes.ok) {
        res.status(meetRes.status).json({
          error: data?.error?.message || 'Failed to update Google Meet space.',
        });
        return;
      }

      res.json(data);
    } catch (error) {
      console.error('Update Google Meet space error:', error);
      res.status(500).json({ error: 'Failed to update Google Meet space.' });
    }
  });

  app.post('/api/meet/spaces/:spaceId/end', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const oauthToken = req.headers['x-google-access-token'];
      if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
        res.status(401).json({ error: 'Google Meet authorization token is missing.' });
        return;
      }
      const { spaceId } = req.params;
      if (!spaceId || !/^[a-zA-Z0-9_-]{3,80}$/.test(spaceId)) {
        res.status(400).json({ error: 'Invalid Google Meet space ID.' });
        return;
      }

      const url = `https://meet.googleapis.com/v2/spaces/${encodeURIComponent(spaceId)}:endActiveConference`;
      const meetRes = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${oauthToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });

      if (!meetRes.ok) {
        const data = await meetRes.json().catch(() => ({}));
        res.status(meetRes.status).json({
          error: data?.error?.message || 'Failed to end active Google Meet conference.',
        });
        return;
      }

      res.json({ ended: true });
    } catch (error) {
      console.error('End Google Meet conference error:', error);
      res.status(500).json({ error: 'Failed to end Google Meet conference.' });
    }
  });

  // Google Classroom REST v1 Proxy (Verified Firebase User + User OAuth Access Token)
  app.get('/api/classroom/courses', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const oauthToken = req.headers['x-google-access-token'];
      if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
        res.status(401).json({
          error: 'Google Classroom authorization token is missing. Please connect Google Workspace.',
        });
        return;
      }

      const classroomRes = await fetch(
        'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50',
        {
          headers: {
            Authorization: `Bearer ${oauthToken.trim()}`,
          },
        },
      );

      const data = await classroomRes.json();
      if (!classroomRes.ok) {
        res.status(classroomRes.status).json({
          error: data?.error?.message || 'Failed to list Google Classroom courses.',
        });
        return;
      }

      res.json({ courses: Array.isArray(data.courses) ? data.courses : [] });
    } catch (error) {
      console.error('List Google Classroom courses error:', error);
      res.status(500).json({ error: 'Failed to communicate with Google Classroom API.' });
    }
  });

  app.post('/api/classroom/courses', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const oauthToken = req.headers['x-google-access-token'];
      if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
        res.status(401).json({
          error: 'Google Classroom authorization token is missing. Please connect Google Workspace.',
        });
        return;
      }

      const { name, section, descriptionHeading, description, room } = req.body as {
        name?: string;
        section?: string;
        descriptionHeading?: string;
        description?: string;
        room?: string;
      };

      if (!name || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Course name is required.' });
        return;
      }

      const classroomRes = await fetch('https://classroom.googleapis.com/v1/courses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${oauthToken.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: name.trim().slice(0, 150),
          section: (section || '').trim().slice(0, 100),
          descriptionHeading: (descriptionHeading || name).trim().slice(0, 150),
          description: (description || '').trim().slice(0, 2000),
          room: (room || 'IPSF Online').trim().slice(0, 100),
          ownerId: 'me',
          courseState: 'ACTIVE',
        }),
      });

      const data = await classroomRes.json();
      if (!classroomRes.ok) {
        res.status(classroomRes.status).json({
          error: data?.error?.message || 'Failed to create Google Classroom course.',
        });
        return;
      }

      res.json(data);
    } catch (error) {
      console.error('Create Google Classroom course error:', error);
      res.status(500).json({ error: 'Failed to communicate with Google Classroom API.' });
    }
  });

  app.get(
    '/api/classroom/courses/:courseId/details',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const oauthToken = req.headers['x-google-access-token'];
        if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
          res.status(401).json({
            error: 'Google Classroom authorization token is missing. Please connect Google Workspace.',
          });
          return;
        }

        const { courseId } = req.params;
        if (!courseId || !/^[a-zA-Z0-9_-]{1,128}$/.test(courseId)) {
          res.status(400).json({ error: 'Invalid Google Classroom course ID.' });
          return;
        }

        const authHeaders = { Authorization: `Bearer ${oauthToken.trim()}` };
        const base = `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}`;

        const [courseRes, annRes, workRes, matRes] = await Promise.all([
          fetch(base, { headers: authHeaders }),
          fetch(`${base}/announcements?pageSize=10`, { headers: authHeaders }),
          fetch(`${base}/courseWork?pageSize=15`, { headers: authHeaders }),
          fetch(`${base}/courseWorkMaterials?pageSize=15`, { headers: authHeaders }),
        ]);

        const courseData = await courseRes.json();
        if (!courseRes.ok) {
          res.status(courseRes.status).json({
            error: courseData?.error?.message || 'Failed to load Google Classroom course details.',
          });
          return;
        }

        const annData = annRes.ok ? await annRes.json() : { announcements: [] };
        const workData = workRes.ok ? await workRes.json() : { courseWork: [] };
        const matData = matRes.ok ? await matRes.json() : { courseWorkMaterial: [] };

        res.json({
          course: courseData,
          announcements: Array.isArray(annData.announcements) ? annData.announcements : [],
          courseWork: Array.isArray(workData.courseWork) ? workData.courseWork : [],
          courseWorkMaterials: Array.isArray(matData.courseWorkMaterial)
            ? matData.courseWorkMaterial
            : [],
        });
      } catch (error) {
        console.error('Get Google Classroom course details error:', error);
        res.status(500).json({ error: 'Failed to load Google Classroom details.' });
      }
    },
  );

  app.post(
    '/api/classroom/courses/:courseId/announcements',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const oauthToken = req.headers['x-google-access-token'];
        if (typeof oauthToken !== 'string' || !oauthToken.trim()) {
          res.status(401).json({ error: 'Google Classroom authorization token is missing.' });
          return;
        }

        const { courseId } = req.params;
        if (!courseId || !/^[a-zA-Z0-9_-]{1,128}$/.test(courseId)) {
          res.status(400).json({ error: 'Invalid Google Classroom course ID.' });
          return;
        }

        const { text } = req.body as { text?: string };
        if (!text || typeof text !== 'string' || !text.trim()) {
          res.status(400).json({ error: 'Announcement text is required.' });
          return;
        }

        const classroomRes = await fetch(
          `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/announcements`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${oauthToken.trim()}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: text.trim().slice(0, 3000),
              state: 'PUBLISHED',
            }),
          },
        );

        const data = await classroomRes.json();
        if (!classroomRes.ok) {
          res.status(classroomRes.status).json({
            error: data?.error?.message || 'Failed to publish Classroom announcement.',
          });
          return;
        }

        res.json(data);
      } catch (error) {
        console.error('Post Google Classroom announcement error:', error);
        res.status(500).json({ error: 'Failed to post Classroom announcement.' });
      }
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`IPSF server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
