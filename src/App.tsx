import React, { lazy, Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, onSnapshot, query, limit, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import './lib/mornaiAiDiagnostics';
import { Navbar } from './components/Navbar';
import { LegalModal } from './components/LegalModal';
import { IncomingCallOverlay, IncomingCallInfo } from './components/IncomingCallOverlay';
import { PublicLandingShell } from './components/PublicLandingShell';
import { buildMornaiNotifications, completeDailyTaskState, DailyTaskAction, ensureDailyTasks, getDailyTasks, MornaiPreferences, nextDailyState, normalizePreferences, dateKey } from './components/mornaiSignals';

// Keep the public landing page eager, and load heavier signed-in views only when
// the user opens them. This reduces the JavaScript required by the first visit.
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const StartupDetailModal = lazy(() => import('./components/StartupDetailModal').then((m) => ({ default: m.StartupDetailModal })));
const FounderWorkspace = lazy(() => import('./components/FounderWorkspace').then((m) => ({ default: m.FounderWorkspace })));
const TalentWorkspace = lazy(() => import('./components/TalentWorkspace').then((m) => ({ default: m.TalentWorkspace })));
const AppointmentBookingPage = lazy(() => import('./components/AppointmentBookingPage').then((m) => ({ default: m.AppointmentBookingPage })));
const AiCoFounderDrawer = lazy(() => import('./components/AiCoFounderDrawer').then((m) => ({ default: m.AiCoFounderDrawer })));
const StartupRegistrationModal = lazy(() => import('./components/StartupRegistrationModal').then((m) => ({ default: m.StartupRegistrationModal })));
const ProfilePage = lazy(() => import('./components/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const ChatPage = lazy(() => import('./components/ChatPage').then((m) => ({ default: m.ChatPage })));
const VideoCallPage = lazy(() => import('./components/VideoCallPage').then((m) => ({ default: m.VideoCallPage })));
const PrivacyPolicyPage = lazy(() => import('./components/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })));
const HomeDashboard = lazy(() => import('./components/HomeDashboard').then((m) => ({ default: m.HomeDashboard })));
const MarketplacePage = lazy(() => import('./components/MarketplacePage').then((m) => ({ default: m.MarketplacePage })));
const NotificationCenter = lazy(() => import('./components/NotificationCenter').then((m) => ({ default: m.NotificationCenter })));
const PricingModal = lazy(() => import('./components/PricingModal').then((m) => ({ default: m.PricingModal })));

import { 
  initialStartups, 
  mockTalentUsers, 
  mockFounderUser
} from './data/mockData';
import { ConnectionRequest, Startup, User, RolePost, Appointment, TaskItem } from './types';

const scrollDocumentToTop = () => {
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  const main = document.querySelector('.mornai-main') as HTMLElement | null;
  if (main) main.scrollTop = 0;
  const publicScroll = document.querySelector('.mornai-public-scroll') as HTMLElement | null;
  if (publicScroll) publicScroll.scrollTop = 0;
};

const normalizeStartup = (raw: Partial<Startup>): Startup => {
  const safeName = typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled startup';
  const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(safeName)}&background=111827&color=fff`;

  const stage = raw.stage === 'Idea' || raw.stage === 'Pre-Seed' || raw.stage === 'Seed' || raw.stage === 'Series A'
    ? raw.stage
    : 'Idea';

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `startup-${Date.now()}`,
    name: safeName,
    tagline: typeof raw.tagline === 'string' ? raw.tagline : '',
    logo: typeof raw.logo === 'string' && raw.logo ? raw.logo : fallbackAvatar,
    coverImage: typeof raw.coverImage === 'string' ? raw.coverImage : undefined,
    industry: typeof raw.industry === 'string' ? raw.industry : 'General',
    stage,
    pitch: typeof raw.pitch === 'string' ? raw.pitch : '',
    problem: typeof raw.problem === 'string' ? raw.problem : undefined,
    solution: typeof raw.solution === 'string' ? raw.solution : undefined,
    targetCustomer: typeof raw.targetCustomer === 'string' ? raw.targetCustomer : undefined,
    businessModel: typeof raw.businessModel === 'string' ? raw.businessModel : undefined,
    tractionDetails: typeof raw.tractionDetails === 'string' ? raw.tractionDetails : undefined,
    competitiveAdvantage: typeof raw.competitiveAdvantage === 'string' ? raw.competitiveAdvantage : undefined,
    foundingStory: typeof raw.foundingStory === 'string' ? raw.foundingStory : undefined,
    vision: typeof raw.vision === 'string' ? raw.vision : undefined,
    currentChallenges: typeof raw.currentChallenges === 'string' ? raw.currentChallenges : undefined,
    techStack: Array.isArray(raw.techStack) ? raw.techStack.filter((value): value is string => typeof value === 'string') : [],
    website: typeof raw.website === 'string' ? raw.website : '',
    foundedYear: typeof raw.foundedYear === 'string' ? raw.foundedYear : new Date().getFullYear().toString(),
    founderId: typeof raw.founderId === 'string' ? raw.founderId : '',
    founderName: typeof raw.founderName === 'string' ? raw.founderName : 'Founder',
    founderAvatar: typeof raw.founderAvatar === 'string' && raw.founderAvatar ? raw.founderAvatar : fallbackAvatar,
    historyLogs: Array.isArray(raw.historyLogs) ? raw.historyLogs : [],
    members: Array.isArray(raw.members) ? raw.members : [],
    roadmap: Array.isArray(raw.roadmap) ? raw.roadmap : [],
    openRoles: Array.isArray(raw.openRoles) ? raw.openRoles : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    fundingRaised: typeof raw.fundingRaised === 'string' ? raw.fundingRaised : 'Bootstrapped',
    valuationUsd: typeof raw.valuationUsd === 'number' ? raw.valuationUsd : undefined,
    currencyCode: typeof raw.currencyCode === 'string' ? raw.currencyCode : undefined,
    location: typeof raw.location === 'string' ? raw.location : 'Remote',
    investorReadinessScore: typeof raw.investorReadinessScore === 'number' ? raw.investorReadinessScore : 0,
    growthVelocityScore: typeof raw.growthVelocityScore === 'number' ? raw.growthVelocityScore : 0,
    verified: raw.verified === true,
    memberIds: Array.isArray(raw.memberIds)
      ? raw.memberIds.filter((value): value is string => typeof value === 'string')
      : undefined,
  };
};

const buildStartupListing = (startup: Startup) => ({
  id: startup.id,
  name: startup.name,
  tagline: startup.tagline,
  logo: startup.logo,
  coverImage: startup.coverImage || null,
  industry: startup.industry,
  stage: startup.stage,
  pitch: startup.pitch,
  problem: startup.problem || null,
  solution: startup.solution || null,
  targetCustomer: startup.targetCustomer || null,
  businessModel: startup.businessModel || null,
  tractionDetails: startup.tractionDetails || null,
  competitiveAdvantage: startup.competitiveAdvantage || null,
  foundingStory: startup.foundingStory || null,
  vision: startup.vision || null,
  currentChallenges: startup.currentChallenges || null,
  techStack: startup.techStack,
  website: startup.website,
  foundedYear: startup.foundedYear,
  founderId: startup.founderId,
  founderName: startup.founderName,
  founderAvatar: startup.founderAvatar,
  fundingRaised: startup.fundingRaised,
  valuationUsd: startup.valuationUsd || null,
  currencyCode: startup.currencyCode || null,
  location: startup.location,
  investorReadinessScore: startup.investorReadinessScore,
  growthVelocityScore: startup.growthVelocityScore,
  verified: startup.verified,
  memberIds: Array.from(new Set([
    startup.founderId,
    ...(startup.memberIds || []),
    ...(startup.members || [])
      .filter((member) => member.status === 'active')
      .map((member) => member.userId),
  ].filter(Boolean))),
  openRoles: startup.openRoles.map((role) => ({
    ...role,
    responsibilities: role.responsibilities?.slice(0, 5) || [],
    skills: role.skills?.slice(0, 12) || [],
  })),
  updatedAt: serverTimestamp(),
});

const stripUndefinedPreferenceFields = <T extends Record<string, unknown>>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined),
  ) as Partial<T>;

const normalizeUser = (raw: User, fallbackId = ''): User => ({
  id: typeof raw.id === 'string' && raw.id ? raw.id : fallbackId,
  name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Member',
  email: typeof raw.email === 'string' ? raw.email : '',
  role: raw.role === 'founder' || raw.role === 'employee' ? raw.role : 'employee',
  avatar: typeof raw.avatar === 'string' && raw.avatar
    ? raw.avatar
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(typeof raw.name === 'string' && raw.name ? raw.name : 'Member')}&background=5B5CF0&color=fff`,
  title: typeof raw.title === 'string' ? raw.title : 'Startup builder',
  bio: typeof raw.bio === 'string' && raw.bio.trim() ? raw.bio : (typeof raw.onboarding?.story === 'string' ? raw.onboarding.story : ''),
  skills: Array.isArray(raw.skills) ? raw.skills.filter((value): value is string => typeof value === 'string') : [],
  startupId: typeof raw.startupId === 'string' ? raw.startupId : undefined,
  hourlyRate: typeof raw.hourlyRate === 'string' ? raw.hourlyRate : undefined,
  equityPreference: typeof raw.equityPreference === 'string' ? raw.equityPreference : undefined,
  reputationScore: typeof raw.reputationScore === 'number' ? raw.reputationScore : undefined,
  completedMilestones: typeof raw.completedMilestones === 'number' ? raw.completedMilestones : undefined,
  onboarding: raw.onboarding && typeof raw.onboarding === 'object' ? raw.onboarding : undefined,
});

const buildFallbackUser = (firebaseUser: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): User => ({
  id: firebaseUser.uid,
  name: firebaseUser.displayName || 'Member',
  email: firebaseUser.email || '',
  role: 'employee',
  avatar: firebaseUser.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(firebaseUser.displayName || 'Member')}&background=5B5CF0&color=fff`,
  title: 'Startup builder',
  bio: '',
  skills: [],
});
import { Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';

export default function App() {
  // State: current logged-in user (Founder vs Talent/Employee)
  const [currentUser, setCurrentUser] = useState<User>(mockFounderUser);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [autoRestoredSession, setAutoRestoredSession] = useState(false);
  const [sessionRestoreComplete, setSessionRestoreComplete] = useState(false);

  // State: all startups in the platform
  const [startups, setStartups] = useState<Startup[]>(initialStartups);

  // State: all appointments (syncs between founders and talent)
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [talentUsers, setTalentUsers] = useState<User[]>([]);
  const [connections, setConnections] = useState<ConnectionRequest[]>([]);
  const [preferences, setPreferences] = useState<MornaiPreferences>({});
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [todayKey, setTodayKey] = useState(() => dateKey());
  const [previousVisitAt, setPreviousVisitAt] = useState<number | undefined>(undefined);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [isPricingOpen, setIsPricingOpen] = useState(false);

  // Refresh the local date at midnight without requiring a page reload.
  useEffect(() => {
    const interval = window.setInterval(() => {
      const currentDate = dateKey();
      setTodayKey((previous) => previous === currentDate ? previous : currentDate);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      try {
        if (!user) {
          if (!cancelled) {
            setIsLoggedIn(false);
            setAutoRestoredSession(false);
            setSessionRestoreComplete(true);
          }
          return;
        }

        try {
          const savedProfile = await getDoc(doc(db, 'users', user.uid));

          if (cancelled) return;

          if (savedProfile.exists()) {
            setCurrentUser(normalizeUser(savedProfile.data() as User, user.uid));
            setIsLoggedIn(true);
            const signupMarker = window.sessionStorage.getItem('mornai-new-signup');
          const isFinishingSignup = signupMarker === 'pending' || signupMarker === user.uid;
            setAutoRestoredSession(!isFinishingSignup);
            setSessionRestoreComplete(isFinishingSignup);

            if (isFinishingSignup) {
              setIsAuthModalOpen(false);
            } else {
              // Returning users briefly see the landing page before automatic entry.
              window.setTimeout(() => {
                if (!cancelled) {
                  setIsAuthModalOpen(false);
                  setSessionRestoreComplete(true);
                }
              }, 1000);
            }
          } else {
            // A Firebase credential is not a completed MornAI account until
            // onboarding has created its profile document.
            setCurrentUser(buildFallbackUser(user));
            setIsLoggedIn(false);
            setAutoRestoredSession(false);
            setSessionRestoreComplete(true);
          }
        } catch (error) {
          if (cancelled) return;

          // Firebase can briefly restore auth before Firestore responds.
          // Keep the authenticated shell available, but still use the same
          // returning-user landing delay.
          console.error('Failed to restore MornAI profile:', error);
          setCurrentUser(buildFallbackUser(user));
          setIsLoggedIn(true);
          const signupMarker = window.sessionStorage.getItem('mornai-new-signup');
            const isFinishingSignup = signupMarker === 'pending' || signupMarker === user.uid;
          setAutoRestoredSession(!isFinishingSignup);
          setSessionRestoreComplete(isFinishingSignup);

          if (!isFinishingSignup) {
            window.setTimeout(() => {
              if (!cancelled) {
                setIsAuthModalOpen(false);
                setSessionRestoreComplete(true);
              }
            }, 1000);
          }
        }
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Fetch the login/signup chunk while the visitor is still reading, so the
  // first click opens the dialog without a network wait.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./components/AuthModal');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Navigation: 'home' | 'network' | 'workspace' | 'appointments' | 'booking' | 'messages' | 'profile' | 'privacy'
  const [activeView, setActiveView] = useState<'home' | 'network' | 'workspace' | 'appointments' | 'booking' | 'messages' | 'video-call' | 'profile' | 'privacy'>('home');
  const [privateChatContact, setPrivateChatContact] = useState<User | null>(null);
  const [privateChatConnectionId, setPrivateChatConnectionId] = useState<string | null>(null);
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    mode: 'video' | 'audio';
    peers: Array<{ id: string; name: string; avatar?: string }>;
    isCaller: boolean;
  } | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);

  // Full-page view changes always open from the top of the document.
  useEffect(() => {
    scrollDocumentToTop();
  }, [activeView]);

  // Modals & Drawers
  const [selectedStartupForDetail, setSelectedStartupForDetail] = useState<Startup | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  const [bookingModalStartup, setBookingModalStartup] = useState<Startup | null>(null);
  const [bookingModalRole, setBookingModalRole] = useState<RolePost | undefined>(undefined);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);

  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);

  // Authentication is always the first visible page. Existing Firebase sessions
  // are restored in the background and the auth page closes after a short delay.
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);

  // Active startup for the Founder Workspace and AI Co-Founder Chat.
  // It is persisted per user so refreshes cannot silently switch a founder to a demo startup.
  const [activeStartupContext, setActiveStartupContext] = useState<Startup | null>(null);

  const ownedStartups = useMemo(
    () => startups.filter((startup) => startup.persisted && startup.founderId === currentUser.id),
    [startups, currentUser.id],
  );

  // Merge private workspace members into listings so messaging can build team rooms.
  const chatStartups = useMemo(() => {
    return startups.map((startup) => {
      if (activeStartupContext && startup.id === activeStartupContext.id) {
        const memberIds = Array.from(new Set([
          activeStartupContext.founderId,
          ...(activeStartupContext.memberIds || []),
          ...(activeStartupContext.members || [])
            .filter((member) => member.status === 'active')
            .map((member) => member.userId),
        ].filter(Boolean)));

        return {
          ...startup,
          members: activeStartupContext.members,
          memberIds,
          tasks: activeStartupContext.tasks,
          historyLogs: activeStartupContext.historyLogs,
        };
      }

      const memberIds = Array.from(new Set([
        startup.founderId,
        ...(startup.memberIds || []),
        ...(startup.members || [])
          .filter((member) => member.status === 'active')
          .map((member) => member.userId),
      ].filter(Boolean)));

      return { ...startup, memberIds };
    });
  }, [startups, activeStartupContext]);

  const selectOwnedStartup = useCallback(async (startupId: string) => {
    if (!startupId || !currentUser.id) return;

    const ownedListing = ownedStartups.find((startup) => startup.id === startupId);
    if (!ownedListing) {
      console.warn('Rejected non-owned startup selection:', startupId);
      return;
    }

    try {
      const privateStartup = await getDoc(doc(db, 'startups', startupId));
      if (privateStartup.exists()) {
        const startup = {
          ...normalizeStartup({ ...(privateStartup.data() as Partial<Startup>), id: privateStartup.id }),
          persisted: true,
        };

        if (startup.founderId !== currentUser.id) {
          window.localStorage.removeItem(`mornai-active-startup:${currentUser.id}`);
          console.warn('Rejected non-owned private startup:', startupId);
          return;
        }

        setActiveStartupContext(startup);
        window.localStorage.setItem(`mornai-active-startup:${currentUser.id}`, startup.id);
        return;
      }

      setActiveStartupContext(ownedListing);
      window.localStorage.setItem(`mornai-active-startup:${currentUser.id}`, ownedListing.id);
    } catch (error) {
      console.error('Failed to switch startup context:', error);
      setActiveStartupContext(ownedListing);
      window.localStorage.setItem(`mornai-active-startup:${currentUser.id}`, ownedListing.id);
    }
  }, [ownedStartups, currentUser.id]);

  // Never leave an invisible AI drawer state behind while the startup context is unavailable.
  useEffect(() => {
    if (currentUser.role === 'founder' && !activeStartupContext && isAiDrawerOpen) {
      setIsAiDrawerOpen(false);
    }
  }, [activeStartupContext, currentUser.role, isAiDrawerOpen]);

  // Personal retention preferences live in the existing user preference path.
  // This keeps saved people/startups, notification state, and the last visit consistent across devices.
  useEffect(() => {
    if (!isLoggedIn || !currentUser.id) {
      setPreferences({});
      setPreviousVisitAt(undefined);
      setPreferencesReady(true);
      return;
    }

    let cancelled = false;
    setPreferencesReady(false);
    const loadPreferences = async () => {
      try {
        const snapshot = await getDoc(doc(db, 'users', currentUser.id, 'preferences', 'mornai'));
        if (cancelled) return;
        const normalized = snapshot.exists() ? normalizePreferences(snapshot.data()) : {};
        setPreferences(normalized);
        setPreviousVisitAt(normalized.lastVisitedAt);
        setPreferencesReady(true);
      } catch (error) {
        console.error('Failed to load MornAI preferences:', error);
        if (!cancelled) {
          setPreferences({});
          setPreferencesReady(true);
        }
      }
    };

    void loadPreferences();
    return () => { cancelled = true; };
  }, [isLoggedIn, currentUser.id]);

  // Missions are persisted once per user and local calendar day. They rotate
  // without an AI request, so the home page can render them immediately.
  useEffect(() => {
    if (!preferencesReady || !isLoggedIn || !currentUser.id) return;

    setPreferences((previous) => {
      const next = ensureDailyTasks(previous, currentUser.id, currentUser.role, todayKey);
      if (next === previous) return previous;

      const missionState = stripUndefinedPreferenceFields({
        dailyTaskDate: next.dailyTaskDate,
        dailyTaskIds: next.dailyTaskIds,
        completedDailyTaskIds: next.completedDailyTaskIds,
        dailyActionsCompleted: next.dailyActionsCompleted,
      });
      void setDoc(
        doc(db, 'users', currentUser.id, 'preferences', 'mornai'),
        missionState,
        { merge: true },
      ).catch((error) => console.error('Failed to initialize daily missions:', error));
      return next;
    });
  }, [preferencesReady, isLoggedIn, currentUser.id, currentUser.role, todayKey]);

  const persistPreferences = (patch: Partial<MornaiPreferences>) => {
    if (!isLoggedIn || !currentUser.id) {
      return;
    }

    setPreferences((previous) => {
      const next = { ...previous, ...patch };
      const persisted = stripUndefinedPreferenceFields(next);
      void setDoc(doc(db, 'users', currentUser.id, 'preferences', 'mornai'), persisted, { merge: true }).catch((error) => {
        console.error('Failed to persist MornAI preference:', error);
      });
      return next;
    });
  };

  // Record a completed app visit after the current session has had a moment to render.
  // The previous timestamp remains available during the first render so Home can explain what changed.
  useEffect(() => {
    if (!isLoggedIn || !currentUser.id) return;
    const timer = window.setTimeout(() => {
      setPreferences((previous) => {
        const next = { ...nextDailyState(previous), lastVisitedAt: Date.now() };
        const persisted = stripUndefinedPreferenceFields(next);
        void setDoc(
          doc(db, 'users', currentUser.id, 'preferences', 'mornai'),
          persisted,
          { merge: true },
        ).catch((error) => console.error('Failed to persist daily activity:', error));
        return next;
      });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [isLoggedIn, currentUser.id]);

  const completeDailyTask = useCallback((action: DailyTaskAction) => {
    if (!preferencesReady || !isLoggedIn || !currentUser.id) return;

    setPreferences((previous) => {
      const ready = ensureDailyTasks(previous, currentUser.id, currentUser.role, todayKey);
      const next = completeDailyTaskState(ready, action, todayKey);
      if (next === ready) return previous;

      const missionState = stripUndefinedPreferenceFields({
        dailyTaskDate: next.dailyTaskDate,
        dailyTaskIds: next.dailyTaskIds,
        completedDailyTaskIds: next.completedDailyTaskIds,
        dailyActionsCompleted: next.dailyActionsCompleted,
        dailyStreak: next.dailyStreak,
        lastStreakDate: next.lastStreakDate,
      });
      void setDoc(
        doc(db, 'users', currentUser.id, 'preferences', 'mornai'),
        missionState,
        { merge: true },
      ).catch((error) => console.error('Failed to persist completed daily mission:', error));
      return next;
    });
  }, [preferencesReady, isLoggedIn, currentUser.id, currentUser.role, todayKey]);

  // Completing a mission is tied to the real destination becoming active, not
  // to the dashboard button that happened to lead there.
  useEffect(() => {
    const actionByView: Partial<Record<typeof activeView, DailyTaskAction>> = {
      workspace: 'workspace',
      network: 'network',
      messages: 'messages',
      appointments: 'appointments',
      profile: 'profile',
    };
    const action = actionByView[activeView];
    if (action) completeDailyTask(action);
  }, [activeView, completeDailyTask]);

  useEffect(() => {
    if (isAiDrawerOpen) completeDailyTask('ai');
  }, [isAiDrawerOpen, completeDailyTask]);

  const togglePreferenceId = (field: 'savedTalentIds' | 'savedStartupIds' | 'followedStartupIds', id: string) => {
    const current = preferences[field] || [];
    const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
    persistPreferences({ [field]: next });
  };

  const toggleSavedTalent = (id: string) => togglePreferenceId('savedTalentIds', id);
  const toggleSavedStartup = (id: string) => togglePreferenceId('savedStartupIds', id);
  const toggleFollowedStartup = (id: string) => togglePreferenceId('followedStartupIds', id);

  const notificationItems = buildMornaiNotifications(currentUser, startups, appointments, connections, preferences.followedStartupIds || []);
  const unreadNotificationCount = notificationItems.filter((item) => !(preferences.readNotificationIds || []).includes(item.id)).length;

  const markNotificationRead = (id: string) => {
    const current = preferences.readNotificationIds || [];
    if (current.includes(id)) return;
    persistPreferences({ readNotificationIds: [...current, id] });
  };

  const markAllNotificationsRead = () => {
    persistPreferences({ readNotificationIds: notificationItems.map((item) => item.id) });
  };

  // Mirror only safe public-profile fields so the network can discover real contributors.
  // Sensitive account data remains private in /users/{uid}.
  useEffect(() => {
    if (!isLoggedIn || !currentUser.id) {
      setTalentUsers(mockTalentUsers);
      return;
    }

    const unsubscribe = onSnapshot(
      query(collection(db, 'publicProfiles'), limit(100)),
      (snapshot) => {
        const remote = snapshot.docs
          .map((profileDoc) => normalizeUser({ ...(profileDoc.data() as User), id: profileDoc.id }))
          .filter((profile) => profile.id !== currentUser.id)
          .filter((profile) => currentUser.role === 'founder' ? profile.role === 'employee' : profile.role === 'founder');

        const demoProfiles = mockTalentUsers
          .filter((profile) => profile.id !== currentUser.id)
          .filter((profile) => currentUser.role === 'founder' ? profile.role === 'employee' : profile.role === 'founder');

        const profilesById = new Map<string, User>();
        [...demoProfiles, ...remote].forEach((profile) => profilesById.set(profile.id, profile));
        setTalentUsers(Array.from(profilesById.values()));
      },
      (error) => {
        console.error('Failed to load public network profiles:', error);
        setTalentUsers([]);
      },
    );

    return () => unsubscribe();
  }, [isLoggedIn, currentUser.id]);

  // Keep the signed-in member discoverable without exposing their private profile document.
  useEffect(() => {
    if (!isLoggedIn || !currentUser.id) return;
    const publicProfile = {
      id: currentUser.id,
      name: currentUser.name,
      role: currentUser.role,
      avatar: currentUser.avatar,
      title: currentUser.title,
      bio: currentUser.bio,
      skills: currentUser.skills,
      hourlyRate: currentUser.hourlyRate || null,
      equityPreference: currentUser.equityPreference || null,
      reputationScore: currentUser.reputationScore || null,
      completedMilestones: currentUser.completedMilestones || 0,
      onboarding: currentUser.onboarding || null,
      updatedAt: serverTimestamp(),
    };

    void setDoc(doc(db, 'publicProfiles', currentUser.id), publicProfile, { merge: true }).catch((error) => {
      console.error('Failed to sync public network profile:', error);
    });
  }, [
    isLoggedIn,
    currentUser.id,
    currentUser.name,
    currentUser.role,
    currentUser.avatar,
    currentUser.title,
    currentUser.bio,
    currentUser.skills,
    currentUser.hourlyRate,
    currentUser.equityPreference,
    currentUser.reputationScore,
    currentUser.completedMilestones,
    currentUser.onboarding,
  ]);

  // Network connection requests are stored with both user IDs in
  // participants. Query that same field so Firestore can prove the rule
  // condition before returning any document.
  useEffect(() => {
    const userId = typeof currentUser.id === 'string' ? currentUser.id.trim() : '';

    if (!isLoggedIn || !userId) {
      setConnections([]);
      return;
    }

    const userConnectionsQuery = query(
      collection(db, 'connections'),
      where('participants', 'array-contains', userId),
    );

    const unsubscribe = onSnapshot(
      userConnectionsQuery,
      (snapshot) => {
        const nextConnections = snapshot.docs
          .map((connectionDoc) => ({
            ...(connectionDoc.data() as ConnectionRequest),
            id: connectionDoc.id,
          }))
          .sort((a, b) => b.createdAtClient - a.createdAtClient);

        setConnections(nextConnections);
      },
      (error) => console.error('Failed to load network connections:', error),
    );

    return () => unsubscribe();
  }, [isLoggedIn, currentUser.id]);

  // Public discovery reads only startup listing documents. Private startup records stay
  // behind founder/member rules and are loaded only for the active workspace context.
  useEffect(() => {
    if (!isLoggedIn) return;

    const unsubscribe = onSnapshot(
      query(collection(db, 'startupListings'), limit(100)),
      (snapshot) => {
        const remoteStartups = snapshot.docs
          .map((startupDoc) => ({
            ...normalizeStartup({ ...(startupDoc.data() as Partial<Startup>), id: startupDoc.id }),
            persisted: true,
          }));
        const remoteIds = new Set(remoteStartups.map((startup) => startup.id));
        const demoStartups = initialStartups.filter((startup) => !remoteIds.has(startup.id));
        setStartups([...remoteStartups, ...demoStartups]);
      },
      (error) => {
        console.error('Failed to load startup listings from Firestore:', error);
      },
    );

    return () => unsubscribe();
  }, [isLoggedIn]);

  // Appointments also persist both participants on every record. Use the
  // participant query so the security rule and query constraint are identical.
  useEffect(() => {
    const userId = typeof currentUser.id === 'string' ? currentUser.id.trim() : '';

    if (!isLoggedIn || !userId) {
      setAppointments([]);
      return;
    }

    const userAppointmentsQuery = query(
      collection(db, 'appointments'),
      where('participants', 'array-contains', userId),
    );

    const unsubscribe = onSnapshot(
      userAppointmentsQuery,
      (snapshot) => {
        const nextAppointments = snapshot.docs
          .map((appointmentDoc) => ({
            ...(appointmentDoc.data() as Appointment),
            id: appointmentDoc.id,
          }))
          .sort((a, b) => {
            const first = a.date + ' ' + a.time;
            const second = b.date + ' ' + b.time;
            return second.localeCompare(first);
          });

        setAppointments(nextAppointments);
      },
      (error) => console.error('Failed to load appointments:', error),
    );

    return () => unsubscribe();
  }, [isLoggedIn, currentUser.id]);

  // Load one private startup record only when the current user is entitled to it.
  // Discovery never hydrates private tasks, history, or member records.
  useEffect(() => {
    if (!isLoggedIn || !currentUser.id) {
      setActiveStartupContext(null);
      return;
    }

    let cancelled = false;

    const loadActiveStartup = async () => {
      try {
        const savedId = typeof window !== 'undefined'
          ? window.localStorage.getItem(`mornai-active-startup:${currentUser.id}`)
          : null;

        let preferredId = savedId || '';

        if (!preferredId && currentUser.role === 'founder') {
          preferredId = startups.find((startup) => startup.founderId === currentUser.id)?.id || '';
        }

        if (!preferredId) {
          const contextSnapshot = await getDocs(collection(db, 'users', currentUser.id, 'startupContexts'));
          const validContexts = contextSnapshot.docs
            .map((contextDoc) => ({ ...(contextDoc.data() as { startupId?: string; role?: string }) }))
            .filter((context) => context.role === currentUser.role && typeof context.startupId === 'string');
          preferredId = validContexts[0]?.startupId || '';
        }

        if (!preferredId) {
          if (!cancelled) setActiveStartupContext(null);
          return;
        }

        const privateStartup = await getDoc(doc(db, 'startups', preferredId));
        if (!privateStartup.exists()) {
          if (!cancelled) {
            setActiveStartupContext(null);
            window.localStorage.removeItem(`mornai-active-startup:${currentUser.id}`);
          }
          return;
        }

        const startup = {
          ...normalizeStartup({ ...(privateStartup.data() as Partial<Startup>), id: privateStartup.id }),
          persisted: true,
        };

        const isOwner = startup.founderId === currentUser.id;
        const isMember = Boolean(
          startup.memberIds?.includes(currentUser.id) ||
          startup.members?.some((member) => member.userId === currentUser.id && member.status === 'active'),
        );

        if (!isOwner && !isMember) {
          window.localStorage.removeItem(`mornai-active-startup:${currentUser.id}`);
          if (!cancelled) setActiveStartupContext(null);
          return;
        }

        if (!cancelled) {
          setActiveStartupContext(startup);
          window.localStorage.setItem(`mornai-active-startup:${currentUser.id}`, startup.id);

          if (currentUser.role === 'founder' && isOwner) {
            void setDoc(
              doc(db, 'startupListings', startup.id),
              buildStartupListing(startup),
              { merge: true },
            ).catch((error) => console.error('Failed to sync startup listing:', error));
          }
        }
      } catch (error) {
        console.error('Failed to load private startup context:', error);
        if (!cancelled) setActiveStartupContext(null);
      }
    };

    void loadActiveStartup();
    return () => { cancelled = true; };
  }, [isLoggedIn, currentUser.id, currentUser.role, startups.length]);

  // Toast feedback banner
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // AI Co-Founder always needs a real startup context. Never open a hidden/empty
  // drawer when that context is still loading or unavailable.
  const handleOpenAiDrawer = () => {
    if (currentUser.role === 'employee') {
      setIsAiDrawerOpen(true);
      return;
    }

    if (!activeStartupContext) {
      showToast('Create or select a startup before opening AI Co-Founder.');
      setIsAiDrawerOpen(false);
      return;
    }

    setIsAiDrawerOpen(true);
  };

  const handleOpenDailyTask = (action: DailyTaskAction) => {
    if (action === 'workspace') {
      setActiveView('workspace');
    } else if (action === 'network') {
      window.sessionStorage.setItem('mornai-network-tab', currentUser.role === 'founder' ? 'people' : 'opportunities');
      setActiveView('network');
    } else if (action === 'messages') {
      setActiveView('messages');
    } else if (action === 'appointments') {
      setActiveView('appointments');
    } else if (action === 'profile') {
      setActiveView('profile');
    } else if (action === 'ai') {
      handleOpenAiDrawer();
    }
  };

  // Open detailed startup profile
  const createConnectionContact = (connection: ConnectionRequest): User => ({
    id: connection.fromUserId === currentUser.id ? connection.toUserId : connection.fromUserId,
    name: connection.fromUserId === currentUser.id ? connection.toName : connection.fromName,
    email: '',
    role: 'employee',
    avatar: connection.fromUserId === currentUser.id ? (connection.toAvatar || '') : (connection.fromAvatar || ''),
    title: connection.startupName ? connection.startupName + ' contributor' : 'MornAI member',
    bio: '',
    skills: [],
  });

  const openPrivateChat = (contact: User, connectionId?: string) => {
    if (contact.id && contact.id !== currentUser.id) {
      // Private chat rooms are derived from the accepted connection/startup
      // relationship and stored message participants. No separate room metadata
      // document is required to open or send a direct message.
    }
    setPrivateChatContact(contact);
    setPrivateChatConnectionId(connectionId || null);
    setActiveView('messages');
  };

  const openVideoCall = async (
    users: User | User[],
    connectionId?: string,
    mode: 'video' | 'audio' = 'video',
  ) => {
    const peers = (Array.isArray(users) ? users : [users]).filter(
      (user) => user?.id && user.id !== currentUser.id,
    );
    if (!peers.length) {
      showToast('Pick at least one other person for the call.');
      return;
    }

    const callId = `call-${crypto.randomUUID()}`;
    const participants = Array.from(new Set([currentUser.id, ...peers.map((peer) => peer.id)]));

    try {
      await setDoc(doc(db, 'videoCalls', callId), {
        callId,
        mode,
        status: 'ringing',
        callerId: currentUser.id,
        callerName: currentUser.name,
        callerAvatar: currentUser.avatar || null,
        participants,
        participantProfiles: [
          {
            id: currentUser.id,
            name: currentUser.name,
            avatar: currentUser.avatar || null,
          },
          ...peers.map((peer) => ({
            id: peer.id,
            name: peer.name,
            avatar: peer.avatar || null,
          })),
        ],
        connectionId: connectionId || null,
        joinedIds: { [currentUser.id]: true },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setIncomingCall(null);
      setActiveCall({
        callId,
        mode,
        peers: peers.map((peer) => ({
          id: peer.id,
          name: peer.name,
          avatar: peer.avatar,
        })),
        isCaller: true,
      });
      setActiveView('video-call');
      showToast(
        peers.length > 1
          ? `Group ${mode} call started — ringing ${peers.length} people.`
          : `${mode === 'audio' ? 'Voice' : 'Video'} call ringing ${peers[0].name}…`,
      );
    } catch (error) {
      console.error('Failed to start call:', error);
      showToast('Could not start the call. Check Firebase permissions and try again.');
    }
  };

  // Ring the callee(s) even if they are on another page.
  useEffect(() => {
    const userId = typeof currentUser.id === 'string' ? currentUser.id.trim() : '';
    if (!isLoggedIn || !userId) {
      setIncomingCall(null);
      return;
    }

    const ringingQuery = query(
      collection(db, 'videoCalls'),
      where('participants', 'array-contains', userId),
      where('status', '==', 'ringing'),
    );

    const unsubscribe = onSnapshot(
      ringingQuery,
      (snapshot) => {
        const match = snapshot.docs
          .map((callDoc) => ({ id: callDoc.id, ...(callDoc.data() as any) }))
          .find(
            (call) =>
              call.callerId !== userId &&
              call.status === 'ringing' &&
              (!activeCall || activeCall.callId !== call.id),
          );

        if (!match) {
          setIncomingCall(null);
          return;
        }

        setIncomingCall({
          callId: match.id,
          mode: match.mode === 'audio' ? 'audio' : 'video',
          callerId: match.callerId,
          callerName: match.callerName || 'MornAI member',
          callerAvatar: match.callerAvatar || undefined,
          participantCount: Array.isArray(match.participants) ? match.participants.length : 2,
        });
      },
      (error) => console.error('Incoming call listener failed:', error),
    );

    return () => unsubscribe();
  }, [isLoggedIn, currentUser.id, activeCall?.callId]);

  const acceptIncomingCall = async () => {
    if (!incomingCall) return;
    const callId = incomingCall.callId;
    try {
      const snap = await getDoc(doc(db, 'videoCalls', callId));
      if (!snap.exists()) {
        setIncomingCall(null);
        showToast('This call is no longer available.');
        return;
      }
      const data = snap.data() as any;
      if (data.status === 'ended' || data.status === 'rejected') {
        setIncomingCall(null);
        showToast('The caller already ended this ring.');
        return;
      }

      const profiles: Array<{ id: string; name: string; avatar?: string }> = Array.isArray(
        data.participantProfiles,
      )
        ? data.participantProfiles
        : [];
      const peers = profiles
        .filter((profile) => profile.id && profile.id !== currentUser.id)
        .map((profile) => ({
          id: profile.id,
          name: profile.name || 'Guest',
          avatar: profile.avatar || undefined,
        }));

      await setDoc(
        doc(db, 'videoCalls', callId),
        {
          status: 'active',
          joinedIds: { ...(data.joinedIds || {}), [currentUser.id]: true },
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      setIncomingCall(null);
      setActiveCall({
        callId,
        mode: data.mode === 'audio' ? 'audio' : 'video',
        peers,
        isCaller: false,
      });
      setActiveView('video-call');
    } catch (error) {
      console.error('Failed to accept call:', error);
      showToast('Could not pick up the call.');
    }
  };

  const rejectIncomingCall = async () => {
    if (!incomingCall) return;
    const callId = incomingCall.callId;
    setIncomingCall(null);
    try {
      await updateDoc(doc(db, 'videoCalls', callId), {
        status: 'rejected',
        endedBy: currentUser.id,
        endedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error('Failed to reject call:', error);
    }
  };

  const handleSelectStartup = (startup: Startup) => {
    setSelectedStartupForDetail(startup);
    setIsDetailModalOpen(true);
  };

  // Open dedicated booking page
  const handleOpenBookingModal = (startup: Startup, role?: RolePost) => {
    setBookingModalStartup(startup);
    setBookingModalRole(role);
    setIsDetailModalOpen(false);
    setSelectedStartupForDetail(null);
    setActiveView('booking');
  };

  // Create a two-sided network connection request.
  const handleSendConnection = async (targetUser: User) => {
    if (!targetUser.id || targetUser.id === currentUser.id) return;

    const existing = connections.find((connection) =>
      (connection.fromUserId === currentUser.id && connection.toUserId === targetUser.id) ||
      (connection.toUserId === currentUser.id && connection.fromUserId === targetUser.id)
    );

    if (existing && ['pending', 'accepted'].includes(existing.status)) {
      showToast(existing.status === 'accepted'
        ? `You're already connected with ${targetUser.name}.`
        : `Connection request already sent to ${targetUser.name}.`);
      return;
    }

    const startup = currentUser.role === 'founder'
      ? startups.find((candidate) => candidate.founderId === currentUser.id)
      : undefined;
    const id = `connection-${crypto.randomUUID()}`;

    try {
      await setDoc(doc(db, 'connections', id), {
        id,
        fromUserId: currentUser.id,
        fromName: currentUser.name,
        fromAvatar: currentUser.avatar,
        toUserId: targetUser.id,
        toName: targetUser.name,
        toAvatar: targetUser.avatar,
        participants: [currentUser.id, targetUser.id],
        startupId: startup?.id || null,
        startupName: startup?.name || null,
        status: 'pending',
        createdAtClient: Date.now(),
        createdAt: serverTimestamp(),
      });

      showToast(`Connection request sent to ${targetUser.name}.`);
    } catch (error) {
      console.error('Failed to send connection request:', error);
      showToast('Connection request could not be sent.');
    }
  };

  const handleUpdateConnectionStatus = async (connectionId: string, status: ConnectionRequest['status']) => {
    try {
      await updateDoc(doc(db, 'connections', connectionId), { status, updatedAtClient: Date.now(), updatedAt: serverTimestamp() });
      showToast(status === 'accepted' ? 'Connection accepted.' : 'Connection request updated.');
    } catch (error) {
      console.error('Failed to update connection request:', error);
      showToast('Could not update the connection.');
    }
  };

  // Confirm appointment and persist the full request in Firestore.
  const handleConfirmAppointment = async (newAppointment: Appointment) => {
    if (!currentUser.id || !newAppointment.founderId || !newAppointment.talentId) {
      throw new Error('Your account session is still loading. Please try the request again.');
    }

    if (currentUser.id === newAppointment.founderId) {
      throw new Error('A founder cannot book a conversation with their own startup from the contributor flow.');
    }

    if (newAppointment.talentId !== currentUser.id) {
      throw new Error('The appointment must belong to the signed-in contributor.');
    }

    const participants = Array.from(new Set([newAppointment.founderId, newAppointment.talentId]));
    if (participants.length !== 2) {
      throw new Error('The founder and contributor must be two different accounts.');
    }

    if (bookingModalStartup && !bookingModalStartup.persisted) {
      await setDoc(doc(db, 'startupInterestRequests', newAppointment.id), {
        ...newAppointment,
        participants,
        requestType: 'preview_interest',
        createdBy: currentUser.id,
        createdAt: serverTimestamp(),
      });
      showToast(`Interest sent to ${newAppointment.startupName} for ${newAppointment.roleTitle}.`);
      return;
    }

    await setDoc(doc(db, 'appointments', newAppointment.id), {
      ...newAppointment,
      participants,
      createdBy: currentUser.id,
      createdAt: serverTimestamp(),
    });

    showToast(`Appointment request sent to ${newAppointment.founderName} for ${newAppointment.roleTitle}!`);
  };

  // Appointment status changes are persisted and then reflected by the real-time listener.
  const handleUpdateAppointmentStatus = async (appointmentId: string, status: Appointment['status']) => {
    await updateDoc(doc(db, 'appointments', appointmentId), { status });
    showToast(`Appointment marked as ${status}.`);
  };

  // Update a startup (roadmap, tasks, memory logs, roles) in local state and Firestore.
  const handleUpdateStartup = async (updatedStartup: Startup) => {
    const memberIds = Array.from(new Set([
      updatedStartup.founderId,
      ...(updatedStartup.members || [])
        .filter((member) => member.status === 'active')
        .map((member) => member.userId),
    ].filter(Boolean)));

    // Commit the private startup, public listing, chat context and member mirrors
    // in one Firestore batch instead of serial network round-trips.
    const batch = writeBatch(db);
    batch.set(doc(db, 'startups', updatedStartup.id), {
      ...updatedStartup,
      memberIds,
    });
    batch.set(
      doc(db, 'startupListings', updatedStartup.id),
      buildStartupListing({ ...updatedStartup, memberIds }),
      { merge: true },
    );
    batch.set(
      doc(db, 'startupChats', updatedStartup.id),
      {
        startupId: updatedStartup.id,
        startupName: updatedStartup.name,
        memberIds,
        founderId: updatedStartup.founderId,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    (updatedStartup.members || []).forEach((member) => {
      batch.set(
        doc(db, 'startups', updatedStartup.id, 'members', member.userId),
        {
          ...member,
          userId: member.userId,
          startupId: updatedStartup.id,
        },
        { merge: true },
      );
    });

    await batch.commit();
    setStartups((previous) => previous.map((item) => item.id === updatedStartup.id ? updatedStartup : item));
    if (activeStartupContext?.id === updatedStartup.id) {
      setActiveStartupContext(updatedStartup);
    }
    // Modal and booking views hold their own startup snapshots. Keep them in
    // sync so they cannot continue rendering the previous logo URL after save.
    setSelectedStartupForDetail((previous) =>
      previous?.id === updatedStartup.id ? updatedStartup : previous
    );
    setBookingModalStartup((previous) =>
      previous?.id === updatedStartup.id ? updatedStartup : previous
    );
    setBookingModalRole((previous) =>
      previous && previous.startupId === updatedStartup.id
        ? {
            ...previous,
            startupLogo: updatedStartup.logo,
            startupCoverImage: updatedStartup.coverImage,
          }
        : previous
    );
    showToast(`Startup "${updatedStartup.name}" saved.`);
  };

  // Register a new ongoing startup and persist it for this founder.
  const handleRegisterStartup = async (newStartup: Startup) => {
    // Save the startup first so relationship documents can safely reference it.
    const memberIds = Array.from(new Set([
      newStartup.founderId,
      ...(newStartup.members || [])
        .filter((member) => member.status === 'active')
        .map((member) => member.userId),
    ].filter(Boolean)));

    await setDoc(doc(db, 'startups', newStartup.id), {
      ...newStartup,
      memberIds,
    });
    await setDoc(
      doc(db, 'startupListings', newStartup.id),
      buildStartupListing({ ...newStartup, memberIds }),
    );
    await setDoc(
      doc(db, 'startupChats', newStartup.id),
      {
        startupId: newStartup.id,
        startupName: newStartup.name,
        memberIds,
        founderId: newStartup.founderId,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    const founderMember = newStartup.members.find((member) => member.userId === currentUser.id);
    if (founderMember) {
      await setDoc(
        doc(db, 'startups', newStartup.id, 'members', currentUser.id),
        {
          ...founderMember,
          userId: currentUser.id,
          startupId: newStartup.id,
        },
      );
    }

    // Do not overwrite the user's global role or startupId. Each startup gets its own context.
    await setDoc(
      doc(db, 'users', currentUser.id, 'startupContexts', newStartup.id),
      {
        userId: currentUser.id,
        startupId: newStartup.id,
        role: 'founder',
        joinedDate: new Date().toISOString().split('T')[0],
        startupName: newStartup.name,
      },
      { merge: true },
    );

    setStartups((prev) => [newStartup, ...prev.filter((startup) => startup.id !== newStartup.id)]);
    setActiveStartupContext(newStartup);
    window.localStorage.setItem(`mornai-active-startup:${currentUser.id}`, newStartup.id);
    setActiveView('workspace');
    showToast(`"${newStartup.name}" registered and saved to your MornAI account.`);
  };

  // Update task status from Talent workspace
  const handleUpdateTaskStatus = (startupId: string, taskId: string, status: TaskItem['status']) => {
    setStartups(prev => prev.map(s => {
      if (s.id === startupId) {
        const updatedTasks = s.tasks.map(t => t.id === taskId ? { ...t, status } : t);
        return { ...s, tasks: updatedTasks };
      }
      return s;
    }));
    showToast(`Task status updated to "${status}".`);
  };

  const authModals = (
    <>
      {isAuthModalOpen && (
        <Suspense fallback={null}>
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => {
            const pendingUid = window.sessionStorage.getItem('mornai-new-signup');
            if (pendingUid && pendingUid === auth.currentUser?.uid) window.sessionStorage.removeItem('mornai-new-signup');
            setIsAuthModalOpen(false);
          }}
          onOpenLegal={() => setIsLegalModalOpen(true)}
          initialMode={authMode}
          onSuccess={(user) => {
            window.sessionStorage.removeItem('mornai-new-signup');
            setCurrentUser(user);
            setIsLoggedIn(true);
            setAutoRestoredSession(false);
            setSessionRestoreComplete(true);
            setIsAuthModalOpen(false);
            showToast('Successfully authenticated!');
          }}
        />
        </Suspense>
      )}
      
      <LegalModal
        isOpen={isLegalModalOpen}
        onClose={() => setIsLegalModalOpen(false)}
      />
    </>
  );

  // Firebase restores an existing session in the background.
  // New visitors see the public platform page. Existing authenticated sessions
  // automatically enter the app after a short session-restore delay.
  const showPublicLanding =
    !isLoggedIn || (autoRestoredSession && !sessionRestoreComplete);

  if (!authReady || showPublicLanding) {
    return (
      <PublicLandingShell
        hideBackground={isAuthModalOpen}
        onOpenAuth={(mode) => {
          scrollDocumentToTop();
          setAuthMode(mode);
          setIsAuthModalOpen(true);
        }}
        onOpenPrivacy={() => setActiveView('privacy')}
      >
        {authModals}
      </PublicLandingShell>
    );
  }

  if (activeView === 'privacy') {
    return (
      <div className="mornai-public-scroll">
        <Suspense fallback={<div className="p-10 text-center text-sm text-slate-500">Loading privacy policy…</div>}>
          <PrivacyPolicyPage
            onBack={() => setActiveView(isLoggedIn ? 'home' : 'home')}
          />
        </Suspense>
      </div>
    );
  }

  const fillMainView = activeView === 'messages' || activeView === 'video-call';

  return (
    <motion.div
      key="mornai-authenticated-app"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12, ease: 'easeOut' }}
      className="h-full"
    >
      <div className="mornai-app-shell h-full text-slate-900 flex flex-col font-['Plus_Jakarta_Sans']">
      {authModals}
      
      {/* Toast Banner */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-top-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Navbar — hidden during full-screen calls (avoids white bar above video) */}
      {activeView !== 'video-call' && (
      <Navbar
        currentUser={currentUser}
        activeTab={
          activeView === 'profile' ? 'profile' :
          activeView === 'messages' ? 'messages' :
          activeView === 'appointments' ? 'appointments' :
          activeView === 'workspace' ? 'workspace' :
          activeView === 'network' ? 'network' :
          'home'
        }
        setActiveTab={(tab) => {
          if (tab === 'profile') setActiveView('profile');
          else if (tab === 'messages') setActiveView('messages');
          else if (tab === 'appointments') setActiveView('appointments');
          else if (tab === 'workspace') setActiveView('workspace');
          else if (tab === 'network') {
            window.sessionStorage.setItem('mornai-network-tab', 'startups');
            setActiveView('network');
          }
          else setActiveView('home');
        }}
        onOpenAiDrawer={handleOpenAiDrawer}
        onOpenRegisterStartup={() => setIsRegisterModalOpen(true)}
        onOpenPricing={() => setIsPricingOpen(true)}
        onOpenNotifications={() => setIsNotificationCenterOpen(true)}
        notificationCount={unreadNotificationCount}
        appointmentCount={appointments.length}
        onOpenAuthModal={() => { setAuthMode('login'); setIsAuthModalOpen(true); }}
      />
      )}

      {/* Main Content View — sole page scroll owner (except fill views like chat/call) */}
      <main className={`mornai-main flex-1 min-h-0 ${fillMainView ? 'is-fill-view' : ''}`}>
        <motion.div
          key={activeView}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.1, ease: 'easeOut' }}
          className={`mornai-page-transition relative ${fillMainView ? 'flex min-h-0 flex-1 flex-col' : ''}`}
        >
        <Suspense fallback={<div className="mx-auto max-w-3xl p-10 text-center text-sm text-slate-500" role="status">Loading your MornAI workspace…</div>}>
        <>
        {/* AI Co-Founder & Strategist Slide-out Drawer */}
        {isAiDrawerOpen && (
          <AiCoFounderDrawer
            isOpen={isAiDrawerOpen}
            onClose={() => setIsAiDrawerOpen(false)}
            activeStartup={activeStartupContext}
            currentUser={currentUser}
            allStartups={ownedStartups}
            onSelectStartup={(s) => {
              void selectOwnedStartup(s.id);
            }}
          />
        )}

        {/* VIEW 1: DAILY HOME / RETENTION HUB */}
        {activeView === 'home' && (
          <HomeDashboard
            currentUser={currentUser}
            startups={startups}
            appointments={appointments}
            allTalents={talentUsers}
            previousVisitAt={previousVisitAt}
            unreadNotificationCount={unreadNotificationCount}
            connections={connections}
            followedStartupIds={preferences.followedStartupIds || []}
            dailyStreak={preferences.dailyStreak || 0}
            dailyActionsCompleted={preferences.dailyActionsCompleted || 0}
            dailyTasks={getDailyTasks(preferences, currentUser.id, currentUser.role, todayKey)}
            completedDailyTaskIds={preferences.completedDailyTaskIds || []}
            onOpenDailyTask={handleOpenDailyTask}
            onOpenNetwork={(tab) => {
              setActiveView('network');
              if (tab) window.sessionStorage.setItem('mornai-network-tab', tab);
            }}
            onOpenNotifications={() => setIsNotificationCenterOpen(true)}
            onOpenAiDrawer={handleOpenAiDrawer}
            onOpenPricing={() => setIsPricingOpen(true)}
            onSelectStartup={handleSelectStartup}
            onBookAppointment={handleOpenBookingModal}
          />
        )}

        {/* VIEW 2: TWO-SIDED STARTUP NETWORK */}
        {activeView === 'network' && (
          <MarketplacePage
            currentUser={currentUser}
            startups={startups}
            allTalents={talentUsers}
            savedTalentIds={preferences.savedTalentIds || []}
            savedStartupIds={preferences.savedStartupIds || []}
            followedStartupIds={preferences.followedStartupIds || []}
            onToggleSavedTalent={toggleSavedTalent}
            onToggleSavedStartup={toggleSavedStartup}
            onToggleFollowStartup={toggleFollowedStartup}
            connections={connections}
            onSendConnection={handleSendConnection}
            onUpdateConnectionStatus={handleUpdateConnectionStatus}
            onSelectStartup={handleSelectStartup}
            onBookAppointment={handleOpenBookingModal}
            onOpenPrivateChat={openPrivateChat}
            onStartVideoCall={openVideoCall}
            initialTab={
              (window.sessionStorage.getItem('mornai-network-tab') as 'people' | 'startups' | 'opportunities' | 'connections' | null) ||
              undefined
            }
          />
        )}

        {/* VIEW 2: DEDICATED BOOKING PAGE */}
        {activeView === 'booking' && (
          <AppointmentBookingPage
            startup={bookingModalStartup}
            selectedRole={bookingModalRole}
            requestKind={bookingModalStartup?.persisted === false ? 'interest' : 'sync'}
            currentUser={currentUser}
            onConfirmAppointment={handleConfirmAppointment}
            onCancel={() => setActiveView('network')}
            onDone={() => setActiveView('appointments')}
          />
        )}

        {/* VIEW 3: WORKSPACE (Founder vs Talent) */}
        {activeView === 'workspace' && (
          currentUser.role === 'founder' ? (
            activeStartupContext ? (
              <FounderWorkspace
                startup={activeStartupContext}
                ownedStartups={ownedStartups}
                onSwitchStartup={(startupId) => { void selectOwnedStartup(startupId); }}
                currentUser={currentUser}
                allTalents={talentUsers}
                appointments={appointments}
                onUpdateStartup={handleUpdateStartup}
                onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
                onOpenAiDrawer={handleOpenAiDrawer}
              />
            ) : (
              <div className="mx-auto max-w-3xl p-10 text-center text-sm text-slate-500">Loading your startup workspace…</div>
            )
          ) : (
            <TalentWorkspace
              currentUser={currentUser}
              startups={startups}
              appointments={appointments}
              onBookAppointment={handleOpenBookingModal}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onOpenAiDrawer={handleOpenAiDrawer}
            />
          )
        )}

        {/* VIEW 4: DIRECT APPOINTMENTS VIEW */}
        {activeView === 'appointments' && (
          currentUser.role === 'founder' ? (
            activeStartupContext ? (
              <FounderWorkspace
                startup={activeStartupContext}
                ownedStartups={ownedStartups}
                onSwitchStartup={(startupId) => { void selectOwnedStartup(startupId); }}
                currentUser={currentUser}
                allTalents={talentUsers}
                appointments={appointments}
                onUpdateStartup={handleUpdateStartup}
                onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
                onOpenAiDrawer={handleOpenAiDrawer}
              />
            ) : (
              <div className="mx-auto max-w-3xl p-10 text-center text-sm text-slate-500">Loading your startup workspace…</div>
            )
          ) : (
            <TalentWorkspace
              currentUser={currentUser}
              startups={startups}
              appointments={appointments}
              onBookAppointment={handleOpenBookingModal}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onOpenAiDrawer={handleOpenAiDrawer}
            />
          )
        )}

        {/* VIEW 5: MESSAGES / WORLD CHAT */}
        {activeView === 'messages' && (
          <ChatPage
            currentUser={currentUser}
            startups={chatStartups}
            connections={connections}
            initialContact={privateChatContact}
            initialConnectionId={privateChatConnectionId || undefined}
          />
        )}

        {/* VIEW 6: IN-APP VIDEO / VOICE / GROUP CALL */}
        {activeView === 'video-call' && activeCall && (
          <VideoCallPage
            currentUser={currentUser}
            callId={activeCall.callId}
            mode={activeCall.mode}
            peers={activeCall.peers}
            isCaller={activeCall.isCaller}
            onClose={() => {
              setActiveCall(null);
              setActiveView('network');
            }}
          />
        )}

        {/* VIEW 7: PROFILE PAGE */}
        {activeView === 'profile' && (
          <ProfilePage
            currentUser={currentUser}
            onUpdateUser={setCurrentUser}
            onLogout={async () => {
              scrollDocumentToTop();
              setSelectedStartupForDetail(null);
              setIsDetailModalOpen(false);
              setIsAiDrawerOpen(false);
              setIsRegisterModalOpen(false);
              setActiveStartupContext(null);
              await signOut(auth);
              setAutoRestoredSession(false);
              setSessionRestoreComplete(true);
              setIsAuthModalOpen(false);
              setAuthMode('login');
                  setActiveView('home');
            }}
          />
        )}
        </>
        </Suspense>
        </motion.div>
      </main>

      {/* MODALS */}

      <Suspense fallback={null}>
      {/* Load modal chunks only when the user opens them. */}
      {isDetailModalOpen && (
        <StartupDetailModal
          startup={selectedStartupForDetail}
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          currentUser={currentUser}
          onBookAppointment={handleOpenBookingModal}
          onConsultAi={(startup) => {
            if (startup.founderId !== currentUser.id) {
              showToast('AI Co-Founder is only available for startups you own.');
              return;
            }
            void selectOwnedStartup(startup.id).then(() => {
              setIsDetailModalOpen(false);
              setIsAiDrawerOpen(true);
            });
          }}
        />
      )}

      {isRegisterModalOpen && (
        <StartupRegistrationModal
          isOpen={isRegisterModalOpen}
          onClose={() => setIsRegisterModalOpen(false)}
          currentUser={currentUser}
          onRegisterStartup={handleRegisterStartup}
        />
      )}

      {isNotificationCenterOpen && (
        <NotificationCenter
          isOpen={isNotificationCenterOpen}
          currentUser={currentUser}
          startups={startups}
          appointments={appointments}
          connections={connections}
          followedStartupIds={preferences.followedStartupIds || []}
          readNotificationIds={preferences.readNotificationIds || []}
          onClose={() => setIsNotificationCenterOpen(false)}
          onMarkRead={markNotificationRead}
          onMarkAllRead={markAllNotificationsRead}
          onOpenNetwork={(tab) => {
            setIsNotificationCenterOpen(false);
            setActiveView('network');
            window.sessionStorage.setItem('mornai-network-tab', tab || 'startups');
          }}
          onOpenWorkspace={() => {
            setIsNotificationCenterOpen(false);
            setActiveView('workspace');
          }}
        />
      )}

      {isPricingOpen && (
        <PricingModal
          isOpen={isPricingOpen}
          currentUser={currentUser}
          onClose={() => setIsPricingOpen(false)}
        />
      )}
      </Suspense>

      <IncomingCallOverlay
        call={incomingCall}
        onAccept={() => { void acceptIncomingCall(); }}
        onReject={() => { void rejectIncomingCall(); }}
      />

      {/* Footer — desktop only; hidden on call/messages fill views */}
      {activeView !== 'video-call' && activeView !== 'messages' && (
      <footer className="mornai-app-footer border-t border-slate-200/80 bg-white/80 py-3 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800 font-['Outfit']">MornAI</span>
            <span>• AI Startup Operating Platform</span>
          </div>
          <div className="hidden text-slate-400 lg:block">
            AI Co-Founder • Startup Memory • Roadmaps • Talent • Execution
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setActiveView('privacy')}
              className="text-xs text-slate-500 underline hover:text-indigo-400"
            >
              Privacy Policy
            </button>
            <button
              onClick={() => setIsLegalModalOpen(true)}
              className="text-xs text-slate-500 underline hover:text-indigo-400"
            >
              Legal Information
            </button>
          </div>
        </div>
      </footer>
      )}

      </div>
    </motion.div>
  );
}
