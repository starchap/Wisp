import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileAudio,
  FileText,
  FolderOpen,
  GitMerge,
  Globe,
  Headphones,
  Heart,
  Info,
  Languages,
  Loader2,
  Mic,
  Monitor,
  Moon,
  Palette,
  Radio,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  deleteLocalModel,
  fetchExportText,
  fetchModelsStatus,
  triggerModelDownload,
  updateDiarizationModel,
  updateGpuAcceleration,
  updateStoragePath,
} from '../api';
import { ThemeMode, UILanguage, UI_LANGUAGES, useI18n } from '../i18n';
import {
  AudioDevice,
  MeetingSession,
  ModelsStatus,
  SpeakerProfile,
  SupportedLanguage,
} from '../types';

export type SettingsTab =
  | 'appearance'
  | 'models'
  | 'languages'
  | 'audio'
  | 'about';

export type SttLanguageFilter =
  | 'multilingual'
  | 'da'
  | 'en'
  | 'sv'
  | 'no'
  | 'de'
  | 'es'
  | 'fr'
  | 'it'
  | 'custom'
  | 'all';

const STT_LANGUAGE_GROUP_OPTIONS: {
  value: Exclude<SttLanguageFilter, 'all' | 'custom'>;
  label: string;
}[] = [
  { value: 'multilingual', label: 'Multi-Language — Standard Whisper (Default)' },
  { value: 'da', label: 'Dansk (DA) — Danish Specialists (Hviske & Røst)' },
  { value: 'en', label: 'English (EN) — Distil-Whisper Specialist' },
  { value: 'sv', label: 'Svenska (SV) — KB-Whisper Specialist' },
  { value: 'no', label: 'Norsk (NO) — NB-Whisper Specialist' },
  { value: 'de', label: 'Deutsch (DE) — German Turbo Specialist' },
  { value: 'es', label: 'Español (ES) — Spanish Specialist' },
  { value: 'fr', label: 'Français (FR) — French Specialist' },
  { value: 'it', label: 'Italiano (IT) — Italian Specialist' },
];

function getWhisperLanguageGroup(wm: {
  id: string;
  language_group?: string;
}): Exclude<SttLanguageFilter, 'all'> {
  if (wm.language_group === 'custom' || wm.id.startsWith('custom:')) {
    return 'custom';
  }
  const known: Exclude<SttLanguageFilter, 'all' | 'custom'>[] = [
    'da',
    'en',
    'sv',
    'no',
    'de',
    'es',
    'fr',
    'it',
  ];
  if (wm.language_group && (known as string[]).includes(wm.language_group)) {
    return wm.language_group as Exclude<SttLanguageFilter, 'all' | 'custom'>;
  }
  if (wm.id.startsWith('hviske') || wm.id.startsWith('roest')) return 'da';
  if (wm.id.startsWith('distil-')) return 'en';
  if (wm.id.startsWith('kb-whisper')) return 'sv';
  if (wm.id.startsWith('nb-whisper')) return 'no';
  if (wm.id.endsWith('-de')) return 'de';
  if (wm.id.endsWith('-es')) return 'es';
  if (wm.id.endsWith('-fr')) return 'fr';
  if (wm.id.endsWith('-it')) return 'it';
  return 'multilingual';
}

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  modelsStatus: ModelsStatus | null;
  languages: SupportedLanguage[];
  audioDevices: {
    microphones: AudioDevice[];
    loopbacks: AudioDevice[];
  };
  defaultOutputLanguage: string;
  onChangeDefaultOutputLanguage: (langCode: string) => void;
  selectedLoopback: string;
  selectedMic: string;
  onChangeLoopback: (id: string) => void;
  onChangeMic: (id: string) => void;
  activeWhisperModel?: string;
  activeClarificationModel?: string;
  activeTranslationModel?: string;
  progressText: string | null;
  isBusy: boolean;
  onSelectWhisperModel?: (modelId: string) => void;
  onSelectClarificationModel?: (modelId: string) => void;
  onSelectTranslationModel?: (modelId: string) => void;
  onModelsStatusUpdated?: (status: ModelsStatus) => void;
  onOpenOnboardingWizard?: () => void;
  onOpenEulaViewer?: () => void;
  onClose: () => void;
}

const FALLBACK_MODELS_STATUS: ModelsStatus = {
  storage_directory: '~/.wisp/data',
  models_directory: '~/.wisp/data/models',
  sessions_directory: '~/.wisp/data/sessions',
  needs_onboarding: false,
  whisper_models: [
    {
      id: 'tiny',
      name: 'Whisper Tiny (~110 MB)',
      description: 'Fastest, lowest memory usage. Great for quick tests.',
      size_mb: '110',
      downloaded: false,
    },
    {
      id: 'base',
      name: 'Whisper Base (~195 MB)',
      description: 'Fast & lightweight for clear speech.',
      size_mb: '195',
      downloaded: false,
    },
    {
      id: 'small',
      name: 'Whisper Small (~610 MB) — Recommended',
      description:
        'Great balance of speed and multilingual accuracy (Danish, Spanish, English, etc.).',
      size_mb: '610',
      downloaded: false,
    },
    {
      id: 'medium',
      name: 'Whisper Medium (~1.7 GB)',
      description: 'High accuracy for strong accents and noisy meetings.',
      size_mb: '1700',
      downloaded: false,
    },
    {
      id: 'turbo',
      name: 'Whisper Large-v3-Turbo (~1.6 GB) — Fast Large Multilingual',
      description: 'Near Large-v3 quality at much faster speed.',
      size_mb: '1600',
      downloaded: false,
    },
    {
      id: 'large-v3',
      name: 'Whisper Large-v3 Full 32-Layer (~1.77 GB) — Deep Multilingual & Danish',
      description:
        'Full 32-decoder-layer OpenAI Whisper Large-v3 (INT8) for maximum context depth in overlapping speech.',
      size_mb: '1775',
      downloaded: false,
    },
    {
      id: 'hviske-v2',
      name: 'Hviske v2 — Danish Specialist (CoRal Whisper Large-v3 Q4, ~1.06 GB)',
      description:
        'Specialized Danish Speech-to-Text model (Syv.ai / CoRal) fine-tuned specifically on Danish dialects, compound words, and landmarks.',
      size_mb: '1065',
      downloaded: false,
    },
    {
      id: 'hviske-v2-int8',
      name: 'Hviske v2 High-Precision — Danish Specialist (CoRal Whisper Large-v3 INT8, ~1.35 GB)',
      description:
        'Higher-precision 8-bit decoder Hviske v2 Danish Specialist for sharper Danish word endings, names, and complex interviews.',
      size_mb: '1345',
      downloaded: false,
    },
    {
      id: 'roest-315m',
      name: 'Røst 315M — Danish Fast Acoustic Specialist (CoRal Wav2Vec2 INT8, ~303 MB)',
      description:
        'Ultra-fast native Danish acoustic speech recognizer (Alexandra Instituttet / CoRal project) trained purely on Danish speech.',
      size_mb: '303',
      downloaded: false,
    },
    {
      id: 'roest-v3-315m',
      name: 'Røst v3 315M — CoRal v3 Danish Acoustic Specialist (FP16, ~631 MB)',
      description:
        '3rd-generation Røst Danish Wav2Vec2 model trained on the newest CoRal-v3 conversational & dialect dataset in full 16-bit precision.',
      size_mb: '631',
      downloaded: false,
    },
  ],
  clarification_models: [
    {
      id: 'whisper-context',
      name: 'Whisper Contextual Acoustic Validator (0 MB extra) — Recommended',
      description:
        'Validates and corrects misheard words using rolling conversation context (<|startofprev|>), topic keywords, and meeting spoken languages without restructuring sentences.',
      size_mb: '0',
      type: 'acoustic-context',
      downloaded: true,
    },
    {
      id: 'qwen2.5-0.5b',
      name: 'Qwen 2.5 0.5B Context Clarifier (ONNX Q4, ~755 MB)',
      description:
        'Local instruction-tuned causal LLM that validates phonetically misheard words against conversation context with strict sentence-structure preservation.',
      size_mb: '755',
      type: 'qwen-onnx',
      downloaded: false,
    },
    {
      id: 'qwen2.5-1.5b',
      name: 'Qwen 2.5 1.5B Deep Context Clarifier (ONNX Q4, ~1.7 GB)',
      description:
        'Larger 1.5B multilingual context validator for deeper domain & Danish/English compound word correction without altering sentence structure.',
      size_mb: '1705',
      type: 'qwen-onnx',
      downloaded: false,
    },
    {
      id: 'none',
      name: 'Skip Clarification (Raw Speech-to-Text Output — 0 MB)',
      description:
        'Bypasses contextual word clarification and uses the raw first-pass Speech-to-Text transcription directly.',
      size_mb: '0',
      type: 'none',
      downloaded: true,
    },
  ],
  translation_models: [
    {
      id: 'opus-mt-da-en',
      name: 'OPUS-MT Danish ↔ English Specialist (~85 MB) — Default',
      description:
        'Specialized Helsinki-NLP MarianMT neural translator tuned specifically for Danish ↔ English.',
      size_mb: '85',
      type: 'opus',
      downloaded: false,
    },
    {
      id: 'nllb-200-600M',
      name: 'Meta NLLB-200 Universal (200 Languages, ~580 MB)',
      description:
        'Heavyweight 200-language neural machine translator for any-to-any language combinations.',
      size_mb: '580',
      type: 'nllb',
      downloaded: false,
    },
    {
      id: 'whisper-native',
      name: 'Whisper Direct Audio-to-English Translator (0 MB extra)',
      description:
        "Uses Whisper's built-in acoustic translation head to translate speech directly into English.",
      size_mb: '0',
      type: 'whisper',
      downloaded: true,
    },
    {
      id: 'none',
      name: 'Skip Translation — Transcription Only (0 MB)',
      description:
        "Disables translation completely and keeps the transcript in each speaker's original spoken language.",
      size_mb: '0',
      type: 'none',
      downloaded: true,
    },
  ],
  speaker_diarization: {
    id: '3dspeaker-eres2net',
    name: '3D-Speaker ERes2Net Voice Diarization',
    size_mb: '26',
    downloaded: false,
    local_path: '',
  },
  translator: {
    id: 'opus-mt-da-en',
    name: 'OPUS-MT Danish ↔ English Specialist',
    size_mb: '85',
    downloaded: false,
    local_path: '',
  },
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'models',
  modelsStatus: rawModelsStatus,
  languages,
  audioDevices,
  defaultOutputLanguage,
  onChangeDefaultOutputLanguage,
  selectedLoopback,
  selectedMic,
  onChangeLoopback,
  onChangeMic,
  activeWhisperModel,
  activeClarificationModel,
  activeTranslationModel,
  progressText,
  isBusy,
  onSelectWhisperModel,
  onSelectClarificationModel,
  onSelectTranslationModel,
  onModelsStatusUpdated,
  onOpenOnboardingWizard,
  onOpenEulaViewer,
  onClose,
}) => {
  const { t, uiLanguage, setUiLanguage, theme, setTheme } = useI18n();
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [sttLangFilter, setSttLangFilter] =
    useState<SttLanguageFilter>('multilingual');
  const [clarifyLangFilter, setClarifyLangFilter] = useState<string>('all');
  const [transFromLang, setTransFromLang] = useState<string>('da');
  const [transToLang, setTransToLang] = useState<string>('en');
  const [activeModelSubTab, setActiveModelSubTab] = useState<
    'splitters' | 'transcribes' | 'clarifications' | 'translations'
  >('transcribes');
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{
    hasUpdate: boolean;
    currentVersion: string;
    latestTag: string;
    latestName: string;
    publishedAt: string;
    assetName: string;
    assetUrl: string;
    assetSizeMb: number;
    releaseUrl: string;
    canAutoInstall: boolean;
    isPackaged: boolean;
    platform: string;
  } | null>(null);
  const [updateProgress, setUpdateProgress] = useState<{
    stage: string;
    percent: number;
    message: string;
  } | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => {
    const w = window as any;
    if (!w?.wispElectron?.onUpdateProgress) return;
    const unsub = w.wispElectron.onUpdateProgress((data: any) => {
      setUpdateProgress(data);
    });
    return () => {
      try {
        unsub?.();
      } catch (_) {}
    };
  }, []);

  const handleCheckForUpdates = async () => {
    const w = window as any;
    if (!w?.wispElectron?.checkUpdate) {
      setUpdateError('Update check is only available in the desktop app.');
      return;
    }
    setUpdateChecking(true);
    setUpdateError(null);
    setUpdateProgress(null);
    try {
      const res = await w.wispElectron.checkUpdate();
      setUpdateInfo(res);
    } catch (err: any) {
      setUpdateError(err?.message || 'Could not reach GitHub Releases.');
    } finally {
      setUpdateChecking(false);
    }
  };

  const handleInstallUpdate = async () => {
    const w = window as any;
    if (!updateInfo?.assetUrl || !w?.wispElectron?.installUpdate) return;
    setUpdateInstalling(true);
    setUpdateError(null);
    try {
      await w.wispElectron.installUpdate(
        updateInfo.assetUrl,
        updateInfo.publishedAt
      );
    } catch (err: any) {
      setUpdateError(err?.message || 'Update installation failed.');
      setUpdateInstalling(false);
    }
  };
  const modelsStatus = rawModelsStatus || FALLBACK_MODELS_STATUS;

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
    if (isOpen) {
      fetchModelsStatus()
        .then((st) => onModelsStatusUpdated?.(st))
        .catch(() => {});
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isBusy && downloadingKey) {
      fetchModelsStatus()
        .then((st) => onModelsStatusUpdated?.(st))
        .catch(() => {});
    }
  }, [isBusy]);

  const startDownloadWithPolling = async (
    key: string,
    modelType:
      | 'whisper'
      | 'speaker'
      | 'clarification'
      | 'opus'
      | 'opus_pair'
      | 'nllb'
      | 'all_recommended'
      | 'onboarding',
    whisperId?: string,
    translationId?: string,
    clarificationId?: string,
    speakerId?: string,
    opusPairs?: string[]
  ) => {
    setDownloadError(null);
    setDownloadingKey(key);
    try {
      await triggerModelDownload(
        modelType,
        whisperId,
        translationId,
        clarificationId,
        speakerId,
        opusPairs
      );
      const startedAt = Date.now();
      const timer = setInterval(async () => {
        try {
          const st = await fetchModelsStatus();
          onModelsStatusUpdated?.(st);
          const done =
            (modelType === 'whisper' &&
              st.whisper_models.some(
                (w) => w.id === whisperId && w.downloaded
              )) ||
            (modelType === 'speaker' &&
              (speakerId
                ? (st.speaker_diarization_models || []).some(
                    (s) => s.id === speakerId && s.downloaded
                  )
                : st.speaker_diarization.downloaded)) ||
            (modelType === 'clarification' &&
              (st.clarification_models || []).some(
                (c) => c.id === clarificationId && c.downloaded
              )) ||
            (modelType === 'opus_pair' &&
              !!opusPairs &&
              opusPairs.every((p) => st.opus_pairs_status?.[p]?.downloaded)) ||
            (modelType === 'opus' &&
              (st.translation_models || []).some(
                (m) => m.id === 'opus-mt-da-en' && m.downloaded
              )) ||
            (modelType === 'nllb' &&
              (st.translation_models || []).some(
                (m) => m.id === 'nllb-200-600M' && m.downloaded
              ));
          if (done || Date.now() - startedAt > 600000) {
            clearInterval(timer);
            setDownloadingKey(null);
          }
        } catch (_) {}
      }, 1500);
    } catch (err: any) {
      setDownloadingKey(null);
      setDownloadError(
        err?.message || 'Could not reach local AI backend on port 8765.'
      );
    }
  };

  if (!isOpen) return null;

  const outputLanguages = languages.filter((l) => l.code !== 'auto');

  const navItems: {
    id: SettingsTab;
    label: string;
    icon: React.ReactNode;
    badgeColor: string;
  }[] = [
    {
      id: 'appearance',
      label: t('tabAppearance'),
      icon: <Palette className="w-4 h-4 text-white" />,
      badgeColor: 'bg-purple-600',
    },
    {
      id: 'models',
      label: t('tabModels'),
      icon: <Cpu className="w-4 h-4 text-white" />,
      badgeColor: 'bg-blue-600',
    },
    {
      id: 'languages',
      label: t('tabLanguages'),
      icon: <Globe className="w-4 h-4 text-white" />,
      badgeColor: 'bg-emerald-600',
    },
    {
      id: 'audio',
      label: t('tabAudio'),
      icon: <Headphones className="w-4 h-4 text-white" />,
      badgeColor: 'bg-rose-600',
    },
    {
      id: 'about',
      label: t('tabAbout'),
      icon: <Info className="w-4 h-4 text-white" />,
      badgeColor: 'bg-indigo-600',
    },
  ];

  const renderUiAndThemeSection = () => (
    <div className="rounded-2xl bg-slate-950/60 border border-slate-800 divide-y divide-slate-800/80">
      {/* 1. Interface Language (UI) */}
      <div className="p-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-white">
            {t('uiLanguageTitle')}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {t('uiLanguageDesc')}
          </div>
        </div>
        <select
          value={uiLanguage}
          onChange={(e) => setUiLanguage(e.target.value as UILanguage)}
          className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-blue-500"
        >
          {UI_LANGUAGES.map((ul) => (
            <option key={ul.code} value={ul.code}>
              {ul.name}
            </option>
          ))}
        </select>
      </div>

      {/* 2. Appearance Theme Picker (Dark / Light / System Match) */}
      <div className="p-4 space-y-3">
        <div>
          <div className="text-xs font-bold text-white">{t('themeTitle')}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {t('themeDesc')}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {(
            [
              {
                id: 'dark' as ThemeMode,
                label: t('themeDark'),
                icon: <Moon className="w-4 h-4" />,
              },
              {
                id: 'light' as ThemeMode,
                label: t('themeLight'),
                icon: <Sun className="w-4 h-4" />,
              },
              {
                id: 'system' as ThemeMode,
                label: t('themeSystem'),
                icon: <Monitor className="w-4 h-4" />,
              },
            ] as const
          ).map((opt) => {
            const isSelected = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/20'
                    : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-slate-600'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 select-none">
      {/* macOS System Settings Window Frame */}
      <div className="bg-slate-900/95 border border-slate-700/80 rounded-2xl max-w-6xl w-full h-[82vh] max-h-[760px] shadow-2xl overflow-hidden flex">
        {/* Left macOS-Style Sidebar */}
        <aside className="w-60 bg-slate-950/80 border-r border-slate-800/90 flex flex-col justify-between p-3.5 shrink-0">
          <div className="space-y-4">
            {/* macOS Window Traffic Lights + Title */}
            <div className="flex items-center gap-3 px-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={onClose}
                  className="w-3 h-3 rounded-full bg-rose-500 hover:bg-rose-400 transition"
                  title="Close Settings"
                />
                <span className="w-3 h-3 rounded-full bg-amber-500/80" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80" />
              </div>
              <span className="text-xs font-bold text-slate-300 tracking-tight">
                {t('systemSettings')}
              </span>
            </div>

            {/* App Mini Profile Card */}
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-800/80">
              <img
                src="./wisp-icon.png"
                alt="WispAI"
                className="w-8 h-8 rounded-lg object-cover shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  WispAI Desktop
                </div>
                <div className="text-[10px] text-emerald-400 font-medium">
                  {t('offlineAiEngine')}
                </div>
              </div>
            </div>

            {/* Navigation Items */}
            <nav className="space-y-1">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shadow-sm shrink-0 ${
                        isActive ? 'bg-white/20' : item.badgeColor
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="px-2 py-1.5 text-[10px] text-slate-500 border-t border-slate-800/80 pt-3 flex items-center justify-between">
            <span>WispAI v1.0.0</span>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white font-medium"
            >
              {t('done')}
            </button>
          </div>
        </aside>

        {/* Right Content Pane */}
        <div className="flex-1 flex flex-col min-w-0 bg-slate-900/70 overflow-hidden">
          {/* Top Bar of Active Settings Pane */}
          <div className="h-14 px-6 border-b border-slate-800/80 flex items-center justify-between shrink-0">
            <h3 className="text-sm font-bold text-white">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h3>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Settings Body */}
          <div className="flex-1 overflow-y-auto p-6">
            {/* TAB 0: APPEARANCE & UI LANGUAGE */}
            {activeTab === 'appearance' && (
              <div className="max-w-2xl space-y-6">
                {renderUiAndThemeSection()}
              </div>
            )}

            {/* TAB 1: LOCAL AI MODELS (3-Column Pipeline Layout) */}
            {activeTab === 'models' && (
              <div className="space-y-5">
                {/* Overarching Top Banner: Local Storage Path + Setup Wizard + Download All Recommended */}
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-emerald-300">
                    <Shield className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>
                      <strong>{t('localStoragePath')}</strong>{' '}
                      <code className="text-emerald-200 font-mono bg-slate-950/60 px-2 py-0.5 rounded border border-emerald-500/20">
                        {modelsStatus.models_directory}
                      </code>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {onOpenOnboardingWizard && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenOnboardingWizard();
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold shrink-0 transition"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{t('runSetupWizard')}</span>
                      </button>
                    )}
                    <button
                      disabled={isBusy || !!downloadingKey}
                      onClick={() =>
                        startDownloadWithPolling(
                          'all_recommended',
                          'all_recommended',
                          'small'
                        )
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shrink-0 transition shadow-md shadow-emerald-600/20"
                    >
                      {t('downloadAllRecommended')}
                    </button>
                  </div>
                </div>

                {downloadError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center gap-2.5 text-xs text-rose-200">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{downloadError}</span>
                  </div>
                )}

                {(progressText || downloadingKey) && (
                  <div className="p-3 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center gap-2.5 text-xs text-blue-200">
                    {isBusy || downloadingKey ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>
                      {progressText ||
                        `Downloading model '${downloadingKey}' from Hugging Face...`}
                    </span>
                  </div>
                )}

                {/* System Specs & Hardware-Based AI Model Recommendations Banner */}
                {modelsStatus.system_specs && (
                  <div className="p-4 rounded-2xl bg-indigo-950/25 border border-indigo-500/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-600 text-white shadow-sm">
                          <Cpu className="w-3.5 h-3.5" />
                          <span>
                            {modelsStatus.system_specs.tier_label}
                          </span>
                        </span>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-900/90 border border-indigo-500/30 text-[11px] font-mono font-semibold text-slate-200">
                          {modelsStatus.system_specs.cpu_name} &bull;{' '}
                          {modelsStatus.system_specs.cpu_threads} Threads &bull;{' '}
                          {modelsStatus.system_specs.total_ram_gb} GB RAM
                          {modelsStatus.system_specs.gpu_name
                            ? ` • ${modelsStatus.system_specs.gpu_name}`
                            : ''}
                        </span>
                      </div>

                      {modelsStatus.system_specs.gpu_detected && (
                        <label
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-indigo-500/30 cursor-pointer select-none hover:border-blue-500/60 transition shrink-0"
                          title={
                            modelsStatus.system_specs.gpu_provider
                              ? `Active ONNX GPU provider: ${modelsStatus.system_specs.gpu_provider} (with automatic safe CPU fallback)`
                              : 'GPU detected — uses ONNX GPU acceleration when available with automatic safe CPU fallback'
                          }
                        >
                          <input
                            type="checkbox"
                            checked={
                              modelsStatus.system_specs
                                .gpu_acceleration_enabled ?? true
                            }
                            onChange={async (e) => {
                              try {
                                const next = await updateGpuAcceleration(
                                  e.target.checked
                                );
                                onModelsStatusUpdated?.(next);
                              } catch (_) {}
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-slate-200">
                            GPU Acceleration
                          </span>
                          <span className="text-[10px] font-mono text-emerald-400">
                            {modelsStatus.system_specs.gpu_acceleration_enabled
                              ? modelsStatus.system_specs.gpu_provider
                                ? modelsStatus.system_specs.gpu_provider.replace(
                                    'ExecutionProvider',
                                    ''
                                  )
                                : 'Auto (CPU fallback)'
                              : 'CPU'}
                          </span>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {/* Clean 4-Tab AI Pipeline Navigation: SpeechSplitters | Transcribes | Clarifications | Translations */}
                <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  {(
                    [
                      {
                        id: 'splitters',
                        label: '1. SpeechSplitters',
                        icon: Users,
                        activeClass:
                          'bg-indigo-600 text-white shadow-sm',
                      },
                      {
                        id: 'transcribes',
                        label: '2. Transcribes',
                        icon: Cpu,
                        activeClass:
                          'bg-blue-600 text-white shadow-sm',
                      },
                      {
                        id: 'clarifications',
                        label: '3. Clarifications',
                        icon: Sparkles,
                        activeClass:
                          'bg-amber-600 text-white shadow-sm',
                      },
                      {
                        id: 'translations',
                        label: '4. Translations',
                        icon: Languages,
                        activeClass:
                          'bg-emerald-600 text-white shadow-sm',
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeModelSubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveModelSubTab(tab.id)}
                        className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                          isActive
                            ? tab.activeClass
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Single-View Active Pipeline Tab */}
                <div className="space-y-4">
                  {/* TAB 1: SpeechSplitters — Audio In & Speakers */}
                  {activeModelSubTab === 'splitters' && (
                  <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                          <Users className="w-3.5 h-3.5" />
                          Step 1: Audio In & Speakers
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Voice Diarization
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 leading-relaxed">
                        Captures MP3 recordings or live Teams/Huddle audio,
                        splits speech segments, and identifies who is speaking (
                        <code className="text-slate-200">Speaker 1</code>,{' '}
                        <code className="text-slate-200">Speaker 2</code>, etc.).
                      </p>

                      <div className="space-y-2.5">
                        {(
                          modelsStatus.speaker_diarization_models &&
                          modelsStatus.speaker_diarization_models.length > 0
                            ? modelsStatus.speaker_diarization_models
                            : [
                                {
                                  id: modelsStatus.speaker_diarization.id,
                                  name: modelsStatus.speaker_diarization.name,
                                  description:
                                    'Extracts acoustic voice embeddings locally via ONNX Runtime to cluster distinct voices.',
                                  size_mb:
                                    modelsStatus.speaker_diarization.size_mb,
                                  type: 'onnx',
                                  downloaded:
                                    modelsStatus.speaker_diarization.downloaded,
                                  local_path:
                                    modelsStatus.speaker_diarization.local_path,
                                },
                              ]
                        ).map((sm) => {
                          const activeDiarId =
                            modelsStatus.active_diarization_model ||
                            modelsStatus.speaker_diarization.id;
                          const isSelected = activeDiarId === sm.id;
                          const isRec = sm.id === 'campplus-voxceleb';
                          return (
                            <div
                              key={sm.id}
                              onClick={async () => {
                                if (!sm.downloaded || isSelected) return;
                                try {
                                  const next = await updateDiarizationModel(
                                    sm.id
                                  );
                                  onModelsStatusUpdated?.(next);
                                } catch (_) {}
                              }}
                              className={`p-3.5 rounded-xl border transition space-y-2 ${
                                isSelected
                                  ? 'bg-indigo-950/30 border-indigo-500/60 shadow-md shadow-indigo-500/10'
                                  : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                              } ${sm.downloaded ? 'cursor-pointer' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-bold text-white leading-snug">
                                    {sm.name}
                                  </span>
                                  {isRec && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shrink-0">
                                      <Sparkles className="w-2.5 h-2.5" />
                                      Recommended
                                    </span>
                                  )}
                                </div>
                                {isSelected && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600 text-white shrink-0">
                                    ACTIVE
                                  </span>
                                )}
                              </div>

                              <p className="text-[11px] text-slate-400 leading-relaxed">
                                {sm.description}
                              </p>

                              <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                  {Number(sm.size_mb) > 0
                                    ? `~${sm.size_mb} MB`
                                    : '0 MB'}
                                </span>

                                {sm.downloaded ? (
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold border border-emerald-500/30">
                                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                                      <span>{t('readyOffline')}</span>
                                    </span>
                                    {sm.id !== 'none' && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        title={t('deleteModelTooltip')}
                                        onClick={async (e) => {
                                          e.stopPropagation();
                                          try {
                                            const next = await deleteLocalModel(
                                              'speaker',
                                              sm.id
                                            );
                                            onModelsStatusUpdated?.(next);
                                          } catch (_) {}
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700/80 hover:border-rose-500/40 text-[11px] font-semibold disabled:opacity-40 transition"
                                      >
                                        <Trash2 className="w-3 h-3 shrink-0" />
                                        <span>{t('deleteModel')}</span>
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <button
                                    disabled={
                                      isBusy ||
                                      downloadingKey === `speaker:${sm.id}`
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startDownloadWithPolling(
                                        `speaker:${sm.id}`,
                                        'speaker',
                                        undefined,
                                        undefined,
                                        undefined,
                                        sm.id
                                      );
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                                  >
                                    {downloadingKey === `speaker:${sm.id}` ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    <span>
                                      {downloadingKey === `speaker:${sm.id}`
                                        ? 'Downloading...'
                                        : `${t('download')} (~${sm.size_mb} MB)`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  )}

                  {/* TAB 2: Transcribes — Speech-to-Text Models */}
                  {activeModelSubTab === 'transcribes' && (
                  <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-500/30">
                          <Cpu className="w-3.5 h-3.5" />
                          Step 2: Speech-to-Text Models
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Whisper ONNX INT8
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 leading-relaxed">
                        Transcribes each speaker&apos;s audio in their spoken
                        language. Click any downloaded model card to make it active.
                      </p>

                      {/* Language / Category Filter Dropdown for Speech-to-Text Models */}
                      <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span>Model Language:</span>
                        </span>
                        <select
                          value={sttLangFilter}
                          onChange={(e) =>
                            setSttLangFilter(
                              e.target.value as SttLanguageFilter
                            )
                          }
                          className="flex-1 min-w-[210px] bg-slate-950 border border-slate-700 hover:border-blue-500/60 focus:border-blue-500 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none cursor-pointer"
                        >
                          {STT_LANGUAGE_GROUP_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                          {modelsStatus.whisper_models.some(
                            (w) => getWhisperLanguageGroup(w) === 'custom'
                          ) && (
                            <option value="custom">
                              Custom / Local ONNX Models (
                              {
                                modelsStatus.whisper_models.filter(
                                  (w) => getWhisperLanguageGroup(w) === 'custom'
                                ).length
                              }
                              )
                            </option>
                          )}
                          <option value="all">
                            All Speech-to-Text Models ({modelsStatus.whisper_models.length})
                          </option>
                        </select>
                      </div>

                      <div className="space-y-2.5">
                        {modelsStatus.whisper_models
                          .filter(
                            (wm) =>
                              sttLangFilter === 'all' ||
                              getWhisperLanguageGroup(wm) === sttLangFilter
                          )
                          .map((wm) => {
                          const isSelected = activeWhisperModel === wm.id;
                          const isRecommendedForPc =
                            modelsStatus.system_specs?.recommended_whisper_ids?.includes(
                              wm.id
                            ) ?? false;
                          return (
                            <div
                              key={wm.id}
                              onClick={() => {
                                if (wm.downloaded && onSelectWhisperModel) {
                                  onSelectWhisperModel(wm.id);
                                }
                              }}
                              className={`p-3.5 rounded-xl border transition space-y-2 ${
                                isSelected
                                  ? 'bg-blue-950/30 border-blue-500/60 shadow-md shadow-blue-500/10'
                                  : isRecommendedForPc
                                  ? 'bg-slate-900/95 border-indigo-500/45 hover:border-indigo-400/70'
                                  : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                              } ${wm.downloaded ? 'cursor-pointer' : ''}`}
                            >
                              {/* Row 1: Full Model Title + Recommended / ACTIVE Badges */}
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-white leading-snug">
                                  {wm.name}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isRecommendedForPc && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600 text-white">
                                      ★ Recommended for your PC
                                    </span>
                                  )}
                                  {isSelected && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-600 text-white">
                                      ACTIVE
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Row 2: Description */}
                              <p className="text-[11px] text-slate-400 leading-relaxed">
                                {wm.description}
                              </p>

                              {/* Row 3: Action Footer (Status Pill + Delete / Download Button) */}
                              <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                  ~{wm.size_mb} MB
                                </span>

                                {wm.downloaded ? (
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold border border-emerald-500/30">
                                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                                      <span>{t('downloaded')}</span>
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      title={t('deleteModelTooltip')}
                                      onClick={async (e) => {
                                        e.stopPropagation();
                                        try {
                                          const next = await deleteLocalModel(
                                            'whisper',
                                            wm.id
                                          );
                                          onModelsStatusUpdated?.(next);
                                          if (
                                            isSelected &&
                                            onSelectWhisperModel
                                          ) {
                                            const fallback =
                                              next.whisper_models.find(
                                                (w) =>
                                                  w.downloaded && w.id !== wm.id
                                              );
                                            if (fallback) {
                                              onSelectWhisperModel(fallback.id);
                                            }
                                          }
                                        } catch (_) {}
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700/80 hover:border-rose-500/40 text-[11px] font-semibold disabled:opacity-40 transition"
                                    >
                                      <Trash2 className="w-3 h-3 shrink-0" />
                                      <span>{t('deleteModel')}</span>
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    disabled={
                                      isBusy || downloadingKey === wm.id
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startDownloadWithPolling(
                                        wm.id,
                                        'whisper',
                                        wm.id
                                      );
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                                  >
                                    {downloadingKey === wm.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    <span>
                                      {downloadingKey === wm.id
                                        ? 'Downloading...'
                                        : `${t('download')} (~${wm.size_mb} MB)`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  )}

                  {/* TAB 3: Clarifications — Context Word Clarification Models */}
                  {activeModelSubTab === 'clarifications' && (
                  <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Sparkles className="w-3.5 h-3.5" />
                          {t('stepClarifyBadge')}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Context Validation
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 leading-relaxed">
                        {t('stepClarifyDesc')}
                      </p>

                      {/* Language / Category Filter Dropdown for Clarifiers */}
                      <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                          <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Model Language:</span>
                        </span>
                        <select
                          value={clarifyLangFilter}
                          onChange={(e) => setClarifyLangFilter(e.target.value)}
                          className="flex-1 min-w-[210px] bg-slate-950 border border-slate-700 hover:border-amber-500/60 focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none cursor-pointer"
                        >
                          <option value="all">All Languages (All Models)</option>
                          <option value="da">Dansk (DA) — Danish &amp; Nordic</option>
                          <option value="en">English (EN)</option>
                          <option value="sv">Svenska (SV) — Swedish</option>
                          <option value="no">Norsk (NO) — Norwegian</option>
                          <option value="de">Deutsch (DE) — German</option>
                          <option value="es">Español (ES) — Spanish</option>
                          <option value="fr">Français (FR) — French</option>
                          <option value="it">Italiano (IT) — Italian</option>
                          <option value="multilingual">Multilingual (Global / 24 EU)</option>
                        </select>
                      </div>

                      <div className="space-y-2.5">
                        {(
                          modelsStatus.clarification_models ||
                          FALLBACK_MODELS_STATUS.clarification_models ||
                          []
                        )
                          .filter((cm) => {
                            if (clarifyLangFilter === 'all') return true;
                            const sup = (cm.supported_languages || cm.language_group || 'all')
                              .split(',')
                              .map((s) => s.trim().toLowerCase())
                              .filter(Boolean);
                            return sup.includes('all') || sup.includes(clarifyLangFilter);
                          })
                          .map((cm) => {
                          const isSelected =
                            (activeClarificationModel || 'none') === cm.id;
                          const langBadgeMap: Record<string, string> = {
                            da: 'DA Specialist',
                            eu: '24 EU Languages',
                            en: 'EN Specialist',
                            'west-eu': 'EN / DE / FR / ES / IT',
                            multilingual: 'Multilingual',
                          };
                          const langBadge = cm.language_group
                            ? langBadgeMap[cm.language_group]
                            : undefined;
                          return (
                            <div
                              key={cm.id}
                              onClick={() => {
                                if (
                                  cm.downloaded &&
                                  onSelectClarificationModel
                                ) {
                                  onSelectClarificationModel(cm.id);
                                }
                              }}
                              className={`p-3.5 rounded-xl border transition space-y-2 ${
                                isSelected
                                  ? 'bg-amber-950/25 border-amber-500/60 shadow-md shadow-amber-500/10'
                                  : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                              } ${cm.downloaded ? 'cursor-pointer' : ''}`}
                            >
                              {/* Row 1: Full Model Title + Language / Recommended / ACTIVE Badges */}
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <span className="text-xs font-bold text-white leading-snug">
                                    {cm.name}
                                  </span>
                                  {langBadge && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                                      {langBadge}
                                    </span>
                                  )}
                                  {modelsStatus.system_specs
                                    ?.recommended_clarifier_id === cm.id && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shrink-0">
                                      <Sparkles className="w-2.5 h-2.5" />
                                      Recommended for your PC
                                    </span>
                                  )}
                                </div>
                                {isSelected && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-600 text-white shrink-0">
                                    ACTIVE
                                  </span>
                                )}
                              </div>

                              {/* Row 2: Description */}
                              <p className="text-[11px] text-slate-400 leading-relaxed">
                                {cm.description}
                              </p>

                              {/* Row 3: Action Footer */}
                              <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                  {Number(cm.size_mb) > 0
                                    ? `~${cm.size_mb} MB`
                                    : '0 MB extra'}
                                </span>

                                {cm.downloaded ? (
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold border border-emerald-500/30">
                                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                                      <span>{t('readyOffline')}</span>
                                    </span>
                                    {cm.id !== 'whisper-context' &&
                                      cm.id !== 'none' && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          title={t('deleteModelTooltip')}
                                          onClick={async (e) => {
                                            e.stopPropagation();
                                            try {
                                              const next =
                                                await deleteLocalModel(
                                                  'clarification',
                                                  cm.id
                                                );
                                              onModelsStatusUpdated?.(next);
                                              if (
                                                isSelected &&
                                                onSelectClarificationModel
                                              ) {
                                                onSelectClarificationModel(
                                                  'whisper-context'
                                                );
                                              }
                                            } catch (_) {}
                                          }}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700/80 hover:border-rose-500/40 text-[11px] font-semibold disabled:opacity-40 transition"
                                        >
                                          <Trash2 className="w-3 h-3 shrink-0" />
                                          <span>{t('deleteModel')}</span>
                                        </button>
                                      )}
                                  </div>
                                ) : (
                                  <button
                                    disabled={
                                      isBusy || downloadingKey === cm.id
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      startDownloadWithPolling(
                                        cm.id,
                                        'clarification',
                                        undefined,
                                        undefined,
                                        cm.id
                                      );
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                                  >
                                    {downloadingKey === cm.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Download className="w-3 h-3" />
                                    )}
                                    <span>
                                      {downloadingKey === cm.id
                                        ? 'Downloading...'
                                        : `${t('download')} (~${cm.size_mb} MB)`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  )}

                  {/* TAB 4: Translations — Local AI Translation Models */}
                  {activeModelSubTab === 'translations' && (() => {
                    const pairLangs = [
                      { code: 'da', label: 'Dansk (DA)' },
                      { code: 'en', label: 'English (EN)' },
                      { code: 'sv', label: 'Svenska (SV)' },
                      { code: 'no', label: 'Norsk (NO)' },
                      { code: 'de', label: 'Deutsch (DE)' },
                      { code: 'es', label: 'Español (ES)' },
                      { code: 'fr', label: 'Français (FR)' },
                      { code: 'it', label: 'Italiano (IT)' },
                    ];
                    const opusMap = modelsStatus.opus_pairs_status || {};
                    const directKey = `${transFromLang}-${transToLang}`;
                    const hasDirect = Boolean(opusMap[directKey]);
                    const isSameLang = transFromLang === transToLang;
                    const pivotA = `${transFromLang}-en`;
                    const pivotB = `en-${transToLang}`;
                    const hasPivot =
                      !isSameLang &&
                      !hasDirect &&
                      transFromLang !== 'en' &&
                      transToLang !== 'en' &&
                      Boolean(opusMap[pivotA]) &&
                      Boolean(opusMap[pivotB]);
                    const requiredPairs = hasDirect
                      ? [directKey]
                      : hasPivot
                      ? [pivotA, pivotB]
                      : [];
                    const pairReady =
                      requiredPairs.length > 0 &&
                      requiredPairs.every((p) => opusMap[p]?.downloaded);
                    const pairSizeMb = requiredPairs.length * 85;
                    const pairDownloadKey = `opus_pair:${requiredPairs.join('+')}`;
                    const downloadedOpusPairs = Object.values(opusMap).filter(
                      (p) => p.downloaded
                    );
                    const isOpusActive =
                      activeTranslationModel === 'opus-mt-da-en';
                    const universalModels = (
                      modelsStatus.translation_models || []
                    ).filter(
                      (tm) =>
                        tm.id !== 'opus-mt-da-en' &&
                        (tm.id !== 'whisper-native' || transToLang === 'en')
                    );

                    return (
                      <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              <Languages className="w-3.5 h-3.5" />
                              {t('step4TranslateBadge')}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Neural Translation
                            </span>
                          </div>

                          {/* Language Pair Selector (From A ⇄ To B) */}
                          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex-1 min-w-[130px]">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                                  From Language (A)
                                </label>
                                <select
                                  value={transFromLang}
                                  onChange={(e) =>
                                    setTransFromLang(e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                                >
                                  {pairLangs.map((l) => (
                                    <option key={l.code} value={l.code}>
                                      {l.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <button
                                type="button"
                                title="Swap languages"
                                onClick={() => {
                                  const prevFrom = transFromLang;
                                  setTransFromLang(transToLang);
                                  setTransToLang(prevFrom);
                                }}
                                className="mt-4 p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition shrink-0"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>

                              <div className="flex-1 min-w-[130px]">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                                  To Language (B)
                                </label>
                                <select
                                  value={transToLang}
                                  onChange={(e) =>
                                    setTransToLang(e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                                >
                                  {pairLangs.map((l) => (
                                    <option key={l.code} value={l.code}>
                                      {l.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Optimized Specialist Card for A -> B */}
                            {isSameLang ? (
                              <div className="text-[11px] text-slate-400 py-1">
                                Select two different languages to see optimized
                                pair models.
                              </div>
                            ) : requiredPairs.length > 0 ? (
                              <div
                                onClick={() => {
                                  if (pairReady && onSelectTranslationModel) {
                                    onSelectTranslationModel('opus-mt-da-en');
                                  }
                                }}
                                className={`p-3 rounded-xl border transition space-y-2 ${
                                  isOpusActive && pairReady
                                    ? 'bg-emerald-950/25 border-emerald-500/60 shadow-md shadow-emerald-500/10'
                                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                                } ${pairReady ? 'cursor-pointer' : ''}`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-white">
                                      OPUS-MT {transFromLang.toUpperCase()} →{' '}
                                      {transToLang.toUpperCase()}{' '}
                                      {hasDirect
                                        ? 'Direct Specialist'
                                        : 'Pivot Specialist (via EN)'}
                                    </span>
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                      {hasDirect
                                        ? 'Direct Pair'
                                        : `${transFromLang.toUpperCase()} → EN → ${transToLang.toUpperCase()}`}
                                    </span>
                                  </div>
                                  {isOpusActive && pairReady && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white shrink-0">
                                      ACTIVE
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-400">
                                  {hasDirect
                                    ? `Fast Helsinki-NLP MarianMT neural translator specialized directly for ${transFromLang.toUpperCase()} → ${transToLang.toUpperCase()}.`
                                    : `Uses two compact Helsinki-NLP OPUS-MT specialists (${pivotA.toUpperCase()} + ${pivotB.toUpperCase()}) for fast offline translation.`}
                                </p>
                                <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                    ~{pairSizeMb} MB
                                  </span>
                                  {pairReady ? (
                                    <div className="flex items-center gap-2">
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold border border-emerald-500/30">
                                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                                        <span>{t('readyOffline')}</span>
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        title={t('deleteModelTooltip')}
                                        onClick={async (e) => {
                                          e.stopPropagation();
                                          try {
                                            let next = modelsStatus;
                                            for (const p of requiredPairs) {
                                              next = await deleteLocalModel(
                                                'opus_pair',
                                                p
                                              );
                                            }
                                            onModelsStatusUpdated?.(next);
                                          } catch (_) {}
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700/80 hover:border-rose-500/40 text-[11px] font-semibold disabled:opacity-40 transition"
                                      >
                                        <Trash2 className="w-3 h-3 shrink-0" />
                                        <span>{t('deleteModel')}</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={
                                        isBusy ||
                                        downloadingKey === pairDownloadKey
                                      }
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        startDownloadWithPolling(
                                          pairDownloadKey,
                                          'opus_pair',
                                          undefined,
                                          'opus-mt-da-en',
                                          undefined,
                                          undefined,
                                          requiredPairs
                                        );
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                                    >
                                      {downloadingKey === pairDownloadKey ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Download className="w-3 h-3" />
                                      )}
                                      <span>
                                        {downloadingKey === pairDownloadKey
                                          ? 'Downloading...'
                                          : `${t('download')} (~${pairSizeMb} MB)`}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400 py-1">
                                Use <strong>Meta NLLB-200 Universal</strong>{' '}
                                below for this language pair.
                              </div>
                            )}

                            {/* Downloaded OPUS-MT Pairs Summary */}
                            {downloadedOpusPairs.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                                  Downloaded pairs:
                                </span>
                                {downloadedOpusPairs.map((p) => (
                                  <span
                                    key={p.pair}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-[10px] font-mono"
                                  >
                                    {p.pair.toUpperCase()}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Universal / Multilanguage Section */}
                          <div className="pt-1 space-y-2.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Universal / Multilanguage &amp; Options
                            </div>
                            {universalModels.map((tm) => {
                              const isSelected =
                                activeTranslationModel === tm.id;
                              return (
                                <div
                                  key={tm.id}
                                  onClick={() => {
                                    if (
                                      tm.downloaded &&
                                      onSelectTranslationModel
                                    ) {
                                      onSelectTranslationModel(tm.id);
                                    }
                                  }}
                                  className={`p-3.5 rounded-xl border transition space-y-2 ${
                                    isSelected
                                      ? 'bg-emerald-950/25 border-emerald-500/60 shadow-md shadow-emerald-500/10'
                                      : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                                  } ${tm.downloaded ? 'cursor-pointer' : ''}`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="text-xs font-bold text-white leading-snug">
                                      {tm.name}
                                    </span>
                                    {isSelected && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white shrink-0">
                                        ACTIVE
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-[11px] text-slate-400 leading-relaxed">
                                    {tm.description}
                                  </p>

                                  <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                      {Number(tm.size_mb) > 0
                                        ? `~${tm.size_mb} MB`
                                        : '0 MB extra'}
                                    </span>

                                    {tm.downloaded ? (
                                      <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold border border-emerald-500/30">
                                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                                          <span>{t('readyOffline')}</span>
                                        </span>
                                        {tm.id !== 'whisper-native' &&
                                          tm.id !== 'none' && (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              title={t('deleteModelTooltip')}
                                              onClick={async (e) => {
                                                e.stopPropagation();
                                                try {
                                                  const next =
                                                    await deleteLocalModel(
                                                      'translation',
                                                      tm.id
                                                    );
                                                  onModelsStatusUpdated?.(next);
                                                  if (
                                                    isSelected &&
                                                    onSelectTranslationModel
                                                  ) {
                                                    onSelectTranslationModel(
                                                      'none'
                                                    );
                                                  }
                                                } catch (_) {}
                                              }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 border border-slate-700/80 hover:border-rose-500/40 text-[11px] font-semibold disabled:opacity-40 transition"
                                            >
                                              <Trash2 className="w-3 h-3 shrink-0" />
                                              <span>{t('deleteModel')}</span>
                                            </button>
                                          )}
                                      </div>
                                    ) : (
                                      <button
                                        disabled={
                                          isBusy || downloadingKey === tm.id
                                        }
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          startDownloadWithPolling(
                                            tm.id,
                                            'nllb'
                                          );
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 transition"
                                      >
                                        {downloadingKey === tm.id ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Download className="w-3 h-3" />
                                        )}
                                        <span>
                                          {downloadingKey === tm.id
                                            ? 'Downloading...'
                                            : `${t('download')} (~${tm.size_mb} MB)`}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Custom / Local & Legacy Model Folders (shown under Transcribes tab) */}
                {activeModelSubTab === 'transcribes' && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
                        <span>Custom &amp; Legacy Local Model Folders</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Drop your own compatible ONNX Speech-to-Text folders into{' '}
                        <code className="text-slate-300 font-mono">
                          {modelsStatus.models_directory}
                        </code>{' '}
                        to use them, or delete old/unused model folders to free up disk space.
                      </p>
                    </div>
                  </div>

                  {(modelsStatus.local_unmanaged_models || []).length > 0 && (
                    <div className="space-y-2 pt-1">
                      {(modelsStatus.local_unmanaged_models || []).map((um) => {
                        const isUsable =
                          um.kind === 'custom_stt' && !!um.custom_whisper_id;
                        const isSelected =
                          isUsable &&
                          activeWhisperModel === um.custom_whisper_id;
                        return (
                          <div
                            key={um.folder_name}
                            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-blue-950/25 border-blue-500/60'
                                : 'bg-slate-900/90 border-slate-800'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-white font-mono truncate">
                                  {um.folder_name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    isUsable
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {isUsable
                                    ? `Custom STT (${um.engine})`
                                    : 'Old / Unrecognized Folder'}
                                </span>
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800/90 px-2 py-0.5 rounded-md">
                                  ~{um.size_mb} MB
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-500 font-mono truncate mt-1">
                                {um.local_path}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isUsable && um.custom_whisper_id && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    onSelectWhisperModel?.(
                                      um.custom_whisper_id!
                                    )
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                                    isSelected
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white border border-slate-700'
                                  }`}
                                >
                                  {isSelected ? 'ACTIVE' : 'Use Model'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                title={t('deleteModelTooltip')}
                                onClick={async () => {
                                  try {
                                    const next = await deleteLocalModel(
                                      'custom',
                                      um.folder_name
                                    );
                                    onModelsStatusUpdated?.(next);
                                    if (isSelected && onSelectWhisperModel) {
                                      const fallback = next.whisper_models.find(
                                        (w) =>
                                          w.downloaded &&
                                          w.id !== um.custom_whisper_id
                                      );
                                      if (fallback) {
                                        onSelectWhisperModel(fallback.id);
                                      }
                                    }
                                  } catch (_) {}
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 text-[11px] font-medium transition"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{t('deleteModel')}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}
              </div>
            )}

            {/* TAB 2: LANGUAGE & OUTPUT DEFAULTS (macOS grouped rows style) */}
            {activeTab === 'languages' && (
              <div className="max-w-2xl space-y-6">
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 divide-y divide-slate-800/80">
                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('defaultOutputLangTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('defaultOutputLangDesc')}
                      </div>
                    </div>
                    <select
                      value={defaultOutputLanguage}
                      onChange={(e) =>
                        onChangeDefaultOutputLanguage(e.target.value)
                      }
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-blue-500"
                    >
                      {outputLanguages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} ({lang.code.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('defaultSttTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('defaultSttDesc')}
                      </div>
                    </div>
                    <select
                      value={activeWhisperModel || 'tiny'}
                      onChange={(e) =>
                        onSelectWhisperModel &&
                        onSelectWhisperModel(e.target.value)
                      }
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-blue-500"
                    >
                      {modelsStatus.whisper_models
                        .filter((w) => w.downloaded)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('defaultClarifierTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('defaultClarifierDesc')}
                      </div>
                    </div>
                    <select
                      value={activeClarificationModel || 'whisper-context'}
                      onChange={(e) =>
                        onSelectClarificationModel &&
                        onSelectClarificationModel(e.target.value)
                      }
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                    >
                      {(
                        modelsStatus.clarification_models ||
                        FALLBACK_MODELS_STATUS.clarification_models ||
                        []
                      )
                        .filter((cm) => cm.downloaded)
                        .map((cm) => (
                          <option key={cm.id} value={cm.id}>
                            {cm.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('defaultTranslationTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('defaultTranslationDesc')}
                      </div>
                    </div>
                    <select
                      value={activeTranslationModel || 'opus-mt-da-en'}
                      onChange={(e) =>
                        onSelectTranslationModel &&
                        onSelectTranslationModel(e.target.value)
                      }
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-blue-500"
                    >
                      {(modelsStatus.translation_models || [])
                        .filter((tm) => tm.downloaded)
                        .map((tm) => (
                          <option key={tm.id} value={tm.id}>
                            {tm.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SOUND & AUDIO INPUT / OUTPUT SETTINGS */}
            {activeTab === 'audio' && (
              <div className="max-w-2xl space-y-6">
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 divide-y divide-slate-800/80">
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Headphones className="w-4 h-4 text-emerald-400" />
                      <div className="text-xs font-bold text-white">
                        {t('systemLoopbackTitle')}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {t('systemLoopbackDesc')}
                    </p>
                    <select
                      value={selectedLoopback}
                      onChange={(e) => onChangeLoopback(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">{t('noneDisableSystemAudio')}</option>
                      {audioDevices.loopbacks.map((lb) => (
                        <option key={lb.id} value={lb.id}>
                          {lb.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Mic className="w-4 h-4 text-blue-400" />
                      <div className="text-xs font-bold text-white">
                        {t('micInputDeviceTitle')}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {t('micInputDeviceDesc')}
                    </p>
                    <select
                      value={selectedMic}
                      onChange={(e) => onChangeMic(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">{t('noneSystemLoopbackOnly')}</option>
                      {audioDevices.microphones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: ABOUT US / ABOUT WISPAI + PRIVACY & 100% OFFLINE GUARANTEE */}
            {activeTab === 'about' && (
              <div className="max-w-2xl mx-auto py-2 space-y-5">
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-950/70 border border-slate-800">
                  <img
                    src="./wisp-icon.png"
                    alt="WispAI"
                    className="w-16 h-16 rounded-2xl object-cover shadow-xl shadow-indigo-500/30 border border-white/10 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-xl font-bold text-white tracking-tight">
                        WispAI
                      </h2>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                        <Shield className="w-3 h-3 text-emerald-400" />
                        <span>{t('zeroCloudBadge')}</span>
                      </span>
                    </div>
                    <p className="text-xs text-indigo-300 font-medium">
                      {t('aboutSubtitle')}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed pt-1">
                      {t('aboutP1')}
                    </p>
                  </div>
                </div>

                {/* On-Demand App Updates (GitHub Releases — 100% Opt-In) */}
                <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                        <RefreshCw
                          className={`w-4 h-4 ${
                            updateChecking || updateInstalling
                              ? 'animate-spin'
                              : ''
                          }`}
                        />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">
                          App Updates (GitHub Releases)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Manually check for newer WispAI builds — never runs in
                          the background. Your models &amp; sessions stay intact.
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={updateChecking || updateInstalling}
                      onClick={handleCheckForUpdates}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white border border-slate-700 text-xs font-semibold transition shrink-0"
                    >
                      {updateChecking ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {updateChecking ? 'Checking...' : 'Check for Updates'}
                      </span>
                    </button>
                  </div>

                  {updateError && (
                    <div className="text-xs text-rose-400 bg-rose-950/30 border border-rose-500/30 rounded-xl px-3 py-2">
                      {updateError}
                    </div>
                  )}

                  {updateInfo && (
                    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-white flex items-center gap-2">
                            {updateInfo.hasUpdate ? (
                              <>
                                <span className="w-2 h-2 rounded-full bg-blue-400" />
                                <span>
                                  New build available: {updateInfo.latestName}
                                </span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                <span>
                                  You are on the latest build (
                                  {updateInfo.latestTag})
                                </span>
                              </>
                            )}
                          </div>
                          {updateInfo.publishedAt && (
                            <div className="text-[11px] text-slate-400">
                              Published:{' '}
                              {new Date(updateInfo.publishedAt).toLocaleString()}
                              {updateInfo.assetSizeMb > 0
                                ? ` • ~${updateInfo.assetSizeMb} MB`
                                : ''}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {updateInfo.canAutoInstall && updateInfo.assetUrl ? (
                            <button
                              type="button"
                              disabled={updateInstalling}
                              onClick={handleInstallUpdate}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-blue-600/20 transition"
                            >
                              {updateInstalling ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {updateInstalling
                                  ? 'Updating...'
                                  : updateInfo.hasUpdate
                                  ? 'Download, Replace & Restart'
                                  : 'Reinstall Latest Build'}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const w = window as any;
                                if (w?.wispElectron?.openExternal) {
                                  w.wispElectron.openExternal(
                                    updateInfo.releaseUrl
                                  );
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Open GitHub Releases</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {updateProgress && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] text-blue-300">
                            <span>{updateProgress.message}</span>
                            <span className="font-mono">
                              {updateProgress.percent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-blue-500 transition-all duration-200"
                              style={{
                                width: `${Math.max(4, updateProgress.percent)}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Official Data Privacy & 100% Offline Guarantee Certificate */}
                <div className="rounded-2xl bg-emerald-950/20 border border-emerald-500/35 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-emerald-500/20 pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                        <Shield className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          {t('privacyGuaranteeTitle')}
                        </h4>
                        <p className="text-xs text-emerald-300/90 mt-0.5">
                          {t('privacyGuaranteeSub')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{t('guarantee1Title')}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {t('guarantee1Desc')}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{t('guarantee2Title')}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {t('guarantee2Desc')}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{t('guarantee3Title')}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {t('guarantee3Desc')}
                      </p>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{t('guarantee4Title')}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {t('guarantee4Desc')}
                      </p>
                    </div>
                  </div>

                  {/* Live Local Model Offline Readiness Verification */}
                  <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      {!modelsStatus.needs_onboarding ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="font-semibold text-emerald-300">
                            {t('offlineReadyStatus')}
                          </span>
                        </>
                      ) : (
                        <>
                          <Info className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="font-semibold text-amber-300">
                            {t('offlineMissingModels')}
                          </span>
                        </>
                      )}
                    </div>
                    <code className="text-[10px] text-slate-400 font-mono truncate max-w-[240px]">
                      {modelsStatus.storage_directory || modelsStatus.models_directory}
                    </code>
                  </div>
                </div>

                {/* GitHub Sponsors Card */}
                <div className="rounded-2xl bg-slate-950/70 border border-pink-500/30 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 max-w-md">
                    <div className="w-9 h-9 rounded-xl bg-pink-500/15 border border-pink-500/35 flex items-center justify-center text-pink-400 shrink-0 mt-0.5">
                      <Heart className="w-4 h-4 fill-pink-500/30" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">
                        {t('sponsorTitle')}
                      </h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed mt-0.5">
                        {t('sponsorDesc')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        'https://github.com/sponsors/starchap',
                        '_blank',
                        'noopener,noreferrer'
                      )
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-semibold shadow-lg shadow-pink-600/25 transition shrink-0"
                  >
                    <Heart className="w-3.5 h-3.5 fill-current" />
                    <span>{t('sponsorBtn')}</span>
                  </button>
                </div>

                {onOpenEulaViewer && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-slate-400">
                      {t('eulaSubtitle')}
                    </span>
                    <button
                      type="button"
                      onClick={onOpenEulaViewer}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-400" />
                      <span>{t('eulaTitle')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  isOpen: boolean;
  session: MeetingSession | null;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  session,
  onClose,
}) => {
  const [mode, setMode] = useState<'translated' | 'dual' | 'original'>(
    'translated'
  );
  const [format, setFormat] = useState<'clean' | 'txt' | 'md'>('clean');
  const [content, setContent] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen || !session) return;
    fetchExportText(session.id, mode, format)
      .then(setContent)
      .catch(() => setContent('Failed to generate export text.'));
  }, [isOpen, session, mode, format]);

  if (!isOpen || !session) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadFile = () => {
    const ext = format === 'md' ? 'md' : 'txt';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.title.replace(/[^a-z0-9-_]/gi, '_')}_${mode}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">
              Export Meeting Plain Text & Translation
            </h3>
            <p className="text-xs text-slate-400">
              Ready for sales notes, Microsoft Word, CRM paste, or documentation
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-800/40 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Content:</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as any)}
              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="translated">
                Single Output Language Only ({session.target_language.toUpperCase()})
              </option>
              <option value="dual">
                Both Spoken Language + Translated Output
              </option>
              <option value="original">Original Spoken Languages Only</option>
            </select>

            <span className="text-xs text-slate-400 ml-2">Format:</span>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as any)}
              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="clean">
                Word Copy-Paste Format (Speaker: + Paragraph)
              </option>
              <option value="txt">Timestamped Log (.txt)</option>
              <option value="md">Markdown (.md)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white border border-slate-700 transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy to Clipboard</span>
                </>
              )}
            </button>

            <button
              onClick={handleDownloadFile}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save File</span>
            </button>
          </div>
        </div>

        <div className="p-6 flex-1 overflow-hidden flex flex-col">
          <textarea
            readOnly
            value={content}
            className="w-full h-80 bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs text-slate-200 focus:outline-none resize-none"
          />
        </div>
      </div>
    </div>
  );
};

interface MergeSpeakersModalProps {
  isOpen: boolean;
  session: MeetingSession | null;
  initialSourceSpeakerId: string | null;
  onMerge: (sourceSpeakerId: string, targetSpeakerId: string) => void;
  onPlaySample: (speakerId: string) => void;
  onClose: () => void;
}

export const MergeSpeakersModal: React.FC<MergeSpeakersModalProps> = ({
  isOpen,
  session,
  initialSourceSpeakerId,
  onMerge,
  onPlaySample,
  onClose,
}) => {
  const speakersList: SpeakerProfile[] = session
    ? Object.values(session.speakers)
    : [];

  const [sourceId, setSourceId] = useState<string>('');
  const [targetId, setTargetId] = useState<string>('');

  useEffect(() => {
    if (!isOpen || speakersList.length < 2) return;
    const defaultSrc =
      initialSourceSpeakerId && session?.speakers[initialSourceSpeakerId]
        ? initialSourceSpeakerId
        : speakersList[1]?.id || speakersList[0].id;
    setSourceId(defaultSrc);
    const firstOther = speakersList.find((s) => s.id !== defaultSrc);
    if (firstOther) setTargetId(firstOther.id);
  }, [isOpen, initialSourceSpeakerId, session]);

  if (!isOpen || !session || speakersList.length < 2) return null;

  const sourceSpk = session.speakers[sourceId];
  const targetSpk = session.speakers[targetId];
  const targetOptions = speakersList.filter((s) => s.id !== sourceId);

  const handleSourceChange = (newSrcId: string) => {
    setSourceId(newSrcId);
    if (newSrcId === targetId) {
      const other = speakersList.find((s) => s.id !== newSrcId);
      if (other) setTargetId(other.id);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <GitMerge className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Merge Duplicate Speakers
              </h3>
              <p className="text-xs text-slate-400">
                Combine two speaker profiles when the same person was detected twice
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                1. Duplicate Speaker to Merge & Remove:
              </span>
              {sourceSpk && sourceSpk.segment_count > 0 && (
                <button
                  type="button"
                  onClick={() => onPlaySample(sourceSpk.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 transition"
                >
                  <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Play Voice Sample</span>
                </button>
              )}
            </div>
            <select
              value={sourceId}
              onChange={(e) => handleSourceChange(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-indigo-500"
            >
              {speakersList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.segment_count} segments — Language: {s.language.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-center text-xs text-indigo-300 font-semibold gap-2">
            <ArrowRight className="w-4 h-4 rotate-90 text-indigo-400" />
            <span>will be merged into</span>
          </div>

          <div className="p-4 rounded-xl bg-indigo-950/25 border border-indigo-500/30 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-200">
                2. Primary Speaker to Keep:
              </span>
              {targetSpk && targetSpk.segment_count > 0 && (
                <button
                  type="button"
                  onClick={() => onPlaySample(targetSpk.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 transition"
                >
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Play Voice Sample</span>
                </button>
              )}
            </div>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full bg-slate-900 border border-indigo-500/50 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-indigo-400"
            >
              {targetOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.segment_count} segments — Language: {s.language.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          {sourceSpk && targetSpk && (
            <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 text-xs text-slate-300 leading-relaxed">
              All <strong>{sourceSpk.segment_count} segments</strong> from{' '}
              <strong className="text-white">{sourceSpk.name}</strong> will be
              reassigned to{' '}
              <strong className="text-white">{targetSpk.name}</strong>, and both
              voiceprints will be combined so future speech is recognized as{' '}
              <strong className="text-white">{targetSpk.name}</strong>.
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-950/60 border-t border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (sourceId && targetId && sourceId !== targetId) {
                onMerge(sourceId, targetId);
                onClose();
              }
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/25 transition"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Merge Speakers</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface SessionDialogModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  initialTitle?: string;
  initialSessionType?: 'file' | 'live';
  currentSourceFileName?: string;
  modelsStatus?: ModelsStatus | null;
  languages?: SupportedLanguage[];
  initialWhisperModel?: string;
  initialClarificationModel?: string;
  initialTranslationModel?: string;
  initialTargetLanguage?: string;
  initialSpokenLanguages?: string[];
  hasExistingAudio?: boolean;
  onSave: (params: {
    title: string;
    sessionType: 'file' | 'live';
    file: File | null;
    expectedSpeakers?: number;
    whisperModel: string;
    clarificationModel: string;
    translationModel: string;
    targetLanguage: string;
    spokenLanguages: string[];
    retranscribe?: boolean;
  }) => void;
  onClose: () => void;
}

export const SessionDialogModal: React.FC<SessionDialogModalProps> = ({
  isOpen,
  mode,
  initialTitle = 'Sales Meeting',
  initialSessionType = 'file',
  currentSourceFileName = '',
  modelsStatus,
  languages = [],
  initialWhisperModel = 'small',
  initialClarificationModel = 'none',
  initialTranslationModel = 'none',
  initialTargetLanguage = 'none',
  initialSpokenLanguages = [],
  hasExistingAudio = false,
  onSave,
  onClose,
}) => {
  const { t } = useI18n();
  const [title, setTitle] = useState(initialTitle);
  const [sessionType, setSessionType] = useState<'file' | 'live'>(
    initialSessionType
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [whisperModel, setWhisperModel] = useState<string>(initialWhisperModel);
  const [clarificationModel, setClarificationModel] = useState<string>(
    initialClarificationModel
  );
  const [translationModel, setTranslationModel] = useState<string>(
    initialTranslationModel
  );
  const [targetLanguage, setTargetLanguage] = useState<string>(
    initialTargetLanguage
  );
  const [spokenLanguages, setSpokenLanguages] = useState<string[]>(
    initialSpokenLanguages
  );
  const [retranscribe, setRetranscribe] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState(false);
  const [sessionSttLangFilter, setSessionSttLangFilter] =
    useState<SttLanguageFilter>(() =>
      getWhisperLanguageGroup({ id: initialWhisperModel || 'small' })
    );

  useEffect(() => {
    if (isOpen) {
      setTitle(initialTitle);
      setSessionType(initialSessionType || 'file');
      setSelectedFile(null);
      const initW = initialWhisperModel || 'small';
      setWhisperModel(initW);
      setSessionSttLangFilter(getWhisperLanguageGroup({ id: initW }));
      setClarificationModel(initialClarificationModel || 'none');
      setTranslationModel(initialTranslationModel || 'none');
      setTargetLanguage(initialTargetLanguage || 'none');
      setSpokenLanguages(initialSpokenLanguages || []);
      setRetranscribe(false);
    }
  }, [
    isOpen,
    initialTitle,
    initialSessionType,
    initialWhisperModel,
    initialClarificationModel,
    initialTranslationModel,
    initialTargetLanguage,
    initialSpokenLanguages,
  ]);

  if (!isOpen) return null;

  const isEdit = mode === 'edit';
  const downloadedWhispers =
    modelsStatus?.whisper_models.filter((w) => w.downloaded) || [];
  const allWhisperOptions =
    downloadedWhispers.length > 0
      ? downloadedWhispers
      : modelsStatus?.whisper_models || [
          { id: 'tiny', name: 'Whisper Tiny', size_mb: '110', description: '', downloaded: true },
          { id: 'small', name: 'Whisper Small', size_mb: '610', description: '', downloaded: true },
        ];
  const filteredWhisperOptions = allWhisperOptions.filter(
    (wm) =>
      sessionSttLangFilter === 'all' ||
      getWhisperLanguageGroup(wm) === sessionSttLangFilter
  );
  const whisperOptions =
    filteredWhisperOptions.length > 0
      ? filteredWhisperOptions
      : allWhisperOptions;

  const downloadedClarifiers =
    (
      modelsStatus?.clarification_models ||
      FALLBACK_MODELS_STATUS.clarification_models ||
      []
    ).filter((cm) => cm.downloaded);
  const clarifierOptions =
    downloadedClarifiers.length > 0
      ? downloadedClarifiers
      : FALLBACK_MODELS_STATUS.clarification_models || [];

  const downloadedTranslators =
    (modelsStatus?.translation_models || []).filter((tm) => tm.downloaded);
  const translatorOptions =
    downloadedTranslators.length > 0
      ? downloadedTranslators
      : modelsStatus?.translation_models || [
          { id: 'opus-mt-da-en', name: 'OPUS-MT (DA → EN)', size_mb: '85', type: 'opus', description: '', downloaded: true },
          { id: 'none', name: 'Skip Translation — Transcription Only', size_mb: '0', type: 'none', description: '', downloaded: true },
        ];

  const outputLanguages = languages.filter((l) => l.code !== 'auto');
  const selectableSpokenLanguages = languages.filter(
    (l) => l.code !== 'auto' && l.code !== 'none'
  );

  const toggleSpokenLanguage = (langCode: string) => {
    setSpokenLanguages((prev) => {
      const next = prev.includes(langCode)
        ? prev.filter((c) => c !== langCode)
        : [...prev, langCode];
      if (isEdit && hasExistingAudio) {
        setRetranscribe(true);
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || 'Untitled Meeting';
    onSave({
      title: cleanTitle,
      sessionType,
      file: sessionType === 'file' ? selectedFile : null,
      expectedSpeakers: undefined,
      whisperModel,
      clarificationModel,
      translationModel,
      targetLanguage: translationModel === 'none' ? 'none' : targetLanguage,
      spokenLanguages,
      retranscribe: isEdit && hasExistingAudio && !selectedFile ? retranscribe : false,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <form
        onSubmit={handleSubmit}
        className="relative bg-slate-900 border border-slate-700/80 rounded-3xl max-w-4xl w-full shadow-2xl overflow-hidden"
      >
        {/* Subtle Intro-inspired Ambient Top Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-40 rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-500/20 to-emerald-500/15 blur-3xl"
        />

        {/* Header */}
        <div className="relative px-6 py-5 border-b border-slate-800/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600/25 via-indigo-600/20 to-emerald-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 shadow-inner">
              {sessionType === 'live' ? (
                <Radio className="w-5 h-5 text-emerald-400" />
              ) : (
                <FileAudio className="w-5 h-5 text-blue-400" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white tracking-tight truncate">
                {isEdit ? t('editRecordingSession') : t('newRecordingSession')}
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {isEdit ? t('editSessionSub') : t('newSessionSub')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body — Clean 2-Column Desktop Layout */}
        <div className="relative p-6 max-h-[76vh] overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* LEFT COLUMN: Source, Session Name & Audio File */}
            <div className="flex flex-col gap-4">
              {/* 1. Session Type Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t('sessionType')}
                  </label>
                  {isEdit && (
                    <span className="text-[10px] text-slate-500">
                      {t('lockedAfterCreation')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isEdit}
                    onClick={() => setSessionType('file')}
                    className={`p-3.5 rounded-2xl border text-left transition flex items-start gap-2.5 ${
                      sessionType === 'file'
                        ? 'bg-blue-600/15 border-blue-500 text-white shadow-md shadow-blue-600/10'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    } ${isEdit ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <FileAudio
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        sessionType === 'file'
                          ? 'text-blue-400'
                          : 'text-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{t('mp3AudioFile')}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {t('mp3AudioFileDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isEdit}
                    onClick={() => setSessionType('live')}
                    className={`p-3.5 rounded-2xl border text-left transition flex items-start gap-2.5 ${
                      sessionType === 'live'
                        ? 'bg-emerald-600/15 border-emerald-500 text-white shadow-md shadow-emerald-600/10'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    } ${isEdit ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <Radio
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        sessionType === 'live'
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{t('liveMeeting')}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {t('liveMeetingDesc')}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Session Name */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t('sessionName')}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Q4 Sales Call with Nordic Client"
                  autoFocus
                  className="w-full bg-slate-950/80 border border-slate-700/80 focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-xs font-medium text-white focus:outline-none transition"
                />
              </div>

              {/* 3. If File Session: File Picker + Expected Speakers */}
              {sessionType === 'file' && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {isEdit
                        ? t('audioFileLabelEdit')
                        : t('audioFileLabelCreate')}
                    </label>
                    {isEdit && currentSourceFileName && !selectedFile && (
                      <span className="text-[11px] text-indigo-300 font-medium truncate max-w-[200px]">
                        {t('currentFile')} {currentSourceFileName}
                      </span>
                    )}
                  </div>

                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) {
                        setSelectedFile(f);
                        if (
                          !isEdit &&
                          (title.startsWith('Sales Meeting') || !title.trim())
                        ) {
                          setTitle(f.name.replace(/\.[^/.]+$/, ''));
                        }
                      }
                    }}
                    className={`w-full rounded-2xl border-2 border-dashed p-5 cursor-pointer transition flex flex-col items-center text-center ${
                      isDragging
                        ? 'border-blue-400 bg-blue-500/15'
                        : selectedFile
                        ? 'border-emerald-500/60 bg-emerald-950/20'
                        : 'border-slate-700/80 hover:border-blue-500/60 bg-slate-950/50'
                    }`}
                  >
                    <input
                      type="file"
                      accept=".mp3,.m4a,.wav,.flac,.ogg,.aac,.webm,.mp4,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setSelectedFile(f);
                          if (
                            !isEdit &&
                            (title.startsWith('Sales Meeting') || !title.trim())
                          ) {
                            setTitle(f.name.replace(/\.[^/.]+$/, ''));
                          }
                        }
                      }}
                      className="hidden"
                    />
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2.5 ${
                        selectedFile
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-blue-500/15 text-blue-400'
                      }`}
                    >
                      <Upload className="w-5 h-5" />
                    </div>
                    {selectedFile ? (
                      <div>
                        <div className="text-xs font-bold text-emerald-300 break-all">
                          {selectedFile.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-xs font-semibold text-slate-200">
                          {t('browseOrDropAudio')}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {isEdit
                            ? t('leaveEmptyKeepAudio')
                            : t('supportsFormats')}
                        </div>
                      </div>
                    )}
                  </label>
                </div>
              )}

              {/* 4. Spoken Languages */}
              {selectableSpokenLanguages.length > 0 && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t('meetingSpokenLanguagesLabel')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSpokenLanguages([]);
                        if (isEdit && hasExistingAudio) setRetranscribe(true);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition ${
                        spokenLanguages.length === 0
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {t('autoAllLanguages')}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectableSpokenLanguages.slice(0, 10).map((lang) => {
                      const isActive = spokenLanguages.includes(lang.code);
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => toggleSpokenLanguage(lang.code)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition flex items-center gap-1 ${
                            isActive
                              ? 'bg-blue-600 border-blue-500 text-white shadow-sm'
                              : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-slate-600 hover:text-white'
                          }`}
                        >
                          {isActive && <Check className="w-3 h-3 text-white" />}
                          <span>
                            {lang.name.split(' ')[0]} ({lang.code.toUpperCase()})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Stacked Flex-Column Local AI Model Pipeline */}
            <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-400" />
                  <span>{t('sessionModelsHeader')}</span>
                </div>
              </div>

              {/* Stacked Model Selectors (Full-Width Flex Column) */}
              <div className="flex flex-col gap-3">
                {/* STT Category */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-slate-400">
                    STT Language Category
                  </label>
                  <select
                    value={sessionSttLangFilter}
                    onChange={(e) => {
                      const nextFilter = e.target.value as SttLanguageFilter;
                      setSessionSttLangFilter(nextFilter);
                      const nextList = allWhisperOptions.filter(
                        (wm) =>
                          nextFilter === 'all' ||
                          getWhisperLanguageGroup(wm) === nextFilter
                      );
                      if (
                        nextList.length > 0 &&
                        !nextList.some((w) => w.id === whisperModel)
                      ) {
                        setWhisperModel(nextList[0].id);
                        if (isEdit && hasExistingAudio) {
                          setRetranscribe(true);
                        }
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700/80 hover:border-blue-500/60 rounded-xl px-3 py-2 text-xs font-semibold text-blue-300 focus:outline-none focus:border-blue-500 cursor-pointer transition"
                  >
                    {STT_LANGUAGE_GROUP_OPTIONS.filter(
                      (opt) =>
                        opt.value === 'multilingual' ||
                        allWhisperOptions.some(
                          (w) => getWhisperLanguageGroup(w) === opt.value
                        )
                    ).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                    {allWhisperOptions.some(
                      (w) => getWhisperLanguageGroup(w) === 'custom'
                    ) && (
                      <option value="custom">Custom / Local ONNX Models</option>
                    )}
                    <option value="all">All Downloaded Models</option>
                  </select>
                </div>

                {/* 1. Speech-to-Text Model */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-blue-300 flex items-center gap-1.5">
                    <Cpu className="w-3 h-3 text-blue-400" />
                    <span>1. {t('speechToTextModel')}</span>
                  </label>
                  <select
                    value={whisperModel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWhisperModel(val);
                      if (isEdit && hasExistingAudio) {
                        setRetranscribe(true);
                      }
                    }}
                    className="w-full bg-slate-900 border border-blue-500/35 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-blue-500 transition"
                  >
                    {whisperOptions.map((wm) => (
                      <option key={wm.id} value={wm.id}>
                        {wm.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Context Word Clarifier */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>2. {t('contextClarifierModel')}</span>
                  </label>
                  <select
                    value={clarificationModel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClarificationModel(val);
                      if (isEdit && hasExistingAudio) {
                        setRetranscribe(true);
                      }
                    }}
                    className="w-full bg-slate-900 border border-amber-500/35 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-amber-500 transition"
                  >
                    {clarifierOptions.map((cm) => (
                      <option key={cm.id} value={cm.id}>
                        {cm.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Local Translation Model */}
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                    <Languages className="w-3 h-3 text-emerald-400" />
                    <span>3. {t('localTranslationModel')}</span>
                  </label>
                  <select
                    value={translationModel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTranslationModel(val);
                      if (val === 'none') {
                        setTargetLanguage('none');
                      } else if (targetLanguage === 'none') {
                        setTargetLanguage('en');
                      }
                      if (isEdit && hasExistingAudio) {
                        setRetranscribe(true);
                      }
                    }}
                    className="w-full bg-slate-900 border border-emerald-500/35 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500 transition"
                  >
                    {translatorOptions.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Output Language (only shown when translation is enabled) */}
                {outputLanguages.length > 0 && translationModel !== 'none' && (
                  <div className="flex flex-col gap-1 pt-1 border-t border-slate-800/80">
                    <label className="text-[11px] font-semibold text-indigo-300 flex items-center gap-1.5">
                      <Globe className="w-3 h-3 text-indigo-400" />
                      <span>{t('outputLanguage')}</span>
                    </label>
                    <select
                      value={targetLanguage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTargetLanguage(val);
                        if (val === 'none') {
                          setTranslationModel('none');
                        }
                        if (isEdit && hasExistingAudio) {
                          setRetranscribe(true);
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-indigo-500 transition"
                    >
                      {outputLanguages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}{' '}
                          {lang.code !== 'none'
                            ? `(${lang.code.toUpperCase()})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Re-transcribe checkbox when editing a session with existing audio */}
                {isEdit && hasExistingAudio && !selectedFile && (
                  <label className="flex items-center gap-2.5 pt-2.5 border-t border-slate-800/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={retranscribe}
                      onChange={(e) => setRetranscribe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-600 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
                      <span>{t('retranscribeOnSave')}</span>
                    </span>
                  </label>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="relative px-6 py-4 bg-slate-950/60 border-t border-slate-800/80 flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
            <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>100% Local &amp; Offline Processing</span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/25 transition"
            >
              {isEdit ? t('saveChanges') : t('createSession')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

interface OnboardingWizardModalProps {
  isOpen: boolean;
  modelsStatus: ModelsStatus | null;
  progressText: string | null;
  isBusy: boolean;
  onStorageUpdated: (status: ModelsStatus) => void;
  onComplete: (
    whisperId: string,
    translationId: string,
    clarificationId?: string
  ) => void;
}

export const OnboardingWizardModal: React.FC<OnboardingWizardModalProps> = ({
  isOpen,
  modelsStatus: rawModelsStatus,
  progressText,
  isBusy,
  onStorageUpdated,
  onComplete,
}) => {
  const { t, uiLanguage, setUiLanguage, theme, setTheme } = useI18n();
  const modelsStatus = rawModelsStatus || FALLBACK_MODELS_STATUS;
  const [step, setStep] = useState<1 | 2>(1);
  const [onboardingModelTab, setOnboardingModelTab] = useState<
    'splitters' | 'transcribes' | 'clarifications' | 'translations'
  >('transcribes');
  const [storagePathInput, setStoragePathInput] = useState<string>('');
  const [pathSavedNotice, setPathSavedNotice] = useState(false);
  const [pathError, setPathError] = useState<string | null>(null);
  const [selectedSpeaker, setSelectedSpeaker] = useState<string>(
    modelsStatus.active_diarization_model || 'campplus-voxceleb'
  );
  const [selectedWhisper, setSelectedWhisper] = useState<string>('small');
  const [onboardingSttFilter, setOnboardingSttFilter] =
    useState<SttLanguageFilter>('multilingual');
  const [onboardingClarifyFilter, setOnboardingClarifyFilter] =
    useState<string>('all');
  const [selectedClarifier, setSelectedClarifier] = useState<string>('none');
  const [selectedTranslator, setSelectedTranslator] = useState<string>('none');
  const [onboardingTransFrom, setOnboardingTransFrom] = useState<string>('da');
  const [onboardingTransTo, setOnboardingTransTo] = useState<string>('en');

  useEffect(() => {
    if (isOpen && modelsStatus) {
      setStoragePathInput(
        modelsStatus.storage_directory || modelsStatus.models_directory
      );
      if (modelsStatus.active_diarization_model) {
        setSelectedSpeaker(modelsStatus.active_diarization_model);
      }
      const firstDlWhisper = modelsStatus.whisper_models.find(
        (w) => w.downloaded
      );
      if (firstDlWhisper) {
        setSelectedWhisper(firstDlWhisper.id);
      }
    }
  }, [
    isOpen,
    modelsStatus?.storage_directory,
    modelsStatus?.models_directory,
    modelsStatus?.active_diarization_model,
  ]);

  if (!isOpen) return null;

  const diarizationList =
    modelsStatus.speaker_diarization_models &&
    modelsStatus.speaker_diarization_models.length > 0
      ? modelsStatus.speaker_diarization_models
      : [
          {
            id: modelsStatus.speaker_diarization.id,
            name: modelsStatus.speaker_diarization.name,
            description:
              'Extracts acoustic voice embeddings locally via ONNX Runtime to cluster distinct voices.',
            size_mb: modelsStatus.speaker_diarization.size_mb,
            type: 'onnx',
            downloaded: modelsStatus.speaker_diarization.downloaded,
            local_path: modelsStatus.speaker_diarization.local_path,
          },
        ];

  const chosenSpeakerObj =
    diarizationList.find((s) => s.id === selectedSpeaker) || diarizationList[0];
  const spkDownloaded =
    selectedSpeaker === 'none' || !!chosenSpeakerObj?.downloaded;
  const chosenWhisperObj = modelsStatus.whisper_models.find(
    (w) => w.id === selectedWhisper
  );
  const chosenClarifierObj = (
    modelsStatus.clarification_models ||
    FALLBACK_MODELS_STATUS.clarification_models ||
    []
  ).find((cm) => cm.id === selectedClarifier);
  const chosenTranslatorObj = (modelsStatus.translation_models || []).find(
    (tm) => tm.id === selectedTranslator
  );

  // Compute required OPUS pairs when opus-mt-da-en is selected
  const opusMap = modelsStatus.opus_pairs_status || {};
  const directPairKey = `${onboardingTransFrom}-${onboardingTransTo}`;
  const hasDirectPair = Boolean(opusMap[directPairKey]);
  const isSameTransLang = onboardingTransFrom === onboardingTransTo;
  const pivotPairA = `${onboardingTransFrom}-en`;
  const pivotPairB = `en-${onboardingTransTo}`;
  const hasPivotPair =
    !isSameTransLang &&
    !hasDirectPair &&
    onboardingTransFrom !== 'en' &&
    onboardingTransTo !== 'en' &&
    Boolean(opusMap[pivotPairA]) &&
    Boolean(opusMap[pivotPairB]);
  const selectedOpusPairs = hasDirectPair
    ? [directPairKey]
    : hasPivotPair
    ? [pivotPairA, pivotPairB]
    : ['da-en', 'en-da'];
  const selectedOpusReady =
    selectedOpusPairs.length > 0 &&
    selectedOpusPairs.every((p) => opusMap[p]?.downloaded);

  const translatorReady =
    selectedTranslator === 'none' ||
    selectedTranslator === 'whisper-native' ||
    (selectedTranslator === 'opus-mt-da-en'
      ? selectedOpusReady
      : !!chosenTranslatorObj?.downloaded);

  const isChosenSelectionReady =
    spkDownloaded &&
    !!chosenWhisperObj?.downloaded &&
    (chosenClarifierObj ? !!chosenClarifierObj.downloaded : true) &&
    translatorReady;

  const handleSaveStoragePath = async (customPath?: string) => {
    const target = (customPath ?? storagePathInput).trim();
    if (!target) return;
    setPathError(null);
    try {
      const updated = await updateStoragePath(target);
      setStoragePathInput(
        updated.storage_directory || updated.models_directory
      );
      onStorageUpdated(updated);
      setPathSavedNotice(true);
      setTimeout(() => setPathSavedNotice(false), 2000);
    } catch (err: any) {
      setPathError(err.message || 'Could not save storage path');
    }
  };

  const handleBrowseNativeFolder = async () => {
    const w = window as any;
    if (w.wispElectron?.selectDirectory) {
      const picked = await w.wispElectron.selectDirectory(storagePathInput);
      if (picked) {
        setStoragePathInput(picked);
        await handleSaveStoragePath(picked);
      }
    }
  };

  const pairLangs = [
    { code: 'da', label: 'Dansk (DA)' },
    { code: 'en', label: 'English (EN)' },
    { code: 'sv', label: 'Svenska (SV)' },
    { code: 'no', label: 'Norsk (NO)' },
    { code: 'de', label: 'Deutsch (DE)' },
    { code: 'es', label: 'Español (ES)' },
    { code: 'fr', label: 'Français (FR)' },
    { code: 'it', label: 'Italiano (IT)' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <div className="relative bg-slate-900 border border-slate-700/80 rounded-3xl max-w-4xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Subtle Intro-inspired Ambient Top Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-44 rounded-full bg-gradient-to-r from-blue-600/20 via-indigo-500/20 to-emerald-500/15 blur-3xl"
        />

        {/* Header */}
        <div className="relative px-6 py-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4 bg-slate-950/50">
          <div className="flex items-center gap-3.5">
            <img
              src="./wisp-icon.png"
              alt="WispAI"
              className="w-11 h-11 rounded-2xl object-cover shadow-lg shadow-indigo-500/25 shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                {t('onboardingTitle')}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('onboardingSub')}
              </p>
            </div>
          </div>

          {/* Step Indicator Pills */}
          <div className="flex items-center gap-1.5 bg-slate-950/80 p-1 rounded-xl border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                step === 1
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t('onboardingStep1')}
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                step === 2
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t('onboardingStep2')}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="relative p-6 overflow-y-auto flex-1 space-y-4">
          {step === 1 ? (
            <div className="space-y-4">
              {/* 1. Interface Language & Appearance Theme (Front & Center) */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 divide-y divide-slate-800/80">
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                      <Globe className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('uiLanguageTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('uiLanguageDesc')}
                      </div>
                    </div>
                  </div>
                  <select
                    value={uiLanguage}
                    onChange={(e) =>
                      setUiLanguage(e.target.value as UILanguage)
                    }
                    className="bg-slate-900 border border-slate-700 hover:border-blue-500/60 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs font-semibold text-white focus:outline-none cursor-pointer min-w-[180px]"
                  >
                    {UI_LANGUAGES.map((ul) => (
                      <option key={ul.code} value={ul.code}>
                        {ul.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                      <Palette className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        {t('themeTitle')}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {t('themeDesc')}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {(
                      [
                        {
                          id: 'dark' as ThemeMode,
                          label: t('themeDark'),
                          icon: <Moon className="w-4 h-4" />,
                        },
                        {
                          id: 'light' as ThemeMode,
                          label: t('themeLight'),
                          icon: <Sun className="w-4 h-4" />,
                        },
                        {
                          id: 'system' as ThemeMode,
                          label: t('themeSystem'),
                          icon: <Monitor className="w-4 h-4" />,
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTheme(opt.id)}
                        className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-semibold transition ${
                          theme === opt.id
                            ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/20'
                            : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 2. Storage Folder Picker */}
              <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                    <FolderOpen className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <div className="text-xs font-bold text-white">
                      {t('storageLocationTitle')}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t('storageLocationDesc')}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={storagePathInput}
                    onChange={(e) => setStoragePathInput(e.target.value)}
                    className="flex-1 min-w-[240px] bg-slate-900 border border-slate-700 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs font-mono text-white focus:outline-none"
                    placeholder="C:\Users\...\WispData"
                  />

                  {typeof window !== 'undefined' &&
                    (window as any).wispElectron?.selectDirectory && (
                      <button
                        type="button"
                        onClick={handleBrowseNativeFolder}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{t('browseFolder')}</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => handleSaveStoragePath()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
                  >
                    {pathSavedNotice ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('pathSaved')}</span>
                      </>
                    ) : (
                      <span>{t('applyPath')}</span>
                    )}
                  </button>
                </div>

                {pathError && (
                  <div className="text-xs text-rose-400 font-medium">
                    {pathError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-slate-400">
                  <span>
                    Models:{' '}
                    <code className="text-slate-300 font-mono">
                      {modelsStatus.models_directory}
                    </code>
                  </span>
                  {modelsStatus.sessions_directory && (
                    <span>
                      Sessions:{' '}
                      <code className="text-slate-300 font-mono">
                        {modelsStatus.sessions_directory}
                      </code>
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {progressText && (
                <div className="p-3.5 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center gap-2.5 text-xs text-blue-200">
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="font-medium">{progressText}</span>
                </div>
              )}

              {/* Compact Hardware & GPU Acceleration Bar (matching Settings) */}
              {modelsStatus.system_specs && (
                <div className="rounded-xl bg-slate-950/60 border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-300">
                    <Cpu className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span className="font-mono text-[11px]">
                      {modelsStatus.system_specs.cpu_name} &bull;{' '}
                      {modelsStatus.system_specs.cpu_threads} Threads &bull;{' '}
                      {modelsStatus.system_specs.total_ram_gb} GB RAM
                      {modelsStatus.system_specs.gpu_detected &&
                      modelsStatus.system_specs.gpu_name
                        ? ` • ${modelsStatus.system_specs.gpu_name}`
                        : ''}
                    </span>
                  </div>
                  {modelsStatus.system_specs.gpu_detected && (
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700/80">
                      <input
                        type="checkbox"
                        checked={
                          modelsStatus.system_specs.gpu_acceleration_enabled !==
                          false
                        }
                        onChange={async (e) => {
                          try {
                            const updated = await updateGpuAcceleration(
                              e.target.checked
                            );
                            onStorageUpdated(updated);
                          } catch (_) {}
                        }}
                        className="w-3.5 h-3.5 rounded border-slate-600 text-indigo-500 focus:ring-indigo-500"
                      />
                      <span className="text-[11px] font-semibold text-white">
                        GPU Acceleration
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* 4-Tab Bar Matching Settings -> Local AI Models */}
              <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-950/80 border border-slate-800">
                {[
                  {
                    id: 'splitters' as const,
                    label: '1. SpeechSplitters',
                    icon: Users,
                    activeClass:
                      'bg-indigo-600 text-white shadow-md shadow-indigo-600/25',
                  },
                  {
                    id: 'transcribes' as const,
                    label: '2. Transcribes',
                    icon: Cpu,
                    activeClass:
                      'bg-blue-600 text-white shadow-md shadow-blue-600/25',
                  },
                  {
                    id: 'clarifications' as const,
                    label: '3. Clarifications',
                    icon: Sparkles,
                    activeClass:
                      'bg-amber-600 text-white shadow-md shadow-amber-600/25',
                  },
                  {
                    id: 'translations' as const,
                    label: '4. Translations',
                    icon: Languages,
                    activeClass:
                      'bg-emerald-600 text-white shadow-md shadow-emerald-600/25',
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = onboardingModelTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOnboardingModelTab(tab.id)}
                      className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                        isActive
                          ? tab.activeClass
                          : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: SpeechSplitters */}
              {onboardingModelTab === 'splitters' && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                  {diarizationList.map((sm) => {
                    const isSel = selectedSpeaker === sm.id;
                    const isRec = sm.id === 'campplus-voxceleb';
                    return (
                      <div
                        key={sm.id}
                        onClick={async () => {
                          setSelectedSpeaker(sm.id);
                          try {
                            const next = await updateDiarizationModel(sm.id);
                            onStorageUpdated(next);
                          } catch (_) {}
                        }}
                        className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                          isSel
                            ? 'bg-indigo-950/30 border-indigo-500 shadow-md shadow-indigo-500/10'
                            : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-white">
                              {sm.name}
                            </span>
                            {isRec && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                                <Sparkles className="w-2.5 h-2.5" />
                                Recommended
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {sm.description}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {sm.downloaded ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" />
                              {t('readyOffline')}
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                              ~{sm.size_mb} MB
                            </span>
                          )}
                          {isSel && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600 text-white">
                              SELECTED
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 2: Transcribes */}
              {onboardingModelTab === 'transcribes' && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
                  <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                      <span>Model Language:</span>
                    </span>
                    <select
                      value={onboardingSttFilter}
                      onChange={(e) =>
                        setOnboardingSttFilter(
                          e.target.value as SttLanguageFilter
                        )
                      }
                      className="flex-1 min-w-[210px] bg-slate-950 border border-slate-700 hover:border-blue-500/60 focus:border-blue-500 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none cursor-pointer"
                    >
                      {STT_LANGUAGE_GROUP_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="all">All Languages (All Models)</option>
                    </select>
                  </div>

                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {modelsStatus.whisper_models
                      .filter(
                        (wm) =>
                          onboardingSttFilter === 'all' ||
                          getWhisperLanguageGroup(wm) === onboardingSttFilter
                      )
                      .map((wm) => {
                        const isSel = selectedWhisper === wm.id;
                        const isRec =
                          modelsStatus.system_specs
                            ?.recommended_multilingual_id === wm.id ||
                          modelsStatus.system_specs?.recommended_danish_id ===
                            wm.id;
                        return (
                          <div
                            key={wm.id}
                            onClick={() => setSelectedWhisper(wm.id)}
                            className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                              isSel
                                ? 'bg-blue-950/30 border-blue-500 shadow-md shadow-blue-500/10'
                                : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-white">
                                  {wm.name}
                                </span>
                                {isRec && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                                    <Sparkles className="w-2.5 h-2.5" />
                                    Recommended for your PC
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {wm.description}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {wm.downloaded ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/30">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('downloaded')}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                                  ~{wm.size_mb} MB
                                </span>
                              )}
                              {isSel && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white">
                                  SELECTED
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* TAB 3: Clarifications */}
              {onboardingModelTab === 'clarifications' && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
                  <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Model Language:</span>
                    </span>
                    <select
                      value={onboardingClarifyFilter}
                      onChange={(e) =>
                        setOnboardingClarifyFilter(e.target.value)
                      }
                      className="flex-1 min-w-[210px] bg-slate-950 border border-slate-700 hover:border-amber-500/60 focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none cursor-pointer"
                    >
                      <option value="all">All Languages (All Models)</option>
                      <option value="da">Dansk (DA) — Danish &amp; Nordic</option>
                      <option value="en">English (EN)</option>
                      <option value="sv">Svenska (SV) — Swedish</option>
                      <option value="no">Norsk (NO) — Norwegian</option>
                      <option value="de">Deutsch (DE) — German</option>
                      <option value="es">Español (ES) — Spanish</option>
                      <option value="fr">Français (FR) — French</option>
                      <option value="it">Italiano (IT) — Italian</option>
                      <option value="multilingual">
                        Multilingual (Global / 24 EU)
                      </option>
                    </select>
                  </div>

                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {(
                      modelsStatus.clarification_models ||
                      FALLBACK_MODELS_STATUS.clarification_models ||
                      []
                    )
                      .filter((cm) => {
                        if (onboardingClarifyFilter === 'all') return true;
                        const sup = (
                          cm.supported_languages ||
                          cm.language_group ||
                          'all'
                        )
                          .split(',')
                          .map((s) => s.trim().toLowerCase())
                          .filter(Boolean);
                        return (
                          sup.includes('all') ||
                          sup.includes(onboardingClarifyFilter)
                        );
                      })
                      .map((cm) => {
                        const isSel = selectedClarifier === cm.id;
                        return (
                          <div
                            key={cm.id}
                            onClick={() => setSelectedClarifier(cm.id)}
                            className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                              isSel
                                ? 'bg-amber-950/25 border-amber-500 shadow-md shadow-amber-500/10'
                                : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white">
                                {cm.name}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {cm.description}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {cm.downloaded ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/30">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('readyOffline')}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                                  ~{cm.size_mb} MB
                                </span>
                              )}
                              {isSel && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-600 text-white">
                                  SELECTED
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* TAB 4: Translations */}
              {onboardingModelTab === 'translations' && (
                <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-3">
                  {/* Language Pair Selector (From A ⇄ To B) */}
                  <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[120px]">
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          From Language (A)
                        </label>
                        <select
                          value={onboardingTransFrom}
                          onChange={(e) =>
                            setOnboardingTransFrom(e.target.value)
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                        >
                          {pairLangs.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const prev = onboardingTransFrom;
                          setOnboardingTransFrom(onboardingTransTo);
                          setOnboardingTransTo(prev);
                        }}
                        className="mt-4 p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition shrink-0"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex-1 min-w-[120px]">
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          To Language (B)
                        </label>
                        <select
                          value={onboardingTransTo}
                          onChange={(e) => setOnboardingTransTo(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                        >
                          {pairLangs.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {!isSameTransLang && (
                      <div
                        onClick={() => setSelectedTranslator('opus-mt-da-en')}
                        className={`p-3 rounded-xl border cursor-pointer transition flex items-start justify-between gap-2 ${
                          selectedTranslator === 'opus-mt-da-en'
                            ? 'bg-emerald-950/25 border-emerald-500'
                            : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold text-white">
                            OPUS-MT {onboardingTransFrom.toUpperCase()} →{' '}
                            {onboardingTransTo.toUpperCase()}{' '}
                            {hasDirectPair
                              ? 'Direct Specialist'
                              : 'Pivot Specialist (via EN)'}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Fast Helsinki-NLP MarianMT neural translator tuned
                            for this language pair.
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {selectedOpusReady ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" />
                              {t('readyOffline')}
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                              ~{selectedOpusPairs.length * 85} MB
                            </span>
                          )}
                          {selectedTranslator === 'opus-mt-da-en' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                              SELECTED
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Universal / Multilanguage & Skip */}
                  <div className="space-y-2">
                    {(modelsStatus.translation_models || [])
                      .filter(
                        (tm) =>
                          tm.id !== 'opus-mt-da-en' &&
                          tm.id !== 'whisper-native'
                      )
                      .map((tm) => {
                        const isSel = selectedTranslator === tm.id;
                        return (
                          <div
                            key={tm.id}
                            onClick={() => setSelectedTranslator(tm.id)}
                            className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                              isSel
                                ? 'bg-emerald-950/25 border-emerald-500 shadow-md shadow-emerald-500/10'
                                : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white">
                                {tm.name}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {tm.description}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {tm.downloaded ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-semibold border border-emerald-500/30">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('readyOffline')}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                                  ~{tm.size_mb} MB
                                </span>
                              )}
                              {isSel && (
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                  SELECTED
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Compact Selected Setup Summary Strip */}
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                <span>
                  <strong className="text-indigo-300">Splitter:</strong>{' '}
                  {selectedSpeaker}
                </span>
                <span>
                  <strong className="text-blue-300">Transcribe:</strong>{' '}
                  {selectedWhisper}
                </span>
                <span>
                  <strong className="text-amber-300">Clarify:</strong>{' '}
                  {selectedClarifier === 'none' ? 'Skip' : selectedClarifier}
                </span>
                <span>
                  <strong className="text-emerald-300">Translate:</strong>{' '}
                  {selectedTranslator === 'none'
                    ? 'Skip'
                    : selectedTranslator === 'opus-mt-da-en'
                    ? `OPUS (${onboardingTransFrom.toUpperCase()}→${onboardingTransTo.toUpperCase()})`
                    : selectedTranslator}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="relative px-6 py-4 bg-slate-950/60 border-t border-slate-800/80 flex items-center justify-between gap-3">
          {step === 1 ? (
            <>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{t('zeroCloudBadge')}</span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await handleSaveStoragePath();
                  setStep(2);
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition"
              >
                <span>{t('nextDownloadModels')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                {t('back')}
              </button>

              <div className="flex items-center gap-2.5">
                {!isChosenSelectionReady && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      triggerModelDownload(
                        'onboarding',
                        selectedWhisper,
                        selectedTranslator,
                        selectedClarifier,
                        selectedSpeaker,
                        selectedTranslator === 'opus-mt-da-en'
                          ? selectedOpusPairs
                          : undefined
                      )
                    }
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition"
                  >
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{t('downloadSelectedModels')}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy || !isChosenSelectionReady}
                  onClick={() =>
                    onComplete(
                      selectedWhisper,
                      selectedTranslator,
                      selectedClarifier
                    )
                  }
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white shadow-lg shadow-emerald-600/25 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('startUsingWisp')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
