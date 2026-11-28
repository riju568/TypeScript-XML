import React, { useState, useMemo, useCallback } from 'react';
import {
  Calendar as CalendarIcon,
  Heart,
  Shield,
  ShieldAlert,
  Eye,
  EyeOff,
  Sparkles,
  RefreshCw,
  Plus,
  Clock,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  FileText,
  X,
  Briefcase,
  User,
  Users,
  Gift,
  ArrowRight,
  Layers,
  Check,
  Trash2,
  Edit3,
  Zap,
  Globe
} from 'lucide-react';


// DOMAIN TYPES & INTERFACES (Reflecting Cosmos DB & Azure Architecture)


export type VisibilityLevel = 'SHARED' | 'BUSY_ONLY' | 'PRIVATE' | 'STEALTH';
export type PartnerId = 'ALEX' | 'SAM' | 'BOTH';
export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // Mon (0) -> Sun (6)

export interface CalendarEvent {
  id: string;
  coupleId: string; // Cosmos DB Partition Key
  creatorId: 'ALEX' | 'SAM';
  assignee: PartnerId;
  title: string;
  maskedTitle?: string;
  dayIndex: DayIndex;
  startHour: number; // e.g., 9.5 = 9:30 AM
  durationHours: number;
  visibility: VisibilityLevel;
  externalSource?: {
    provider: 'MICROSOFT_GRAPH' | 'GOOGLE';
    externalEventId: string;
  };
  etag: string; // Optimistic Concurrency Control token
  version: number;
  location?: string;
  isConflict?: boolean;
}

export interface ToastMessage {
  id: string;
  title: string;
  description: string;
  type: 'sync' | 'conflict' | 'ai' | 'success';
  timestamp: string;
}


// CONSTANTS & INITIAL SEED DATA


const DAYS = [
  { label: 'Mon', date: 'Nov 24', full: 'Monday, Nov 24' },
  { label: 'Tue', date: 'Nov 25', full: 'Tuesday, Nov 25' },
  { label: 'Wed', date: 'Nov 26', full: 'Wednesday, Nov 26' },
  { label: 'Thu', date: 'Nov 27', full: 'Thursday, Nov 27' },
  { label: 'Fri', date: 'Nov 28', full: 'Friday, Nov 28' },
  { label: 'Sat', date: 'Nov 29', full: 'Saturday, Nov 29' },
  { label: 'Sun', date: 'Nov 30', full: 'Sunday, Nov 30' },
];

const HOURS = Array.from({ length: 14 }, (_, i) => i + 8); // 8:00 AM to 9:00 PM

const INITIAL_EVENTS: CalendarEvent[] = [
  {
    id: 'evt-101',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'ALEX',
    assignee: 'BOTH',
    title: 'Golden Retriever Vet Checkup',
    dayIndex: 0,
    startHour: 10,
    durationHours: 1.5,
    visibility: 'SHARED',
    etag: '"00004a1b-0000-0100-0000-6748a1c20000"',
    version: 1,
    location: 'Greenwood Vet Clinic',
  },
  {
    id: 'evt-102',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'SAM',
    assignee: 'SAM',
    title: 'Q4 Azure Architecture Board Review',
    maskedTitle: 'Work Busy (Masked via MS Graph)',
    dayIndex: 1,
    startHour: 11,
    durationHours: 2,
    visibility: 'BUSY_ONLY',
    externalSource: {
      provider: 'MICROSOFT_GRAPH',
      externalEventId: 'ms-graph-9921',
    },
    etag: '"00004a1c-0000-0100-0000-6748a1c50000"',
    version: 2,
  },
  {
    id: 'evt-103',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'SAM',
    assignee: 'SAM',
    title: 'Personal Therapy & Mindfulness',
    dayIndex: 2,
    startHour: 15,
    durationHours: 1,
    visibility: 'PRIVATE',
    etag: '"00004a1d-0000-0100-0000-6748a1c90000"',
    version: 1,
  },
  {
    id: 'evt-104',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'ALEX',
    assignee: 'ALEX',
    title: 'Surprise Tiffany Jewelry Pickup',
    dayIndex: 3,
    startHour: 13,
    durationHours: 1,
    visibility: 'STEALTH',
    etag: '"00004a1e-0000-0100-0000-6748a1d10000"',
    version: 1,
    location: 'Fifth Ave Boutique',
  },
  {
    id: 'evt-105',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'ALEX',
    assignee: 'BOTH',
    title: '5th Anniversary Candlelight Dinner',
    dayIndex: 4,
    startHour: 19,
    durationHours: 2,
    visibility: 'SHARED',
    etag: '"00004a1f-0000-0100-0000-6748a1d40000"',
    version: 3,
    location: 'Osteria Mozza',
    isConflict: true,
  },
  {
    id: 'evt-106',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'SAM',
    assignee: 'SAM',
    title: 'Late Return Flight (BLR → DEL)',
    maskedTitle: 'Work Travel (Masked via MS Graph)',
    dayIndex: 4,
    startHour: 18,
    durationHours: 2,
    visibility: 'BUSY_ONLY',
    externalSource: {
      provider: 'MICROSOFT_GRAPH',
      externalEventId: 'ms-graph-flight-88',
    },
    etag: '"00004a20-0000-0100-0000-6748a1d90000"',
    version: 1,
    isConflict: true,
  },
  {
    id: 'evt-107',
    coupleId: 'cpl-98a7-pair',
    creatorId: 'BOTH',
    assignee: 'BOTH',
    title: 'Farmers Market & Brunch',
    dayIndex: 5,
    startHour: 10,
    durationHours: 2,
    visibility: 'SHARED',
    externalSource: {
      provider: 'GOOGLE',
      externalEventId: 'gcal-5512',
    },
    etag: '"00004a21-0000-0100-0000-6748a1e20000"',
    version: 1,
    location: 'Central Plaza',
  },
];


// UTILITY HELPERS


const formatHour = (hour: number): string => {
  const whole = Math.floor(hour);
  const mins = Math.round((hour - whole) * 60);
  const suffix = whole >= 12 ? 'PM' : 'AM';
  const displayHour = whole > 12 ? whole - 12 : whole === 0 ? 12 : whole;
  return `${displayHour}:${mins === 0 ? '00' : mins.toString().padStart(2, '0')} ${suffix}`;
};

const generateEtag = (version: number): string => {
  const hex = Math.random().toString(16).substring(2, 10);
  return `"0000${hex}-0000-0100-v${version}"`;
};

const getVisibilityMeta = (visibility: VisibilityLevel) => {
  switch (visibility) {
    case 'SHARED':
      return {
        label: 'Shared Couple',
        bg: 'bg-indigo-50/90 hover:bg-indigo-100/90 border-indigo-200/80',
        text: 'text-indigo-950',
        badge: 'bg-indigo-100 text-indigo-700 border-indigo-200',
        dot: 'bg-indigo-500',
        icon: Users,
      };
    case 'BUSY_ONLY':
      return {
        label: 'Busy-Only (Masked)',
        bg: 'bg-amber-50/90 hover:bg-amber-100/90 border-amber-200/80',
        text: 'text-amber-950',
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        dot: 'bg-amber-500',
        icon: Briefcase,
      };
    case 'PRIVATE':
      return {
        label: 'Private (Encrypted)',
        bg: 'bg-slate-100/90 hover:bg-slate-200/80 border-slate-300/80',
        text: 'text-slate-800',
        badge: 'bg-slate-200 text-slate-700 border-slate-300',
        dot: 'bg-slate-500',
        icon: Lock,
      };
    case 'STEALTH':
      return {
        label: 'Stealth Surprise',
        bg: 'bg-rose-50/90 hover:bg-rose-100/90 border-rose-200/80',
        text: 'text-rose-950',
        badge: 'bg-rose-100 text-rose-700 border-rose-200',
        dot: 'bg-rose-500',
        icon: Gift,
      };
  }
};


// MAIN APPLICATION COMPONENT


export default function App() {
  // Core Calendar & Tenant State
  const [events, setEvents] = useState<CalendarEvent[]>(INITIAL_EVENTS);
  const [activePerspective, setActivePerspective] = useState<'ALEX' | 'SAM'>('ALEX');
  const [hideStealth, setHideStealth] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'WEEK' | 'AGENDA'>('WEEK');

  // External Federation Toggles (MS Graph & Google Calendar)
  const [msGraphEnabled, setMsGraphEnabled] = useState<boolean>(true);
  const [maskCorporateTitles, setMaskCorporateTitles] = useState<boolean>(true);
  const [googleCalEnabled, setGoogleCalEnabled] = useState<boolean>(true);

  // AI Copilot & Simulation State
  const [conflictResolved, setConflictResolved] = useState<boolean>(false);
  const [isParsingReceipt, setIsParsingReceipt] = useState<boolean>(false);
  const [receiptParsed, setReceiptParsed] = useState<boolean>(false);
  const [partnerStatus, setPartnerStatus] = useState<string>('Online • Viewing Week');
  const [isSimulatingEdit, setIsSimulatingEdit] = useState<boolean>(false);

  // Optimistic Concurrency Conflict Modal State (HTTP 412 simulation)
  const [concurrencyConflict, setConcurrencyConflict] = useState<{
    eventId: string;
    title: string;
    localVersion: number;
    remoteVersion: number;
    remoteChangeSummary: string;
    newStartHour: number;
  } | null>(null);

  // Create / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [formState, setFormState] = useState<{
    title: string;
    dayIndex: DayIndex;
    startHour: number;
    durationHours: number;
    visibility: VisibilityLevel;
    assignee: PartnerId;
    location: string;
  }>({
    title: '',
    dayIndex: 4,
    startHour: 18,
    durationHours: 1.5,
    visibility: 'SHARED',
    assignee: 'BOTH',
    location: '',
  });

  // Toast Notification Queue
  const [toasts, setToasts] = useState<ToastMessage[]>([
    {
      id: 'init-toast',
      title: 'Azure Web PubSub Connected',
      description: 'Partition /cpl-98a7-pair synced in 14ms via Cosmos DB.',
      type: 'sync',
      timestamp: 'Just now',
    },
  ]);

  const addToast = useCallback(
    (title: string, description: string, type: ToastMessage['type'] = 'sync') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [
        { id, title, description, type, timestamp: 'Just now' },
        ...prev.slice(0, 3),
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    []
  );

  // Filtered Events based on External Sync Toggles & Stealth Mode
  const visibleEvents = useMemo(() => {
    return events.filter((evt) => {
      if (evt.externalSource?.provider === 'MICROSOFT_GRAPH' && !msGraphEnabled) {
        return false;
      }
      if (evt.externalSource?.provider === 'GOOGLE' && !googleCalEnabled) {
        return false;
      }
      if (evt.visibility === 'STEALTH' && hideStealth) {
        return false;
      }
      return true;
    });
  }, [events, msGraphEnabled, googleCalEnabled, hideStealth]);

  
  // INTERACTIVE HANDLERS (Optimistic UI, Web PubSub Simulation, AI Copilot)
  

  const openCreateModal = (dayIndex: DayIndex = 2, startHour: number = 12) => {
    setEditingEvent(null);
    setFormState({
      title: '',
      dayIndex,
      startHour,
      durationHours: 1.5,
      visibility: 'SHARED',
      assignee: 'BOTH',
      location: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (evt: CalendarEvent) => {
    // Prevent editing partner's private encrypted event
    if (evt.visibility === 'PRIVATE' && evt.creatorId !== activePerspective) {
      addToast(
        'Zero-Trust Privacy Guard',
        'End-to-end encrypted PRIVATE events can only be decrypted by their creator.',
        'conflict'
      );
      return;
    }
    setEditingEvent(evt);
    setFormState({
      title: evt.title,
      dayIndex: evt.dayIndex,
      startHour: evt.startHour,
      durationHours: evt.durationHours,
      visibility: evt.visibility,
      assignee: evt.assignee,
      location: evt.location || '',
    });
    setIsModalOpen(true);
  };

  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.title.trim()) return;

    if (editingEvent) {
      const nextVersion = editingEvent.version + 1;
      const updated: CalendarEvent = {
        ...editingEvent,
        title: formState.title.trim(),
        dayIndex: formState.dayIndex,
        startHour: formState.startHour,
        durationHours: formState.durationHours,
        visibility: formState.visibility,
        assignee: formState.assignee,
        location: formState.location.trim() || undefined,
        version: nextVersion,
        etag: generateEtag(nextVersion),
      };

      setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
      addToast(
        'Cosmos DB Upsert Committed',
        `Updated "${updated.title}" (v${nextVersion}) & broadcast via Web PubSub.`,
        'success'
      );
    } else {
      const newEvent: CalendarEvent = {
        id: `evt-${Date.now()}`,
        coupleId: 'cpl-98a7-pair',
        creatorId: activePerspective,
        assignee: formState.assignee,
        title: formState.title.trim(),
        dayIndex: formState.dayIndex,
        startHour: formState.startHour,
        durationHours: formState.durationHours,
        visibility: formState.visibility,
        etag: generateEtag(1),
        version: 1,
        location: formState.location.trim() || undefined,
      };

      setEvents((prev) => [...prev, newEvent]);
      addToast(
        'Event Synced to Partner',
        `Created "${newEvent.title}" in partition /cpl-98a7-pair (2.4 RUs).`,
        'sync'
      );
    }

    setIsModalOpen(false);
  };

  const handleDeleteEvent = (id: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
    setIsModalOpen(false);
    addToast(
      'Event Deleted',
      'Tombstone delta broadcast to partner via Azure Web PubSub.',
      'sync'
    );
  };

  // Simulate Partner Real-Time Edit + HTTP 412 Optimistic Concurrency Conflict
  const handleSimulatePartnerEdit = () => {
    if (isSimulatingEdit) return;
    setIsSimulatingEdit(true);
    setPartnerStatus('Sam is editing Friday Dinner...');

    setTimeout(() => {
      const targetEvent = events.find((e) => e.id === 'evt-105') || events[0];
      if (!targetEvent) {
        setIsSimulatingEdit(false);
        return;
      }

      const bumpedVersion = targetEvent.version + 1;
      const newHour = targetEvent.startHour === 19 ? 20.5 : 19;

      // Update event in state as if Sam committed to Cosmos DB first
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === targetEvent.id
            ? {
                ...ev,
                startHour: newHour,
                version: bumpedVersion,
                etag: generateEtag(bumpedVersion),
                location: 'Osteria Mozza (Rooftop Terrace)',
              }
            : ev
        )
      );

      // Trigger HTTP 412 Precondition Failed Optimistic Concurrency Demo
      setConcurrencyConflict({
        eventId: targetEvent.id,
        title: targetEvent.title,
        localVersion: targetEvent.version,
        remoteVersion: bumpedVersion,
        remoteChangeSummary: `Sam moved "${targetEvent.title}" to ${formatHour(newHour)} & updated table note.`,
        newStartHour: newHour,
      });

      addToast(
        'HTTP 412 Optimistic Concurrency Alert',
        `Stale _etag detected on ${targetEvent.id}. Partner committed v${bumpedVersion}.`,
        'conflict'
      );

      setPartnerStatus('Online • Viewing Week');
      setIsSimulatingEdit(false);
    }, 900);
  };

  // AI Copilot: 1-Click Conflict Resolution
  const handleResolveConflictWithAI = () => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id === 'evt-105') {
          const nextVer = ev.version + 1;
          return {
            ...ev,
            dayIndex: 5, // Move Anniversary Dinner to Saturday
            startHour: 20, // 8:00 PM
            isConflict: false,
            version: nextVer,
            etag: generateEtag(nextVer),
            location: 'Osteria Mozza (VIP Reservation Confirmed)',
          };
        }
        if (ev.id === 'evt-106') {
          return { ...ev, isConflict: false };
        }
        return ev;
      })
    );

    setConflictResolved(true);
    addToast(
      'Azure OpenAI Agent Executed',
      'Rescheduled Anniversary Dinner to Sat 8:00 PM to clear Sam’s flight delay.',
      'ai'
    );
  };

  // AI Copilot: Simulated Document Intelligence Flight/Receipt Parser
  const handleSimulateReceiptParse = () => {
    if (isParsingReceipt || receiptParsed) return;
    setIsParsingReceipt(true);

    setTimeout(() => {
      const parsedEvent: CalendarEvent = {
        id: `evt-ai-${Date.now()}`,
        coupleId: 'cpl-98a7-pair',
        creatorId: 'ALEX',
        assignee: 'BOTH',
        title: 'IndiGo 6E-204 Weekend Getaway Flight',
        dayIndex: 6, // Sunday
        startHour: 14,
        durationHours: 2.5,
        visibility: 'SHARED',
        etag: generateEtag(1),
        version: 1,
        location: 'Terminal 2 • PNR #XK92LM',
      };

      setEvents((prev) => [...prev, parsedEvent]);
      setIsParsingReceipt(false);
      setReceiptParsed(true);
      addToast(
        'Azure Document Intelligence',
        'Extracted flight PNR #XK92LM from receipt PDF & added to Sunday.',
        'ai'
      );
    }, 1100);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* =====================================================================
          1. TOP ENTERPRISE HEADER
         ===================================================================== */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 lg:px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Live Azure Web PubSub Status */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-rose-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
                <Heart className="w-5 h-5 fill-white/90" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent">
                    PairSync
                  </h1>
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="font-medium text-slate-700">Alex &amp; Sam</span>
                  <span>•</span>
                  <span className="text-emerald-700 font-medium flex items-center gap-1">
                    <Wifi className="w-3 h-3" />
                    Live Synced via Azure Web PubSub
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Controls: Perspective Switcher, Stealth Toggle, Live Edit Simulator */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Active Perspective Switcher (Test Zero-Trust Privacy) */}
            <div className="hidden md:flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70 text-xs">
              <span className="px-2 text-slate-500 font-medium">Viewing as:</span>
              <button
                onClick={() => setActivePerspective('ALEX')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                  activePerspective === 'ALEX'
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Alex
              </button>
              <button
                onClick={() => setActivePerspective('SAM')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                  activePerspective === 'SAM'
                    ? 'bg-white text-rose-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sam
              </button>
            </div>

            {/* Stealth Mode Toggle */}
            <button
              onClick={() => {
                setHideStealth((prev) => !prev);
                addToast(
                  !hideStealth ? 'Stealth Shield Enabled' : 'Stealth Vault Unlocked',
                  !hideStealth
                    ? 'Surprise events are now hidden from shared grid.'
                    : 'Displaying E2E encrypted surprise events.',
                  'sync'
                );
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                hideStealth
                  ? 'bg-slate-900 text-white border-slate-800 shadow-sm hover:bg-slate-800'
                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
              }`}
              title="Toggle visibility of E2E encrypted Stealth surprise events"
            >
              {hideStealth ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-rose-400" />
                  <span>Hide Stealth Events: ON</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-rose-600" />
                  <span>Stealth Events Visible</span>
                </>
              )}
            </button>

            {/* Simulate Partner Live Edit (Web PubSub + HTTP 412 Optimistic Concurrency) */}
            <button
              onClick={handleSimulatePartnerEdit}
              disabled={isSimulatingEdit}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSimulatingEdit ? 'animate-spin' : ''}`} />
              <span>
                {isSimulatingEdit ? 'Receiving Frame...' : 'Simulate Partner Live Edit'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          MAIN WORKSPACE: LEFT SIDEBAR + INTERACTIVE CALENDAR GRID
         ===================================================================== */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 lg:p-6">
        {/* ===================================================================
            2. LEFT SIDEBAR (Partners, External Graph Sync, AI Copilot)
           =================================================================== */}
        <aside className="lg:col-span-3 space-y-5">
          {/* Partner Presence Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Household Presence
              </h2>
              <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                PK: /cpl-98a7
              </span>
            </div>

            <div className="space-y-3">
              {/* Partner 1: Alex */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-100/80">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center">
                      A
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      Alex Rivera
                      {activePerspective === 'ALEX' && (
                        <span className="text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.2 rounded font-medium">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-emerald-700 font-medium">
                      Online • Active Session
                    </div>
                  </div>
                </div>
              </div>

              {/* Partner 2: Sam */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/50 border border-rose-100/80">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-9 h-9 rounded-full bg-rose-500 text-white font-bold text-sm flex items-center justify-center">
                      S
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      Sam Kapoor
                      {activePerspective === 'SAM' && (
                        <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded font-medium">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 font-medium">{partnerStatus}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* External Calendar Federation (MS Graph & Google) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                External Calendar Federation
              </h2>
              <Shield className="w-4 h-4 text-indigo-500" />
            </div>

            {/* Microsoft Graph / Outlook */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                    M
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800">Microsoft Graph</div>
                    <div className="text-[11px] text-slate-500">Outlook Work Webhook</div>
                  </div>
                </div>
                <button
                  onClick={() => setMsGraphEnabled((v) => !v)}
                  className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                    msGraphEnabled ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <div
                    className={`w-4.5 h-4.5 rounded-full bg-white shadow-sm transition-transform ${
                      msGraphEnabled ? 'translate-x-4.5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Privacy Masking Sub-toggle */}
              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-600">
                  Mask Corporate Titles as &ldquo;Work Busy&rdquo;
                </span>
                <button
                  onClick={() => setMaskCorporateTitles((v) => !v)}
                  disabled={!msGraphEnabled}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                    maskCorporateTitles && msGraphEnabled
                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {maskCorporateTitles ? 'MASKED' : 'RAW'}
                </button>
              </div>
            </div>

            {/* Google Calendar */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                  G
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">Google Calendar</div>
                  <div className="text-[11px] text-slate-500">Personal &amp; Family Sync</div>
                </div>
              </div>
              <button
                onClick={() => setGoogleCalEnabled((v) => !v)}
                className={`w-10 h-5.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                  googleCalEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-4.5 h-4.5 rounded-full bg-white shadow-sm transition-transform ${
                    googleCalEnabled ? 'translate-x-4.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* AI Logistics & Conflict Copilot (Azure OpenAI) */}
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 shadow-lg border border-indigo-500/30 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/30">
                  <Sparkles className="w-4 h-4 text-indigo-300" />
                </div>
                <div>
                  <h2 className="text-xs font-bold tracking-wide text-indigo-100">
                    AI Logistics Copilot
                  </h2>
                  <p className="text-[10px] text-indigo-300/80">Azure OpenAI GPT-4o Agent</p>
                </div>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Active
              </span>
            </div>

            {/* Smart Conflict Card */}
            {!conflictResolved ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-100 leading-relaxed">
                    <span className="font-bold text-amber-300">Schedule Overlap Detected:</span>{' '}
                    Sam&apos;s Friday return flight (6:00 PM) overlaps with{' '}
                    <span className="underline decoration-amber-400/60">
                      5th Anniversary Dinner
                    </span>{' '}
                    (7:00 PM).
                  </div>
                </div>
                <button
                  onClick={handleResolveConflictWithAI}
                  className="w-full py-2 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>1-Click Fix: Move Dinner to Sat 8 PM</span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-100 leading-relaxed">
                  <span className="font-bold text-emerald-300">Zero Conflicts:</span> Anniversary
                  Dinner moved to Saturday 8:00 PM. Restaurant &amp; partner notified.
                </div>
              </div>
            )}

            {/* Multimodal Receipt / Flight Screenshot Parser */}
            <div className="pt-1">
              <button
                onClick={handleSimulateReceiptParse}
                disabled={isParsingReceipt || receiptParsed}
                className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-indigo-100 flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-indigo-300" />
                <span>
                  {isParsingReceipt
                    ? 'Azure Document AI Parsing...'
                    : receiptParsed
                    ? 'Flight Receipt Parsed & Added ✓'
                    : 'Parse Flight / Receipt Screenshot'}
                </span>
              </button>
            </div>
          </div>
        </aside>

        {/* ===================================================================
            3. MAIN INTERACTIVE CALENDAR GRID (WEEKLY & AGENDA VIEWS)
           =================================================================== */}
        <main className="lg:col-span-9 flex flex-col bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          {/* Calendar Toolbar */}
          <div className="p-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">Nov 24 – Nov 30, 2026</h2>
              </div>
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-200/70 text-slate-700">
                {visibleEvents.length} Events Synced
              </span>
            </div>

            {/* Visibility Legend Pills */}
            <div className="hidden xl:flex items-center gap-2 text-[11px] font-medium">
              <span className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/60">
                <span className="w-2 h-2 rounded-full bg-indigo-500" /> Shared
              </span>
              <span className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200/60">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Busy-Only
              </span>
              <span className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-300/60">
                <span className="w-2 h-2 rounded-full bg-slate-500" /> Private
              </span>
              <span className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200/60">
                <span className="w-2 h-2 rounded-full bg-rose-500" /> Stealth
              </span>
            </div>

            {/* View Toggle & New Event CTA */}
            <div className="flex items-center gap-2.5">
              <div className="flex bg-slate-200/70 p-1 rounded-xl text-xs font-semibold">
                <button
                  onClick={() => setViewMode('WEEK')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'WEEK'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Week Grid
                </button>
                <button
                  onClick={() => setViewMode('AGENDA')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'AGENDA'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Agenda
                </button>
              </div>

              <button
                onClick={() => openCreateModal(2, 13)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Event</span>
              </button>
            </div>
          </div>

          {/* VIEW 1: INTERACTIVE WEEKLY TIME GRID */}
          {viewMode === 'WEEK' ? (
            <div className="flex-1 overflow-x-auto">
              <div className="min-w-[860px]">
                {/* Day Headers */}
                <div className="grid grid-cols-8 border-b border-slate-200/80 bg-slate-50/80">
                  <div className="p-3 text-center text-[11px] font-semibold text-slate-400 border-r border-slate-200/70">
                    IST / UTC+5:30
                  </div>
                  {DAYS.map((day, idx) => {
                    const isFriday = idx === 4;
                    return (
                      <div
                        key={day.label}
                        className={`p-3 text-center border-r last:border-r-0 border-slate-200/70 ${
                          isFriday ? 'bg-indigo-50/40' : ''
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-500 uppercase">
                          {day.label}
                        </div>
                        <div
                          className={`text-sm font-extrabold mt-0.5 ${
                            isFriday ? 'text-indigo-600' : 'text-slate-800'
                          }`}
                        >
                          {day.date}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Time Slots Grid */}
                <div className="relative grid grid-cols-8 divide-x divide-slate-200/60">
                  {/* Hour Labels Column */}
                  <div className="divide-y divide-slate-100 bg-slate-50/30">
                    {HOURS.map((hour) => (
                      <div
                        key={hour}
                        className="h-16 px-2 py-1 text-right text-[11px] font-medium text-slate-400"
                      >
                        {formatHour(hour)}
                      </div>
                    ))}
                  </div>

                  {/* 7 Day Columns */}
                  {DAYS.map((day, dayIdx) => {
                    const dayEvents = visibleEvents.filter((e) => e.dayIndex === dayIdx);
                    return (
                      <div key={day.label} className="relative divide-y divide-slate-100">
                        {/* Clickable Empty Hourly Cells */}
                        {HOURS.map((hour) => (
                          <div
                            key={hour}
                            onClick={() => openCreateModal(dayIdx as DayIndex, hour)}
                            className="h-16 hover:bg-indigo-50/40 transition-colors cursor-pointer group relative"
                            title={`Click to schedule on ${day.label} at ${formatHour(hour)}`}
                          >
                            <span className="opacity-0 group-hover:opacity-100 absolute inset-0 flex items-center justify-center text-[10px] font-semibold text-indigo-500 pointer-events-none">
                              + Add
                            </span>
                          </div>
                        ))}

                        {/* Positioned Event Cards */}
                        {dayEvents.map((evt) => {
                          const topOffset = (evt.startHour - 8) * 64; // 64px per hour (h-16)
                          const heightPx = Math.max(evt.durationHours * 64 - 4, 44);
                          const meta = getVisibilityMeta(evt.visibility);
                          const IconComp = meta.icon;

                          // Privacy & Masking Logic
                          const isLockedPrivate =
                            evt.visibility === 'PRIVATE' && evt.creatorId !== activePerspective;
                          const displayTitle = isLockedPrivate
                            ? 'Private Focus Block (Encrypted)'
                            : evt.visibility === 'BUSY_ONLY' && maskCorporateTitles
                            ? evt.maskedTitle || 'Work Busy (Masked)'
                            : evt.title;

                          return (
                            <div
                              key={evt.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(evt);
                              }}
                              style={{
                                top: `${topOffset + 2}px`,
                                height: `${heightPx}px`,
                              }}
                              className={`absolute left-1 right-1 rounded-xl border p-2 shadow-sm transition-all cursor-pointer overflow-hidden flex flex-col justify-between ${
                                meta.bg
                              } ${
                                evt.isConflict
                                  ? 'ring-2 ring-amber-500 ring-offset-1'
                                  : 'hover:shadow-md'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[9px] font-bold border ${meta.badge}`}
                                  >
                                    <IconComp className="w-2.5 h-2.5" />
                                    {evt.visibility === 'STEALTH'
                                      ? 'STEALTH'
                                      : evt.assignee === 'BOTH'
                                      ? 'BOTH'
                                      : evt.assignee}
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-400">
                                    v{evt.version}
                                  </span>
                                </div>

                                <div
                                  className={`text-xs font-bold leading-snug mt-1 line-clamp-2 ${
                                    meta.text
                                  } ${isLockedPrivate ? 'blur-[2px] select-none' : ''}`}
                                >
                                  {displayTitle}
                                </div>
                              </div>

                              <div className="flex items-center justify-between text-[10px] text-slate-500 font-medium">
                                <span>{formatHour(evt.startHour)}</span>
                                {evt.isConflict && (
                                  <span className="text-amber-700 font-bold flex items-center gap-0.5">
                                    <AlertTriangle className="w-3 h-3" /> Conflict
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* VIEW 2: CHRONOLOGICAL AGENDA VIEW */
            <div className="p-5 space-y-4 overflow-y-auto max-h-[760px]">
              {DAYS.map((day, idx) => {
                const dayEvents = visibleEvents
                  .filter((e) => e.dayIndex === idx)
                  .sort((a, b) => a.startHour - b.startHour);

                return (
                  <div
                    key={day.label}
                    className="rounded-xl border border-slate-200/80 overflow-hidden"
                  >
                    <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200/70 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{day.full}</span>
                      <button
                        onClick={() => openCreateModal(idx as DayIndex, 12)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Slot
                      </button>
                    </div>

                    {dayEvents.length === 0 ? (
                      <div className="p-4 text-xs text-slate-400 italic">
                        Open schedule — mutual free window available.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {dayEvents.map((evt) => {
                          const meta = getVisibilityMeta(evt.visibility);
                          const IconComp = meta.icon;
                          const isLockedPrivate =
                            evt.visibility === 'PRIVATE' && evt.creatorId !== activePerspective;
                          const displayTitle = isLockedPrivate
                            ? 'Private Focus Block (End-to-End Encrypted)'
                            : evt.visibility === 'BUSY_ONLY' && maskCorporateTitles
                            ? evt.maskedTitle || 'Work Busy (Masked)'
                            : evt.title;

                          return (
                            <div
                              key={evt.id}
                              onClick={() => openEditModal(evt)}
                              className="p-3.5 hover:bg-slate-50 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="flex items-center gap-3.5">
                                <div className="text-xs font-bold text-slate-600 w-28">
                                  {formatHour(evt.startHour)} –{' '}
                                  {formatHour(evt.startHour + evt.durationHours)}
                                </div>
                                <span className={`w-2.5 h-2.5 rounded-full ${meta.dot}`} />
                                <div>
                                  <div
                                    className={`text-sm font-bold text-slate-900 ${
                                      isLockedPrivate ? 'blur-[3px] select-none' : ''
                                    }`}
                                  >
                                    {displayTitle}
                                  </div>
                                  {evt.location && !isLockedPrivate && (
                                    <div className="text-xs text-slate-500 mt-0.5">
                                      {evt.location}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${meta.badge}`}
                                >
                                  <IconComp className="w-3.5 h-3.5" />
                                  {meta.label}
                                </span>
                                <span className="text-[11px] font-mono text-slate-400 bg-slate-100 px-2 py-1 rounded">
                                  _etag v{evt.version}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* =====================================================================
          4. CREATE / EDIT EVENT MODAL (WITH OPTIMISTIC CONCURRENCY _etag)
         ===================================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingEvent ? 'Edit Household Event' : 'Create Synchronized Event'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingEvent
                    ? `Cosmos DB Optimistic Concurrency • Version ${editingEvent.version}`
                    : 'Broadcasts immediately to partner via Azure Web PubSub'}
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="p-5 space-y-4">
              {/* Event Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Event Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Couples Cooking Class, Pediatrician, Flight..."
                  value={formState.title}
                  onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>

              {/* Day & Time Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Day</label>
                  <select
                    value={formState.dayIndex}
                    onChange={(e) =>
                      setFormState({ ...formState, dayIndex: Number(e.target.value) as DayIndex })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {DAYS.map((d, idx) => (
                      <option key={d.label} value={idx}>
                        {d.label} ({d.date})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Start Time
                  </label>
                  <select
                    value={formState.startHour}
                    onChange={(e) =>
                      setFormState({ ...formState, startHour: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {HOURS.map((h) => (
                      <option key={h} value={h}>
                        {formatHour(h)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Duration</label>
                  <select
                    value={formState.durationHours}
                    onChange={(e) =>
                      setFormState({ ...formState, durationHours: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value={1}>1 Hour</option>
                    <option value={1.5}>1.5 Hours</option>
                    <option value={2}>2 Hours</option>
                    <option value={3}>3 Hours</option>
                  </select>
                </div>
              </div>

              {/* Dual-Context Privacy Tier Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Dual-Context Privacy Tier
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'SHARED',
                        title: 'Shared Couple',
                        desc: 'Full details visible to both',
                        icon: Users,
                      },
                      {
                        id: 'BUSY_ONLY',
                        title: 'Busy-Only',
                        desc: 'Blocks slot, masks title',
                        icon: Briefcase,
                      },
                      {
                        id: 'PRIVATE',
                        title: 'Private (E2E)',
                        desc: 'Blurred for partner',
                        icon: Lock,
                      },
                      {
                        id: 'STEALTH',
                        title: 'Stealth Surprise',
                        desc: 'Hidden when shield is ON',
                        icon: Gift,
                      },
                    ] as const
                  ).map((tier) => {
                    const Icon = tier.icon;
                    const selected = formState.visibility === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => setFormState({ ...formState, visibility: tier.id })}
                        className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Icon className="w-3.5 h-3.5 text-indigo-600" />
                          <span>{tier.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{tier.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Partner Assignment & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Assigned Partner
                  </label>
                  <select
                    value={formState.assignee}
                    onChange={(e) =>
                      setFormState({ ...formState, assignee: e.target.value as PartnerId })
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="BOTH">Both (Alex &amp; Sam)</option>
                    <option value="ALEX">Alex Only</option>
                    <option value="SAM">Sam Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Location / Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Optional venue or link"
                    value={formState.location}
                    onChange={(e) => setFormState({ ...formState, location: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Cosmos DB _etag Metadata Pill */}
              {editingEvent && (
                <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-600">
                  <span>Cosmos _etag: {editingEvent.etag}</span>
                  <span className="font-bold text-indigo-600">v{editingEvent.version}</span>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-between gap-3">
                {editingEvent ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(editingEvent.id)}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm cursor-pointer"
                  >
                    {editingEvent ? 'Commit Update' : 'Create & Sync'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          HTTP 412 OPTIMISTIC CONCURRENCY CONFLICT RESOLUTION MODAL
         ===================================================================== */}
      {concurrencyConflict && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-amber-300 shadow-2xl overflow-hidden">
            <div className="bg-amber-50 px-5 py-4 border-b border-amber-200 flex items-center gap-3">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-700">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  HTTP 412 Precondition Failed
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Optimistic Concurrency Conflict Detected
                </h3>
              </div>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Your partner committed a newer revision (<span className="font-mono font-bold text-slate-900">v{concurrencyConflict.remoteVersion}</span>) to Azure Cosmos DB while your local state held <span className="font-mono font-bold text-slate-900">v{concurrencyConflict.localVersion}</span>.
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-medium text-slate-800">
                {concurrencyConflict.remoteChangeSummary}
              </div>
              <p className="text-slate-500">
                Silent overwrites were prevented using Cosmos DB <code className="text-indigo-600">_etag</code> validation.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => {
                  setConcurrencyConflict(null);
                  addToast(
                    'Accepted Partner Revision',
                    `Merged v${concurrencyConflict.remoteVersion} cleanly into local TanStack cache.`,
                    'success'
                  );
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Accept Partner&apos;s Update (v{concurrencyConflict.remoteVersion})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          5. REAL-TIME TELEMETRY & AZURE SYNC TOAST NOTIFICATIONS
         ===================================================================== */}
      <div className="fixed bottom-4 right-4 z-40 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => {
          const borderStyle =
            toast.type === 'conflict'
              ? 'border-amber-300 bg-amber-50/95'
              : toast.type === 'ai'
              ? 'border-indigo-300 bg-indigo-950 text-white'
              : 'border-slate-200 bg-white/95';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-xl border p-3.5 shadow-lg backdrop-blur-md transition-all flex items-start gap-3 ${borderStyle}`}
            >
              <div className="mt-0.5">
                {toast.type === 'conflict' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                ) : toast.type === 'ai' ? (
                  <Sparkles className="w-4 h-4 text-indigo-300" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div
                  className={`text-xs font-bold ${
                    toast.type === 'ai' ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {toast.title}
                </div>
                <div
                  className={`text-[11px] mt-0.5 leading-snug ${
                    toast.type === 'ai' ? 'text-indigo-200' : 'text-slate-600'
                  }`}
                >
                  {toast.description}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}