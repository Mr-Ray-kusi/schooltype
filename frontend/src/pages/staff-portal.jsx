import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { BookOpen, GraduationCap, LogOut, MessageSquare, Moon, Pencil, Save, Smartphone, Sun, User, Users } from 'lucide-react';
import AdministratorSchool from '../components/AdministratorSchool';
import AccountantFees from '../components/AccountantFees';
import SchoolWallet from './school-wallet';
import Payments from './payments';
import { AuthContext } from '../contexts/authcontext';
import { SUBSCRIPTION_READ_ONLY_MESSAGE } from '../utils/subscriptionAccess';
import useLiteMode from '../hooks/useLiteMode';
import { readStaffPortalSession, staffPortalSessionForPath } from '../utils/staffPortalSession';
import { clearPersistedCache, notifySchoolDataChanged, onSchoolDataChanged } from '../utils/requestCache';
import { readCsrfToken, writeCsrfToken, applyCsrfHeader } from '../utils/csrf';

const ROLES = ['Administrator', 'Teacher', 'Accountant'];
const ATTITUDES = ['Excellent', 'Good', 'Bad', 'Worse'];
const SESSION_KEY = 'staffPortalSession';

const normalizeClassKey = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const restoredPortalSession = () => {
  if (typeof window === 'undefined') return null;
  const session = staffPortalSessionForPath(readStaffPortalSession(sessionStorage), window.location.pathname);
  if (session?.csrfToken) writeCsrfToken(session.csrfToken);
  return session;
};

const StaffPortal = () => {
  const { token: tokenParam, schoolSlug } = useParams();
  const restored = restoredPortalSession();
  const [token, setToken] = useState(tokenParam || restored?.portalToken || null);
  const [resolvingSlug, setResolvingSlug] = useState(Boolean(schoolSlug && !tokenParam));
  const [schoolName, setSchoolName] = useState(restored?.schoolName || '');
  const [linkError, setLinkError] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [role, setRole] = useState('Teacher');
  const [loggingIn, setLoggingIn] = useState(false);
  const [sessionToken, setSessionToken] = useState(restored?.sessionToken || null);
  const tokenRef = useRef(sessionToken);
  tokenRef.current = sessionToken;
  const [staff, setStaff] = useState(restored?.staff || null);
  const [students, setStudents] = useState([]);
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [term, setTerm] = useState('Term 1');
  const [draftScores, setDraftScores] = useState({});
  const [loadingPortal, setLoadingPortal] = useState(true);
  const [savingAll, setSavingAll] = useState(false);
  const [promotionResult, setPromotionResult] = useState(null);
  const [scoreLock, setScoreLock] = useState({ published: false, canEdit: true });
  const [hasSavedScores, setHasSavedScores] = useState(false);
  const [editingSaved, setEditingSaved] = useState(false);
  const [schoolRecord, setSchoolRecord] = useState(restored?.school || null);
  const [financeTab, setFinanceTab] = useState('payments');
  const [teacherTab, setTeacherTab] = useState('scores');
  const [owingSmsOpen, setOwingSmsOpen] = useState(false);
  const [momoPhone, setMomoPhone] = useState(restored?.staff?.momo_phone || '');
  const [savingPay, setSavingPay] = useState(false);
  const { liteMode, toggleLiteMode } = useLiteMode('staff');

  const themeToggle = (
    <button
      type="button"
      onClick={toggleLiteMode}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm ${
        liteMode
          ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
          : 'border-slate-600 text-slate-200 hover:bg-slate-800'
      }`}
      aria-pressed={liteMode}
    >
      {liteMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      {liteMode ? 'Dark' : 'Lite'}
    </button>
  );

  const authHeaders = useMemo(
    () => (sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
    [sessionToken]
  );

  useEffect(() => {
    if (!schoolSlug || tokenParam) {
      setResolvingSlug(false);
      if (tokenParam) setToken(tokenParam);
      return undefined;
    }
    let cancelled = false;
    const resolve = async () => {
      setResolvingSlug(true);
      setLinkError('');
      try {
        const { data } = await axios.get(
          `/api/public/staff-portal/${encodeURIComponent(schoolSlug)}`
        );
        if (!cancelled) {
          setSchoolName(data.schoolName || 'School');
        }
      } catch (err) {
        if (!cancelled) {
          setLinkError(err.response?.data?.error || 'Invalid or inactive staff portal link');
        }
      } finally {
        if (!cancelled) setResolvingSlug(false);
      }
    };
    resolve();
    return () => {
      cancelled = true;
    };
  }, [schoolSlug, tokenParam]);

  useEffect(() => {
    if (!token) {
      if (schoolSlug) {
        if (!resolvingSlug) setLoadingPortal(false);
        return undefined;
      }
      if (!resolvingSlug) {
        setLoadingPortal(false);
        setLinkError('Invalid or inactive staff portal link');
      }
      return undefined;
    }
    let cancelled = false;
    const loadSchool = async () => {
      setLoadingPortal(true);
      setLinkError('');
      try {
        const { data } = await axios.get(`/api/staff-portal/${token}/school`);
        if (!cancelled) setSchoolName(data.schoolName || 'School');
      } catch (err) {
        if (!cancelled) {
          setLinkError(err.response?.data?.error || 'Invalid or inactive staff portal link');
        }
      } finally {
        if (!cancelled) setLoadingPortal(false);
      }
    };
    loadSchool();
    return () => {
      cancelled = true;
    };
  }, [token, resolvingSlug, schoolSlug]);

  const persistSession = (nextToken, nextStaff, nextSchool, nextSchoolRecord) => {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        portalToken: token || tokenParam || null,
        schoolSlug: schoolSlug || null,
        portalPath: window.location.pathname,
        sessionToken: nextToken,
        csrfToken: readCsrfToken() || undefined,
        staff: nextStaff,
        schoolName: nextSchool,
        school: nextSchoolRecord || null,
      })
    );
  };

  const signOut = async () => {
    try {
      await axios.post(
        '/api/staff-portal/logout',
        {},
        { headers: { Authorization: `Bearer ${tokenRef.current || ''}` }, skipAuthRefresh: true }
      );
    } catch {
      // The server session is cleared when the cookie is still present.
    }
    clearSession();
  };

  const clearSession = () => {
    clearPersistedCache();
    sessionStorage.removeItem(SESSION_KEY);
    setSessionToken(null);
    setStaff(null);
    setStudents([]);
    setDraftScores({});
    setSchoolRecord(null);
    setMomoPhone('');
  };

  useEffect(() => {
    if (!sessionToken) return undefined;
    const id = axios.interceptors.request.use((config) => {
      config.headers = config.headers || {};
      const path = String(config.url || '')
        .replace(/^https?:\/\/[^/]+/i, '')
        .split('?')[0];
      const staffPortalSchoolApi =
        path.includes('/api/staff-portal/session') ||
        /^\/api\/(payroll|students|staff|non-staff|classes|subjects|academic-terms|attendance|scanner|report-cards|alumni|fees|wallet)(\/|$)/.test(
          path
        ) ||
        /^\/api\/school\/(branding|fees-settings)(\/|$)/.test(path);
      if (staffPortalSchoolApi) {
        config.headers.Authorization = `Bearer ${tokenRef.current}`;
        Object.assign(config.headers, applyCsrfHeader(config.headers));
      }
      return config;
    });
    return () => axios.interceptors.request.eject(id);
  }, [sessionToken]);

  useEffect(() => {
    const id = axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const config = error.config;
        const url = String(config?.url || '');
        if (
          error.response?.status !== 401 ||
          !tokenRef.current ||
          config?._staffRetried ||
          config?.skipAuthRefresh ||
          url.includes('/api/staff-portal/refresh') ||
          url.includes('/login')
        ) {
          return Promise.reject(error);
        }
        config._staffRetried = true;
        try {
          const { data } = await axios.post('/api/staff-portal/refresh', {}, { skipAuthRefresh: true });
          if (!data?.sessionToken) return Promise.reject(error);
          tokenRef.current = data.sessionToken;
          setSessionToken(data.sessionToken);
          if (data.csrfToken) writeCsrfToken(data.csrfToken);
          try {
            const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
            if (saved?.sessionToken) {
              saved.sessionToken = data.sessionToken;
              if (data.csrfToken) saved.csrfToken = data.csrfToken;
              sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved));
            }
          } catch {
            // ignore a private-mode session
          }
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${data.sessionToken}`;
          return axios(config);
        } catch {
          return Promise.reject(error);
        }
      }
    );
    return () => axios.interceptors.response.eject(id);
  }, []);

  const loadTeacherData = useCallback(
    async (subject, className, selectedTerm) => {
      if (!sessionToken) return;
      try {
        const [studentsRes, scoresRes] = await Promise.all([
          axios.get('/api/staff-portal/session/students', { headers: authHeaders }),
          axios.get('/api/staff-portal/session/scores', {
            headers: authHeaders,
            params: { subject, className, term: selectedTerm },
          }),
        ]);
        setStudents(studentsRes.data || []);
        const payload = scoresRes.data;
        const rows = Array.isArray(payload) ? payload : payload?.scores || [];
        setScoreLock(Array.isArray(payload) ? { published: false, canEdit: true } : payload?.lock || { published: false, canEdit: true });
        const nextDraft = {};
        for (const row of rows) {
          nextDraft[row.student_id] = {
            score: row.score ?? '',
            maxScore: row.max_score ?? 100,
            attitude: row.attitude || '',
          };
        }
        setDraftScores(nextDraft);
        const selectedKey = normalizeClassKey(className);
        const inClass = (studentsRes.data || []).filter(
          (student) => !selectedKey || normalizeClassKey(student.class) === selectedKey
        );
        const complete =
          inClass.length > 0 &&
          inClass.every((student) => {
            const draft = nextDraft[student.id];
            return draft && draft.score !== '' && draft.score != null && Number.isFinite(Number(draft.score));
          });
        setHasSavedScores(complete);
        setEditingSaved(false);
      } catch (err) {
        toast.error(err.response?.data?.error || 'Failed to load portal data');
        if (err.response?.status === 401) clearSession();
      }
    },
    [authHeaders, sessionToken]
  );

  useEffect(() => {
    if (!sessionToken) return undefined;
    let cancelled = false;
    const restore = async () => {
      try {
        const { data } = await axios.get('/api/staff-portal/session/me', { headers: authHeaders });
        if (cancelled) return;
        setStaff(data.staff);
        setMomoPhone(data.staff?.momo_phone || '');
        setSchoolName(data.schoolName || schoolName);
        if (data.school) setSchoolRecord(data.school);
        if (data.currentTerm) setTerm(data.currentTerm);
        persistSession(sessionToken, data.staff, data.schoolName || schoolName, data.school || schoolRecord);
        const firstSubject = data.staff.subjects?.[0] || '';
        const firstClass = data.staff.classNames?.[0] || '';
        setSelectedSubject((prev) => prev || firstSubject);
        setSelectedClass((prev) => prev || firstClass);
      } catch (err) {
        if (!cancelled && err.response?.status === 401) clearSession();
      }
    };
    restore();
    const stop = onSchoolDataChanged((prefixes) => {
      if (
        prefixes.includes('visible') ||
        prefixes.some((prefix) => !prefix || prefix === 'staff' || prefix.startsWith('staff'))
      ) {
        restore();
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [sessionToken, authHeaders]);

  useEffect(() => {
    if (!staff || String(staff.role).toLowerCase() !== 'teacher') return;
    if (!selectedSubject || !selectedClass) return;
    loadTeacherData(selectedSubject, selectedClass, term);
  }, [staff, selectedSubject, selectedClass, term, loadTeacherData]);

  useEffect(() => {
    if (!sessionToken || !staff) return undefined;
    document.documentElement.classList.add('staff-portal-lock');
    return () => document.documentElement.classList.remove('staff-portal-lock');
  }, [sessionToken, staff]);

  useEffect(() => {
    if (!sessionToken || !staff) return undefined;
    const headers = { Authorization: `Bearer ${sessionToken}` };
    const send = (events) => {
      axios
        .post('/api/staff-portal/session/telemetry', { events, schoolName }, { headers })
        .catch(() => {});
    };
    const isTeacher = String(staff.role).toLowerCase() === 'teacher';
    const activity =
      isTeacher && selectedSubject && selectedClass
        ? `Entering ${selectedSubject} scores for ${selectedClass}`
        : `Signed in as ${staff.role}`;
    send([
      {
        type: 'page_view',
        path: '/staff-portal',
        meta: { activity, staffName: staff.name },
      },
    ]);
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      send([
        {
          type: 'heartbeat',
          path: '/staff-portal',
          meta: { activity, staffName: staff.name },
        },
      ]);
    }, 45000);
    return () => clearInterval(id);
  }, [sessionToken, staff, schoolName, selectedSubject, selectedClass]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!token && !schoolSlug) return;
    setLoggingIn(true);
    try {
      const loginUrl = token
        ? `/api/staff-portal/${token}/login`
        : `/api/public/staff-portal/${encodeURIComponent(schoolSlug)}/login`;
      const { data } = await axios.post(loginUrl, { accessCode, role });
      if (data.csrfToken) writeCsrfToken(data.csrfToken);
      setSessionToken(data.sessionToken);
      setStaff(data.staff);
      setMomoPhone(data.staff?.momo_phone || '');
      setSchoolName(data.schoolName || schoolName);
      if (data.school) setSchoolRecord(data.school);
      persistSession(data.sessionToken, data.staff, data.schoolName, data.school);
      setSelectedSubject(data.staff.subjects?.[0] || '');
      setSelectedClass(data.staff.classNames?.[0] || '');
      toast.success(`Welcome, ${data.staff.name}`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const classStudents = useMemo(() => {
    if (!selectedClass) return students;
    const selectedKey = normalizeClassKey(selectedClass);
    return students.filter((student) => normalizeClassKey(student.class) === selectedKey);
  }, [students, selectedClass]);

  const hasEnteredMark = (student) => {
    const draft = draftScores[student.id];
    if (!draft || draft.score === '' || draft.score == null) return false;
    return Number.isFinite(Number(draft.score));
  };

  const markedCount = classStudents.filter(hasEnteredMark).length;
  const allMarksEntered = classStudents.length > 0 && markedCount === classStudents.length;

  const saveAllScores = async () => {
    if (planReadOnly) {
      toast.error(SUBSCRIPTION_READ_ONLY_MESSAGE);
      return;
    }
    if (!allMarksEntered || savingAll || (scoreLock?.published && !scoreLock?.canEdit)) return;
    setSavingAll(true);
    try {
      const { data } = await axios.post(
        '/api/staff-portal/session/scores/batch',
        {
          subject: selectedSubject,
          className: selectedClass,
          term,
          entries: classStudents.map((student) => {
            const draft = draftScores[student.id] || { score: '', maxScore: 100, attitude: '' };
            return {
              studentId: student.id,
              className: selectedClass || student.class,
              score: draft.score,
              maxScore: draft.maxScore,
              attitude: draft.attitude || null,
            };
          }),
        },
        { headers: authHeaders }
      );
      setPromotionResult(data?.promotions || null);
      if (data?.failed?.length) {
        toast.error(data.message || `Saved with ${data.failed.length} errors`);
        setEditingSaved(true);
      } else {
        toast.success(data?.message || `Saved ${classStudents.length} scores`);
        setHasSavedScores(true);
        setEditingSaved(false);
      }
      await loadTeacherData(selectedSubject, selectedClass, term);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save scores');
    } finally {
      setSavingAll(false);
    }
  };

  const savePaymentDetails = async (event) => {
    event.preventDefault();
    if (schoolRecord?.subscription_read_only || schoolRecord?.subscription_frozen) {
      toast.error(SUBSCRIPTION_READ_ONLY_MESSAGE);
      return;
    }
    if (savingPay) return;
    setSavingPay(true);
    try {
      const { data } = await axios.patch(
        '/api/staff-portal/session/me',
        { momo_phone: momoPhone },
        { headers: authHeaders }
      );
      const nextStaff = {
        ...staff,
        ...(data.staff || {}),
        momo_phone: data.momo_phone || data.staff?.momo_phone || '',
      };
      setStaff(nextStaff);
      setMomoPhone(nextStaff.momo_phone);
      persistSession(sessionToken, nextStaff, schoolName, schoolRecord);
      notifySchoolDataChanged(['staff', 'staff-combined']);
      toast.success('Payment details updated. The school can use this number to pay you.');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not update payment details');
    } finally {
      setSavingPay(false);
    }
  };

  const signedIn = Boolean(sessionToken && staff);

  if (!signedIn && (resolvingSlug || loadingPortal)) {
    return (
      <div className={`flex min-h-screen items-center justify-center ${liteMode ? 'lite-shell bg-slate-100 text-slate-700' : 'bg-slate-950 text-slate-300'}`}>
        Loading staff portal…
      </div>
    );
  }

  if (!signedIn && linkError) {
    return (
      <div className={`flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center ${liteMode ? 'lite-shell bg-slate-100' : 'bg-slate-950'}`}>
        <h1 className={`text-2xl font-bold ${liteMode ? 'text-slate-900' : 'text-white'}`}>Staff portal unavailable</h1>
        <p className={liteMode ? 'text-slate-800' : 'text-slate-200'}>{linkError}</p>
      </div>
    );
  }

  if (!sessionToken || !staff) {
    return (
      <div className={`relative min-h-dvh overflow-x-clip overflow-y-auto ${liteMode ? 'lite-shell bg-slate-100 text-slate-900' : 'bg-slate-950 text-white'}`}>
        {!liteMode && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 55% 40% at 50% 0%, rgba(52,152,219,0.18), transparent 55%), #020617',
            }}
          />
        )}
        <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
          <div className="mb-6 flex justify-end">{themeToggle}</div>
          <p className={`text-xs font-semibold uppercase tracking-[0.2em] ${liteMode ? 'text-sky-700' : 'text-sky-300/90'}`}>
            Staff portal
          </p>
          <h1 className={`mt-2 font-display text-3xl font-bold ${liteMode ? 'text-slate-900' : 'text-white'}`}>
            {schoolName}
          </h1>
          <form
            onSubmit={handleLogin}
            className={`mt-8 space-y-4 rounded-3xl border p-6 ${
              liteMode ? 'border-slate-200 bg-white' : 'border-slate-700/80 bg-slate-900/70'
            }`}
          >
            <div>
              <label className="mb-1.5 block text-sm text-slate-300">Access code</label>
              <input
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                className="w-full rounded-xl border border-slate-600 bg-slate-950/70 px-4 py-3 text-base text-white"
                placeholder="SCH-XXXXXXXX"
                required
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm text-slate-300">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full rounded-xl border border-slate-600 bg-slate-950/70 px-4 py-3 text-base text-white"
                required
              >
                {ROLES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-full bg-sky-500 py-3 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
            >
              {loggingIn ? 'Signing in…' : 'Enter portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isTeacher = String(staff.role).toLowerCase() === 'teacher';
  const isAccountant = String(staff.role).toLowerCase() === 'accountant';
  const isAdministrator = ['administrator', 'headteacher', 'head teacher', 'headmistress', 'headmaster'].includes(
    String(staff.role).toLowerCase()
  );
  const shellPad = 'px-4 sm:px-5 lg:px-6';
  const shellPadL = 'pl-4 sm:pl-5 lg:pl-6';
  const shellPadR = 'pr-4 sm:pr-5 lg:pr-6';
  const navBtn =
    'flex shrink-0 items-center rounded-lg px-2 py-1.5 text-left text-[13px] font-medium leading-snug lg:w-full';
  const scoresLocked = Boolean(scoreLock?.published && !scoreLock?.canEdit);
  const viewingSaved = hasSavedScores && !editingSaved && !scoresLocked;
  const planReadOnly = Boolean(schoolRecord?.subscription_read_only || schoolRecord?.subscription_frozen);
  const canWrite = !planReadOnly;
  const canDownload = canWrite;
  const fieldsLocked = savingAll || scoresLocked || viewingSaved || planReadOnly;
  const portalAuth = {
    token: sessionToken,
    school: schoolRecord || {
      name: schoolName,
      role: 'school',
      plan_approved: true,
      plan_status: 'approved',
    },
    isSuperAdmin: false,
    isPlanApproved: true,
    isSubscriptionActive: schoolRecord?.subscription_active !== false,
    isSubscriptionReadOnly: planReadOnly,
    canWrite,
    canRecordFees: schoolRecord?.subscription_frozen !== true && schoolRecord?.subscription_can_record_fees !== false,
    canDownload,
    includesPlanFeature: () => true,
    hasFeature: () => true,
    hasMessaging: false,
    persistSchool: (next) => setSchoolRecord((prev) => ({ ...(prev || {}), ...next })),
    refreshSchool: async () => {},
    loading: false,
  };

  const cardClass = liteMode ? 'border-slate-200 bg-white' : 'border-slate-700 bg-slate-900/60';
  const mutedClass = liteMode ? 'text-slate-600' : 'text-slate-300';
  const aboutMePanel = (
    <section className={`space-y-4 rounded-2xl border px-4 py-5 sm:px-5 ${cardClass}`}>
      <div>
        <p className={`flex items-center gap-2 text-xs uppercase tracking-wide ${mutedClass}`}>
          <User className="h-3.5 w-3.5" />
          About Me
        </p>
        <h2 className="mt-1 text-xl font-bold">{staff.name}</h2>
        <p className="text-sm text-sky-300">{staff.role}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className={`text-xs uppercase tracking-wide ${mutedClass}`}>School</dt>
          <dd className="mt-1 text-sm">{schoolName || '—'}</dd>
        </div>
        {staff.salary != null && Number.isFinite(Number(staff.salary)) ? (
          <div>
            <dt className={`text-xs uppercase tracking-wide ${mutedClass}`}>Salary</dt>
            <dd className="mt-1 text-sm">
              GHS {Number(staff.salary).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className={`text-xs uppercase tracking-wide ${mutedClass}`}>Subjects</dt>
          <dd className="mt-1 text-sm">{staff.subjects?.length ? staff.subjects.join(', ') : 'None assigned'}</dd>
        </div>
        <div>
          <dt className={`text-xs uppercase tracking-wide ${mutedClass}`}>Classes</dt>
          <dd className="mt-1 text-sm">{staff.classNames?.length ? staff.classNames.join(', ') : 'None assigned'}</dd>
        </div>
      </dl>
      <form onSubmit={savePaymentDetails} className={`border-t pt-4 ${liteMode ? 'border-slate-200' : 'border-slate-700'}`}>
        <p className={`flex items-center gap-2 text-xs uppercase tracking-wide ${mutedClass}`}>
          <Smartphone className="h-3.5 w-3.5" />
          Payment contact
        </p>
        <p className={`mt-1 text-xs ${liteMode ? 'text-slate-800' : 'text-slate-200'}`}>
          Enter the MoMo number the school should pay you on, then save.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <input
            value={momoPhone}
            onChange={(e) => setMomoPhone(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            placeholder="024xxxxxxx"
            className={`min-w-0 flex-1 rounded-xl border px-4 py-3 text-sm ${
              liteMode
                ? 'border-slate-300 bg-white text-slate-900'
                : 'border-slate-600 bg-slate-950/70 text-white'
            }`}
          />
          <button
            type="submit"
            disabled={savingPay}
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-sky-500 px-5 py-3 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
          >
            {savingPay ? 'Saving…' : 'Save number'}
          </button>
        </div>
      </form>
    </section>
  );

  const accountantNav = (
    <aside className="min-w-0 shrink-0 lg:w-36">
      <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:max-h-full lg:space-y-1 lg:overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900/70 p-2">
        <p className="hidden px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300 lg:block">
          You
        </p>
        <button
          type="button"
          onClick={() => setFinanceTab('about')}
          className={`${navBtn} ${
            financeTab === 'about' ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-slate-800'
          }`}
        >
          About Me
        </button>
        <p className="hidden px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300 lg:block">
          Finance
        </p>
        {[
          { id: 'payments', label: 'Payments' },
          { id: 'fees', label: 'Fees' },
          { id: 'lists', label: 'Paid & unpaid' },
          { id: 'wallet', label: 'School wallet' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFinanceTab(item.id)}
            className={`${navBtn} ${
              financeTab === item.id ? 'bg-emerald-600 text-white' : 'text-slate-200 hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setFinanceTab('fees');
            setOwingSmsOpen(true);
          }}
          className={`${navBtn} gap-1.5 border border-slate-600 text-slate-200 hover:bg-slate-800 lg:mt-1`}
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          SMS owing
        </button>
      </div>
    </aside>
  );

  return (
    <div className={`app-shell flex h-dvh flex-col overflow-hidden ${liteMode ? 'lite-shell bg-slate-100 text-slate-900' : 'bg-slate-950 text-white'}`}>
      <header className={`z-20 shrink-0 border-b py-3 ${liteMode ? 'border-slate-200 bg-white' : 'border-slate-800 bg-slate-900'}`}>
        <div className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${shellPad}`}>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.16em] text-slate-300">{schoolName}</p>
            <h1 className="truncate text-lg font-bold">{staff.name}</h1>
            <p className="text-xs text-sky-300">{staff.role}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {themeToggle}
            <button
              type="button"
              onClick={() => signOut()}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${
                liteMode
                  ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  : 'border-slate-600 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>
      {planReadOnly ? (
        <div className="shrink-0 border-b border-orange-500/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-100">
          This term plan has ended. You can view records and record school fees. Adding results, setup changes, publishing, downloads, wallet moves, and staff payments stay locked until the school renews.
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden">
        {isAdministrator ? (
          <div className={`flex h-full min-h-0 w-full min-w-0 ${shellPadL} flex-col py-3 lg:py-4`}>
            <AuthContext.Provider value={portalAuth}>
              <AdministratorSchool schoolName={schoolName} authHeaders={authHeaders} aboutPanel={aboutMePanel} />
            </AuthContext.Provider>
          </div>
        ) : isAccountant ? (
          <div className={`flex h-full min-h-0 w-full min-w-0 ${shellPadL} flex-col lg:flex-row lg:gap-4`}>
            <div className="shrink-0 py-4 lg:py-6">{accountantNav}</div>
            <div className={`min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto py-3 lg:py-4 ${shellPadR}`}>
              {financeTab === 'about' ? aboutMePanel : null}
              <AuthContext.Provider value={portalAuth}>
                {financeTab === 'about' ? null : financeTab === 'wallet' ? (
                  <SchoolWallet viewOnly />
                ) : financeTab === 'payments' ? (
                  <div className="min-w-0">
                    <Payments />
                  </div>
                ) : (
                  <AccountantFees
                    section={financeTab === 'lists' ? 'list' : 'overview'}
                    schoolName={schoolName}
                    authHeaders={authHeaders}
                    hideReminderButton
                    reminderOpen={owingSmsOpen}
                    onReminderOpenChange={setOwingSmsOpen}
                    onOpenList={() => setFinanceTab('lists')}
                  />
                )}
              </AuthContext.Provider>
            </div>
          </div>
        ) : (
          <div className={`flex h-full min-h-0 w-full min-w-0 ${shellPadL} flex-col lg:flex-row lg:gap-4`}>
            <aside className="min-w-0 shrink-0 py-4 lg:w-36 lg:py-6">
              <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 rounded-2xl border border-slate-700 bg-slate-900/70 p-2">
                <p className="hidden px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-300 lg:block">
                  You
                </p>
                <button
                  type="button"
                  onClick={() => setTeacherTab('about')}
                  className={`${navBtn} ${
                    teacherTab === 'about' ? 'bg-sky-500 text-white' : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  About Me
                </button>
                {isTeacher ? (
                  <button
                    type="button"
                    onClick={() => setTeacherTab('scores')}
                    className={`${navBtn} ${
                      teacherTab === 'scores' ? 'bg-sky-500 text-white' : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    Scores
                  </button>
                ) : null}
              </div>
            </aside>
            <main className={`h-full w-full min-w-0 space-y-4 overflow-y-auto py-5 ${shellPadR}`}>
            {!isTeacher || teacherTab === 'about' ? aboutMePanel : (
          <>
            <section className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-3">
                <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-300">
                  <BookOpen className="h-3.5 w-3.5" /> Subjects
                </p>
                <p className="mt-2 text-sm text-slate-200">
                  {staff.subjects?.length ? staff.subjects.join(', ') : 'None assigned'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-3">
                <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-300">
                  <GraduationCap className="h-3.5 w-3.5" /> Classes
                </p>
                <p className="mt-2 text-sm text-slate-200">
                  {staff.classNames?.length ? staff.classNames.join(', ') : 'None assigned'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-3">
                <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-300">
                  <Users className="h-3.5 w-3.5" /> Students in view
                </p>
                <p className="mt-2 text-xl font-bold text-white">{classStudents.length}</p>
              </div>
            </section>

            {!staff.subjects?.length || !staff.classNames?.length ? (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-100">
                Your admin must set subjects and classes on your staff profile before you can enter scores.
              </div>
            ) : (
              <>
                <section className="grid gap-3 sm:grid-cols-3">
                  <select
                    value={selectedSubject}
                    onChange={(e) => setSelectedSubject(e.target.value)}
                    className="rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-sm"
                    disabled={savingAll}
                  >
                    {staff.subjects.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedClass}
                    onChange={(e) => setSelectedClass(e.target.value)}
                    className="rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-sm"
                    disabled={savingAll}
                  >
                    {staff.classNames.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <div className="rounded-xl border border-slate-600 bg-slate-900 px-4 py-3 text-sm text-slate-100">
                    <p className="font-medium">{term}</p>
                    <p className="mt-1 text-xs text-slate-300">
                      Current term only. Past marks stay on the school record.
                    </p>
                  </div>
                </section>

                <section className="overflow-hidden rounded-3xl border border-slate-700 bg-slate-900/50">
                  <div className="flex flex-col gap-3 border-b border-slate-700 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-semibold">
                        Scores · {selectedSubject} · {selectedClass}
                      </h2>
                      <p className="mt-1 text-xs text-slate-200">
                        {viewingSaved
                          ? 'These marks are saved. Click Edit to change them.'
                          : 'Enter a mark for every student, then save once.'}
                        {classStudents.length > 0
                          ? ` ${markedCount}/${classStudents.length} entered.`
                          : ''}
                      </p>
                      {scoreLock?.published && !scoreLock?.canEdit ? (
                        <p className="mt-2 text-xs text-amber-200">
                          The administrator has published this report. Ask them to allow you to edit.
                        </p>
                      ) : null}
                      {scoreLock?.published && scoreLock?.canEdit ? (
                        <p className="mt-2 text-xs text-emerald-200">
                          The administrator allowed you to edit this published report.
                        </p>
                      ) : null}
                    </div>
                    {planReadOnly ? null : viewingSaved ? (
                      <button
                        type="button"
                        onClick={() => setEditingSaved(true)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-sky-400/70 bg-sky-500/10 px-4 py-2 text-sm font-semibold text-sky-100 hover:bg-sky-500/20"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={saveAllScores}
                        disabled={!allMarksEntered || savingAll || scoresLocked || planReadOnly}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingAll ? 'Saving…' : 'Save all'}
                      </button>
                    )}
                  </div>
                  {promotionResult &&
                  (promotionResult.promoted?.length ||
                    promotionResult.retained?.length ||
                    promotionResult.pending?.length) ? (
                    <div className="space-y-2 border-b border-slate-800 bg-slate-950/40 px-5 py-4 text-sm">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-200">
                        After this term
                      </p>
                      {promotionResult.promoted?.length ? (
                        <p className="text-emerald-200">
                          Promoted:{' '}
                          {promotionResult.promoted
                            .map((row) => `${row.name}${row.nextClass ? ` → ${row.nextClass}` : ''}`)
                            .join(', ')}
                        </p>
                      ) : null}
                      {promotionResult.retained?.length ? (
                        <p className="text-amber-200">
                          Retained: {promotionResult.retained.map((row) => row.name).join(', ')}
                        </p>
                      ) : null}
                      {promotionResult.pending?.length ? (
                        <p className="text-slate-300">
                          Still waiting for other subjects:{' '}
                          {promotionResult.pending.map((row) => row.name).join(', ')}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="divide-y divide-slate-800">
                    {classStudents.length === 0 ? (
                      <p className="px-5 py-8 text-center text-sm text-slate-200">
                        No students found in this class. Ask your admin to match the teacher class names with
                        each student&apos;s class from Setup.
                      </p>
                    ) : (
                      classStudents.map((student) => {
                        const draft = draftScores[student.id] || {
                          score: '',
                          maxScore: 100,
                          attitude: '',
                        };
                        return (
                          <div
                            key={student.id}
                            className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-white">{student.name}</p>
                              <p className="text-xs text-slate-300">
                                {student.class}
                                {student.roll_number ? ` · ${student.roll_number}` : ''}
                                {student.parent_phone ? ` · Parent: ${student.parent_phone}` : ''}
                              </p>
                            </div>
                            <input
                              type="number"
                              value={draft.score}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [student.id]: { ...draft, score: e.target.value },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm lg:w-24"
                              placeholder="Score"
                              disabled={fieldsLocked}
                            />
                            <input
                              type="number"
                              value={draft.maxScore}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [student.id]: { ...draft, maxScore: e.target.value },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm lg:w-24"
                              placeholder="Max"
                              disabled={fieldsLocked}
                            />
                            <select
                              value={draft.attitude || ''}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [student.id]: { ...draft, attitude: e.target.value },
                                }))
                              }
                              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm lg:w-36"
                              disabled={fieldsLocked}
                            >
                              <option value="">Attitude</option>
                              {ATTITUDES.map((item) => (
                                <option key={item} value={item}>
                                  {item}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </>
            )}
            </>
            )}
          </main>
          </div>
        )}
      </div>
    </div>
  );
};

export default StaffPortal;
