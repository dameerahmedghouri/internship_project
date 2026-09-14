import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Activity, 
  Terminal, 
  AlertTriangle, 
  Sliders, 
  Zap, 
  Settings, 
  ArrowLeft,
  RefreshCw,
  X,
  CheckCircle2,
  KeyRound
} from 'lucide-react';
import ProtectedLayout from '../components/ProtectedLayout';
import OverviewTab from '../components/project/tabs/OverviewTab';
import EventConfigTab from '../components/project/tabs/EventConfigTab';
import SimulatorTab from '../components/project/tabs/SimulatorTab';
import LiveLogsTab from '../components/project/tabs/LiveLogsTab';
import DLQTab from '../components/project/tabs/DLQTab';
import SettingsTab from '../components/project/tabs/SettingsTab';

import { useProjectStore } from '@/store/useProjectStore';
import apiClient from '@/api/client';
import { API_ENDPOINTS } from '@/utils/constants';

export default function ProjectDetailPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();

  const {
    activeProject,
    setActiveProject,
    activeTab,
    setActiveTab,
    projectLoading,
    setProjectLoading
  } = useProjectStore();

  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const resolvedActiveTab = activeTab === 'security' ? 'settings' : activeTab;

  // Settings form state
  const [form, setForm] = useState({
    name: '',
    description: '',
    retention_mode: 'rolling_days',
    retention_days: 30,
    delete_date: '',
    delete_time: '02:00',
    is_active: true,
  });

  const loadProject = async () => {
    if (!projectId) return;
    setProjectLoading(true);
    try {
      const { data } = await apiClient.get(API_ENDPOINTS.PROJECTS.DETAIL(projectId));
      setActiveProject(data);
      setForm({
        name: data.name || '',
        description: data.description || '',
        retention_mode: data.retention_mode || 'rolling_days',
        retention_days: data.retention_days ?? 30,
        delete_date: data.delete_date || '',
        delete_time: data.delete_time || '02:00',
        is_active: data.is_active ?? true,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to load project node details' });
    } finally {
      setProjectLoading(false);
    }
  };

  useEffect(() => {
    loadProject();
    return () => {
      useProjectStore.getState().clearActiveProject();
    };
  }, [projectId]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!activeProject?.id) return;
    try {
      const { data } = await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(activeProject.id), {
        name: form.name,
        description: form.description,
        is_active: form.is_active,
        retention_mode: form.retention_mode,
        retention_days: form.retention_days,
        delete_date: form.delete_date,
        delete_time: form.delete_time,
      });
      setActiveProject(data);
      setForm((prev) => ({
        ...prev,
        retention_mode: data.retention_mode || prev.retention_mode || 'rolling_days',
        retention_days: data.retention_days ?? prev.retention_days ?? 30,
        delete_date: data.delete_date || '',
        delete_time: data.delete_time || prev.delete_time || '02:00',
      }));
      setFeedback({ type: 'success', message: '✓ Project workspace settings updated successfully.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update project settings.' });
    }
  };

  const handleToggleActive = async () => {
    if (!activeProject?.id) return;
    try {
      const { data } = await apiClient.patch(API_ENDPOINTS.PROJECTS.UPDATE(activeProject.id), {
        is_active: !activeProject.is_active,
      });
      setActiveProject(data);
      setFeedback({
        type: 'success',
        message: `✓ Project ${data.is_active ? 'activated' : 'paused'} successfully.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to toggle project state.' });
    }
  };

  const handleDeleteProject = async () => {
    if (!activeProject?.id) return;
    if (!window.confirm(`Permanently delete project "${activeProject.name}"? This cannot be undone.`)) {
      return;
    }
    try {
      await apiClient.delete(API_ENDPOINTS.PROJECTS.DELETE(activeProject.id));
      navigate('/dashboard/projects');
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to delete project.' });
    }
  };

  const handlePurgeData = async () => {
    if (!activeProject?.id) return;
    if (!window.confirm('Purge historical webhook logs & DLQ items for this project?')) {
      return;
    }
    try {
      await apiClient.post(`/v1/projects/purge/${activeProject.id}`);
      setFeedback({ type: 'success', message: '✓ Project historical logs & DLQ purged.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to purge project data.' });
    }
  };

  if (projectLoading) {
    return (
      <ProtectedLayout title="Loading Project Workspace..." eyebrow="Project Workspace">
        <div className="flex h-80 items-center justify-center text-sm font-medium text-zinc-400">
          <RefreshCw className="mr-3 h-5 w-5 animate-spin text-emerald-500" />
          Initializing project workspace node...
        </div>
      </ProtectedLayout>
    );
  }

  if (!activeProject) {
    return (
      <ProtectedLayout title="Project Workspace" eyebrow="Project Deep-Dive">
        <div className="flex h-80 flex-col items-center justify-center text-center text-zinc-400">
          <AlertTriangle className="h-10 w-10 text-amber-500 mb-3" />
          <h2 className="text-lg font-bold text-zinc-900 dark:text-white">Project Not Found or Access Forbidden</h2>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">
            This project node does not exist or does not belong to your organization.
          </p>
          <button
            type="button"
            onClick={() => navigate('/dashboard/projects')}
            className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg"
          >
            Return to Project Management
          </button>
        </div>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout>
      <div className="flex flex-col bg-[#09090b] min-h-full text-zinc-100 border border-[#1f1f23] rounded-2xl shadow-xl overflow-hidden font-sans w-full">
        
        {/* Workspace Top Header */}
        <div className="px-6 lg:px-8 py-4 border-b border-[#1f1f23] bg-[#0c0c0e] flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold tracking-tight text-white">
                {activeProject.name}
              </h1>
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full border border-[#1f1f23] bg-[#121214] text-zinc-300 font-medium">
                Node #{activeProject.id}
              </span>
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full border ${
                activeProject.is_active ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-[#121214] text-zinc-400 border-[#1f1f23]'
              }`}>
                <span className={`h-2 w-2 rounded-full ${activeProject.is_active ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
                {activeProject.is_active ? 'Active' : 'Paused'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('settings-credentials')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#1f1f23] bg-[#121214] hover:bg-[#18181b] px-4 py-2 text-xs font-medium text-zinc-200 transition shadow-sm active:scale-95 shrink-0"
            >
              <KeyRound className="h-4 w-4 text-zinc-400" />
              <span>Settings & Keys</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#10b981] hover:bg-[#059669] px-4 py-2 text-xs font-bold text-black transition shadow-sm active:scale-95 shrink-0"
            >
              <Zap className="h-4 w-4 fill-current" />
              <span>Simulate Webhook</span>
            </button>
          </div>
        </div>

        {/* Toast Feedback */}
        {feedback.message && (
          <div className={`mx-6 mt-4 rounded-xl p-3.5 text-xs font-medium flex items-center justify-between border ${
            feedback.type === 'error' ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
          }`}>
            <div className="flex items-center gap-2">
              {feedback.type === 'error' ? <AlertTriangle className="h-4 w-4 text-rose-400" /> : <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              <span>{feedback.message}</span>
            </div>
            <button type="button" onClick={() => setFeedback({ type: '', message: '' })} className="hover:opacity-75">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Workspace Active Tab Body */}
        <div className="p-6 lg:p-8 flex-1">
          {resolvedActiveTab === 'overview' && (
            <OverviewTab project={activeProject} onNavigateTab={setActiveTab} />
          )}

          {resolvedActiveTab === 'events' && (
            <EventConfigTab project={activeProject} onRefresh={loadProject} />
          )}

          {resolvedActiveTab === 'simulator' && (
            <SimulatorTab project={activeProject} onNavigateTab={setActiveTab} />
          )}

          {resolvedActiveTab === 'logs' && (
            <LiveLogsTab project={activeProject} />
          )}

          {resolvedActiveTab === 'dlq' && (
            <DLQTab project={activeProject} />
          )}

          {(resolvedActiveTab.startsWith('settings') || resolvedActiveTab === 'security') && (
            <SettingsTab
              project={activeProject}
              form={form}
              setForm={setForm}
              onSave={handleSaveSettings}
              onToggleActive={handleToggleActive}
              onDelete={handleDeleteProject}
              onPurge={handlePurgeData}
              activeTab={activeTab}
            />
          )}

        </div>

      </div>
    </ProtectedLayout>
  );
}