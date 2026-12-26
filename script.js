/**
 * EduTrack – Smart Student Study Planner
 * Vanilla JavaScript Application Logic
 *
 * Features:
 * - Multi-view SPA navigation (Dashboard, Subjects, Tasks, Study Planner, Progress)
 * - Subject & Task CRUD with inline form validation
 * - Automatic progress calculation & SVG ring / progress bar updates
 * - Persistent browser LocalStorage with safe error handling
 * - Custom confirmation modal & toast notifications
 */

(() => {
  'use strict';

  /* ========================================================================
     1. Constants & Curated Design Options
     ======================================================================== */

  const STORAGE_KEY = 'edutrack_study_planner_v1';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 50; // Matches SVG circle r="50"

  const SUBJECT_COLORS = [
    { name: 'Forest Green', hex: '#1d4f3f' },
    { name: 'Sage Teal', hex: '#2f6f64' },
    { name: 'Antique Gold', hex: '#b88e32' },
    { name: 'Deep Slate', hex: '#355360' },
    { name: 'Warm Terracotta', hex: '#a4573e' },
    { name: 'Moss Olive', hex: '#4f6d3b' }
  ];

  const SUBJECT_ICONS = [
    { name: 'Book', className: 'fa-solid fa-book-open' },
    { name: 'Code', className: 'fa-solid fa-laptop-code' },
    { name: 'Math', className: 'fa-solid fa-square-root-variable' },
    { name: 'Science', className: 'fa-solid fa-flask' },
    { name: 'History', className: 'fa-solid fa-landmark' },
    { name: 'Design', className: 'fa-solid fa-palette' }
  ];

  const VIEW_TITLES = {
    dashboard: 'Dashboard',
    subjects: 'Subjects',
    tasks: 'Tasks',
    planner: 'Study Planner',
    progress: 'Progress'
  };

  /* ========================================================================
     2. Application State
     ======================================================================== */

  let state = {
    subjects: [],
    tasks: []
  };

  let ui = {
    activeView: 'dashboard',
    taskStatusFilter: 'all',
    taskSubjectFilter: 'all',
    taskSearchQuery: '',
    taskSort: 'due-asc',
    showCompletedInPlanner: false,
    selectedSubjectColor: SUBJECT_COLORS[0].hex,
    selectedSubjectIcon: SUBJECT_ICONS[0].className,
    pendingConfirmAction: null
  };

  /* ========================================================================
     3. Date, Formatting & Security Helpers
     ======================================================================== */

  /** Generate a unique ID for subjects and tasks. */
  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /** Escape untrusted text before inserting into HTML templates. */
  function escapeHTML(value) {
    const div = document.createElement('div');
    div.textContent = value == null ? '' : String(value);
    return div.innerHTML;
  }

  /** Return today's date as a local YYYY-MM-DD string. */
  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /** Return a local YYYY-MM-DD string offset by `days` from today. */
  function getOffsetISO(days) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + days);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /** Safely parse YYYY-MM-DD in local time to prevent UTC timezone shifts. */
  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  /** Format YYYY-MM-DD as a readable date like "Dec 28, 2026". */
  function formatDate(dateStr, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
    const date = parseLocalDate(dateStr);
    if (!date) return 'No date';
    return date.toLocaleDateString(undefined, options);
  }

  /** Difference in calendar days from today (negative = overdue, 0 = today). */
  function getDaysFromToday(dateStr) {
    const target = parseLocalDate(dateStr);
    const today = parseLocalDate(getTodayISO());
    if (!target || !today) return 0;
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  /** Return human-friendly due badge metadata for a task. */
  function getDueBadgeInfo(task) {
    if (task.completed) {
      return {
        label: `Completed · Due ${formatDate(task.dueDate, { month: 'short', day: 'numeric' })}`,
        className: 'due-chip due-chip-done',
        icon: 'fa-solid fa-circle-check'
      };
    }

    const diff = getDaysFromToday(task.dueDate);
    if (diff < 0) {
      const days = Math.abs(diff);
      return {
        label: `Overdue (${days}d ago)`,
        className: 'due-chip due-chip-overdue',
        icon: 'fa-solid fa-triangle-exclamation'
      };
    }
    if (diff === 0) {
      return {
        label: 'Due Today',
        className: 'due-chip due-chip-today',
        icon: 'fa-solid fa-sun'
      };
    }
    if (diff === 1) {
      return {
        label: 'Tomorrow',
        className: 'due-chip',
        icon: 'fa-regular fa-calendar'
      };
    }
    return {
      label: formatDate(task.dueDate, { month: 'short', day: 'numeric', year: 'numeric' }),
      className: 'due-chip',
      icon: 'fa-regular fa-calendar'
    };
  }

  /** Get dynamic greeting based on the current local hour. */
  function getTimeGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning, Scholar!';
    if (hour < 17) return 'Good afternoon, Scholar!';
    return 'Good evening, Scholar!';
  }

  /* ========================================================================
     4. LocalStorage Persistence & Sample Seed Data
     ======================================================================== */

  function createSampleData() {
    const sMath = generateId('subj');
    const sCS = generateId('subj');
    const sHist = generateId('subj');
    const sLit = generateId('subj');

    return {
      subjects: [
        {
          id: sMath,
          name: 'Calculus & Linear Algebra',
          code: 'MATH-201',
          description: 'Eigenvalues, matrix transformations, and multivariable integration practice.',
          color: SUBJECT_COLORS[0].hex,
          icon: 'fa-solid fa-square-root-variable'
        },
        {
          id: sCS,
          name: 'Data Structures',
          code: 'CS-204',
          description: 'Trees, graphs, dynamic programming, and complexity analysis.',
          color: SUBJECT_COLORS[1].hex,
          icon: 'fa-solid fa-laptop-code'
        },
        {
          id: sHist,
          name: 'Modern World History',
          code: 'HIST-112',
          description: 'Primary source analysis and essay preparation for the midterm exam.',
          color: SUBJECT_COLORS[2].hex,
          icon: 'fa-solid fa-landmark'
        },
        {
          id: sLit,
          name: 'English Literature',
          code: 'ENG-108',
          description: 'Close reading notes, thematic comparison, and seminar discussion prep.',
          color: SUBJECT_COLORS[4].hex,
          icon: 'fa-solid fa-book-open'
        }
      ],
      tasks: [
        {
          id: generateId('task'),
          title: 'Complete Eigenvalues Problem Set',
          description: 'Solve exercises 1–12 from Chapter 5 and verify answers with worked solutions.',
          subjectId: sMath,
          dueDate: getOffsetISO(-1),
          completed: false,
          createdAt: Date.now() - 86400000 * 4
        },
        {
          id: generateId('task'),
          title: 'Revise Binary Search Tree Traversal',
          description: 'Implement in-order, pre-order, and post-order traversals on whiteboard.',
          subjectId: sCS,
          dueDate: getTodayISO(),
          completed: false,
          createdAt: Date.now() - 86400000 * 3
        },
        {
          id: generateId('task'),
          title: 'Outline Industrial Revolution Essay',
          description: 'Draft thesis statement and 3 supporting arguments with source citations.',
          subjectId: sHist,
          dueDate: getTodayISO(),
          completed: true,
          createdAt: Date.now() - 86400000 * 3
        },
        {
          id: generateId('task'),
          title: 'Read Chapters 3–4 & Annotate Quotes',
          description: 'Highlight imagery and narrative shifts for Tuesday seminar discussion.',
          subjectId: sLit,
          dueDate: getOffsetISO(1),
          completed: false,
          createdAt: Date.now() - 86400000 * 2
        },
        {
          id: generateId('task'),
          title: 'Graph BFS & DFS Practice Quiz',
          description: 'Complete timed 30-minute practice problems on adjacency list representations.',
          subjectId: sCS,
          dueDate: getOffsetISO(2),
          completed: false,
          createdAt: Date.now() - 86400000 * 2
        },
        {
          id: generateId('task'),
          title: 'Review Integration by Parts Notes',
          description: 'Summarize key substitution rules onto a one-page revision sheet.',
          subjectId: sMath,
          dueDate: getOffsetISO(4),
          completed: false,
          createdAt: Date.now() - 86400000
        },
        {
          id: generateId('task'),
          title: 'Compile Midterm Source Bibliography',
          description: 'Format 6 peer-reviewed references in Chicago citation style.',
          subjectId: sHist,
          dueDate: getOffsetISO(5),
          completed: true,
          createdAt: Date.now() - 86400000 * 5
        },
        {
          id: generateId('task'),
          title: 'Write Literary Analysis Reflection',
          description: 'Submit 400-word response comparing protagonist motivations.',
          subjectId: sLit,
          dueDate: getOffsetISO(-2),
          completed: true,
          createdAt: Date.now() - 86400000 * 6
        }
      ]
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        // Seed starter data only on a brand-new session
        state = createSampleData();
        saveData(false);
        return;
      }

      const parsed = JSON.parse(raw);
      state.subjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
      state.tasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    } catch (err) {
      console.error('Failed to read LocalStorage:', err);
      state = { subjects: [], tasks: [] };
      showToast('Could not read saved data from LocalStorage.', 'error');
    }
  }

  function saveData(notifyOnError = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('Failed to save LocalStorage:', err);
      if (notifyOnError) {
        showToast('Storage error: unable to save changes in your browser.', 'error');
      }
      return false;
    }
  }

  /* ========================================================================
     5. Reusable Data & Statistics Calculators
     ======================================================================== */

  function getSubjectById(subjectId) {
    return state.subjects.find((s) => s.id === subjectId) || null;
  }

  function getTaskStats(tasks = state.tasks) {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const pending = total - completed;
    const overdue = tasks.filter((t) => !t.completed && getDaysFromToday(t.dueDate) < 0).length;
    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, completed, pending, overdue, percent };
  }

  function getSubjectStats(subjectId) {
    const subjectTasks = state.tasks.filter((t) => t.subjectId === subjectId);
    return getTaskStats(subjectTasks);
  }

  function getProgressInsight(stats) {
    if (stats.total === 0) {
      return {
        title: 'Ready to start studying',
        text: 'Add your first study task to begin tracking real-time academic progress.'
      };
    }
    if (stats.percent === 100) {
      return {
        title: 'Every task completed!',
        text: 'Outstanding consistency. You are completely caught up across all subjects.'
      };
    }
    if (stats.overdue > 0) {
      const noun = stats.overdue === 1 ? 'task' : 'tasks';
      const verb = stats.overdue === 1 ? 'needs' : 'need';
      return {
        title: `${stats.overdue} overdue ${noun} ${verb} attention`,
        text: 'Focus on catching up with overdue items first to keep your study plan on track.'
      };
    }
    if (stats.percent >= 70) {
      return {
        title: 'Excellent momentum!',
        text: `You have finished ${stats.completed} of ${stats.total} tasks. Keep pushing toward 100%.`
      };
    }
    if (stats.percent >= 35) {
      return {
        title: 'Steady progress underway',
        text: `Great start — ${stats.pending} pending task${stats.pending === 1 ? '' : 's'} left to complete.`
      };
    }
    return {
      title: 'Building study momentum',
      text: 'Knock out one small task today to spark your progress forward.'
    };
  }

  function setRingProgress(element, percent) {
    if (!element) return;
    const clamped = Math.max(0, Math.min(100, percent));
    const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
    element.style.strokeDashoffset = String(offset);
  }

  /* ========================================================================
     6. Toast Notifications & Modals
     ======================================================================== */

  function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const iconMap = {
      success: 'fa-solid fa-circle-check',
      error: 'fa-solid fa-circle-exclamation',
      info: 'fa-solid fa-circle-info'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = `<i class="${iconMap[type] || iconMap.info}" aria-hidden="true"></i><span>${escapeHTML(message)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('hiding');
      setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    // Focus the first interactive field for keyboard accessibility
    setTimeout(() => {
      const firstInput = modal.querySelector('input:not([type="hidden"]), select, textarea, button.btn-danger');
      if (firstInput) firstInput.focus();
    }, 60);
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-overlay.open')) {
      document.body.style.overflow = '';
    }
  }

  function openConfirmModal({ title, message, confirmLabel = 'Delete', onConfirm }) {
    document.getElementById('confirmModalTitle').textContent = title;
    document.getElementById('confirmModalMessage').textContent = message;
    const confirmBtn = document.getElementById('confirmDeleteBtn');
    confirmBtn.innerHTML = `<i class="fa-solid fa-trash-can"></i> ${escapeHTML(confirmLabel)}`;
    ui.pendingConfirmAction = onConfirm;
    openModal('confirmModal');
  }

  /* ========================================================================
     7. Reusable HTML Component Builders
     ======================================================================== */

  function buildEmptyState({ icon, title, message, actionLabel, actionAttr }) {
    const buttonHTML = actionLabel
      ? `<button class="btn btn-primary btn-sm" type="button" ${actionAttr}>${escapeHTML(actionLabel)}</button>`
      : '';
    return `
      <div class="empty-state">
        <i class="${icon}" aria-hidden="true"></i>
        <h4>${escapeHTML(title)}</h4>
        <p>${escapeHTML(message)}</p>
        ${buttonHTML}
      </div>
    `;
  }

  function buildTaskRowHTML(task, compact = false) {
    const subject = getSubjectById(task.subjectId);
    const subjectName = subject ? subject.name : 'Unassigned';
    const subjectColor = subject ? subject.color : '#768680';
    const dueInfo = getDueBadgeInfo(task);

    if (compact) {
      return `
        <div class="planner-task-item ${task.completed ? 'completed' : ''}">
          <button
            class="task-check-btn ${task.completed ? 'checked' : ''}"
            type="button"
            data-action="toggle-task"
            data-id="${escapeHTML(task.id)}"
            aria-label="${task.completed ? 'Mark task as pending' : 'Mark task as completed'}"
          >
            <i class="fa-solid fa-check"></i>
          </button>
          <div class="planner-task-content">
            <div class="planner-task-title">${escapeHTML(task.title)}</div>
            <div class="planner-task-meta">
              <span class="subject-chip">
                <span class="subject-chip-dot" style="background:${escapeHTML(subjectColor)};"></span>
                ${escapeHTML(subjectName)}
              </span>
              <span class="${dueInfo.className}">
                <i class="${dueInfo.icon}"></i>
                ${escapeHTML(dueInfo.label)}
              </span>
            </div>
          </div>
          <div class="task-actions">
            <button class="icon-btn" type="button" data-action="edit-task" data-id="${escapeHTML(task.id)}" aria-label="Edit task">
              <i class="fa-solid fa-pen-to-square"></i>
            </button>
            <button class="icon-btn icon-btn-danger" type="button" data-action="delete-task" data-id="${escapeHTML(task.id)}" aria-label="Delete task">
              <i class="fa-solid fa-trash-can"></i>
            </button>
          </div>
        </div>
      `;
    }

    return `
      <article class="task-item ${task.completed ? 'completed' : ''}">
        <button
          class="task-check-btn ${task.completed ? 'checked' : ''}"
          type="button"
          data-action="toggle-task"
          data-id="${escapeHTML(task.id)}"
          aria-label="${task.completed ? 'Mark task as pending' : 'Mark task as completed'}"
        >
          <i class="fa-solid fa-check"></i>
        </button>
        <div class="task-body">
          <h3 class="task-title">${escapeHTML(task.title)}</h3>
          ${task.description ? `<p class="task-desc">${escapeHTML(task.description)}</p>` : ''}
          <div class="task-meta">
            <span class="subject-chip">
              <span class="subject-chip-dot" style="background:${escapeHTML(subjectColor)};"></span>
              ${escapeHTML(subjectName)}
            </span>
            <span class="${dueInfo.className}">
              <i class="${dueInfo.icon}"></i>
              ${escapeHTML(dueInfo.label)}
            </span>
          </div>
        </div>
        <div class="task-actions">
          <button class="icon-btn" type="button" data-action="edit-task" data-id="${escapeHTML(task.id)}" aria-label="Edit task">
            <i class="fa-solid fa-pen-to-square"></i>
          </button>
          <button class="icon-btn icon-btn-danger" type="button" data-action="delete-task" data-id="${escapeHTML(task.id)}" aria-label="Delete task">
            <i class="fa-solid fa-trash-can"></i>
          </button>
        </div>
      </article>
    `;
  }

  /* ========================================================================
     8. Navigation & Mobile Sidebar
     ======================================================================== */

  function navigateTo(viewName) {
    if (!VIEW_TITLES[viewName]) return;
    ui.activeView = viewName;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      const isActive = btn.dataset.view === viewName;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    document.getElementById('pageTitle').textContent = VIEW_TITLES[viewName];
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openMobileSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebarBackdrop').classList.add('visible');
    document.getElementById('menuToggleBtn').setAttribute('aria-expanded', 'true');
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('visible');
    document.getElementById('menuToggleBtn').setAttribute('aria-expanded', 'false');
  }

  /* ========================================================================
     9. Rendering Functions
     ======================================================================== */

  function renderSidebarSummary() {
    const stats = getTaskStats();
    document.getElementById('navSubjectsCount').textContent = state.subjects.length;
    document.getElementById('navPendingCount').textContent = stats.pending;
    document.getElementById('sidebarProgressPercent').textContent = `${stats.percent}%`;
    document.getElementById('sidebarProgressBar').style.width = `${stats.percent}%`;
    document.getElementById('sidebarProgressMeta').textContent =
      `${stats.completed} of ${stats.total} task${stats.total === 1 ? '' : 's'} completed`;
  }

  function renderDashboard() {
    const stats = getTaskStats();
    const insight = getProgressInsight(stats);

    // Welcome Banner
    document.getElementById('welcomeHeading').textContent = getTimeGreeting();
    document.getElementById('welcomeSubtitle').textContent =
      stats.pending === 0 && stats.total > 0
        ? 'All tasks are checked off! Review your notes or add tomorrow’s goals.'
        : `You have ${stats.pending} pending task${stats.pending === 1 ? '' : 's'} across ${state.subjects.length} subject${state.subjects.length === 1 ? '' : 's'}.`;

    document.getElementById('heroRingPercent').textContent = `${stats.percent}%`;
    setRingProgress(document.getElementById('heroRingFill'), stats.percent);

    // KPI Cards
    document.getElementById('statTotalSubjects').textContent = state.subjects.length;
    document.getElementById('statTotalTasks').textContent = stats.total;
    document.getElementById('statCompletedTasks').textContent = stats.completed;
    document.getElementById('statPendingTasks').textContent = stats.pending;

    // Overall Progress Bar
    document.getElementById('dashboardProgressPercent').textContent = `${stats.percent}%`;
    document.getElementById('dashboardProgressBar').style.width = `${stats.percent}%`;
    document.getElementById('dashboardProgressRole').setAttribute('aria-valuenow', String(stats.percent));
    document.getElementById('overallProgressMessage').textContent = insight.title;
    document.getElementById('dashboardProgressDetail').textContent =
      `${stats.completed} completed out of ${stats.total} total task${stats.total === 1 ? '' : 's'}`;

    // Upcoming Deadlines (nearest 5 pending tasks)
    const deadlinesList = document.getElementById('dashboardDeadlinesList');
    const upcoming = state.tasks
      .filter((t) => !t.completed)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);

    if (upcoming.length === 0) {
      deadlinesList.innerHTML = buildEmptyState({
        icon: 'fa-solid fa-mug-hot',
        title: 'No upcoming deadlines',
        message: 'Add a study task to keep your upcoming schedule visible here.',
        actionLabel: 'Add Task',
        actionAttr: 'data-open-add-task'
      });
    } else {
      deadlinesList.innerHTML = upcoming
        .map((task) => {
          const subject = getSubjectById(task.subjectId);
          const dueInfo = getDueBadgeInfo(task);
          return `
            <div class="deadline-item">
              <button
                class="task-check-btn"
                type="button"
                data-action="toggle-task"
                data-id="${escapeHTML(task.id)}"
                aria-label="Mark task as completed"
              >
                <i class="fa-solid fa-check"></i>
              </button>
              <div class="deadline-info">
                <div class="deadline-title">${escapeHTML(task.title)}</div>
                <div class="deadline-meta">
                  <span>
                    <span class="subject-chip-dot" style="display:inline-block; background:${escapeHTML(subject ? subject.color : '#768680')}; margin-right:4px;"></span>
                    ${escapeHTML(subject ? subject.name : 'Unassigned')}
                  </span>
                </div>
              </div>
              <span class="${dueInfo.className}">
                <i class="${dueInfo.icon}"></i>
                ${escapeHTML(dueInfo.label)}
              </span>
            </div>
          `;
        })
        .join('');
    }

    // Subject Overview Snapshot (up to 4 subjects)
    const snapshotList = document.getElementById('dashboardSubjectsList');
    if (state.subjects.length === 0) {
      snapshotList.innerHTML = buildEmptyState({
        icon: 'fa-solid fa-book-open',
        title: 'No subjects added yet',
        message: 'Create your courses to track completion percentages per subject.',
        actionLabel: 'Add Subject',
        actionAttr: 'data-open-add-subject'
      });
    } else {
      const visibleSubjects = state.subjects.slice(0, 4);
      const hiddenCount = state.subjects.length - visibleSubjects.length;
      const moreLinkHTML =
        hiddenCount > 0
          ? `<button class="text-link-btn" type="button" data-goto="subjects" style="margin-top:4px;">+${hiddenCount} more subject${hiddenCount === 1 ? '' : 's'} — View all <i class="fa-solid fa-arrow-right"></i></button>`
          : '';

      snapshotList.innerHTML =
        visibleSubjects
          .map((subj) => {
            const sStats = getSubjectStats(subj.id);
            return `
            <div class="snapshot-item">
              <div class="snapshot-head">
                <span class="snapshot-name">
                  <span class="snapshot-dot" style="background:${escapeHTML(subj.color)};"></span>
                  <span>${escapeHTML(subj.name)}</span>
                </span>
                <span class="snapshot-percent">${sStats.percent}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${sStats.percent}%; background:${escapeHTML(subj.color)};"></div>
              </div>
              <span class="snapshot-meta">${sStats.completed} of ${sStats.total} task${sStats.total === 1 ? '' : 's'} completed</span>
            </div>
          `;
          })
          .join('') + moreLinkHTML;
    }
  }

  function renderSubjects() {
    const grid = document.getElementById('subjectsGrid');
    if (state.subjects.length === 0) {
      grid.innerHTML = buildEmptyState({
        icon: 'fa-solid fa-folder-open',
        title: 'No subjects created yet',
        message: 'Organize your study life by adding your current courses and subjects.',
        actionLabel: 'Add Your First Subject',
        actionAttr: 'data-open-add-subject'
      });
      return;
    }

    grid.innerHTML = state.subjects
      .map((subj) => {
        const stats = getSubjectStats(subj.id);
        return `
          <article class="subject-card">
            <div class="subject-card-accent" style="background:${escapeHTML(subj.color)};"></div>
            <div class="subject-card-body">
              <div class="subject-card-top">
                <div class="subject-icon-box" style="background:${escapeHTML(subj.color)};">
                  <i class="${escapeHTML(subj.icon || 'fa-solid fa-book-open')}" aria-hidden="true"></i>
                </div>
                <div class="subject-card-actions">
                  <button class="icon-btn" type="button" data-action="edit-subject" data-id="${escapeHTML(subj.id)}" aria-label="Edit ${escapeHTML(subj.name)}">
                    <i class="fa-solid fa-pen-to-square"></i>
                  </button>
                  <button class="icon-btn icon-btn-danger" type="button" data-action="delete-subject" data-id="${escapeHTML(subj.id)}" aria-label="Delete ${escapeHTML(subj.name)}">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              </div>
              ${subj.code ? `<span class="subject-code-tag">${escapeHTML(subj.code)}</span>` : ''}
              <h3 class="subject-card-title">${escapeHTML(subj.name)}</h3>
              <p class="subject-card-desc">${escapeHTML(subj.description || 'No description added yet. Click edit to include course notes.')}</p>
              <div class="subject-progress-wrap">
                <div class="subject-progress-labels">
                  <span>Progress</span>
                  <strong>${stats.percent}%</strong>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${stats.percent}%; background:${escapeHTML(subj.color)};"></div>
                </div>
              </div>
            </div>
            <div class="subject-card-footer">
              <span class="subject-task-pill">${stats.completed}/${stats.total} completed</span>
              <button class="text-link-btn" type="button" data-action="view-subject-tasks" data-id="${escapeHTML(subj.id)}">
                View tasks <i class="fa-solid fa-arrow-right"></i>
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function populateSubjectDropdowns() {
    // Task filter dropdown
    const filterSelect = document.getElementById('taskSubjectFilter');
    const prevFilter = ui.taskSubjectFilter;
    filterSelect.innerHTML =
      '<option value="all">All Subjects</option>' +
      state.subjects
        .map((s) => `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`)
        .join('');

    if (prevFilter !== 'all' && !getSubjectById(prevFilter)) {
      ui.taskSubjectFilter = 'all';
    }
    filterSelect.value = ui.taskSubjectFilter;

    // Task modal subject select
    const taskSubjectSelect = document.getElementById('taskSubjectSelect');
    if (state.subjects.length === 0) {
      taskSubjectSelect.innerHTML = '<option value="">No subjects yet — add one first</option>';
    } else {
      taskSubjectSelect.innerHTML =
        '<option value="">Select a subject...</option>' +
        state.subjects
          .map((s) => `<option value="${escapeHTML(s.id)}">${escapeHTML(s.name)}</option>`)
          .join('');
    }
  }

  function renderTasks() {
    const stats = getTaskStats();
    document.getElementById('countFilterAll').textContent = stats.total;
    document.getElementById('countFilterPending').textContent = stats.pending;
    document.getElementById('countFilterCompleted').textContent = stats.completed;

    document.querySelectorAll('.filter-tab').forEach((tab) => {
      const active = tab.dataset.statusFilter === ui.taskStatusFilter;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    // Apply filters
    let filtered = [...state.tasks];

    if (ui.taskStatusFilter === 'pending') {
      filtered = filtered.filter((t) => !t.completed);
    } else if (ui.taskStatusFilter === 'completed') {
      filtered = filtered.filter((t) => t.completed);
    }

    if (ui.taskSubjectFilter !== 'all') {
      filtered = filtered.filter((t) => t.subjectId === ui.taskSubjectFilter);
    }

    if (ui.taskSearchQuery.trim() !== '') {
      const q = ui.taskSearchQuery.trim().toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q))
      );
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (ui.taskSort) {
        case 'due-desc':
          return b.dueDate.localeCompare(a.dueDate);
        case 'newest':
          return (b.createdAt || 0) - (a.createdAt || 0);
        case 'title':
          return a.title.localeCompare(b.title);
        case 'due-asc':
        default:
          return a.dueDate.localeCompare(b.dueDate);
      }
    });

    const list = document.getElementById('tasksList');
    if (filtered.length === 0) {
      const hasAnyTasks = state.tasks.length > 0;
      list.innerHTML = buildEmptyState({
        icon: hasAnyTasks ? 'fa-solid fa-filter' : 'fa-solid fa-list-check',
        title: hasAnyTasks ? 'No matching tasks found' : 'No study tasks yet',
        message: hasAnyTasks
          ? 'Try adjusting your status tab, subject filter, or search term.'
          : 'Create your first task with a subject and due date to start planning.',
        actionLabel: hasAnyTasks ? 'Reset Filters' : 'Add Study Task',
        actionAttr: hasAnyTasks ? 'data-reset-filters' : 'data-open-add-task'
      });
      return;
    }

    list.innerHTML = filtered.map((task) => buildTaskRowHTML(task, false)).join('');
  }

  function renderPlanner() {
    const todayISO = getTodayISO();
    document.getElementById('plannerTodayHeading').textContent =
      formatDate(todayISO, { weekday: 'long', month: 'long', day: 'numeric' });

    // Today's tasks (both pending and completed so student sees daily progress)
    const todayTasks = state.tasks.filter((t) => t.dueDate === todayISO);
    const todayList = document.getElementById('plannerTodayList');
    document.getElementById('plannerTodayCount').textContent =
      `${todayTasks.length} task${todayTasks.length === 1 ? '' : 's'}`;

    if (todayTasks.length === 0) {
      todayList.innerHTML = buildEmptyState({
        icon: 'fa-solid fa-sun',
        title: 'Nothing scheduled for today',
        message: 'Plan a focused study session by adding a task due today.',
        actionLabel: 'Add Today’s Task',
        actionAttr: 'data-open-add-task-today'
      });
    } else {
      todayList.innerHTML = todayTasks.map((t) => buildTaskRowHTML(t, true)).join('');
    }

    // Overdue pending tasks
    const overdueTasks = state.tasks
      .filter((t) => !t.completed && t.dueDate < todayISO)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const overdueCard = document.getElementById('plannerOverdueCard');
    overdueCard.classList.toggle('hidden', overdueTasks.length === 0);
    document.getElementById('plannerOverdueCount').textContent =
      `${overdueTasks.length} task${overdueTasks.length === 1 ? '' : 's'}`;
    document.getElementById('plannerOverdueList').innerHTML = overdueTasks
      .map((t) => buildTaskRowHTML(t, true))
      .join('');

    // Upcoming pending tasks grouped chronologically by due date
    const upcomingTasks = state.tasks
      .filter((t) => !t.completed && t.dueDate > todayISO)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const groupsMap = new Map();
    upcomingTasks.forEach((task) => {
      if (!groupsMap.has(task.dueDate)) {
        groupsMap.set(task.dueDate, []);
      }
      groupsMap.get(task.dueDate).push(task);
    });

    const upcomingContainer = document.getElementById('plannerUpcomingGroups');
    if (groupsMap.size === 0) {
      upcomingContainer.innerHTML = buildEmptyState({
        icon: 'fa-regular fa-calendar-check',
        title: 'No upcoming assignments scheduled',
        message: 'Tasks with future due dates will appear here grouped cleanly by day.'
      });
    } else {
      upcomingContainer.innerHTML = Array.from(groupsMap.entries())
        .map(([dateStr, items]) => {
          const diff = getDaysFromToday(dateStr);
          const friendlyPrefix = diff === 1 ? 'Tomorrow · ' : '';
          const formatted = formatDate(dateStr, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
          return `
            <div class="timeline-group">
              <div class="timeline-date-header">
                <div class="timeline-date-title">
                  <span class="timeline-date-dot" aria-hidden="true"></span>
                  <span>${escapeHTML(friendlyPrefix + formatted)}</span>
                </div>
                <span class="count-pill">${items.length} task${items.length === 1 ? '' : 's'}</span>
              </div>
              <div class="planner-task-stack">
                ${items.map((t) => buildTaskRowHTML(t, true)).join('')}
              </div>
            </div>
          `;
        })
        .join('');
    }

    // Completed Archive Section
    const completedSection = document.getElementById('plannerCompletedSection');
    const toggleBtn = document.getElementById('toggleCompletedPlannerBtn');
    toggleBtn.classList.toggle('btn-toggle-active', ui.showCompletedInPlanner);
    toggleBtn.setAttribute('aria-pressed', String(ui.showCompletedInPlanner));
    toggleBtn.innerHTML = ui.showCompletedInPlanner
      ? '<i class="fa-regular fa-eye-slash"></i><span>Hide Completed</span>'
      : '<i class="fa-regular fa-eye"></i><span>Show Completed</span>';

    completedSection.classList.toggle('hidden', !ui.showCompletedInPlanner);
    if (ui.showCompletedInPlanner) {
      const completedTasks = state.tasks
        .filter((t) => t.completed)
        .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
      const completedList = document.getElementById('plannerCompletedList');
      completedList.innerHTML =
        completedTasks.length === 0
          ? buildEmptyState({
              icon: 'fa-solid fa-check-double',
              title: 'No completed tasks yet',
              message: 'Check off tasks from any view and they will appear here.'
            })
          : completedTasks.map((t) => buildTaskRowHTML(t, true)).join('');
    }
  }

  function renderProgress() {
    const stats = getTaskStats();
    const insight = getProgressInsight(stats);

    document.getElementById('progressPagePercent').textContent = `${stats.percent}%`;
    setRingProgress(document.getElementById('progressPageRingFill'), stats.percent);
    document.getElementById('progressInsightTitle').textContent = insight.title;
    document.getElementById('progressInsightText').textContent = insight.text;
    document.getElementById('progDoneCount').textContent = stats.completed;
    document.getElementById('progPendingCount').textContent = stats.pending;
    document.getElementById('progOverdueCount').textContent = stats.overdue;

    // 7-day workload bar chart (pending tasks due on each day)
    const chartEl = document.getElementById('weeklyWorkloadChart');
    const days = [];
    let maxCount = 1;

    for (let i = 0; i < 7; i += 1) {
      const iso = getOffsetISO(i);
      const count = state.tasks.filter((t) => !t.completed && t.dueDate === iso).length;
      if (count > maxCount) maxCount = count;
      const dateObj = parseLocalDate(iso);
      days.push({
        iso,
        count,
        label: i === 0 ? 'Today' : dateObj.toLocaleDateString(undefined, { weekday: 'short' }),
        isToday: i === 0
      });
    }

    chartEl.innerHTML = days
      .map((d) => {
        const heightPct = d.count === 0 ? 0 : Math.max(14, Math.round((d.count / maxCount) * 100));
        return `
          <div class="chart-col" data-goto="planner" title="${d.count} pending task${d.count === 1 ? '' : 's'} on ${escapeHTML(d.iso)}">
            <span class="chart-count">${d.count}</span>
            <div class="chart-bar-track">
              <div class="chart-bar-fill" style="height:${heightPct}%;"></div>
            </div>
            <span class="chart-day ${d.isToday ? 'today' : ''}">${escapeHTML(d.label)}</span>
          </div>
        `;
      })
      .join('');

    // Subject-by-subject breakdown
    const subjContainer = document.getElementById('progressSubjectsList');
    if (state.subjects.length === 0) {
      subjContainer.innerHTML = buildEmptyState({
        icon: 'fa-solid fa-chart-simple',
        title: 'No subject statistics yet',
        message: 'Add subjects and assign tasks to view detailed progress bars here.',
        actionLabel: 'Add Subject',
        actionAttr: 'data-open-add-subject'
      });
      return;
    }

    subjContainer.innerHTML = state.subjects
      .map((subj) => {
        const sStats = getSubjectStats(subj.id);
        return `
          <div class="subject-progress-row">
            <div class="subject-progress-row-head">
              <div class="subject-progress-identity">
                <div class="subject-mini-icon" style="background:${escapeHTML(subj.color)};">
                  <i class="${escapeHTML(subj.icon || 'fa-solid fa-book-open')}"></i>
                </div>
                <div>
                  <div class="subject-progress-title">${escapeHTML(subj.name)}</div>
                  <div class="subject-progress-sub">${sStats.completed} of ${sStats.total} completed · ${sStats.pending} pending</div>
                </div>
              </div>
              <div class="subject-progress-stat">
                <strong>${sStats.percent}%</strong>
                <span>${subj.code ? escapeHTML(subj.code) : 'Course'}</span>
              </div>
            </div>
            <div class="progress-track progress-track-lg">
              <div class="progress-fill" style="width:${sStats.percent}%; background:${escapeHTML(subj.color)};"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  /** Re-render the entire application state so all stats stay synchronized. */
  function renderAll() {
    populateSubjectDropdowns();
    renderSidebarSummary();
    renderDashboard();
    renderSubjects();
    renderTasks();
    renderPlanner();
    renderProgress();
  }

  /* ========================================================================
     10. Subject & Task Modal Pickers + Form Handling
     ======================================================================== */

  function renderSubjectPickers() {
    const colorPicker = document.getElementById('subjectColorPicker');
    colorPicker.innerHTML = SUBJECT_COLORS.map(
      (c) => `
        <button
          type="button"
          class="swatch-btn ${ui.selectedSubjectColor === c.hex ? 'selected' : ''}"
          style="background:${c.hex};"
          data-color="${c.hex}"
          role="radio"
          aria-checked="${ui.selectedSubjectColor === c.hex}"
          aria-label="${c.name}"
          title="${c.name}"
        ></button>
      `
    ).join('');

    const iconPicker = document.getElementById('subjectIconPicker');
    iconPicker.innerHTML = SUBJECT_ICONS.map(
      (ic) => `
        <button
          type="button"
          class="icon-choice-btn ${ui.selectedSubjectIcon === ic.className ? 'selected' : ''}"
          data-icon="${ic.className}"
          role="radio"
          aria-checked="${ui.selectedSubjectIcon === ic.className}"
          aria-label="${ic.name}"
          title="${ic.name}"
        >
          <i class="${ic.className}"></i>
        </button>
      `
    ).join('');
  }

  function clearFormErrors(form) {
    form.querySelectorAll('.field-error').forEach((el) => {
      el.textContent = '';
    });
    form.querySelectorAll('.invalid').forEach((el) => {
      el.classList.remove('invalid');
    });
  }

  function setFieldError(inputId, errorId, message) {
    const input = document.getElementById(inputId);
    const errorEl = document.getElementById(errorId);
    if (input) input.classList.add('invalid');
    if (errorEl) errorEl.textContent = message;
  }

  function openSubjectModal(subject = null) {
    const form = document.getElementById('subjectForm');
    form.reset();
    clearFormErrors(form);

    if (subject) {
      document.getElementById('subjectModalTitle').textContent = 'Edit Subject';
      document.getElementById('subjectSubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> Update Subject';
      document.getElementById('subjectIdInput').value = subject.id;
      document.getElementById('subjectNameInput').value = subject.name;
      document.getElementById('subjectCodeInput').value = subject.code || '';
      document.getElementById('subjectDescInput').value = subject.description || '';
      ui.selectedSubjectColor = subject.color || SUBJECT_COLORS[0].hex;
      ui.selectedSubjectIcon = subject.icon || SUBJECT_ICONS[0].className;
    } else {
      document.getElementById('subjectModalTitle').textContent = 'Add New Subject';
      document.getElementById('subjectSubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> Save Subject';
      document.getElementById('subjectIdInput').value = '';
      ui.selectedSubjectColor = SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length].hex;
      ui.selectedSubjectIcon = SUBJECT_ICONS[state.subjects.length % SUBJECT_ICONS.length].className;
    }

    renderSubjectPickers();
    openModal('subjectModal');
  }

  function handleSubjectSubmit(event) {
    event.preventDefault();
    const form = event.target;
    clearFormErrors(form);

    const id = document.getElementById('subjectIdInput').value.trim();
    const name = document.getElementById('subjectNameInput').value.trim();
    const code = document.getElementById('subjectCodeInput').value.trim().toUpperCase();
    const description = document.getElementById('subjectDescInput').value.trim();

    if (!name) {
      setFieldError('subjectNameInput', 'subjectNameError', 'Please enter a subject name.');
      return;
    }

    const duplicate = state.subjects.some(
      (s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== id
    );
    if (duplicate) {
      setFieldError('subjectNameInput', 'subjectNameError', 'A subject with this name already exists.');
      return;
    }

    if (id) {
      const existing = getSubjectById(id);
      if (existing) {
        existing.name = name;
        existing.code = code;
        existing.description = description;
        existing.color = ui.selectedSubjectColor;
        existing.icon = ui.selectedSubjectIcon;
        if (saveData()) {
          showToast(`Updated "${name}".`, 'success');
        }
      }
    } else {
      state.subjects.push({
        id: generateId('subj'),
        name,
        code,
        description,
        color: ui.selectedSubjectColor,
        icon: ui.selectedSubjectIcon
      });
      if (saveData()) {
        showToast(`Added subject "${name}".`, 'success');
      }
    }

    closeModal('subjectModal');
    renderAll();
  }

  function openTaskModal(task = null, presetDate = '') {
    populateSubjectDropdowns();
    const form = document.getElementById('taskForm');
    form.reset();
    clearFormErrors(form);

    const statusGroup = document.getElementById('taskStatusGroup');

    if (task) {
      document.getElementById('taskModalTitle').textContent = 'Edit Study Task';
      document.getElementById('taskSubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> Update Task';
      document.getElementById('taskIdInput').value = task.id;
      document.getElementById('taskTitleInput').value = task.title;
      document.getElementById('taskDescInput').value = task.description || '';
      document.getElementById('taskSubjectSelect').value = task.subjectId;
      document.getElementById('taskDueDateInput').value = task.dueDate;
      document.getElementById('taskCompletedCheckbox').checked = Boolean(task.completed);
      statusGroup.classList.remove('hidden');
    } else {
      document.getElementById('taskModalTitle').textContent = 'Add Study Task';
      document.getElementById('taskSubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> Save Task';
      document.getElementById('taskIdInput').value = '';
      document.getElementById('taskDueDateInput').value = presetDate || getTodayISO();
      document.getElementById('taskCompletedCheckbox').checked = false;
      // Pre-select the filtered subject if one is active
      if (ui.taskSubjectFilter !== 'all' && getSubjectById(ui.taskSubjectFilter)) {
        document.getElementById('taskSubjectSelect').value = ui.taskSubjectFilter;
      } else if (state.subjects.length === 1) {
        document.getElementById('taskSubjectSelect').value = state.subjects[0].id;
      }
      statusGroup.classList.add('hidden');
    }

    openModal('taskModal');
  }

  function handleTaskSubmit(event) {
    event.preventDefault();
    const form = event.target;
    clearFormErrors(form);

    const id = document.getElementById('taskIdInput').value.trim();
    const title = document.getElementById('taskTitleInput').value.trim();
    const description = document.getElementById('taskDescInput').value.trim();
    const subjectId = document.getElementById('taskSubjectSelect').value;
    const dueDate = document.getElementById('taskDueDateInput').value;
    const completed = document.getElementById('taskCompletedCheckbox').checked;

    let isValid = true;

    if (!title) {
      setFieldError('taskTitleInput', 'taskTitleError', 'Please enter a task title.');
      isValid = false;
    }

    if (state.subjects.length === 0) {
      setFieldError('taskSubjectSelect', 'taskSubjectError', 'Please add a subject before creating a task.');
      isValid = false;
    } else if (!subjectId || !getSubjectById(subjectId)) {
      setFieldError('taskSubjectSelect', 'taskSubjectError', 'Please choose a subject.');
      isValid = false;
    }

    if (!dueDate || !parseLocalDate(dueDate)) {
      setFieldError('taskDueDateInput', 'taskDueDateError', 'Please select a valid due date.');
      isValid = false;
    }

    if (!isValid) return;

    if (id) {
      const existing = state.tasks.find((t) => t.id === id);
      if (existing) {
        existing.title = title;
        existing.description = description;
        existing.subjectId = subjectId;
        existing.dueDate = dueDate;
        existing.completed = completed;
        if (saveData()) {
          showToast(`Updated "${title}".`, 'success');
        }
      }
    } else {
      state.tasks.push({
        id: generateId('task'),
        title,
        description,
        subjectId,
        dueDate,
        completed: false,
        createdAt: Date.now()
      });
      if (saveData()) {
        showToast(`Task "${title}" added to your planner.`, 'success');
      }
    }

    closeModal('taskModal');
    renderAll();
  }

  /* ========================================================================
     11. CRUD Action Dispatchers
     ======================================================================== */

  function toggleTaskCompletion(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.completed = !task.completed;
    if (saveData()) {
      showToast(
        task.completed ? `Completed "${task.title}"!` : `Marked "${task.title}" as pending.`,
        task.completed ? 'success' : 'info'
      );
    }
    renderAll();
  }

  function requestDeleteTask(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    openConfirmModal({
      title: 'Delete Study Task?',
      message: `Are you sure you want to delete "${task.title}"? This action cannot be undone.`,
      confirmLabel: 'Delete Task',
      onConfirm: () => {
        state.tasks = state.tasks.filter((t) => t.id !== taskId);
        if (saveData()) {
          showToast(`Deleted "${task.title}".`, 'info');
        }
        renderAll();
      }
    });
  }

  function requestDeleteSubject(subjectId) {
    const subject = getSubjectById(subjectId);
    if (!subject) return;
    const linkedCount = state.tasks.filter((t) => t.subjectId === subjectId).length;
    const extraMsg =
      linkedCount > 0
        ? ` This will also remove ${linkedCount} linked study task${linkedCount === 1 ? '' : 's'}.`
        : '';

    openConfirmModal({
      title: 'Delete Subject?',
      message: `Remove "${subject.name}" from your planner?${extraMsg}`,
      confirmLabel: 'Delete Subject',
      onConfirm: () => {
        state.subjects = state.subjects.filter((s) => s.id !== subjectId);
        state.tasks = state.tasks.filter((t) => t.subjectId !== subjectId);
        if (ui.taskSubjectFilter === subjectId) {
          ui.taskSubjectFilter = 'all';
        }
        if (saveData()) {
          showToast(`Deleted subject "${subject.name}".`, 'info');
        }
        renderAll();
      }
    });
  }

  function requestLoadDemoData() {
    const applyDemo = () => {
      state = createSampleData();
      ui.taskStatusFilter = 'all';
      ui.taskSubjectFilter = 'all';
      ui.taskSearchQuery = '';
      document.getElementById('taskSearchInput').value = '';
      if (saveData()) {
        showToast('Sample study subjects and tasks loaded.', 'success');
      }
      renderAll();
    };

    if (state.subjects.length === 0 && state.tasks.length === 0) {
      applyDemo();
      return;
    }

    openConfirmModal({
      title: 'Load Demo Data?',
      message: 'This will replace your current subjects and tasks with starter sample data so you can explore EduTrack.',
      confirmLabel: 'Load Demo Data',
      onConfirm: applyDemo
    });
  }

  /* ========================================================================
     12. Event Listeners Initialization
     ======================================================================== */

  function bindEvents() {
    // Sidebar navigation buttons
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.view));
    });

    // Mobile drawer controls
    document.getElementById('menuToggleBtn').addEventListener('click', openMobileSidebar);
    document.getElementById('sidebarCloseBtn').addEventListener('click', closeMobileSidebar);
    document.getElementById('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    // Primary quick-action buttons
    document.getElementById('quickAddSubjectBtn').addEventListener('click', () => openSubjectModal());
    document.getElementById('subjectsAddBtn').addEventListener('click', () => openSubjectModal());
    document.getElementById('quickAddTaskBtn').addEventListener('click', () => openTaskModal());
    document.getElementById('heroAddTaskBtn').addEventListener('click', () => openTaskModal());
    document.getElementById('tasksAddBtn').addEventListener('click', () => openTaskModal());
    document.getElementById('plannerAddTodayBtn').addEventListener('click', () => openTaskModal(null, getTodayISO()));
    document.getElementById('resetSampleDataBtn').addEventListener('click', requestLoadDemoData);

    // Toggle completed archive inside planner
    document.getElementById('toggleCompletedPlannerBtn').addEventListener('click', () => {
      ui.showCompletedInPlanner = !ui.showCompletedInPlanner;
      renderPlanner();
    });

    // Task status filter tabs
    document.querySelectorAll('.filter-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        ui.taskStatusFilter = tab.dataset.statusFilter;
        renderTasks();
      });
    });

    // Task search, subject filter & sort
    document.getElementById('taskSearchInput').addEventListener('input', (e) => {
      ui.taskSearchQuery = e.target.value;
      renderTasks();
    });

    document.getElementById('taskSubjectFilter').addEventListener('change', (e) => {
      ui.taskSubjectFilter = e.target.value;
      renderTasks();
    });

    document.getElementById('taskSortSelect').addEventListener('change', (e) => {
      ui.taskSort = e.target.value;
      renderTasks();
    });

    // Forms
    document.getElementById('subjectForm').addEventListener('submit', handleSubjectSubmit);
    document.getElementById('taskForm').addEventListener('submit', handleTaskSubmit);

    // Clear inline validation errors as soon as the user corrects a field
    const fieldErrorBindings = [
      ['subjectNameInput', 'subjectNameError', 'input'],
      ['taskTitleInput', 'taskTitleError', 'input'],
      ['taskSubjectSelect', 'taskSubjectError', 'change'],
      ['taskDueDateInput', 'taskDueDateError', 'change']
    ];
    fieldErrorBindings.forEach(([inputId, errorId, evt]) => {
      const inputEl = document.getElementById(inputId);
      const errorEl = document.getElementById(errorId);
      if (inputEl && errorEl) {
        inputEl.addEventListener(evt, () => {
          inputEl.classList.remove('invalid');
          errorEl.textContent = '';
        });
      }
    });

    // Subject color & icon pickers (event delegation)
    document.getElementById('subjectColorPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('.swatch-btn');
      if (!btn) return;
      ui.selectedSubjectColor = btn.dataset.color;
      renderSubjectPickers();
    });

    document.getElementById('subjectIconPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('.icon-choice-btn');
      if (!btn) return;
      ui.selectedSubjectIcon = btn.dataset.icon;
      renderSubjectPickers();
    });

    // Confirm delete modal action
    document.getElementById('confirmDeleteBtn').addEventListener('click', () => {
      const action = ui.pendingConfirmAction;
      ui.pendingConfirmAction = null;
      closeModal('confirmModal');
      if (typeof action === 'function') action();
    });

    // Close modals via close buttons or backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });

    // Global Escape key handler
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const openModalEl = document.querySelector('.modal-overlay.open');
        if (openModalEl) {
          closeModal(openModalEl.id);
        } else {
          closeMobileSidebar();
        }
      }
    });

    // Delegated clicks for dynamically rendered cards, tasks, and links
    document.addEventListener('click', (e) => {
      const gotoBtn = e.target.closest('[data-goto]');
      if (gotoBtn) {
        navigateTo(gotoBtn.dataset.goto);
        return;
      }

      if (e.target.closest('[data-open-add-task]')) {
        openTaskModal();
        return;
      }

      if (e.target.closest('[data-open-add-task-today]')) {
        openTaskModal(null, getTodayISO());
        return;
      }

      if (e.target.closest('[data-open-add-subject]')) {
        openSubjectModal();
        return;
      }

      if (e.target.closest('[data-reset-filters]')) {
        ui.taskStatusFilter = 'all';
        ui.taskSubjectFilter = 'all';
        ui.taskSearchQuery = '';
        document.getElementById('taskSearchInput').value = '';
        document.getElementById('taskSubjectFilter').value = 'all';
        renderTasks();
        return;
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;

      const { action, id } = actionBtn.dataset;
      switch (action) {
        case 'toggle-task':
          toggleTaskCompletion(id);
          break;
        case 'edit-task': {
          const task = state.tasks.find((t) => t.id === id);
          if (task) openTaskModal(task);
          break;
        }
        case 'delete-task':
          requestDeleteTask(id);
          break;
        case 'edit-subject': {
          const subj = getSubjectById(id);
          if (subj) openSubjectModal(subj);
          break;
        }
        case 'delete-subject':
          requestDeleteSubject(id);
          break;
        case 'view-subject-tasks':
          ui.taskSubjectFilter = id;
          ui.taskStatusFilter = 'all';
          navigateTo('tasks');
          renderTasks();
          document.getElementById('taskSubjectFilter').value = id;
          break;
        default:
          break;
      }
    });
  }

  /* ========================================================================
     13. Bootstrap Application
     ======================================================================== */

  function init() {
    document.getElementById('todayDateLabel').textContent = formatDate(getTodayISO(), {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });

    loadData();
    bindEvents();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
