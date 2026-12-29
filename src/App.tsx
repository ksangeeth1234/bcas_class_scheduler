/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signOut } from 'firebase/auth';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import {
  ResolvedUserAccess,
  fetchAllCampusData,
  mergeClassroomsWithAll,
  mergeLecturersWithCustom,
  resolveUserAccess,
} from './lib/firestoreService';
import {
  AppView,
  ClassroomSettingDoc,
  CustomClassroomDoc,
  CustomLecturerDoc,
  ScheduleDoc,
  ScheduleHistoryDoc,
  SubjectDoc,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { ClassTrackerView } from './components/ClassTrackerView';
import { TimetableView } from './components/TimetableView';
import { AllSchedulesView } from './components/AllSchedulesView';
import { LobbyDisplayView } from './components/LobbyDisplayView';
import { HallsAvailabilityView } from './components/HallsAvailabilityView';
import { HallForecastView } from './components/HallForecastView';
import { LecturerSlotFinderView } from './components/LecturerSlotFinderView';
import { AutoSchedulerView } from './components/AutoSchedulerView';
import { TimetableImportView } from './components/TimetableImportView';
import { RescheduleHistoryView } from './components/RescheduleHistoryView';
import { ReportsView } from './components/ReportsView';
import { UtilizationReportView } from './components/UtilizationReportView';
import { BackupRestoreView } from './components/BackupRestoreView';
import { StaffDirectoryView } from './components/StaffDirectoryView';
import { UserManualView } from './components/UserManualView';
import { SitemapView } from './components/SitemapView';
import { ScheduleFormModal, ScheduleModalMode } from './components/ScheduleFormModal';
import { SmartFullscreenLoader, WorkspaceSkeleton } from './components/SmartLoader';
import { UserRolesModal } from './components/UserRolesModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MobileInstallBanner } from './components/PWAInstallButton';

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

const DEFAULT_ACCESS: ResolvedUserAccess = {
  role: 'viewer',
  canEdit: false,
  canViewAll: false,
  isOwnerAdmin: false,
};

function SchedulerWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<ResolvedUserAccess>(DEFAULT_ACCESS);
  const [resolvingAccess, setResolvingAccess] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('dashboard');

  const [schedules, setSchedules] = useState<ScheduleDoc[]>([]);
  const [subjects, setSubjects] = useState<SubjectDoc[]>([]);
  const [roomSettings, setRoomSettings] = useState<ClassroomSettingDoc[]>([]);
  const [customLecturers, setCustomLecturers] = useState<CustomLecturerDoc[]>([]);
  const [customClassrooms, setCustomClassrooms] = useState<CustomClassroomDoc[]>([]);
  const [history, setHistory] = useState<ScheduleHistoryDoc[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ScheduleModalMode>('add');
  const [modalSchedule, setModalSchedule] = useState<ScheduleDoc | null>(null);
  const [modalPrefill, setModalPrefill] = useState<{
    date?: string;
    slotId?: string;
    classroomId?: string;
    lecturerId?: string;
  }>({});
  const [rolesModalOpen, setRolesModalOpen] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspace = useCallback(
    async (currentUser: User, explicitAccess?: ResolvedUserAccess) => {
      setLoadingData(true);
      try {
        const effective =
          explicitAccess ??
          (await resolveUserAccess(
            currentUser.uid,
            currentUser.email,
            currentUser.emailVerified
          ));
        setAccess(effective);
        if (!effective.canEdit) {
          setActiveView((prev) =>
            prev === 'auto-scheduler' ||
            prev === 'import-timetable' ||
            prev === 'reports' ||
            prev === 'utilization' ||
            prev === 'reschedules' ||
            prev === 'backup'
              ? 'dashboard'
              : prev
          );
        }

        const data = await fetchAllCampusData(
          currentUser.uid,
          currentUser.email,
          currentUser.emailVerified,
          effective.canViewAll
        );
        setSchedules(data.schedules);
        setSubjects(data.subjects);
        setRoomSettings(data.roomSettings);
        setCustomLecturers(data.customLecturers);
        setCustomClassrooms(data.customClassrooms);
        setHistory(data.history);
        setHasLoadedOnce(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load schedules from Firebase.';
        showToast(
          msg.startsWith('{')
            ? 'Permission or connection error loading Firestore. If this is a new account, ask your administrator to assign a role.'
            : msg,
          'error'
        );
        setHasLoadedOnce(true);
      } finally {
        setLoadingData(false);
        setResolvingAccess(false);
      }
    },
    [showToast]
  );

  const refreshData = useCallback(async () => {
    if (!user) return;
    await loadWorkspace(user, access);
  }, [user, access, loadWorkspace]);

  useEffect(() => {
    if (authReady && user) {
      setResolvingAccess(true);
      setHasLoadedOnce(false);
      void loadWorkspace(user);
    } else if (authReady && !user) {
      setAccess(DEFAULT_ACCESS);
      setSchedules([]);
      setSubjects([]);
      setRoomSettings([]);
      setCustomLecturers([]);
      setCustomClassrooms([]);
      setHistory([]);
      setHasLoadedOnce(false);
      setResolvingAccess(false);
      setModalOpen(false);
      setRolesModalOpen(false);
    }
  }, [authReady, user, loadWorkspace]);

  const lecturers = useMemo(
    () => mergeLecturersWithCustom(customLecturers),
    [customLecturers]
  );

  const classrooms = useMemo(
    () => mergeClassroomsWithAll(roomSettings, customClassrooms),
    [roomSettings, customClassrooms]
  );

  const openNewSchedule = (prefill?: {
    date?: string;
    slotId?: string;
    classroomId?: string;
    lecturerId?: string;
  }) => {
    if (!access.canEdit) {
      showToast('You have View-Only access and cannot add schedules.', 'error');
      return;
    }
    setModalMode('add');
    setModalSchedule(null);
    setModalPrefill(prefill ?? {});
    setModalOpen(true);
  };

  const openEditSchedule = (sch: ScheduleDoc) => {
    if (!access.canEdit) return;
    setModalMode('edit');
    setModalSchedule(sch);
    setModalPrefill({});
    setModalOpen(true);
  };

  const openReschedule = (sch: ScheduleDoc) => {
    if (!access.canEdit) return;
    setModalMode('reschedule');
    setModalSchedule(sch);
    setModalPrefill({});
    setModalOpen(true);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <SmartFullscreenLoader
        dark
        messages={[
          'Initializing BCAS Campus Engine...',
          'Establishing secure connection...',
          'Preparing scheduling workspace...',
        ]}
      />
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (resolvingAccess && !hasLoadedOnce) {
    return (
      <SmartFullscreenLoader
        messages={[
          'Verifying account permissions...',
          'Loading department color maps...',
          'Syncing live hall capacities...',
          'Preparing your campus view...',
        ]}
      />
    );
  }

  return (
    <Layout
      activeView={activeView}
      onNavigate={setActiveView}
      onNewSchedule={() => openNewSchedule()}
      onRefresh={() => void refreshData()}
      refreshing={loadingData}
      user={user}
      role={access.role}
      canEdit={access.canEdit}
      isOwnerAdmin={access.isOwnerAdmin}
      onOpenRoles={() => setRolesModalOpen(true)}
      onSignOut={() => void handleSignOut()}
    >
      {toast && (
        <div
          className={`mb-5 px-4 py-3 rounded-lg border flex items-center justify-between gap-3 text-xs font-medium ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 hover:opacity-70"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!hasLoadedOnce ? (
        <WorkspaceSkeleton />
      ) : (
        <>
          {activeView === 'dashboard' && (
            <DashboardView
              schedules={schedules}
              lecturers={lecturers}
              classrooms={classrooms}
              canEdit={access.canEdit}
              onNavigate={setActiveView}
              onNewSchedule={openNewSchedule}
              onEditSchedule={openEditSchedule}
            />
          )}

          {activeView === 'tracker' && (
            <ClassTrackerView
              uid={user.uid}
              schedules={schedules}
              classrooms={classrooms}
              canEdit={access.canEdit}
              onRefresh={refreshData}
              onNewSchedule={openNewSchedule}
              onToast={showToast}
            />
          )}

          {activeView === 'timetable' && (
            <TimetableView
              schedules={schedules}
              history={history}
              classrooms={classrooms}
              canEdit={access.canEdit}
              onEdit={openEditSchedule}
              onReschedule={openReschedule}
              onNewAtSlot={(date, slotId, classroomId) => openNewSchedule({ date, slotId, classroomId })}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'schedules' && (
            <AllSchedulesView
              schedules={schedules}
              lecturers={lecturers}
              classrooms={classrooms}
              canEdit={access.canEdit}
              onEdit={openEditSchedule}
              onReschedule={openReschedule}
              onNewSchedule={() => openNewSchedule()}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'display' && (
            <LobbyDisplayView
              schedules={schedules}
              classrooms={classrooms}
              onRefresh={refreshData}
              refreshing={loadingData}
            />
          )}

          {activeView === 'halls' && (
            <HallsAvailabilityView
              uid={user.uid}
              classrooms={classrooms}
              roomSettings={roomSettings}
              schedules={schedules}
              canEdit={access.canEdit}
              onBookHall={(classroomId, date, slotId) =>
                openNewSchedule({ classroomId, date, slotId })
              }
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'hall-forecast' && (
            <HallForecastView
              classrooms={classrooms}
              schedules={schedules}
            />
          )}

          {activeView === 'lecturer-finder' && (
            <LecturerSlotFinderView
              lecturers={lecturers}
              schedules={schedules}
              canEdit={access.canEdit}
              onBookSlot={(lecturerId, date, slotId) =>
                openNewSchedule({ lecturerId, date, slotId })
              }
            />
          )}

          {activeView === 'auto-scheduler' && access.canEdit && (
            <AutoSchedulerView
              uid={user.uid}
              schedules={schedules}
              lecturers={lecturers}
              classrooms={classrooms}
              onSaved={async (msg) => {
                await refreshData();
                showToast(msg, 'success');
                setActiveView('timetable');
              }}
            />
          )}

          {activeView === 'import-timetable' && access.canEdit && (
            <TimetableImportView
              uid={user.uid}
              schedules={schedules}
              lecturers={lecturers}
              classrooms={classrooms}
              subjects={subjects}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'reschedules' && access.canEdit && (
            <RescheduleHistoryView
              schedules={schedules}
              history={history}
              onEdit={openEditSchedule}
              onReschedule={openReschedule}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'reports' && access.canEdit && (
            <ReportsView
              schedules={schedules}
              history={history}
              lecturers={lecturers}
              classrooms={classrooms}
              onToast={showToast}
            />
          )}

          {activeView === 'utilization' && access.canEdit && (
            <UtilizationReportView
              schedules={schedules}
              lecturers={lecturers}
              onToast={showToast}
            />
          )}

          {activeView === 'backup' && access.canEdit && (
            <BackupRestoreView
              adminUid={user.uid}
              adminLabel={user.displayName || user.email || 'Administrator'}
              schedules={schedules}
              history={history}
              subjects={subjects}
              customLecturers={customLecturers}
              customClassrooms={customClassrooms}
              roomSettings={roomSettings}
              onRefresh={refreshData}
              onToast={showToast}
            />
          )}

          {activeView === 'staff' && (
            <StaffDirectoryView
              lecturers={lecturers}
              schedules={schedules}
              canEdit={access.canEdit}
              onScheduleForLecturer={(lecturerId) => openNewSchedule({ lecturerId })}
            />
          )}

          {activeView === 'user-manual' && (
            <UserManualView
              canEdit={access.canEdit}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'sitemap' && (
            <SitemapView
              canEdit={access.canEdit}
              onNavigate={setActiveView}
            />
          )}
        </>
      )}

      {access.canEdit && (
        <ScheduleFormModal
          open={modalOpen}
          mode={modalMode}
          initialSchedule={modalSchedule}
          prefill={modalPrefill}
          uid={user.uid}
          schedules={schedules}
          lecturers={lecturers}
          classrooms={classrooms}
          subjects={subjects}
          onClose={() => setModalOpen(false)}
          onSaved={async (msg) => {
            await refreshData();
            showToast(msg, 'success');
          }}
          onDirectoryUpdated={refreshData}
        />
      )}

      {access.isOwnerAdmin && (
        <UserRolesModal
          open={rolesModalOpen}
          adminUid={user.uid}
          onClose={() => setRolesModalOpen(false)}
          onToast={showToast}
        />
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SchedulerWorkspace />
      <MobileInstallBanner />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
