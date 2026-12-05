import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { postMornAI } from '../lib/mornaiAi';
import { Startup, User, TaskItem, StartupHistoryLog, RolePost, RolePartnership, Appointment, PredictiveInsights, PartnershipMode } from '../types';
import { WebsiteStudio } from './WebsiteStudio';
import { 
  BrainCircuit, 
  Sparkles, 
  PlusCircle, 
  Layers, 
  CheckCircle2, 
  Clock, 
  Briefcase, 
  Users, 
  Calendar, 
  TrendingUp, 
  DollarSign, 
  Send, 
  AlertCircle, 
  RefreshCw, 
  ArrowRight,
  ShieldCheck,
  Video,
  Lightbulb,
  FileText,
  Globe2,
  ImagePlus,
  UploadCloud,
  Monitor,
  Smartphone,
  X
} from 'lucide-react';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { auth, getMornaiStorage } from '../lib/firebase';
import type { StorageReference } from 'firebase/storage';
import { convertLocalToUsd, formatAnyCurrency, getCurrencyOptions, useLocalizedCurrency } from '../lib/currency';

interface FounderWorkspaceProps {
  startup: Startup;
  ownedStartups?: Startup[];
  onSwitchStartup?: (startupId: string) => void;
  currentUser: User;
  allTalents: User[];
  appointments: Appointment[];
  onUpdateStartup: (updated: Startup) => Promise<void> | void;
  onUpdateAppointmentStatus: (appointmentId: string, status: 'confirmed' | 'completed' | 'cancelled') => void;
  onOpenAiDrawer: () => void;
}

export const FounderWorkspace: React.FC<FounderWorkspaceProps> = ({
  startup,
  ownedStartups = [],
  onSwitchStartup,
  currentUser,
  allTalents,
  appointments,
  onUpdateStartup,
  onUpdateAppointmentStatus,
  onOpenAiDrawer,
}) => {
  const [activeTab, setActiveTab] = useState<'strategy' | 'memory' | 'delegation' | 'roles' | 'appointments' | 'predictive'>('strategy');
  
  // State for AI generation loaders
  const [isGeneratingRoadmap, setIsGeneratingRoadmap] = useState(false);
  const [isGeneratingRole, setIsGeneratingRole] = useState(false);
  const [isDelegatingTasks, setIsDelegatingTasks] = useState(false);
  const [isGeneratingPredictive, setIsGeneratingPredictive] = useState(false);
  const [predictiveData, setPredictiveData] = useState<PredictiveInsights | null>(null);

  const [showWebsiteStudio, setShowWebsiteStudio] = useState(false);
  const [showStartupDetails, setShowStartupDetails] = useState(false);
  const [isUploadingBrandAsset, setIsUploadingBrandAsset] = useState(false);
  const [brandAssetProgress, setBrandAssetProgress] = useState(0);
  const [brandAssetMessage, setBrandAssetMessage] = useState('');
  const [brandAssetError, setBrandAssetError] = useState('');
  const startupLogoInputRef = useRef<HTMLInputElement>(null);
  const startupWallpaperInputRef = useRef<HTMLInputElement>(null);
  const [websitePrompt, setWebsitePrompt] = useState('');
  const [websiteImagePreview, setWebsiteImagePreview] = useState('');
  const [websitePreviewMode, setWebsitePreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [isGeneratingWebsite, setIsGeneratingWebsite] = useState(false);
  const [websiteBlueprint, setWebsiteBlueprint] = useState<{ title: string; tagline: string; pages: string[]; sections: string[]; visualDirection: string } | null>(null);

  const handleStartupBrandImageUpload = async (file: File | undefined, imageKind: 'logo' | 'wallpaper') => {
    if (!file) return;
    const mimeByExtension: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    };
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const mimeType = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
      ? file.type
      : mimeByExtension[extension];

    if (!mimeType) {
      setBrandAssetError('Choose a PNG, JPG or WebP image.');
      setBrandAssetMessage('');
      return;
    }
    if (!file.size || file.size > 10 * 1024 * 1024) {
      setBrandAssetError('The image must be greater than 0 bytes and no larger than 10 MB.');
      setBrandAssetMessage('');
      return;
    }
    if (startup.founderId !== currentUser.id) {
      setBrandAssetError('Only this startup’s founder can change its logo or wallpaper.');
      setBrandAssetMessage('');
      return;
    }

    setIsUploadingBrandAsset(true);
    setBrandAssetProgress(0);
    setBrandAssetError('');
    setBrandAssetMessage(imageKind === 'logo' ? 'Preparing startup logo…' : 'Preparing startup wallpaper…');

    let uploadedObject: StorageReference | null = null;
    let storageSdk: typeof import('firebase/storage') | null = null;

    try {
      await auth.authStateReady();
      if (!auth.currentUser || auth.currentUser.uid !== currentUser.id) {
        throw new Error('Your sign-in session is not ready. Refresh the page and try again.');
      }

      const [storage, sdk] = await Promise.all([
        getMornaiStorage(),
        import('firebase/storage'),
      ]);
      storageSdk = sdk;

      // Resize large images and encode them as WebP before upload. Transparency is
      // retained, and the original file remains the fallback if WebP is larger.
      let uploadBlob: Blob = file;
      let uploadMimeType = mimeType;
      let uploadExtension = extension || (mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp');

      if (typeof createImageBitmap === 'function' && (file.size > 900 * 1024)) {
        try {
          const bitmap = await createImageBitmap(file);
          try {
            const maxDimension = imageKind === 'logo' ? 1400 : 2000;
            const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
            if (scale < 1 || file.size > 900 * 1024) {
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(bitmap.width * scale));
              canvas.height = Math.max(1, Math.round(bitmap.height * scale));
              const context = canvas.getContext('2d');
              if (context) {
                context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                const optimized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.84));
                if (optimized && optimized.size > 0 && optimized.size < file.size && optimized.size <= 10 * 1024 * 1024) {
                  uploadBlob = optimized;
                  uploadMimeType = 'image/webp';
                  uploadExtension = 'webp';
                }
              }
            }
          } finally {
            bitmap.close();
          }
        } catch (optimizationError) {
          // Some mobile browsers cannot decode a selected image with createImageBitmap.
          // Keep the original supported file and continue with the resumable upload.
          console.warn('Image optimization skipped; uploading original file:', optimizationError);
        }
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '').replace(/\.[^.]+$/, '').slice(-64) || imageKind;
      const storagePath = `startups/${startup.id}/brand/${imageKind}-${Date.now()}-${safeName}.${uploadExtension}`;
      const fileRef = sdk.ref(storage, storagePath);
      const uploadTask = sdk.uploadBytesResumable(fileRef, uploadBlob, {
        contentType: uploadMimeType,
        cacheControl: 'public,max-age=31536000,immutable',
      });

      setBrandAssetMessage(imageKind === 'logo' ? 'Uploading startup logo…' : 'Uploading startup wallpaper…');
      await new Promise<void>((resolve, reject) => {
        uploadTask.on(
          'state_changed',
          (snapshot) => {
            const progress = snapshot.totalBytes > 0
              ? Math.min(100, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
              : 0;
            setBrandAssetProgress(progress);
            setBrandAssetMessage(`Uploading ${imageKind} · ${progress}%`);
          },
          reject,
          resolve,
        );
      });

      uploadedObject = uploadTask.snapshot.ref;
      const downloadUrl = await sdk.getDownloadURL(uploadedObject);
      const updated: Startup = {
        ...startup,
        ...(imageKind === 'logo' ? { logo: downloadUrl } : { coverImage: downloadUrl }),
        openRoles: (startup.openRoles || []).map((role) => ({
          ...role,
          ...(imageKind === 'logo' ? { startupLogo: downloadUrl } : { startupCoverImage: downloadUrl }),
        })),
      };

      // Persist the URL through the same startup update pipeline so workspace,
      // public listing and role cards all change together.
      await onUpdateStartup(updated);
      setBrandAssetProgress(100);
      setBrandAssetMessage(imageKind === 'logo' ? 'Startup logo updated.' : 'Startup wallpaper updated.');
    } catch (error) {
      if (uploadedObject && storageSdk) {
        await storageSdk.deleteObject(uploadedObject).catch(() => undefined);
      }

      console.error('Startup brand image update failed:', error);
      const code = error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
      const message = code === 'storage/unauthorized'
        ? 'Firebase Storage denied this upload. The deployed Storage rules or startup-owner record do not authorize this account.'
        : code === 'storage/bucket-not-found'
          ? 'The Firebase Storage bucket for MornAI was not found. Check the project Storage bucket configuration.'
          : code === 'storage/retry-limit-exceeded' || code === 'unavailable'
            ? 'The upload stopped because of a network problem. Check your connection and retry.'
            : code === 'permission-denied'
              ? 'Firebase denied saving the startup image URL. Confirm this account owns the selected startup.'
              : error instanceof Error
                ? error.message
                : 'Could not update this startup image. Please try again.';
      setBrandAssetError(code ? `${message} (${code})` : message);
      setBrandAssetMessage('');
    } finally {
      setIsUploadingBrandAsset(false);
      setBrandAssetProgress(0);
    }
  };

  const handleSaveStartupDetails = async (updatedStartup: Startup) => {
    await onUpdateStartup({
      ...updatedStartup,
      openRoles: (startup.openRoles || []).map((role) => ({
        ...role,
        startupName: updatedStartup.name,
        startupLogo: updatedStartup.logo,
        startupCoverImage: updatedStartup.coverImage,
      })),
    });
    setShowStartupDetails(false);
  };

  const handleGenerateWebsiteConcept = async () => {
    if (!websitePrompt.trim() && !startup.pitch && !startup.tagline) return;
    setIsGeneratingWebsite(true);
    try {
      const data = await postMornAI<{ title: string; tagline: string; pages: string[]; sections: string[]; visualDirection: string }>('website-blueprint', {
        startup,
        prompt: websitePrompt.trim(),
        imageProvided: Boolean(websiteImagePreview),
      });
      setWebsiteBlueprint(data);
    } catch (error) {
      console.error('AI website blueprint failed:', error);
    } finally {
      setIsGeneratingWebsite(false);
    }
  };

  // AI input design
  const [roadmapGoalInput, setRoadmapGoalInput] = useState('');
  const [delegationBrief, setDelegationBrief] = useState('');

  // New Memory Log Form state
  const [newLogTitle, setNewLogTitle] = useState('');
  const [newLogType, setNewLogType] = useState<StartupHistoryLog['type']>('milestone');
  const [newLogDesc, setNewLogDesc] = useState('');
  const [newLogImpact, setNewLogImpact] = useState('');
  const [showAddLogModal, setShowAddLogModal] = useState(false);
  useBodyScrollLock(showAddLogModal || showStartupDetails);

  // AI Role Maker state
  const [targetRoleInput, setTargetRoleInput] = useState('');
  const [roleSkillInput, setRoleSkillInput] = useState('');
  const [roleSkills, setRoleSkills] = useState<string[]>([]);
  const [roleExperienceLevel, setRoleExperienceLevel] = useState('');
  const [roleWeeklyHours, setRoleWeeklyHours] = useState('');
  const [roleWorkMode, setRoleWorkMode] = useState('');
  const [roleEngagementDuration, setRoleEngagementDuration] = useState('');
  const [roleStartTimeline, setRoleStartTimeline] = useState('');
  const [roleScope, setRoleScope] = useState('');
  const [roleSuccessCriteria, setRoleSuccessCriteria] = useState('');
  const [roleMakerError, setRoleMakerError] = useState('');
  const [rolePublishNotice, setRolePublishNotice] = useState('');
  const [generatedRoleDraft, setGeneratedRoleDraft] = useState<RolePost | null>(null);
  const { currency: roleCurrency, rates: roleCurrencyRates } = useLocalizedCurrency(currentUser);
  const roleCurrencyOptions = getCurrencyOptions();
  const [rolePartnership, setRolePartnership] = useState<RolePartnership>(() => ({
    mode: 'pay_per_task',
    label: 'Per task',
    amount: 500,
    currencyCode: roleCurrency,
    unit: 'task',
    details: '',
    milestone: '',
    expectation: '',
  }));
  const partnershipOptions: Array<{ value: PartnershipMode; label: string }> = [
    { value: 'equity', label: 'Equity' },
    { value: 'pay_on_delivery', label: 'Pay on delivery / milestone' },
    { value: 'pay_per_hour', label: 'Based on hour' },
    { value: 'pay_per_task', label: 'Per task' },
    { value: 'fixed_project', label: 'Per project' },
    { value: 'monthly_salary', label: 'Monthly salary / stipend' },
    { value: 'revenue_share', label: 'Company revenue share' },
    { value: 'profit_share', label: 'Company profit share' },
    { value: 'commission', label: 'Sales commission' },
    { value: 'work_exchange', label: 'Work exchange' },
    { value: 'equity_plus_cash', label: 'Equity + cash' },
    { value: 'helper', label: 'Volunteer / helper' },
    { value: 'custom', label: 'Custom arrangement' },
  ];

  const cashPartnershipModes: PartnershipMode[] = ['pay_per_hour', 'pay_per_task', 'fixed_project', 'pay_on_delivery', 'monthly_salary', 'equity_plus_cash'];
  const percentagePartnershipModes: PartnershipMode[] = ['equity', 'revenue_share', 'profit_share', 'commission', 'equity_plus_cash'];
  const roleSkillSuggestions = Array.from(new Set([
    ...(startup.techStack || []),
    'Communication', 'Problem solving', 'Project management', 'React', 'TypeScript', 'Python',
    'Node.js', 'AI / Machine Learning', 'Figma', 'Digital marketing', 'Sales', 'Video editing',
  ])).filter((skill) => !roleSkills.some((item) => item.toLowerCase() === skill.toLowerCase())).slice(0, 10);

  const addRoleSkill = (value: string) => {
    const skill = value.trim().replace(/\s+/g, ' ');
    if (!skill) return;
    setRoleSkills((previous) => previous.some((item) => item.toLowerCase() === skill.toLowerCase()) ? previous : [...previous, skill]);
    setRoleSkillInput('');
    setRoleMakerError('');
  };

  const updateRolePartnership = (patch: Partial<RolePartnership>) => {
    setRolePartnership((previous) => ({ ...previous, ...patch }));
  };

  const resetRoleMaker = () => {
    setTargetRoleInput('');
    setRoleSkillInput('');
    setRoleSkills([]);
    setRoleExperienceLevel('');
    setRoleWeeklyHours('');
    setRoleWorkMode('');
    setRoleEngagementDuration('');
    setRoleStartTimeline('');
    setRoleScope('');
    setRoleSuccessCriteria('');
    setRolePartnership({
      mode: 'pay_per_task',
      label: 'Per task',
      amount: 500,
      currencyCode: roleCurrency,
      unit: 'task',
      details: '',
      milestone: '',
      expectation: '',
    });
    setRoleMakerError('');
    setRolePublishNotice('');
    setGeneratedRoleDraft(null);
  };

  // Task delegation state
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>(startup.members[1]?.userId || '');

  // Filter appointments for this startup
  const startupAppointments = appointments.filter(a => a.startupId === startup.id);

  // 1. Trigger AI Roadmap Generation
  const handleWebsiteImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setWebsiteImagePreview(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  };

  const handleGenerateRoadmap = async () => {
    setIsGeneratingRoadmap(true);
    try {
      const data = await postMornAI<any>('generate-roadmap', {
          startup,
          goal: roadmapGoalInput.trim() || undefined,
        });
      if (data.roadmap && Array.isArray(data.roadmap)) {
        const formattedRoadmap = (data.roadmap || []).map((rm: any, idx: number) => ({
          id: `rm-${Date.now()}-${idx}`,
          phase: rm.phase || `Phase ${idx + 1}`,
          title: rm.objective || rm.title || 'Strategic Milestone',
          description: (rm.milestones || []).join('. ') || rm.description || '',
          duration: rm.duration || 'Weeks 1-4',
          kpiTarget: rm.kpiTarget || 'Validate core assumptions',
          status: idx === 0 ? ('in_progress' as const) : ('upcoming' as const),
          talentNeeded: rm.talentNeeded || ['Full Stack Engineer'],
          riskFactors: rm.riskFactors || 'Market timing',
        }));

        const updatedStartup = {
          ...startup,
          roadmap: formattedRoadmap,
        };
        onUpdateStartup(updatedStartup);
      }
    } catch (err) {
      console.error('Failed to generate roadmap:', err);
    } finally {
      setIsGeneratingRoadmap(false);
    }
  };

  // 2. Add New Memory Log to Startup History
  const handleAddMemoryLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLogTitle.trim() || !newLogDesc.trim()) return;

    const newLog: StartupHistoryLog = {
      id: `hist-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      type: newLogType,
      title: newLogTitle.trim(),
      description: newLogDesc.trim(),
      impact: newLogImpact.trim() || 'Informed ongoing roadmap execution',
    };

    const updatedStartup = {
      ...startup,
      historyLogs: [newLog, ...startup.historyLogs],
    };
    onUpdateStartup(updatedStartup);

    setNewLogTitle('');
    setNewLogDesc('');
    setNewLogImpact('');
    setShowAddLogModal(false);
  };

  // Generate the candidate-facing copy from the full founder brief, then publish it immediately.
  const handleGenerateRolePost = async () => {
    const title = targetRoleInput.trim();
    const mode = rolePartnership.mode;
    const percentage = Number(rolePartnership.equityPercent || 0);
    const amount = Number(rolePartnership.amount || 0);
    if (title.length < 3) return setRoleMakerError('Enter a role title with at least 3 characters.');
    if (roleSkills.length === 0) return setRoleMakerError('Add at least one required skill.');
    if (!roleExperienceLevel || !roleWeeklyHours || !roleWorkMode || !roleEngagementDuration || !roleStartTimeline) return setRoleMakerError('Complete the five selection questions before generating the role.');
    if (roleScope.trim().length < 20) return setRoleMakerError('Describe the role scope in at least 20 characters.');
    if (roleSuccessCriteria.trim().length < 15) return setRoleMakerError('Add a measurable success expectation in at least 15 characters.');
    if (percentagePartnershipModes.includes(mode) && (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100)) return setRoleMakerError('Enter a percentage greater than 0 and no more than 100.');
    if (['equity', 'equity_plus_cash'].includes(mode) && !rolePartnership.shareSplit?.trim()) return setRoleMakerError('Describe the ownership / share split for this equity offer.');
    if (cashPartnershipModes.includes(mode) && (!Number.isFinite(amount) || amount <= 0)) return setRoleMakerError('Enter the cash amount for the selected payment method.');
    if ((mode === 'custom' || mode === 'work_exchange' || mode === 'helper') && !rolePartnership.details?.trim()) return setRoleMakerError('Describe the custom, exchange or helper arrangement.');

    setIsGeneratingRole(true);
    setRoleMakerError('');
    setRolePublishNotice('');
    try {
      // Keep this API payload deliberately small. The full startup object includes
      // history logs, tasks and other data that can exceed the server's JSON limit.
      const startupAiContext = {
        id: startup.id,
        name: startup.name,
        tagline: startup.tagline,
        industry: startup.industry,
        stage: startup.stage,
        pitch: startup.pitch,
        problem: startup.problem,
        solution: startup.solution,
        targetCustomer: startup.targetCustomer,
        businessModel: startup.businessModel,
        tractionDetails: startup.tractionDetails,
        competitiveAdvantage: startup.competitiveAdvantage,
        foundingStory: startup.foundingStory,
        vision: startup.vision,
        currentChallenges: startup.currentChallenges,
        techStack: (startup.techStack || []).slice(0, 16),
        website: startup.website,
        location: startup.location,
        coverImage: startup.coverImage,
        logo: startup.logo,
        roadmap: (startup.roadmap || []).slice(0, 3).map((item) => ({ title: item.title, description: item.description })),
      };
      const data = await postMornAI<any>('generate-role-post', {
        startup: startupAiContext,
        targetRoleTitle: title,
        roleRequirements: {
          title,
          skills: roleSkills,
          experienceLevel: roleExperienceLevel,
          weeklyHours: roleWeeklyHours,
          workMode: roleWorkMode,
          engagementDuration: roleEngagementDuration,
          startTimeline: roleStartTimeline,
          scope: roleScope.trim(),
          successCriteria: roleSuccessCriteria.trim(),
        },
        partnership: rolePartnership,
      });
      const fallbackDescription = 'Join ' + startup.name + ' as ' + title + '. You will own ' + roleScope.trim() + '. This is a ' + roleWorkMode.toLowerCase() + ' opportunity for ' + roleExperienceLevel.toLowerCase() + ' contributors, with ' + roleWeeklyHours + ' each week.';
      const roleCopy = data?.rolePost || {
        title,
        description: fallbackDescription,
        responsibilities: [roleScope.trim(), 'Success expectation: ' + roleSuccessCriteria.trim(), 'Begin ' + roleStartTimeline.toLowerCase() + ' for ' + roleEngagementDuration.toLowerCase() + '.'],
        idealCandidate: roleExperienceLevel + ' experience with ' + roleSkills.slice(0, 6).join(', ') + '.',
      };

      const label = partnershipOptions.find((option) => option.value === mode)?.label || rolePartnership.label;
      const normalizedPartnership: RolePartnership = {
        ...rolePartnership,
        label,
        currencyCode: rolePartnership.currencyCode || roleCurrency,
        amount: cashPartnershipModes.includes(mode) ? amount : undefined,
        amountUsd: cashPartnershipModes.includes(mode) ? convertLocalToUsd(amount, rolePartnership.currencyCode || roleCurrency, roleCurrencyRates) : undefined,
        expectation: roleSuccessCriteria.trim(),
      };
      const amountLabel = cashPartnershipModes.includes(mode) && amount > 0
        ? formatAnyCurrency(amount, normalizedPartnership.currencyCode || roleCurrency)
        : '';
      const percentageLabel = percentagePartnershipModes.includes(mode) && percentage > 0 ? percentage + '%' : '';
      const rolePaymentSummary = [label, amountLabel, percentageLabel].filter(Boolean).join(' • ');
      const draft: RolePost = {
        id: `role-${startup.id}-${Date.now()}`,
        startupId: startup.id,
        startupName: startup.name,
        startupLogo: startup.logo,
        startupCoverImage: startup.coverImage,
        title,
        type: label,
        equityRange: ['equity', 'equity_plus_cash'].includes(mode) ? (percentageLabel || 'Founder-defined') : 'Not applicable',
        stipendRange: rolePaymentSummary || label,
        commitment: roleWeeklyHours + ' / week • ' + roleWorkMode,
        skills: roleSkills,
        description: String(roleCopy.description || fallbackDescription).trim(),
        responsibilities: Array.isArray(roleCopy.responsibilities) && roleCopy.responsibilities.length
          ? roleCopy.responsibilities.filter((item: unknown) => typeof item === 'string').slice(0, 6)
          : [roleScope.trim(), 'Success expectation: ' + roleSuccessCriteria.trim()],
        idealCandidate: String(roleCopy.idealCandidate || (roleExperienceLevel + ' experience with ' + roleSkills.slice(0, 6).join(', '))).trim(),
        experienceLevel: roleExperienceLevel,
        weeklyHours: roleWeeklyHours,
        workMode: roleWorkMode,
        engagementDuration: roleEngagementDuration,
        startTimeline: roleStartTimeline,
        scope: roleScope.trim(),
        successCriteria: roleSuccessCriteria.trim(),
        postedDate: new Date().toISOString().split('T')[0],
        applicantCount: 0,
        status: 'open',
        partnership: normalizedPartnership,
      };

      const updated: Startup = {
        ...startup,
        openRoles: [draft, ...(startup.openRoles || [])],
      };
      await onUpdateStartup(updated);
      setGeneratedRoleDraft(draft);
      setRolePublishNotice(data?.local
        ? 'Published to Network using MornAI’s fast backup writer. Every requirement and offer you selected is saved with the role.'
        : 'Published to Network. Every requirement and offer you selected is saved with the role.');
      setTargetRoleInput('');
      setRoleSkillInput('');
      setRoleSkills([]);
      setRoleExperienceLevel('');
      setRoleWeeklyHours('');
      setRoleWorkMode('');
      setRoleEngagementDuration('');
      setRoleStartTimeline('');
      setRoleScope('');
      setRoleSuccessCriteria('');
      setRolePartnership({
        mode: 'pay_per_task',
        label: 'Per task',
        amount: 500,
        currencyCode: roleCurrency,
        unit: 'task',
        details: '',
        milestone: '',
        expectation: '',
      });
    } catch (err) {
      console.error('Failed to generate and publish role:', err);
      setRoleMakerError(err instanceof Error ? err.message : 'Could not generate and publish this role. Please try again.');
    } finally {
      setIsGeneratingRole(false);
    }
  };

  // 4. Automatically Delegate Tasks with AI
  const handleAutoDelegateWork = async () => {
    const assignee = startup.members.find(m => m.userId === selectedAssigneeId) || startup.members[0];
    if (!assignee) return;

    setIsDelegatingTasks(true);
    try {
      const data = await postMornAI<any>('delegate-tasks', {
          startup,
          employee: assignee,
          roadmapPhase: startup.roadmap[0]?.phase || 'Phase 1 MVP',
          founderInstruction: delegationBrief.trim() || undefined,
        });
      if (data.tasks && Array.isArray(data.tasks)) {
        const newTasks: TaskItem[] = (data.tasks || []).map((t: any, i: number) => ({
          id: `task-${Date.now()}-${i}`,
          startupId: startup.id,
          assigneeId: assignee.userId,
          assigneeName: assignee.name,
          assigneeAvatar: assignee.avatar,
          title: t.title || 'Sprint Deliverable',
          priority: t.priority || 'High',
          status: 'todo' as const,
          estimatedHours: t.estimatedHours || 10,
          deadline: t.deadline || '4 days',
          description: t.description || 'Execute milestone specification',
          actionItems: t.actionItems || ['Review requirements', 'Submit pull request'],
          aiMentoringTip: t.aiMentoringTip || 'Maintain modular design patterns',
          createdAt: new Date().toISOString().split('T')[0],
        }));

        const updated = {
          ...startup,
          tasks: [...newTasks, ...startup.tasks],
        };
        onUpdateStartup(updated);
      }
    } catch (err) {
      console.error('Task delegation error:', err);
    } finally {
      setIsDelegatingTasks(false);
    }
  };

  // 5. Load Predictive Insights
  const handleLoadPredictive = async () => {
    setIsGeneratingPredictive(true);
    try {
      const data = await postMornAI<any>('predictive-insights', { startup });
      setPredictiveData(data);
    } catch (err) {
      console.error('Predictive error:', err);
    } finally {
      setIsGeneratingPredictive(false);
    }
  };

  // Change Task Status
  const handleTaskStatusChange = (taskId: string, newStatus: TaskItem['status']) => {
    const updatedTasks = (startup.tasks || []).map(t => t.id === taskId ? { ...t, status: newStatus } : t);
    onUpdateStartup({ ...startup, tasks: updatedTasks });
  };

  // Accept Talent into Startup from Appointment
  const handleAcceptTalentFromAppointment = (apt: Appointment) => {
    const alreadyMember = startup.members.some(m => m.userId === apt.talentId);
    if (alreadyMember) return;

    const newMember = {
      userId: apt.talentId,
      name: apt.talentName,
      role: apt.roleTitle,
      avatar: apt.talentAvatar,
      joinedDate: new Date().toISOString().split('T')[0],
      equityOrStipend: '2.0% Equity + $2,000/sprint',
      status: 'active' as const,
      skills: apt.talentSkills,
    };

    onUpdateStartup({
      ...startup,
      members: [...startup.members, newMember],
    });
    onUpdateAppointmentStatus(apt.id, 'completed');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      
      {/* Founder Workspace Hero Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          <div className="flex items-center gap-4">
            <img
              src={startup.logo}
              alt={startup.name}
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shadow-sm"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[11px] font-bold bg-indigo-100 text-indigo-700 rounded-md">
                  Founder Command Center
                </span>
                <span className="text-xs text-slate-400">•</span>
                <span className="text-xs font-semibold text-slate-600">{startup.stage} Stage</span>
              </div>
              {ownedStartups.length > 1 && onSwitchStartup ? (
                <div className="mt-2 flex flex-col gap-1.5 sm:flex-row sm:items-center">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Active startup
                  </label>
                  <select
                    value={startup.id}
                    onChange={(event) => onSwitchStartup(event.target.value)}
                    className="max-w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 shadow-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  >
                    {ownedStartups.map((owned) => (
                      <option key={owned.id} value={owned.id}>
                        {owned.name} ({owned.stage})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 font-['Outfit'] mt-1">
                  {startup.name}
                </h1>
              )}
              {ownedStartups.length > 1 && (
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 font-['Outfit'] mt-1">
                  {startup.name}
                </h1>
              )}
              <p className="text-xs text-slate-500 line-clamp-1">{startup.tagline}</p>
            </div>
          </div>

          {/* Key Metrics Quick Cards */}
          {/* Key Metrics: Aligned in One Line */}
          <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar py-1 whitespace-nowrap">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="text-slate-500 font-semibold">Readiness</span>
              <span className="font-extrabold text-slate-900">{startup.investorReadinessScore}/100</span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="text-slate-500 font-semibold">Talent</span>
              <span className="font-extrabold text-slate-900">{startup.members.length}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <BrainCircuit className="w-3.5 h-3.5 text-violet-600 shrink-0" />
              <span className="text-slate-500 font-semibold">Memory</span>
              <span className="font-extrabold text-slate-900">{startup.historyLogs.length}</span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
            
            <button
              id="founder-consult-ai-btn"
              onClick={onOpenAiDrawer}
              className="flex-1 sm:flex-none px-4 py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 flex items-center justify-center gap-2 active:scale-95 transition-all"
            >
              <BrainCircuit className="w-4 h-4 text-violet-200 animate-pulse" />
              <span>AI Co-Founder Advisory</span>
            </button>

            {/* Purple Website Button */}
            <button
              id="founder-website-btn"
              type="button"
              onClick={() => setShowWebsiteStudio(true)}
              className="flex-1 sm:flex-none px-4 py-3 bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-extrabold shadow-md shadow-violet-500/25 flex items-center justify-center gap-2 active:scale-95 transition-all border border-violet-400/40"
              title="Open Website Studio"
            >
              <Globe2 className="w-4 h-4 text-violet-100" />
              <span>Website Studio</span>
            </button>

          </div>

        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <input
            ref={startupLogoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              void handleStartupBrandImageUpload(file, 'logo');
              event.currentTarget.value = '';
            }}
          />
          <input
            ref={startupWallpaperInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              void handleStartupBrandImageUpload(file, 'wallpaper');
              event.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => startupLogoInputRef.current?.click()}
            disabled={isUploadingBrandAsset}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] font-extrabold text-slate-700 shadow-sm transition hover:border-violet-200 hover:bg-violet-50 disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4 text-violet-600" /> Change logo
          </button>
          <button
            type="button"
            onClick={() => startupWallpaperInputRef.current?.click()}
            disabled={isUploadingBrandAsset}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] font-extrabold text-slate-700 shadow-sm transition hover:border-violet-200 hover:bg-violet-50 disabled:opacity-50"
          >
            <UploadCloud className="h-4 w-4 text-violet-600" /> Change wallpaper
          </button>
          <button
            type="button"
            onClick={() => setShowStartupDetails(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-[11px] font-extrabold text-violet-800 transition hover:bg-violet-100"
          >
            <FileText className="h-4 w-4" /> Details
          </button>
          <span className="text-[9px] font-medium text-slate-400">PNG, JPG or WebP · maximum 10 MB per image</span>
          {isUploadingBrandAsset && (
            <div className="flex min-w-[150px] items-center gap-2" role="status" aria-live="polite">
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-violet-100">
                <div className="h-full rounded-full bg-violet-600 transition-[width] duration-150" style={{ width: `${brandAssetProgress}%` }} />
              </div>
              <span className="text-[10px] font-bold text-violet-700">{brandAssetProgress}%</span>
            </div>
          )}
          {brandAssetMessage && <span role="status" className="text-[10px] font-semibold text-emerald-700">{brandAssetMessage}</span>}
          {brandAssetError && <span role="alert" className="text-[10px] font-semibold text-rose-600">{brandAssetError}</span>}
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="flex items-center gap-2 mt-6 pt-4 border-t border-slate-100 overflow-x-auto text-xs no-scrollbar">

          <button
            id="tab-strategy-btn"
            onClick={() => setActiveTab('strategy')}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'strategy'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            AI Roadmap & Strategy
          </button>

          <button
            id="tab-memory-btn"
            onClick={() => setActiveTab('memory')}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'memory'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BrainCircuit className="w-4 h-4" />
            Startup Memory Vault ({startup.historyLogs.length})
          </button>

          <button
            id="tab-delegation-btn"
            onClick={() => setActiveTab('delegation')}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'delegation'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Auto-Delegate Work ({startup.tasks.length})
          </button>

          <button
            id="tab-roles-btn"
            onClick={() => setActiveTab('roles')}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'roles'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            AI Role Maker ({startup.openRoles.length})
          </button>

          <button
            id="tab-appointments-btn"
            onClick={() => setActiveTab('appointments')}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'appointments'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Calendar className="w-4 h-4" />
            Talent Syncs ({startupAppointments.length})
          </button>

          <button
            id="tab-predictive-btn"
            onClick={() => {
              setActiveTab('predictive');
              if (!predictiveData) handleLoadPredictive();
            }}
            className={`px-4 py-2 rounded-xl font-bold whitespace-nowrap transition-colors flex items-center gap-2 ${
              activeTab === 'predictive'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            Predictive Insights
          </button>
        </div>
      </div>

      {/* TAB 1: AI ROADMAP & STRATEGY */}
      {activeTab === 'strategy' && (
        <div className="space-y-6">
          
           {/* AI Goal Input */}
           <div className="mornai-workspace-ai-panel">
             <div className="min-w-0 flex-1">
               <span className="mornai-workspace-ai-kicker">AI Roadmap Goal</span>
               <h3 className="mt-1 text-sm font-bold text-slate-900">Tell MornAI what goal you want to reach.</h3>
               <p className="mt-1 text-xs leading-5 text-slate-500">
                 Describe the outcome you want, such as launching the MVP, reaching a customer target, or preparing for funding.
               </p>
               <textarea
                 id="roadmap-goal-input"
                 value={roadmapGoalInput}
                 onChange={(e) => setRoadmapGoalInput(e.target.value)}
                 rows={3}
                 placeholder="e.g. Launch our MVP in 45 days and reach the first 500 paying users..."
                 className="mornai-workspace-ai-field mt-3"
               />
             </div>
           </div>

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-indigo-50/70 p-4 rounded-xl border border-indigo-100">
            <div>
              <h3 className="text-sm font-bold text-indigo-900 flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-indigo-600" />
                Continuous Executive Roadmap Synthesis
              </h3>
              <p className="text-xs text-indigo-700 mt-0.5">
                The AI Co-Founder recalculates phases, timelines, and required talent based on historical achievements and current bottlenecks.
              </p>
            </div>

            <button
              id="regenerate-roadmap-btn"
              onClick={handleGenerateRoadmap}
              disabled={isGeneratingRoadmap}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingRoadmap ? 'animate-spin' : ''}`} />
              {isGeneratingRoadmap ? 'Synthesizing with Gemini...' : 'Regenerate Roadmap with AI'}
            </button>
          </div>

          {/* Roadmap Phase Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {(startup.roadmap || []).map((milestone, idx) => (
              <div
                key={milestone.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between hover:border-indigo-300 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="px-2.5 py-1 text-xs font-bold bg-indigo-50 text-indigo-700 rounded-md">
                      {milestone.phase}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">{milestone.duration}</span>
                  </div>

                  <h4 className="font-bold text-slate-900 text-sm mb-2">{milestone.title}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">{milestone.description}</p>

                  <div className="space-y-2 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <span className="text-slate-400 font-medium block">Key Performance Target:</span>
                      <span className="font-semibold text-slate-800">{milestone.kpiTarget}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-medium block">Critical Roles Needed:</span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(milestone.talentNeeded || []).map(role => (
                          <span key={role} className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-medium">
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${
                    milestone.status === 'in_progress' ? 'text-emerald-600' : 'text-slate-400'
                  }`}>
                    ● {milestone.status.replace('_', ' ')}
                  </span>
                  <button
                    onClick={() => {
                      setTargetRoleInput(milestone.talentNeeded[0] || '');
                      setActiveTab('roles');
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                  >
                    <span>Hire For Phase</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

        </div>
      )}

      {/* TAB 2: STARTUP MEMORY VAULT */}
      {activeTab === 'memory' && (
        <div className="space-y-6">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BrainCircuit className="w-5 h-5 text-indigo-600" />
                Startup Memory Vault
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-xl">
                Every pivot, tech decision, bottleneck, and traction milestone recorded here is permanently retained by the AI Co-Founder. Whenever tasks are delegated or strategy is planned, this entire history is referenced.
              </p>
            </div>

            <button
              id="open-add-memory-btn"
              onClick={() => setShowAddLogModal(true)}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors flex items-center gap-2 self-start sm:self-auto"
            >
              <PlusCircle className="w-4 h-4" />
              Add Memory Log / Pivot
            </button>
          </div>

          {/* Timeline of Memory Logs */}
          <div className="relative pl-6 border-l-2 border-indigo-200 space-y-4">
            {(startup.historyLogs || []).map((log) => (
              <div key={log.id} className="relative group">
                <div className="absolute -left-[31px] top-1.5 w-4 h-4 rounded-full bg-white border-4 border-indigo-600 shadow-sm" />

                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 text-[10px] font-bold rounded uppercase tracking-wider ${
                        log.type === 'pivot' ? 'bg-amber-100 text-amber-800' :
                        log.type === 'bottleneck' ? 'bg-rose-100 text-rose-800' :
                        log.type === 'traction' ? 'bg-emerald-100 text-emerald-800' :
                        'bg-indigo-100 text-indigo-800'
                      }`}>
                        {log.type}
                      </span>
                      <h4 className="font-bold text-slate-900 text-sm">{log.title}</h4>
                    </div>
                    <span className="text-xs text-slate-400 font-medium">{log.date}</span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{log.description}</p>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs flex items-center gap-2 text-slate-700">
                    <span className="font-bold text-slate-900">Strategic Impact on AI:</span>
                    <span>{log.impact}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

        </div>
      )}

      {/* TAB 3: AUTO-DELEGATE WORK TO JOINED EMPLOYEES */}
      {activeTab === 'delegation' && (
        <div className="space-y-6">
          
          {/* AI Task Delegation Input */}
          <div className="mornai-workspace-ai-panel">
            <div className="min-w-0 flex-1">
              <span className="mornai-workspace-ai-kicker">AI Auto-Delegate Brief</span>
              <h3 className="mt-1 text-sm font-bold text-slate-900">Tell the AI what work you want assigned to your team.</h3>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Describe the outcome, constraints, priority, or workstream. The future AI will turn this into team tasks.
              </p>
              <textarea
                id="auto-delegate-brief-input"
                value={delegationBrief}
                onChange={(e) => setDelegationBrief(e.target.value)}
                rows={3}
                placeholder="e.g. Break the onboarding launch into tasks for design and engineering, with the highest priority on activation..."
                className="mornai-workspace-ai-field mt-3"
              />
            </div>
          </div>

          {/* AI Task Delegation Trigger Box */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                  Automated Work Delegation
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  Assign Sprints to Joined Contributors with AI
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-xl">
                  Select a team member who joined the startup. The AI Co-Founder analyzes their specific skills against your current roadmap phase to generate structured, actionable sprint tasks with step-by-step mentoring tips!
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <select
                  id="select-delegation-assignee"
                  value={selectedAssigneeId}
                  onChange={(e) => setSelectedAssigneeId(e.target.value)}
                  className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {(startup.members || []).map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.name} ({member.role})
                    </option>
                  ))}
                </select>

                <button
                  id="trigger-auto-delegate-btn"
                  onClick={handleAutoDelegateWork}
                  disabled={isDelegatingTasks || startup.members.length === 0}
                  className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <BrainCircuit className={`w-4 h-4 ${isDelegatingTasks ? 'animate-spin' : ''}`} />
                  {isDelegatingTasks ? 'AI Delegating Tasks...' : 'Auto-Delegate Work with AI'}
                </button>
              </div>
            </div>
          </div>

          {/* Kanban / Sprint Tasks Board */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {(['todo', 'in_progress', 'review', 'done'] as const).map((colStatus) => {
              const colTasks = (startup.tasks || []).filter(t => t.status === colStatus);
              const colTitles = {
                todo: 'Sprint Backlog (Todo)',
                in_progress: 'In Progress',
                review: 'Peer / Founder Review',
                done: 'Completed Milestones'
              };

              return (
                <div key={colStatus} className="bg-slate-100/70 p-4 rounded-2xl border border-slate-200 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-slate-800">
                      {colTitles[colStatus]}
                    </span>
                    <span className="text-xs font-semibold bg-white text-slate-600 px-2 py-0.5 rounded-full shadow-xs">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="space-y-3 flex-1">
                    {(colTasks || []).map((task) => (
                      <div
                        key={task.id}
                        className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                            task.priority === 'High' ? 'bg-rose-100 text-rose-700' :
                            task.priority === 'Medium' ? 'bg-amber-100 text-amber-700' :
                            'bg-slate-100 text-slate-700'
                          }`}>
                            {task.priority} Priority
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">{task.deadline}</span>
                        </div>

                        <h5 className="font-bold text-slate-900 text-xs leading-snug">{task.title}</h5>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{task.description}</p>

                        {/* Assignee pill */}
                        <div className="flex items-center gap-1.5 pt-1">
                          <img src={task.assigneeAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80'} alt={task.assigneeName} className="w-5 h-5 rounded-full object-cover" />
                          <span className="text-[11px] font-medium text-slate-700">{task.assigneeName}</span>
                        </div>

                        {/* AI Mentoring Tip */}
                        {task.aiMentoringTip && (
                          <div className="p-2 bg-indigo-50 rounded-lg text-[10px] text-indigo-800 border border-indigo-100">
                            <span className="font-bold block mb-0.5 flex items-center gap-1">
                              <Lightbulb className="w-3 h-3 text-amber-500" />
                              AI Co-Founder Guidance:
                            </span>
                            {task.aiMentoringTip}
                          </div>
                        )}

                        {/* Status Change Selector */}
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                          <span className="text-slate-400">Move state:</span>
                          <select
                            value={task.status}
                            onChange={(e) => handleTaskStatusChange(task.id, e.target.value as any)}
                            className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 font-medium text-slate-700 focus:outline-none"
                          >
                            <option value="todo">Todo</option>
                            <option value="in_progress">In Progress</option>
                            <option value="review">Review</option>
                            <option value="done">Done</option>
                          </select>
                        </div>
                      </div>
                    ))}

                    {colTasks.length === 0 && (
                      <div className="p-6 text-center text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
                        No tasks
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

        </div>
      )}

      {/* TAB 4: AI ROLE POST MAKER */}
      {activeTab === 'roles' && (
        <div className="space-y-6">
          <section className="overflow-hidden rounded-[26px] border border-violet-200 bg-white shadow-sm">
            <div className="relative flex min-h-[116px] items-end overflow-hidden bg-slate-900 p-5 sm:p-6">
              {startup.coverImage && <img src={startup.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />}
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-indigo-950/70 to-violet-900/40" />
              <div className="relative flex min-w-0 items-center gap-3 text-white">
                <img src={startup.logo} alt="" className="h-12 w-12 shrink-0 rounded-2xl border border-white/30 bg-white object-cover p-1 shadow-lg" />
                <div className="min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-[.18em] text-violet-200">Hiring for this startup</p>
                  <h3 className="truncate text-lg font-black sm:text-xl">{startup.name}</h3>
                  <p className="truncate text-[10px] font-semibold text-white/75">{startup.industry} • {startup.stage} • {startup.location || 'Remote'}</p>
                </div>
              </div>
            </div>

            <div className="space-y-5 p-4 sm:p-6">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-violet-600" />
                  <h3 className="text-base font-black text-slate-950">AI Role Post Maker</h3>
                </div>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">Set the actual requirements and offer first. MornAI writes the candidate-facing role post from your startup context and publishes it directly to Network after generation.</p>
              </div>

              <section className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">01 · Role and skills</p>
                <label className="mt-3 block text-[11px] font-extrabold text-slate-700">What role are you hiring for?</label>
                <input
                  type="text"
                  value={targetRoleInput}
                  onChange={(event) => setTargetRoleInput(event.target.value)}
                  placeholder="e.g. Full-Stack Developer, AI Engineer, Growth Marketer..."
                  className="mt-1.5 w-full rounded-xl border border-violet-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
                />

                <label className="mt-4 block text-[11px] font-extrabold text-slate-700">Required skills</label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    value={roleSkillInput}
                    onChange={(event) => setRoleSkillInput(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addRoleSkill(roleSkillInput); } }}
                    placeholder="Type a skill and press Enter"
                    className="min-w-0 flex-1 rounded-xl border border-violet-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-violet-400"
                  />
                  <button type="button" onClick={() => addRoleSkill(roleSkillInput)} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-violet-700 px-3 py-2.5 text-xs font-black text-white hover:bg-violet-800"><PlusCircle className="h-3.5 w-3.5" /> Add</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {roleSkillSuggestions.map((skill) => (
                    <button type="button" key={skill} onClick={() => addRoleSkill(skill)} className="rounded-full border border-violet-200 bg-white px-2.5 py-1 text-[10px] font-bold text-violet-700 hover:bg-violet-100">+ {skill}</button>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {roleSkills.map((skill) => (
                    <span key={skill} className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-white">
                      {skill}
                      <button type="button" onClick={() => setRoleSkills((previous) => previous.filter((item) => item !== skill))} aria-label={'Remove ' + skill} className="ml-1 text-slate-300 hover:text-white">×</button>
                    </span>
                  ))}
                  {roleSkills.length === 0 && <span className="text-[10px] text-slate-400">No skills selected yet. Add at least one.</span>}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">02 · Hiring requirements</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <RoleSelect label="Required experience" value={roleExperienceLevel} onChange={setRoleExperienceLevel} options={['Entry level / Student','Less than 1 year','1–2 years','3–5 years','5+ years','Senior / Lead']} />
                  <RoleSelect label="Hours available per week" value={roleWeeklyHours} onChange={setRoleWeeklyHours} options={['Under 5 hours','5–10 hours','10–20 hours','20–30 hours','30–40 hours','40+ hours']} />
                  <RoleSelect label="Work arrangement" value={roleWorkMode} onChange={setRoleWorkMode} options={['Remote','Hybrid','On-site','Flexible']} />
                  <RoleSelect label="Engagement duration" value={roleEngagementDuration} onChange={setRoleEngagementDuration} options={['One-time task','Short project (2–4 weeks)','1–3 months','3–6 months','6–12 months','Ongoing / Long-term']} />
                  <RoleSelect label="Expected start" value={roleStartTimeline} onChange={setRoleStartTimeline} options={['Immediately','Within 1 week','Within 2–4 weeks','Flexible / To be agreed']} />
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">03 · Scope and success</p>
                <label className="mt-3 block text-[11px] font-extrabold text-slate-700">Scope / first milestone</label>
                <textarea value={roleScope} onChange={(event) => setRoleScope(event.target.value)} rows={4} placeholder="Describe the actual work, deliverables, responsibilities and the first milestone the contributor owns." className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-800 outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-50" />
                <label className="mt-3 block text-[11px] font-extrabold text-slate-700">Success expectation</label>
                <textarea value={roleSuccessCriteria} onChange={(event) => setRoleSuccessCriteria(event.target.value)} rows={3} placeholder="What measurable result means this role is successful? e.g. Ship a production-ready dashboard with documented tests." className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-800 outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-50" />
              </section>

              <section className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">04 · Partnership and payment</p>
                  <h4 className="mt-1 text-sm font-black text-slate-950">Choose the exact compensation model for this role</h4>
                  <p className="mt-1 text-[10px] leading-5 text-slate-500">The terms you choose are saved exactly with the role. MornAI will write the post without changing your amount, currency, equity or share percentage.</p>
                </div>
                <label className="mt-3 block text-[11px] font-extrabold text-slate-700">Payment / partnership type</label>
                <select
                  value={rolePartnership.mode}
                  onChange={(event) => {
                    const mode = event.target.value as PartnershipMode;
                    const label = partnershipOptions.find((option) => option.value === mode)?.label || mode;
                    const unit = mode === 'pay_per_hour' ? 'hour' : mode === 'pay_per_task' ? 'task' : mode === 'fixed_project' ? 'project' : mode === 'monthly_salary' ? 'month' : mode === 'pay_on_delivery' ? 'milestone' : undefined;
                    setRolePartnership((previous) => ({ ...previous, mode, label, unit, currencyCode: previous.currencyCode || roleCurrency }));
                  }}
                  className="mt-1.5 w-full rounded-xl border border-violet-200 bg-white px-3 py-3 text-xs font-bold text-slate-800 outline-none focus:border-violet-400"
                >
                  {partnershipOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>

                {cashPartnershipModes.includes(rolePartnership.mode) && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_230px]">
                    <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                      Money amount
                      <input type="number" min="0" step="0.01" value={rolePartnership.amount ?? ''} onChange={(event) => updateRolePartnership({ amount: event.target.value === '' ? undefined : Number(event.target.value) })} placeholder="Enter exact amount" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                    </label>
                    <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                      Currency
                      <select value={rolePartnership.currencyCode || roleCurrency} onChange={(event) => updateRolePartnership({ currencyCode: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-bold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300">
                        {roleCurrencyOptions.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
                      </select>
                    </label>
                  </div>
                )}

                {percentagePartnershipModes.includes(rolePartnership.mode) && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                      {rolePartnership.mode === 'equity' || rolePartnership.mode === 'equity_plus_cash' ? 'Equity offered' : rolePartnership.mode === 'revenue_share' ? 'Revenue share' : rolePartnership.mode === 'profit_share' ? 'Profit share' : 'Sales commission'}
                      <span className="mt-1.5 flex overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <input type="number" min="0" max="100" step="0.01" value={rolePartnership.equityPercent || ''} onChange={(event) => updateRolePartnership({ equityPercent: event.target.value })} placeholder="e.g. 2.5" className="min-w-0 flex-1 bg-white px-3 py-3 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none" />
                        <span className="grid place-items-center bg-slate-100 px-3 text-xs font-black text-slate-500">%</span>
                      </span>
                    </label>
                    {(rolePartnership.mode === 'equity' || rolePartnership.mode === 'equity_plus_cash') && (
                      <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                        Ownership / share split
                        <input value={rolePartnership.shareSplit || ''} onChange={(event) => updateRolePartnership({ shareSplit: event.target.value })} placeholder="e.g. 2% contributor pool; founders retain balance" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                      </label>
                    )}
                    {(rolePartnership.mode === 'equity' || rolePartnership.mode === 'equity_plus_cash') && (
                      <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500 sm:col-span-2">
                        Vesting schedule / equity conditions
                        <input value={rolePartnership.vestingSchedule || ''} onChange={(event) => updateRolePartnership({ vestingSchedule: event.target.value })} placeholder="e.g. 4 years with a 1-year cliff, subject to legal agreement" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                      </label>
                    )}
                  </div>
                )}

                {['pay_on_delivery','pay_per_task','fixed_project','monthly_salary'].includes(rolePartnership.mode) && (
                  <label className="mt-3 block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                    Payment milestone / schedule
                    <input value={rolePartnership.milestone || ''} onChange={(event) => updateRolePartnership({ milestone: event.target.value })} placeholder="e.g. 50% at kickoff, 50% after approved delivery" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                  </label>
                )}

                <label className="mt-3 block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                  {rolePartnership.mode === 'equity' ? 'Ownership scope / role terms' : rolePartnership.mode === 'work_exchange' ? 'Work exchange details' : rolePartnership.mode === 'helper' ? 'Volunteer / helper arrangement' : rolePartnership.mode === 'custom' ? 'Custom arrangement details' : 'Additional payment / partnership terms'}
                  <textarea value={rolePartnership.details || ''} onChange={(event) => updateRolePartnership({ details: event.target.value })} rows={2} placeholder={rolePartnership.mode === 'equity' ? 'Explain what ownership applies to and any conditions.' : 'Explain any conditions, payment triggers, exchange or special terms.'} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-medium normal-case leading-5 tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                </label>
                <div className="mt-3 rounded-xl border border-violet-100 bg-white px-3 py-2.5 text-[10px] leading-5 text-slate-600">
                  <b className="text-slate-800">Selected offer:</b> {partnershipOptions.find((option) => option.value === rolePartnership.mode)?.label || rolePartnership.label}
                  {cashPartnershipModes.includes(rolePartnership.mode) && rolePartnership.amount ? ' • ' + formatAnyCurrency(rolePartnership.amount, rolePartnership.currencyCode || roleCurrency) : ''}
                  {rolePartnership.equityPercent ? ' • ' + rolePartnership.equityPercent + '%' : ''}
                  {rolePartnership.shareSplit ? ' • ' + rolePartnership.shareSplit : ''}
                </div>
              </section>

              {roleMakerError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] font-semibold text-rose-700">{roleMakerError}</p>}
              {rolePublishNotice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] font-semibold text-emerald-800">{rolePublishNotice}</p>}

              <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                <p className="text-[10px] leading-5 text-slate-500">Your selected requirements, offer and startup context will be attached to the post. Generation publishes it immediately to your startup's Network listing.</p>
                <button
                  id="generate-role-draft-btn"
                  type="button"
                  onClick={() => void handleGenerateRolePost()}
                  disabled={isGeneratingRole}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-violet-800 bg-violet-800 px-5 py-3 text-xs font-extrabold text-white shadow-none transition hover:-translate-y-0.5 hover:bg-violet-900 disabled:cursor-wait disabled:opacity-55"
                >
                  <BrainCircuit className={isGeneratingRole ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                  {isGeneratingRole ? 'Generating and publishing…' : 'Generate role with AI'}
                </button>
              </div>
            </div>
          </section>

          {generatedRoleDraft && (
            <section className="overflow-hidden rounded-[24px] border border-emerald-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/80 px-5 py-3">
                <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[.12em] text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Published in Network</span>
                <span className="text-[10px] font-bold text-emerald-700">{generatedRoleDraft.type}</span>
              </div>
              <div className="p-5">
                <div className="flex items-start gap-3">
                  <img src={generatedRoleDraft.startupLogo || startup.logo} alt="" className="h-12 w-12 shrink-0 rounded-2xl border border-slate-100 bg-white object-cover" />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-base font-black text-slate-950">{generatedRoleDraft.title}</h4>
                    <p className="mt-0.5 text-[10px] font-semibold text-slate-500">{generatedRoleDraft.startupName} • {generatedRoleDraft.experienceLevel} • {generatedRoleDraft.weeklyHours} / week • {generatedRoleDraft.workMode}</p>
                  </div>
                </div>
                <p className="mt-4 text-xs leading-6 text-slate-600">{generatedRoleDraft.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">{generatedRoleDraft.skills.map((skill) => <span key={skill} className="rounded-full bg-violet-50 px-2.5 py-1 text-[9px] font-bold text-violet-700">{skill}</span>)}</div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-[9px] font-black uppercase tracking-[.12em] text-slate-400">Scope / milestone</p><p className="mt-1.5 whitespace-pre-line text-[10px] leading-5 text-slate-700">{generatedRoleDraft.scope}</p></div>
                  <div className="rounded-xl bg-slate-50 p-3"><p className="text-[9px] font-black uppercase tracking-[.12em] text-slate-400">Success expectation</p><p className="mt-1.5 whitespace-pre-line text-[10px] leading-5 text-slate-700">{generatedRoleDraft.successCriteria}</p></div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-[9px] font-bold text-slate-600">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1.5">{generatedRoleDraft.engagementDuration}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1.5">Starts: {generatedRoleDraft.startTimeline}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1.5">{generatedRoleDraft.idealCandidate}</span>
                </div>
                <button type="button" onClick={resetRoleMaker} className="mt-4 rounded-xl border border-violet-200 bg-white px-4 py-2.5 text-[10px] font-black text-violet-700 hover:bg-violet-50">Create another role</button>
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">Published roles ({startup.openRoles?.filter((role) => role.status === 'open').length || 0})</span>
              <span className="text-[10px] font-semibold text-slate-400">Live in this startup's Network listing</span>
            </div>
            {(startup.openRoles || []).filter((role) => role.status === 'open').map((role) => (
              <article key={role.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="relative h-20 bg-gradient-to-r from-violet-100 to-sky-100">
                  {role.startupCoverImage && <img src={role.startupCoverImage} alt="" className="h-full w-full object-cover opacity-70" />}
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-950/65 to-transparent" />
                  <div className="absolute inset-0 flex items-end p-3"><span className="text-[9px] font-black uppercase tracking-[.12em] text-white">{role.startupName}</span></div>
                </div>
                <div className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-black text-slate-950">{role.title}</h4><span className="rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-bold text-emerald-700">{role.type}</span></div>
                    <p className="mt-1 text-[10px] text-slate-500">{role.experienceLevel || 'Experience flexible'} • {role.weeklyHours || role.commitment} • {role.workMode || 'Work mode flexible'} • {role.engagementDuration || 'Duration to agree'}</p>
                    <p className="mt-1 text-[10px] font-bold text-violet-700">{role.stipendRange}</p>
                    <div className="mt-2 flex flex-wrap gap-1">{role.skills?.map((skill) => <span key={skill} className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-semibold text-slate-600">{skill}</span>)}</div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1 sm:items-end">
                    <span className="rounded-lg bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-700">{role.applicantCount} talent inquiries</span>
                    <span className="text-[9px] text-slate-400">Posted {role.postedDate}</span>
                  </div>
                </div>
              </article>
            ))}
            {(startup.openRoles || []).filter((role) => role.status === 'open').length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-7 text-center text-xs text-slate-400">No roles published yet. Complete the brief above and generate your first role.</div>
            )}
          </section>
        </div>
      )}
      {/* TAB 5: APPOINTMENTS & TALENT SYNCS */}
      {activeTab === 'appointments' && (
        <div className="space-y-6">
          
          <div className="bg-white p-5 rounded-2xl border border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600" />
                Talent Join Appointments & Sync Requests
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Review skilled contributors requesting 1-on-1 founder appointments to join your ongoing startup.
              </p>
            </div>
            <span className="px-3 py-1 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg">
              {startupAppointments.length} Appointments
            </span>
          </div>

          <div className="space-y-4">
            {(startupAppointments || []).map((apt) => (
              <div
                key={apt.id}
                className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={apt.talentAvatar}
                      alt={apt.talentName}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-900 text-base">{apt.talentName}</h4>
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          apt.status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' :
                          apt.status === 'pending' ? 'bg-amber-100 text-amber-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {apt.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 font-medium">Applied for: <span className="font-bold text-indigo-600">{apt.roleTitle}</span></p>
                    </div>
                  </div>

                  {/* AI Match Score Pill */}
                  <div className="flex items-center gap-2 self-start sm:self-auto bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-100">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">AI Fit Score</span>
                      <span className="text-xs font-extrabold text-indigo-900">{apt.aiMatchScore}% Match</span>
                    </div>
                  </div>
                </div>

                {/* Candidate Pitch */}
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-700">
                  <span className="font-bold text-slate-900 block mb-1">Candidate Pitch:</span>
                  <p className="italic">"{apt.pitchMessage}"</p>
                </div>

                {/* AI Preparation Brief */}
                {apt.aiPreparationBrief && (
                  <div className="bg-indigo-50/70 p-3.5 rounded-xl border border-indigo-100 text-xs text-indigo-900 flex items-start gap-2">
                    <BrainCircuit className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block mb-0.5">AI Interview Briefing for Founder:</span>
                      <p className="leading-relaxed">{apt.aiPreparationBrief}</p>
                    </div>
                  </div>
                )}

                {/* Date, Time & Meeting Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-2 text-slate-600 font-semibold">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>Scheduled for: {apt.date} at {apt.time}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={apt.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <Video className="w-3.5 h-3.5 text-indigo-600" />
                      Join Video Sync
                    </a>

                    {apt.status === 'pending' && (
                      <button
                        onClick={() => onUpdateAppointmentStatus(apt.id, 'confirmed')}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition-colors"
                      >
                        Confirm Slot
                      </button>
                    )}

                    <button
                      id={`accept-talent-${apt.id}`}
                      onClick={() => handleAcceptTalentFromAppointment(apt)}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg shadow-sm transition-colors flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve & Onboard to Startup
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {startupAppointments.length === 0 && (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center">
                <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <h4 className="font-bold text-slate-900 text-sm">No Appointments Yet</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Once talent views your ongoing startup roles and books an appointment, sync requests will appear here.
                </p>
              </div>
            )}
          </div>

        </div>
      )}

      {/* TAB 6: PREDICTIVE GROWTH & NETWORKING INSIGHTS */}
      {activeTab === 'predictive' && (
        <div className="space-y-6">
          
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                  THE MORN AI Predictive Analytics
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  Predictive Growth & Investor Networking Engine
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Calculates time-to-MVP acceleration, runway impact through skill-equity pooling, and syndicate investor matching.
                </p>
              </div>

              <button
                onClick={handleLoadPredictive}
                disabled={isGeneratingPredictive}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors flex items-center gap-2 self-start sm:self-auto"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingPredictive ? 'animate-spin' : ''}`} />
                {isGeneratingPredictive ? 'Analyzing...' : 'Refresh Predictive Model'}
              </button>
            </div>

            {predictiveData && (
              <div className="mt-6 space-y-6">
                
                {/* Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 bg-indigo-50/60 rounded-xl border border-indigo-100">
                    <span className="text-xs font-bold text-indigo-900 block">Growth Velocity Score</span>
                    <div className="text-2xl font-extrabold text-indigo-600 mt-1">
                      {predictiveData.growthVelocityScore}/100
                    </div>
                    <p className="text-[11px] text-indigo-700 mt-1">Top 15% velocity across Pre-Seed AI cohort</p>
                  </div>

                  <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-100">
                    <span className="text-xs font-bold text-emerald-900 block">Time to MVP Saved</span>
                    <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                      {predictiveData.timeToMvpAcceleration}
                    </div>
                    <p className="text-[11px] text-emerald-700 mt-1">Direct result of modular AI task delegation</p>
                  </div>

                  <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100">
                    <span className="text-xs font-bold text-amber-900 block">Runway Extension</span>
                    <div className="text-2xl font-extrabold text-amber-600 mt-1">
                      {predictiveData.runwayImpactMonths}
                    </div>
                    <p className="text-[11px] text-amber-700 mt-1">Capital saved via skill-equity contributor grants</p>
                  </div>
                </div>

                {/* Strategic Observations */}
                <div className="bg-slate-50 p-5 rounded-xl border border-slate-200">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                    Predictive Strategic Trajectory
                  </h4>
                  <div className="space-y-2 text-xs text-slate-700">
                    {(predictiveData?.predictiveObservations || []).map((obs, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                        <p className="leading-relaxed">{obs}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recommended Syndicate & Partners */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                    Predictive Investor & Ecosystem Synergy Matching
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(predictiveData?.networkSynergies || []).map((net, i) => (
                      <div key={i} className="p-4 bg-white rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
                        <div>
                          <h5 className="font-bold text-slate-900 text-sm">{net.name}</h5>
                          <p className="text-xs text-slate-500 mt-0.5">{net.reason}</p>
                        </div>
                        <span className="px-2.5 py-1 text-xs font-bold bg-indigo-50 text-indigo-700 rounded-lg whitespace-nowrap">
                          {net.fit} Synergy
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>

        </div>
      )}

      {/* FULL SCREEN AI WEBSITE STUDIO (STICKS TO SCREEN) */}
      {showWebsiteStudio && (
        <WebsiteStudio
          startup={startup}
          onClose={() => setShowWebsiteStudio(false)}
        />
      )}

      {/* MODAL: ADD STARTUP MEMORY LOG — portaled so it stays fixed to the viewport */}
      {showAddLogModal && typeof document !== 'undefined' && createPortal(
        <div className="mornai-memory-log-overlay fixed inset-0 z-[120] overflow-y-auto overscroll-contain p-3 sm:p-4">
          <div
            className="absolute inset-0"
            onClick={() => setShowAddLogModal(false)}
            aria-hidden="true"
          />
          <div className="mornai-memory-log-modal relative z-10 mx-auto my-1 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-[28px] sm:my-4 sm:max-h-[calc(100dvh-2rem)]">
            <div className="shrink-0 px-6 pt-5 sm:px-7 sm:pt-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-['Outfit'] text-lg font-bold text-slate-900">
                    Add New Memory Log into Startup Vault
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddLogModal(false)}
                  className="mornai-close-btn shrink-0"
                  aria-label="Close memory log"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="mornai-modal-scroll px-6 pb-6 sm:px-7 sm:pb-7">
              <p className="text-xs text-slate-500">
                This log is permanently remembered by the AI Co-Founder to guide future roadmaps and task delegation.
              </p>

              <form onSubmit={handleAddMemoryLog} className="mt-4 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Event / Pivot Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Pivoted pricing from per-seat to usage-based telemetry"
                    value={newLogTitle}
                    onChange={(e) => setNewLogTitle(e.target.value)}
                    className="mornai-memory-log-field px-3.5 py-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Log Type</label>
                  <select
                    value={newLogType}
                    onChange={(e) => setNewLogType(e.target.value as any)}
                    className="mornai-memory-log-field px-3.5 py-3 text-sm"
                  >
                    <option value="milestone">Milestone Achieved</option>
                    <option value="pivot">Strategic Pivot</option>
                    <option value="bottleneck">Current Bottleneck / Challenge</option>
                    <option value="traction">Customer Traction / Pilot</option>
                    <option value="tech_choice">Architecture / Tech Choice</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Context & Details</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Explain what happened, key metrics, and why this decision was made..."
                    value={newLogDesc}
                    onChange={(e) => setNewLogDesc(e.target.value)}
                    className="mornai-memory-log-field px-3.5 py-3 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Strategic Impact on Startup</label>
                  <input
                    type="text"
                    placeholder="e.g. Shortened sales cycle by 40%, unblocked Phase 2 roadmap"
                    value={newLogImpact}
                    onChange={(e) => setNewLogImpact(e.target.value)}
                    className="mornai-memory-log-field px-3.5 py-3 text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAddLogModal(false)}
                    className="rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100/80"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_rgba(99,102,241,.24)] transition hover:shadow-[0_14px_30px_rgba(99,102,241,.32)]"
                  >
                    Save into Memory
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {showStartupDetails && (
        <StartupDetailsEditorModal
          startup={startup}
          onClose={() => setShowStartupDetails(false)}
          onSave={handleSaveStartupDetails}
        />
      )}

    </div>
  );
};


const RoleSelect: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}> = ({ label, value, onChange, options }) => (
  <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
    {label}
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-xs font-bold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300 focus:ring-2 focus:ring-violet-50"
    >
      <option value="">Select...</option>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>
);


interface StartupDetailsEditorModalProps {
  startup: Startup;
  onClose: () => void;
  onSave: (startup: Startup) => Promise<void>;
}

const StartupDetailsEditorModal: React.FC<StartupDetailsEditorModalProps> = ({ startup, onClose, onSave }) => {
  const [draft, setDraft] = useState<Startup>(startup);
  const [techStackInput, setTechStackInput] = useState((startup.techStack || []).join(', '));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const updateText = (field: keyof Startup, value: string) => {
    setDraft((current) => ({ ...current, [field]: value } as Startup));
    setSaveError('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || !draft.tagline.trim()) {
      setSaveError('Startup name and tagline are required.');
      return;
    }

    setIsSaving(true);
    setSaveError('');
    try {
      await onSave({
        ...draft,
        name: draft.name.trim(),
        tagline: draft.tagline.trim(),
        pitch: draft.pitch.trim(),
        industry: draft.industry.trim() || 'General',
        website: draft.website.trim(),
        location: draft.location.trim() || 'Remote',
        fundingRaised: draft.fundingRaised.trim() || 'Bootstrapped',
        techStack: techStackInput.split(',').map((item) => item.trim()).filter(Boolean).slice(0, 40),
        valuationUsd: Number.isFinite(Number(draft.valuationUsd)) ? Number(draft.valuationUsd) : undefined,
      });
    } catch (error) {
      console.error('Startup details update failed:', error);
      setSaveError(error instanceof Error ? error.message : 'Could not save startup details. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const textField = (label: string, field: keyof Startup, placeholder: string, rows = 0) => (
    <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
      {label}
      {rows > 0 ? (
        <textarea
          value={String(draft[field] ?? '')}
          onChange={(event) => updateText(field, event.target.value)}
          rows={rows}
          placeholder={placeholder}
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium normal-case leading-5 tracking-normal text-slate-800 outline-none focus:border-violet-300 focus:bg-white focus:ring-2 focus:ring-violet-50"
        />
      ) : (
        <input
          value={String(draft[field] ?? '')}
          onChange={(event) => updateText(field, event.target.value)}
          placeholder={placeholder}
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300 focus:bg-white focus:ring-2 focus:ring-violet-50"
        />
      )}
    </label>
  );

  return createPortal(
    <div className="fixed inset-0 z-[230] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm sm:p-6">
      <section className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[26px] border border-white/80 bg-white shadow-[0_30px_100px_rgba(15,23,42,.28)]">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-violet-100 bg-gradient-to-r from-violet-950 via-indigo-950 to-slate-900 px-5 py-4 text-white sm:px-6">
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[.18em] text-violet-200">Startup profile editor</p>
            <h2 className="mt-1 text-lg font-black sm:text-xl">Startup details</h2>
            <p className="mt-1 text-[10px] leading-5 text-white/70">Review and edit the company information shown across MornAI and used as context for AI features.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close startup details" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20"><X className="h-4 w-4" /></button>
        </header>

        <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          <section className="space-y-3">
            <h3 className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">Basic information</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {textField('Startup name', 'name', 'Your startup name')}
              {textField('Tagline', 'tagline', 'One-line description')}
              {textField('Industry', 'industry', 'e.g. Artificial Intelligence')}
              <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                Startup stage
                <select value={draft.stage} onChange={(event) => setDraft((current) => ({ ...current, stage: event.target.value as Startup['stage'] }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300">
                  {['Idea','Pre-Seed','Seed','Series A'].map((stage) => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </label>
              {textField('Website', 'website', 'https://example.com')}
              {textField('Location', 'location', 'Remote / city / country')}
              {textField('Founded year', 'foundedYear', '2026')}
              <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500 sm:col-span-2">
                Technology / skills
                <input value={techStackInput} onChange={(event) => setTechStackInput(event.target.value)} placeholder="React, TypeScript, Python…" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
                <span className="mt-1 block text-[9px] font-medium normal-case tracking-normal text-slate-400">Separate items with commas.</span>
              </label>
              {textField('Startup description / pitch', 'pitch', 'What does the startup build and why?', 4)}
            </div>
          </section>

          <section className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">Business details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {textField('Problem', 'problem', 'What problem do customers face?', 3)}
              {textField('Solution', 'solution', 'How does the startup solve it?', 3)}
              {textField('Target customer', 'targetCustomer', 'Who is the customer?', 3)}
              {textField('Business model', 'businessModel', 'How does the startup earn money?', 3)}
              {textField('Traction / validation', 'tractionDetails', 'Real validation, usage or progress', 3)}
              {textField('Competitive advantage', 'competitiveAdvantage', 'What makes the startup different?', 3)}
              {textField('Founding story', 'foundingStory', 'Why was this startup started?', 3)}
              {textField('Long-term vision', 'vision', 'What is the long-term ambition?', 3)}
              <div className="sm:col-span-2">{textField('Current challenges', 'currentChallenges', 'What is currently blocking progress?', 3)}</div>
            </div>
          </section>

          <section className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-[10px] font-black uppercase tracking-[.14em] text-violet-700">Funding and valuation</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {textField('Funding raised', 'fundingRaised', 'Bootstrapped / amount')}
              <label className="block text-[10px] font-black uppercase tracking-[.1em] text-slate-500">
                Valuation (USD)
                <input type="number" min="0" value={draft.valuationUsd ?? ''} onChange={(event) => setDraft((current) => ({ ...current, valuationUsd: event.target.value === '' ? undefined : Number(event.target.value) }))} placeholder="Not disclosed" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold normal-case tracking-normal text-slate-800 outline-none focus:border-violet-300" />
              </label>
              {textField('Currency code', 'currencyCode', 'INR / USD / EUR')}
            </div>
          </section>

          {saveError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[10px] font-semibold text-rose-700">{saveError}</p>}

          <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-white pt-4">
            <button type="button" onClick={onClose} disabled={isSaving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={isSaving} className="rounded-xl bg-violet-800 px-5 py-2.5 text-[11px] font-extrabold text-white shadow-sm hover:bg-violet-900 disabled:opacity-50">{isSaving ? 'Saving…' : 'Save startup details'}</button>
          </div>
        </form>
      </section>
    </div>,
    document.body,
  );
};
