import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Clock3, FilePenLine, Flag, ListChecks, SquareMinus, SquarePlus, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { newPracticeClock } from '../../server/practice-clock';
import { QuestionTiming, useQuestionTiming, VisitTimes } from '../components/QuestionTiming';
import { isValidQuestionResponse, SavedAnswerError } from '../../server/response-validation';
import { api } from '../api';
import { MockSectionConflict } from '../../server/mock-section';
import { Brand } from '../components/Brand';
import { CalculatorPanel } from '../components/CalculatorPanel';
import { PracticeChart } from '../components/PracticeChart';
import { QuestionTable } from '../components/QuestionTable';
import { QuestionText } from '../components/QuestionText';
import { ExamArrowLeftIcon, ExamArrowRightIcon, ExamCalculatorIcon, ExamFlagIcon, ExamNavigatorIcon, ExamPositionIcon, ExamQuitIcon } from '../components/ExamIcons';
import { sectionNames } from '../components/Shell';
import { useAppState } from '../context';
import { isUnanswered, validResponseMap } from '../scoreIntegrity';
import type { Attempt, PublicQuestion, ResponseValue, Section } from '../types';

const sectionOrder: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const questionAssetPath = /^\/api\/attempts\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/imported-assets\/question\/(?:vr|dm|qr)\/([^/?#]+)$/;
const questionAssetFile = /^[a-z0-9-]+\.(?:png|jpe?g|gif|webp)$/i;
type SavePayload = Parameters<typeof api.save>[1];

function newSaveQueue() {
  return {
    invalidated: false,
    tail: Promise.resolve(),
    failures: new Map<string, { payload: SavePayload; message: string }>(),
    missingVisits: new Map<number, SavePayload>(),
    retrying: false,
  };
}

function saveKey(payload: SavePayload) {
  if (payload.response) return 'answer:' + payload.response.questionId;
  if (payload.flag) return 'flag:' + payload.flag.questionId;
  return payload.currentIndex === undefined ? 'elapsed' : 'position';
}

function seenIdsOnLoad(attempt: Attempt) {
  const section = attempt.activityType === 'full' ? sectionOrder[attempt.currentSection] : attempt.section;
  const ids = section ? attempt.questionIds[section] : [];
  const seen = new Set<string>();
  const current = ids[attempt.currentIndex];
  if (current) seen.add(current);
  // Navigator jumps can leave gaps, including in attempts resumed on a later question.
  if (attempt.activityType === 'practice' && Array.isArray(attempt.visitedIndexes)) {
    for (const index of attempt.visitedIndexes) {
      if (Number.isInteger(index) && index >= 0 && index < ids.length && ids[index]) seen.add(ids[index]);
    }
  }
  return seen;
}

async function loadExamAttempt(id: string, isCurrent: () => boolean, beginAfterSection?: number) {
  let previous: Attempt | undefined;
  for (let read = 0; read < 2; read++) {
    const sentAt = performance.now();
    // A slow section start may need confirmation too. Never repeat the POST.
    const value = read === 0 && beginAfterSection !== undefined
      ? await api.beginSection(id, beginAfterSection) : await api.attempt(id);
    if (value.status === 'active' && !validResponseMap(value.responses)) {
      throw new Error('Your saved answers could not be read. Please reload the attempt.');
    }
    if (!isCurrent() || value.mode !== 'timed'
      || value.status !== 'active' || value.deadline === null) return value;
    const observed = value.practiceObservedAt;
    if (previous && previous.currentSection === value.currentSection &&
      (observed === undefined || !Number.isSafeInteger(observed) || observed < previous.practiceObservedAt!)) break;
    // A partial rollback can leave wall time between the sample and expiry.
    // The sample was taken during the round trip, not necessarily at receipt.
    // If delivery may have crossed expiry, confirm once before mounting inputs.
    // Adding the whole round trip to the displayed clock could expire early.
    const roundTrip = Math.ceil(performance.now() - sentAt);
    if (observed === undefined || !Number.isSafeInteger(observed) || Date.now() >= value.deadline
      || observed >= value.deadline || observed + roundTrip < value.deadline) return value;
    previous = value;
  }
  const activity = previous?.activityType === 'practice' ? 'Practice' : 'rehearsal';
  throw new Error(`Could not confirm the remaining ${activity} time. Please try again.`);
}

export { QuestionView as MockQuestionView, examShortcut as mockExamShortcut };
function examShortcut(event: KeyboardEvent, resetPendingScroll: () => void) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey
    || event.shiftKey || event.getModifierState('AltGraph')) return;
  const screen = document.querySelector<HTMLElement>('.exam-screen');
  if (!screen && event.altKey && document.querySelector('.prescore-screen')) {
    if (document.querySelector('.time-expired-backdrop')) return;
    const modal = document.querySelector('.modal-backdrop');
    const root = modal ?? document.querySelector('.prescore-footer');
    const key = event.code.replace(/^Key/, '') || event.key.toUpperCase();
    if (!/^[AEIVYN]$/.test(key)) return;
    const button = root?.querySelector<HTMLButtonElement>(`button[aria-keyshortcuts="Alt+${key}"]`);
    if (!button) return;
    event.preventDefault();
    if (!button.disabled && !event.repeat) { button.focus(); button.click(); }
    return;
  }
  const target = event.target instanceof Element ? event.target : document.activeElement;
  if (!screen || document.querySelector('dialog[open], [aria-modal="true"]:not(dialog)')
    || target?.closest('input:not([type="radio"]), textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])')) return;

  if (!event.altKey) {
    // The timing list and tour can scroll separately from the question.
    // Let the focused tool handle plain keys without selecting an answer
    // or redirecting its native scroll to the first available exam pane.
    if (target?.closest('.calculator, .exam-tools')) return;
    // C clears the calculator. Moving focus to its own launcher must
    // never turn a clear keystroke into an answer on the question behind it.
    if (target?.closest('[aria-keyshortcuts="Alt+C"]') && screen.querySelector('.calculator')) return;
    const page = event.key === 'PageUp' || event.key === 'PageDown';
    const arrow = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (page || arrow) {
      // Keep native scrolling inside a long save message.
      if (target?.closest('.save-error [role="alert"]')) return;
      // Radios and the split divider use native/group-specific arrow keys.
      if (arrow && target?.closest('input, [role="separator"]')) return;
      resetPendingScroll();
      const panes = Array.from(screen.querySelectorAll<HTMLElement>('.stimulus-pane, .answer-pane, .question-layout, .exam-body'))
        .filter(pane => pane.scrollHeight > pane.clientHeight && getComputedStyle(pane).overflowY === 'auto');
      const pane = panes.find(item => target && item.contains(target)) ?? panes[0];
      if (!pane) return;
      event.preventDefault();
      const direction = event.key.endsWith('Up') ? -1 : 1;
      pane.scrollTop += direction * (page ? Math.max(1, pane.clientHeight - 24) : 40);
      return;
    }
  }

  // macOS Option can yield a dead key. Match its physical letter for Alt
  // shortcuts, and the typed letter for unmodified answer choices.
  const letter = event.altKey && event.code ? event.code.replace(/^Key/, '') : event.key.toUpperCase();
  if (!(event.altKey ? /^[NPCFV]$/ : /^[A-E]$/).test(letter)) return;
  const shortcut = event.altKey ? `Alt+${letter}` : letter;
  const control = screen.querySelector<HTMLElement>(`[aria-keyshortcuts="${shortcut}"]`);
  if (!control) return;
  event.preventDefault();
  if (event.repeat || control.matches(':disabled')) return;
  // Use the same radio and toolbar actions as a pointer, including save
  // ordering, correction, deadline checks and final-question behaviour.
  if (control instanceof HTMLInputElement) control.focus();
  else if (letter === 'N' || letter === 'P') control.focus({ preventScroll: true });
  control.click();
}

import { useProfile } from '../profile';

export function Exam() {
  const profile = useProfile();
  const [zoom, setZoom] = useState(100);
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error: availabilityError, refresh } = useAppState();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [actionError, setError] = useState<string | SavedAnswerError>('');
  const [saveError, setSaveError] = useState('');
  const [retryingSave, setRetryingSave] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const error = saveError || (actionError instanceof SavedAnswerError ? actionError.message : actionError);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [navigatorReturnToEnd, setNavigatorReturnToEnd] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [prescoreOpen, setPrescoreOpen] = useState(false);
  const [quitOpen, setQuitOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const calculatorRef = useRef<{ focus: () => void }>(null);
  const openCalculator = () => {
    if (calculatorRef.current) calculatorRef.current.focus();
    else setCalculatorOpen(true);
  };
  const [reportOpen, setReportOpen] = useState(false);
  const [seenQuestionIds, setSeenQuestionIds] = useState<Set<string>>(() => new Set());
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [submissionBusy, setSubmissionBusy] = useState(false);
  const [quitBusy, setQuitBusy] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [overtime, setOvertime] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [timeExpiredOpen, setTimeExpiredOpen] = useState(false);
  const [timeDecisionBusy, setTimeDecisionBusy] = useState(false);
  const mountedRef = useRef(false);
  const attemptRef = useRef<Attempt | null>(null);
  const elapsedRef = useRef(0);
  const elapsedBaseRef = useRef(0);
  const elapsedAnchorRef = useRef(0);
  const timedNowRef = useRef<(() => number) | null>(null);
  const autoRef = useRef(false);
  const saveQueue = useRef(newSaveQueue());
  const transitionAttemptRef = useRef<string | null>(null);
  const submissionAttemptRef = useRef<string | null>(null);
  const quitAttemptRef = useRef<string | null>(null);
  const timeDecisionAttemptRef = useRef<string | null>(null);
  const expiryActionRef = useRef<'switch' | 'submit'>('switch');
  const timeExpiredSwitchRef = useRef<HTMLButtonElement | null>(null);
  const timeExpiredSubmitRef = useRef<HTMLButtonElement | null>(null);
  const transitionStartRef = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { attemptRef.current = attempt; }, [attempt]);

  const showAttempt = useCallback((value: Attempt) => {
    if (value.status === 'submitted') { navigate(`/results/${value.id}`, { replace: true }); return; }
    // Each full mock section has its own deadline. Anchor the display, visits
    // and mutation guard to the same observation before mounting its inputs.
    timedNowRef.current = value.mode === 'timed' && value.status === 'active'
      ? newPracticeClock(value.practiceObservedAt) : null;
    const now = timedNowRef.current?.() ?? Date.now();
    elapsedAnchorRef.current = now;
    elapsedRef.current = value.elapsedSeconds;
    elapsedBaseRef.current = value.elapsedSeconds;
    setElapsed(value.elapsedSeconds);
    setRemaining(timedNowRef.current && value.deadline !== null
      ? Math.max(0, Math.ceil((value.deadline - now) / 1000)) : 0);
    setSeenQuestionIds(seenIdsOnLoad(value));
    attemptRef.current = value;
    setAttempt(value);
  }, [navigate]);

  useLayoutEffect(() => {
    if (!id) return;
    let active = true;
    setAttempt(null);
    attemptRef.current = null;
    setError('');
    setNavigatorOpen(false);
    setNavigatorReturnToEnd(false);
    setConfirmOpen(false);
    setPrescoreOpen(false);
    setQuitOpen(false);
    setCalculatorOpen(false);
    setReportOpen(false);
    setSeenQuestionIds(new Set());
    setRemaining(0);
    setOvertime(0);
    setElapsed(0);
    setTimeExpiredOpen(false);
    setTimeDecisionBusy(false);
    elapsedRef.current = 0;
    elapsedBaseRef.current = 0;
    elapsedAnchorRef.current = 0;
    timedNowRef.current = null;
    autoRef.current = false;
    saveQueue.current = newSaveQueue();
    setSaveError('');
    setRetryingSave(false);
    transitionAttemptRef.current = null;
    setTransitionBusy(false);
    submissionAttemptRef.current = null;
    setSubmissionBusy(false);
    quitAttemptRef.current = null;
    setQuitBusy(false);
    timeDecisionAttemptRef.current = null;
    void loadExamAttempt(id, () => active && mountedRef.current).then((value) => {
      if (!active || !mountedRef.current) return;
      showAttempt(value);
    }).catch((cause: unknown) => {
      if (active && mountedRef.current) setError(cause instanceof Error ? cause.message : 'Attempt could not be loaded');
    });
    return () => { active = false; };
  }, [id, loadVersion, showAttempt]);

  const currentSection = attempt ? (attempt.activityType === 'full' ? sectionOrder[attempt.currentSection] : attempt.section) : null;
  const ids = useMemo(() => currentSection && attempt ? attempt.questionIds[currentSection] : [], [attempt, currentSection]);
  const currentId = ids[attempt?.currentIndex ?? 0];
  const question = attempt?.questions.find((item) => item.id === currentId);
  const attemptId = attempt?.id;
  const attemptMode = attempt?.mode;
  const attemptStatus = attempt?.status;
  const attemptDeadline = attempt?.deadline;
  const timing = useQuestionTiming(attemptId, question?.id, attemptDeadline ?? null,
    attemptId === id && attemptStatus === 'active' && !prescoreOpen && !navigatorOpen && !reportOpen
      && !quitOpen && !confirmOpen && !timeExpiredOpen && !submissionBusy && !quitBusy && !timeDecisionBusy, timedNowRef);

  // A submission in another tab or an expired rehearsal can turn an in-flight
  // PATCH into a successful read of a locked attempt. Stop all queued edits,
  // including retries, without taking over a newer visit.
  const stopEditing = useCallback((queue: ReturnType<typeof newSaveQueue>, attemptId: string, status?: Attempt['status']) => {
    queue.invalidated = true;
    if (!mountedRef.current || saveQueue.current !== queue || attemptRef.current?.id !== attemptId) return;
    if (status === 'submitted') {
      navigate(`/results/${attemptId}`, { replace: true });
      void refresh().catch(() => undefined);
    } else setLoadVersion(version => version + 1);
  }, [navigate, refresh]);

  // Answers and flags are absolute. Practice moves also record distinct visits.
  // A flush reads failures *inside* the queue, after any newer corrections.
  const enqueueSave = useCallback((attemptId: string, payload: SavePayload | 'flush') => {
    const queue = saveQueue.current;
    const source = attemptRef.current;
    const practice = source?.activityType === 'practice';
    const current = () => !queue.invalidated && mountedRef.current && saveQueue.current === queue && attemptRef.current?.id === attemptId;
    // Bind queued writes and retries to the section visible when the user acted.
    const queued = payload === 'flush' ? null
      : { ...payload, mutationInitiatedAt: payload.mutationInitiatedAt ?? Date.now(),
          ...(source?.activityType === 'full' && { expectedSectionIndex: source.currentSection }) };
    queue.tail = queue.tail.then(async () => {
      if (queue.invalidated) return;
      const pending = queued ? [queued] : Array.from(queue.failures.values(), failure => failure.payload);
      for (const write of pending) {
        if (!queued && !current()) return;
        const key = saveKey(write);
        // Retry each missing visit once with its original timestamp. Even if an
        // earlier retry fails, finish with the latest position on every pass.
        const visits = practice && write.currentIndex !== undefined ? queue.missingVisits : null;
        if (visits) visits.delete(write.currentIndex!);
        const batch = visits ? [...visits.values(), write] : [write];
        let message = '';
        for (const item of batch) {
          try {
            const saved = await api.save(attemptId, item);
            if (saved.status !== 'active') {
              stopEditing(queue, attemptId, saved.status);
              return;
            }
            visits?.delete(item.currentIndex!);
            if (current() && item.response) {
              setError(previous => previous instanceof SavedAnswerError && previous.questionId === item.response?.questionId ? '' : previous);
            }
          } catch (cause) {
            if (cause instanceof MockSectionConflict) {
              stopEditing(queue, attemptId);
              return;
            }
            visits?.set(item.currentIndex!, item);
            message ||= cause instanceof Error && cause.message ? cause.message : 'Attempt update was not saved';
          }
        }
        if (message) queue.failures.set(key, { payload: write, message });
        else queue.failures.delete(key);
      }
      if (current()) setSaveError(queue.failures.values().next().value?.message ?? '');
    });
    return queue.tail.then(() => current() && queue.failures.size === 0);
  }, [stopEditing]);

  const retrySave = async () => {
    const queue = saveQueue.current;
    if (!attemptId || queue.retrying || submissionAttemptRef.current || quitAttemptRef.current || timeDecisionAttemptRef.current) return;
    queue.retrying = true;
    setRetryingSave(true);
    try {
      await enqueueSave(attemptId, 'flush');
    } finally {
      queue.retrying = false;
      if (mountedRef.current && saveQueue.current === queue) setRetryingSave(false);
    }
  };

  const completeSection = useCallback(async () => {
    const started = attemptRef.current;
    if (!started || submissionAttemptRef.current || quitAttemptRef.current || timeDecisionAttemptRef.current) return;
    const queue = saveQueue.current;
    submissionAttemptRef.current = started.id;
    if (mountedRef.current) setSubmissionBusy(true);
    try {
      const expiredRehearsal = started.activityType !== 'practice' && autoRef.current;
      let observed: Attempt | undefined;
      if (expiredRehearsal) {
        // The adapters finalise rehearsals on expiry. Read the authoritative
        // state before retrying a write that might belong to an old section.
        await queue.tail;
        if (queue.invalidated || !mountedRef.current || queue !== saveQueue.current) return;
        observed = await api.attempt(started.id);
        if (!mountedRef.current || queue !== saveQueue.current) return;
        if (observed.currentSection !== started.currentSection) {
          setLoadVersion(version => version + 1);
          return;
        }
      }
      if ((!observed || observed.status === 'active') && !await enqueueSave(started.id, 'flush')) return;
      const current = attemptRef.current;
      if (!current || current.id !== started.id) return;
      const saved = observed && observed.status !== 'active' ? observed : await api.save(current.id, {
        ...(current.activityType === 'full' && { expectedSectionIndex: current.currentSection }),
        currentIndex: current.currentIndex,
        elapsedSeconds: current.mode === 'untimed' ? elapsedRef.current : undefined,
      });
      if (!mountedRef.current || queue !== saveQueue.current) return;
      // Another tab can advance between the read and the final position save.
      if (current.activityType === 'full' && saved.currentSection !== current.currentSection) {
        setLoadVersion(version => version + 1);
        return;
      }
      const value = saved.status !== 'active' ? saved
        : current.activityType === 'full' ? await api.endSection(current.id, current.currentSection) : await api.submit(current.id);
      // The confirmed submission or section transition is authoritative.
      // A slow History read must not leave both expiry actions disabled.
      void refresh().catch(() => undefined);
      if (!mountedRef.current || queue !== saveQueue.current || attemptRef.current?.id !== current.id) return;
      if (value.status === 'submitted') navigate(`/results/${value.id}`);
      else {
        // The old section is now locked. Never replay its failed saves into
        // the next one, even if a response was lost before timeout.
        queue.failures.clear();
        setSaveError('');
        attemptRef.current = value;
        setAttempt(value);
        setNavigatorOpen(false);
        setConfirmOpen(false);
        setReportOpen(false);
        setCalculatorOpen(false);
        setTimeExpiredOpen(false);
        setError('');
        autoRef.current = false;
      }
    } catch (cause) {
      if (mountedRef.current && queue === saveQueue.current) {
        if (cause instanceof MockSectionConflict) setLoadVersion(version => version + 1);
        else if (cause instanceof SavedAnswerError) setError(cause);
        else setError(cause instanceof Error ? cause.message : 'Could not finish attempt');
      }
    } finally {
      if (queue === saveQueue.current && submissionAttemptRef.current === started.id) {
        submissionAttemptRef.current = null;
        if (mountedRef.current && attemptRef.current?.id === started.id) setSubmissionBusy(false);
      }
    }
  }, [enqueueSave, navigate, refresh]);

  const quitAttempt = useCallback(async () => {
    const started = attemptRef.current;
    if (!started || started.status !== 'active' || quitAttemptRef.current || submissionAttemptRef.current || timeDecisionAttemptRef.current) return;
    const queue = saveQueue.current;
    quitAttemptRef.current = started.id;
    if (mountedRef.current) {
      setError('');
      setQuitBusy(true);
    }
    try {
      if (!await enqueueSave(started.id, 'flush')) return;
      const current = attemptRef.current;
      if (!current || current.id !== started.id || current.status !== 'active' || current.currentSection !== started.currentSection) return;
      const saved = await api.save(current.id, {
        ...(current.activityType === 'practice' && { reserveQuestions: true }),
        ...(current.activityType === 'full' && { expectedSectionIndex: current.currentSection }),
        currentIndex: current.currentIndex,
        elapsedSeconds: current.mode === 'untimed' ? elapsedRef.current : undefined,
      });
      if (saved.status !== 'active') {
        stopEditing(queue, current.id, saved.status);
        return;
      }
      if (!mountedRef.current || queue !== saveQueue.current || attemptRef.current?.id !== current.id) return;
      await refresh().catch(() => undefined);
      if (!mountedRef.current || queue !== saveQueue.current || attemptRef.current?.id !== current.id) return;
      navigate(current.activityType === 'full' ? '/ucat/qbank/history/full-exam'
        : current.activityType === 'subtest' ? '/ucat/qbank/history/subtest' : '/ucat/qbank/history');
    } catch (cause) {
      if (mountedRef.current && queue === saveQueue.current) {
        if (cause instanceof MockSectionConflict) setLoadVersion(version => version + 1);
        else setError(cause instanceof Error ? cause.message : 'Could not quit attempt safely');
      }
    } finally {
      if (queue === saveQueue.current && quitAttemptRef.current === started.id) {
        quitAttemptRef.current = null;
        if (mountedRef.current && attemptRef.current?.id === started.id) setQuitBusy(false);
      }
    }
  }, [enqueueSave, navigate, refresh, stopEditing]);

  const switchToUntimed = useCallback(async () => {
    const started = attemptRef.current;
    if (!started || started.activityType !== 'practice' || started.mode !== 'timed' || timeDecisionAttemptRef.current || submissionAttemptRef.current || quitAttemptRef.current) return;
    expiryActionRef.current = 'switch';
    const queue = saveQueue.current;
    timeDecisionAttemptRef.current = started.id;
    if (mountedRef.current) {
      setError('');
      setTimeDecisionBusy(true);
    }
    try {
      if (!await enqueueSave(started.id, 'flush')) return;
      const current = attemptRef.current;
      if (!current || current.id !== started.id) return;
      const value = await api.switchToUntimed(current.id);
      // Resume from the saved attempt immediately, including its elapsed time.
      void refresh().catch(() => undefined);
      if (!mountedRef.current || queue !== saveQueue.current || attemptRef.current?.id !== current.id) return;
      attemptRef.current = value;
      setAttempt(value);
      setElapsed(value.elapsedSeconds);
      elapsedRef.current = value.elapsedSeconds;
      elapsedBaseRef.current = value.elapsedSeconds;
      elapsedAnchorRef.current = Date.now();
      timedNowRef.current = null;
      setRemaining(0);
      setOvertime(0);
      setTimeExpiredOpen(false);
      autoRef.current = false;
      setError('');
    } catch (cause) {
      if (mountedRef.current && queue === saveQueue.current) setError(cause instanceof Error ? cause.message : 'Could not switch to untimed mode');
    } finally {
      if (queue === saveQueue.current && timeDecisionAttemptRef.current === started.id) {
        timeDecisionAttemptRef.current = null;
        if (mountedRef.current && attemptRef.current?.id === started.id) setTimeDecisionBusy(false);
      }
    }
  }, [enqueueSave, refresh]);

  const submitExpiredAttempt = useCallback(async () => {
    const started = attemptRef.current;
    if (!started || submissionAttemptRef.current || timeDecisionAttemptRef.current || quitAttemptRef.current) return;
    expiryActionRef.current = 'submit';
    setError('');
    await completeSection();
  }, [completeSection]);

  useEffect(() => {
    if (!attemptId || attemptStatus !== 'active' || attemptMode !== 'untimed') return;
    const update = () => {
      const next = Math.max(elapsedRef.current, elapsedBaseRef.current + Math.floor((Date.now() - elapsedAnchorRef.current) / 1000));
      elapsedRef.current = next;
      setElapsed(next);
    };
    const timer = window.setInterval(update, 250);
    return () => window.clearInterval(timer);
  }, [attemptId, attemptMode, attemptStatus]);

  useEffect(() => {
    if (!attemptId || attemptStatus !== 'active' || attemptMode !== 'timed') return;
    const update = () => {
      const now = timedNowRef.current?.() ?? Date.now();
      const deadline = attemptDeadline ?? now;
      const value = Math.max(0, Math.ceil((deadline - now) / 1000));
      setRemaining(value);
      if (value > 0) return;
      const practice = attemptRef.current?.activityType === 'practice';
      if (practice) {
        setOvertime(Math.max(0, Math.floor((now - deadline) / 1000)));
      }
      // Let an in-flight rehearsal Quit finish. If that save fails, handle
      // expiry on the next tick. No previous dialog should mask its recovery.
      if (autoRef.current || (!practice && quitAttemptRef.current)) return;
      autoRef.current = true;
      expiryActionRef.current = practice ? 'switch' : 'submit';
      setNavigatorOpen(false);
      setConfirmOpen(false);
      setPrescoreOpen(false);
      setQuitOpen(false);
      setCalculatorOpen(false);
      setReportOpen(false);
      setTimeExpiredOpen(true);
      if (!practice) void completeSection();
    };
    update();
    const timer = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [attemptDeadline, attemptId, attemptMode, attemptStatus, completeSection]);

  useEffect(() => {
    if (!attemptId || attemptMode !== 'untimed' || attemptStatus !== 'active') return;
    const timer = window.setInterval(() => {
      if (!submissionAttemptRef.current && !quitAttemptRef.current) void enqueueSave(attemptId, { elapsedSeconds: elapsedRef.current });
    }, 10000);
    return () => window.clearInterval(timer);
  }, [attemptId, attemptMode, attemptStatus, enqueueSave]);

  // A click can land between the deadline and the next 250 ms timer tick.
  // Validate the exact timestamp that will be sent, before updating local state.
  const beginMutation = useCallback(() => {
    const current = attemptRef.current;
    if (!current || current.id !== attemptId || current.status !== 'active' || saveQueue.current.invalidated || submissionAttemptRef.current
      || quitAttemptRef.current || timeDecisionAttemptRef.current || timeExpiredOpen) return null;
    const mutationInitiatedAt = timedNowRef.current?.() ?? Date.now();
    if (current.mode === 'timed' && current.deadline !== null && mutationInitiatedAt >= current.deadline) return null;
    return { current, mutationInitiatedAt };
  }, [attemptId, timeExpiredOpen]);
  const saveResponse = (answer: string, statementId?: string) => {
    const mutation = beginMutation();
    if (!mutation || !question) return;
    const { current, mutationInitiatedAt } = mutation;
    const questionId = question.id;
    if (ids[current.currentIndex] !== questionId) return;
    // Several changes may arrive before the next render. Merge each row
    // with the last optimistic answer, then queue an immutable snapshot.
    const value = statementId === undefined ? answer
      : { ...statementAnswers(question, current.responses[questionId]), [statementId]: answer };
    const optimistic = { ...current, responses: { ...current.responses, [questionId]: value } };
    attemptRef.current = optimistic;
    setAttempt(optimistic);
    void enqueueSave(current.id, { mutationInitiatedAt, response: { questionId, value } });
  };
  const focusFirstQuestion = useRef(false);
  const move = (index: number, source?: 'previous') => {
    const mutation = beginMutation();
    if (!mutation) return;
    const { current, mutationInitiatedAt } = mutation;
    const next = Math.max(0, Math.min(ids.length - 1, index));
    focusFirstQuestion.current = source === 'previous' && next === 0;
    if (next !== current.currentIndex) setCalculatorOpen(false);
    const optimistic = { ...current, currentIndex: next };
    attemptRef.current = optimistic;
    setAttempt(optimistic);
    const nextId = ids[next];
    if (nextId) setSeenQuestionIds((seen) => new Set(seen).add(nextId));
    void enqueueSave(current.id, { mutationInitiatedAt, currentIndex: next, elapsedSeconds: current.mode === 'untimed' ? elapsedRef.current : undefined });
  };
  const toggleFlag = () => {
    const mutation = beginMutation();
    if (!mutation || !question) return;
    const { current, mutationInitiatedAt } = mutation;
    // A move can advance the optimistic cursor before React replaces the
    // toolbar handler. Never toggle the question we just left.
    if (ids[current.currentIndex] !== question.id) return;
    const flags = current.flags.includes(question.id) ? current.flags.filter((item) => item !== question.id) : [...current.flags, question.id];
    const optimistic = { ...current, flags };
    attemptRef.current = optimistic;
    setAttempt(optimistic);
    void enqueueSave(current.id, { mutationInitiatedAt, flag: { questionId: question.id, flagged: flags.includes(question.id) } });
  };
  const beginNext = async () => {
    if (!attempt || transitionAttemptRef.current) return;
    const queue = saveQueue.current;
    transitionAttemptRef.current = attempt.id;
    setTransitionBusy(true);
    try {
      const isCurrent = () => mountedRef.current && queue === saveQueue.current && attemptRef.current?.id === attempt.id;
      const value = await loadExamAttempt(attempt.id, isCurrent, attempt.currentSection);
      if (!isCurrent()) return;
      showAttempt(value);
      autoRef.current = false;
      setError('');
    } catch (cause) {
      if (mountedRef.current && queue === saveQueue.current) {
        if (cause instanceof MockSectionConflict) setLoadVersion(version => version + 1);
        else setError(cause instanceof Error ? cause.message : 'Could not start the next section');
      }
    } finally {
      if (queue === saveQueue.current && transitionAttemptRef.current === attempt.id) {
        transitionAttemptRef.current = null;
        if (mountedRef.current && attemptRef.current?.id === attempt.id) setTransitionBusy(false);
      }
    }
  };

  useEffect(() => {
    if (!navigatorOpen && !confirmOpen && !quitOpen && !reportOpen && !timeExpiredOpen) return;
    const closeOverlay = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (timeExpiredOpen) return;
      if (reportOpen) setReportOpen(false);
      else if (quitOpen && quitAttemptRef.current) return;
      else if (quitOpen) setQuitOpen(false);
      else if (confirmOpen && submissionAttemptRef.current) return;
      else if (confirmOpen && attemptRef.current?.activityType === 'practice') setConfirmOpen(false);
      else if (confirmOpen) { setConfirmOpen(false); setNavigatorReturnToEnd(true); setNavigatorOpen(true); }
      else setNavigatorOpen(false);
    };
    window.addEventListener('keydown', closeOverlay);
    return () => window.removeEventListener('keydown', closeOverlay);
  }, [confirmOpen, reportOpen, navigatorOpen, quitOpen, timeExpiredOpen]);

  useDialogFocus(navigatorOpen, '.navigator-overlay[role="dialog"]',
    navigatorReturnToEnd ? '.navigator-panel footer button:last-child' : undefined);
  // The source button unmounts when switching between a question and
  // Prescore. Move focus once, without stealing it back after a dialog.
  const wasPrescoreOpen = useRef(false);
  const dialogOpen = navigatorOpen || confirmOpen || quitOpen || reportOpen || timeExpiredOpen;
  useLayoutEffect(() => {
    if (prescoreOpen === wasPrescoreOpen.current) return;
    wasPrescoreOpen.current = prescoreOpen;
    if (dialogOpen || attemptId !== id || attemptStatus !== 'active') return;
    const target = prescoreOpen ? '.prescore-main > h1' : '.exam-status > [aria-label]';
    document.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [prescoreOpen, dialogOpen, attemptId, id, attemptStatus]);
  // Previous disables itself on question one. Wait for the new position
  // and any closing calculator's focus cleanup, but leave other jumps alone.
  useEffect(() => {
    if (!focusFirstQuestion.current) return;
    focusFirstQuestion.current = false;
    if (dialogOpen || prescoreOpen || attemptId !== id || attemptStatus !== 'active' || attempt?.currentIndex !== 0) return;
    document.querySelector<HTMLElement>('.exam-status > [aria-label]')?.focus({ preventScroll: true });
  }, [attempt?.currentIndex, dialogOpen, prescoreOpen, attemptId, id, attemptStatus]);
  useDialogFocus(confirmOpen, '.modal-backdrop[aria-labelledby="finish-attempt-title"]');
  // During submission both controls are disabled, so the browser can drop
  // focus onto the document. Only restore a lost focus after a failed save.
  useLayoutEffect(() => {
    if (!confirmOpen || submissionBusy || !error) return;
    const dialog = document.querySelector<HTMLElement>('[aria-labelledby="finish-attempt-title"]');
    dialog?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
    if (document.activeElement === document.body || document.activeElement === dialog) {
      dialog?.querySelector<HTMLButtonElement>('.button.outline')?.focus();
    }
  }, [confirmOpen, submissionBusy, error]);
  useDialogFocus(quitOpen, '.modal-backdrop[aria-labelledby="quit-attempt-title"]');
  useDialogFocus(timeExpiredOpen, '.time-expired-backdrop[aria-labelledby="time-expired-title"]');
  // Expiry can interrupt an earlier confirmation. Hold focus while the buttons
  // are disabled, then recover it before the next keyboard action, not a frame later.
  const decisionPending = quitBusy || submissionBusy || timeDecisionBusy;
  useLayoutEffect(() => {
    if (!timeExpiredOpen) return;
    const dialog = document.querySelector<HTMLElement>('.time-expired-backdrop');
    if (!dialog) return;
    if (decisionPending) {
      dialog.focus({ preventScroll: true });
      return;
    }
    if (error) dialog.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
    if (document.activeElement === dialog || document.activeElement === document.body) {
      const action = expiryActionRef.current === 'submit' ? timeExpiredSubmitRef : timeExpiredSwitchRef;
      action.current?.focus({ preventScroll: true });
    }
  }, [timeExpiredOpen, decisionPending, error]);
  useEffect(() => {
    if (attemptStatus !== 'transition') return;
    const frame = window.requestAnimationFrame(() => transitionStartRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [attemptId, attemptStatus]);

  if (error && !attempt) return <div className="center-message" role="alert"><h1>Attempt unavailable</h1><p>{error}</p><button className="button primary" onClick={() => setLoadVersion(value => value + 1)}>TRY AGAIN</button><button className="button outline" onClick={() => navigate('/ucat/qbank/practice/subtest')}>RETURN TO QBANK</button></div>;
  if (!attempt) return <div className="center-message">Loading attempt…</div>;
  if (attempt.status === 'transition') {
    const next = sectionOrder[Math.min(attempt.currentSection + 1, 3)];
    return <div className="transition-screen" data-evidence-state="isolated-rehearsal"><Brand /><main className="transition-card" aria-labelledby="transition-title" aria-describedby="transition-lock-copy"><span>SECTION COMPLETE</span><h1 id="transition-title">{sectionNames[sectionOrder[attempt.currentSection]]}</h1><p id="transition-lock-copy">Your answers are locked. Refreshing or using Back will not reopen this section.</p><div className="transition-next">Next section<h2>{sectionNames[next]}</h2><p>{attempt.questionIds[next].length} rehearsal questions · 3 minutes</p></div>{error && <p className="error-text" role="alert">{error}</p>}<button ref={transitionStartRef} className="button primary" disabled={transitionBusy} aria-busy={transitionBusy} onClick={beginNext}>{transitionBusy ? 'STARTING…' : 'START NEXT SECTION'}</button></main></div>;
  }
  if (!currentSection || !question) return <div className="center-message">The active section has no available questions.</div>;
  const incomplete = ids.filter((questionId) => !isComplete(attempt.questions.find((item) => item.id === questionId), attempt.responses[questionId])).length;
  const isLastFullSection = attempt.activityType === 'full' && attempt.currentSection === sectionOrder.length - 1;
  const isFinalQuestion = attempt.currentIndex === ids.length - 1;
  const isPractice = attempt.activityType === 'practice';
  const openNavigator = () => { setNavigatorReturnToEnd(false); setNavigatorOpen(true); };
  const advance = () => {
    if (!isFinalQuestion) return move(attempt.currentIndex + 1);
    setCalculatorOpen(false);
    if (isPractice) setPrescoreOpen(true);
    else openNavigator();
  };
  const isRehearsal = !availabilityError && data?.bankVersion === attempt.bankVersion
    && data.definitions.some(definition => definition.id === attempt.definitionId
      && definition.type === attempt.activityType && definition.rehearsal === true && definition.available
      && (definition.type === 'full' || definition.section === attempt.section));
  // A stale confirmation can still receive a click before the first expiry tick.
  // Only the explicit Time Expired actions may proceed after that boundary.
  const confirmPracticeAction = (action: () => Promise<void>) => {
    if (beginMutation()) void action();
  };
  const quitDialog = quitOpen && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="quit-attempt-title" tabIndex={-1}>
    <div className="modal quit-attempt-modal">
      <h2 id="quit-attempt-title">{isPractice ? 'Quit QBank Attempt' : isRehearsal ? 'Quit rehearsal?' : 'Quit unavailable'}</h2>
      {isPractice ? <>
        <p>If you quit this attempt without grading, it will be marked as &quot;In Progress&quot; on the QBank practice history page. These questions will not re-appear in future attempts.</p>
        <p>Are you sure you would like to quit?</p>
      </> : isRehearsal ? <>
        <p>Your progress will be saved in {attempt.activityType === 'full' ? 'Full Mock' : 'Subtest Mock'} History. Quitting will not submit your answers.</p>
        <p>The timer continues while you are away. Resume before time runs out.</p>
      </> : <p role="status">The local rehearsal could not be verified. The timer continues.</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="modal-actions">
        {isPractice || isRehearsal
          ? <button className="button outline" disabled={quitBusy} aria-busy={quitBusy} onClick={() => confirmPracticeAction(quitAttempt)}>Quit</button>
          : <button className="button outline" disabled={quitBusy} onClick={() => { void refresh().catch(() => undefined); }}>Try again</button>}
        <button className="button primary" disabled={quitBusy} onClick={() => setQuitOpen(false)}>Continue attempt</button>
      </div>
    </div>
  </div>;
  const incompleteCount = `${incomplete} incomplete ${incomplete === 1 ? 'question' : 'questions'}`;
  const finishDialog = confirmOpen && <div className={isPractice ? 'modal-backdrop practice-decision' : 'modal-backdrop'} role="dialog" aria-modal="true" aria-labelledby="finish-attempt-title" tabIndex={-1}>
    <div className="modal finish-attempt-modal">
      <h2 id="finish-attempt-title">{isPractice ? 'End Review' : isLastFullSection ? 'Submit full mock?' : attempt.activityType === 'full' ? 'End this section?' : 'End review?'}</h2>
      <div className="finish-attempt-copy">
        {isPractice ? <>
          <p>You have chosen to end the current review, but have {incompleteCount}. If you click Yes, you will NOT be able to return to this review.</p>
          <p>Are you sure you want to end this review?</p>
        </> : <p>You have {incompleteCount}. {isLastFullSection ? 'All sections will remain locked and the final result will be created once.' : attempt.activityType === 'full' ? 'This section will be locked and cannot be reopened.' : 'Submitting reveals answers and makes this result immutable.'}</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>
      <div className="modal-actions">
        {isPractice ? <>
          <button className="button primary" disabled={submissionBusy} aria-busy={submissionBusy} aria-label="Yes" aria-keyshortcuts="Alt+Y" onClick={() => confirmPracticeAction(completeSection)}><span><u>Y</u>es</span></button>
          <button type="button" aria-label="Close dialogue" className="decision-close" disabled={submissionBusy} onClick={() => setConfirmOpen(false)}><X aria-hidden size={14} /></button>
          <button className="button outline" disabled={submissionBusy} aria-label="No" aria-keyshortcuts="Alt+N" onClick={() => setConfirmOpen(false)}><span><u>N</u>o</span></button>
        </> : <>
          <button className="button outline" disabled={submissionBusy} onClick={() => { setConfirmOpen(false); setNavigatorReturnToEnd(true); setNavigatorOpen(true); }}>CANCEL</button>
          <button className="button primary" disabled={submissionBusy} aria-busy={submissionBusy} onClick={completeSection}>{attempt.activityType === 'full' && !isLastFullSection ? 'END SECTION' : 'SUBMIT'}</button>
        </>}
      </div>
    </div>
  </div>;
  const timeExpiredDialog = timeExpiredOpen && <div className="time-expired-backdrop" role="dialog" aria-modal="true" aria-labelledby="time-expired-title" aria-busy={decisionPending} tabIndex={-1}>
    <div className="time-expired-modal">
      <h2 id="time-expired-title">Time Expired</h2>
      <div className="time-expired-content">
        <span className="time-expired-info" aria-hidden="true">i</span>
        <div className="expiry-decision" onKeyDown={scrollExpiryMessage}>
          <div className="expiry-message" tabIndex={-1}>
            <strong>Your time has been reached.</strong>
            <p>You have chosen to complete this QBank attempt under timed conditions, which allows you to receive accurate feedback and percentile rankings. Please choose how you would like to proceed.</p>
            {error && <p className="time-expired-error" role="alert">{error}</p>}
          </div>
          <div className="time-expired-actions">
            <button ref={timeExpiredSwitchRef} disabled={decisionPending} aria-busy={timeDecisionBusy} onClick={() => { void switchToUntimed(); }}>Switch to untimed mode</button>
            <button ref={timeExpiredSubmitRef} disabled={decisionPending} aria-busy={submissionBusy} onClick={() => { void submitExpiredAttempt(); }}>Submit for grading</button>
          </div>
        </div>
      </div>
    </div>
  </div>;

  const expiredRehearsal = timeExpiredOpen && !isPractice && <div className="time-expired-backdrop"
    role="dialog" aria-modal="true" aria-labelledby="time-expired-title" tabIndex={-1} data-evidence-state="isolated-rehearsal">
    <div className="time-expired-modal">
      <h2 id="time-expired-title">Time Expired</h2>
      <div className="time-expired-content">
        <span className="time-expired-info" aria-hidden="true">i</span>
        <div className="expiry-decision" onKeyDown={scrollExpiryMessage}>
          {submissionBusy ? <p role="status">Finishing this rehearsal section…</p> : <>
            <div className="expiry-message" tabIndex={-1}>
              <strong>We couldn’t confirm the end of this section.</strong>
              {error && <p className="time-expired-error" role="alert">{error}</p>}
            </div>
            <div className="time-expired-actions">
              <button ref={timeExpiredSubmitRef} autoFocus onClick={() => { void submitExpiredAttempt(); }}>Try again</button>
            </div>
          </>}
        </div>
      </div>
    </div>
  </div>;

  // A correction may still be in flight when Next opens Prescore. Keep
  // the same recovery action there without making the user submit or quit.
  const saveFeedback = error && !confirmOpen && !quitOpen && !timeExpiredOpen && !navigatorOpen && !reportOpen && (
    <div className={prescoreOpen ? 'prescore-error error-text' : 'save-error'}>
      <span role="alert" tabIndex={prescoreOpen ? undefined : 0}>{error}</span>
      {saveError && <button type="button" className="text-button" disabled={retryingSave || submissionBusy || quitBusy} onClick={retrySave}>{retryingSave ? 'SAVING…' : 'RETRY SAVE'}</button>}
    </div>
  );
  const header = <header className="exam-header">
    <div className="exam-title">MedEntry QBank ({attempt.label}) - {ids.length} {ids.length === 1 ? 'Question' : 'Questions'} - {profile.name || 'Evaluation User'}</div>
    <div className="exam-status">
      <span className="exam-timer" role="timer" aria-live="off"><Clock3 className="exam-clock-icon" size={20} />{attempt.mode === 'timed' ? timeExpiredOpen ? `Overtime ${formatTime(overtime)}` : `Time remaining ${formatTime(remaining)}` : `Time elapsed ${formatTime(elapsed)}`}</span>
      {!prescoreOpen && <span tabIndex={-1} aria-label={`Question ${attempt.currentIndex + 1} of ${ids.length}`}><ExamPositionIcon className="exam-glyph exam-position-icon" />{attempt.currentIndex + 1} of {ids.length}</span>}
    </div>
  </header>;
  if (isPractice && prescoreOpen) return <>
    <PracticePrescore header={header} attempt={attempt} ids={ids} section={currentSection} seenQuestionIds={seenQuestionIds} feedback={saveFeedback} onJump={(index) => { move(index); setPrescoreOpen(false); }} onQuit={() => setQuitOpen(true)} onEnd={() => setConfirmOpen(true)} />
    {quitDialog}
    {finishDialog}
    {timeExpiredDialog}
  </>;

  return <div className="exam-screen">
    {header}
    <div className="exam-toolbar">
      <button onClick={openCalculator} aria-label="Open calculator" aria-keyshortcuts="Alt+C"><ExamCalculatorIcon className="exam-glyph exam-calculator-icon" /><span><u className="exam-hotkey">C</u>alculator</span></button>
      {profile.zoom && <div className="exam-zoom" role="group" aria-label="Question zoom">
        <button type="button" aria-label="Zoom out" disabled={zoom<=80} onClick={()=>setZoom(zoom-10)}>−</button>
        <button type="button" aria-label="Reset zoom" onClick={()=>setZoom(100)}>{zoom}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom>=160} onClick={()=>setZoom(zoom+10)}>+</button>
      </div>}
      <button className={attempt.flags.includes(question.id) ? 'active' : ''} aria-pressed={attempt.flags.includes(question.id)} onClick={toggleFlag} aria-label="Flag for review" aria-keyshortcuts="Alt+F"><ExamFlagIcon className="exam-glyph exam-flag-icon" /><span><u className="exam-hotkey">F</u>lag for review</span></button>
    </div>
    {saveFeedback}
    <main className="exam-body" style={profile.zoom && zoom!==100 ? {zoom:zoom/100,top:`calc(var(--exam-body-top, 87px) * ${100 / zoom})`,bottom:35*100/zoom} : undefined}><QuestionView attemptId={attempt.id} question={question} response={attempt.responses[question.id]} onChange={saveResponse} /></main>
    <QuestionTiming key={attempt.id} id={attempt.id} question={question.id} section={currentSection} ids={ids} jump={move}
      current={attempt.currentIndex} checkpoint={timing} reportOpen={reportOpen} setReportOpen={setReportOpen} />
    <footer className="exam-footer">
      <button className="exit-button" onClick={() => setQuitOpen(true)}><ExamQuitIcon className="exam-glyph exam-quit-icon" />Quit Question Bank</button>
      <div>
        <button disabled={attempt.currentIndex === 0} aria-label="Previous" aria-keyshortcuts="Alt+P" onClick={() => move(attempt.currentIndex - 1, 'previous')}><ExamArrowLeftIcon className="exam-glyph exam-arrow-icon" /><span><u className="exam-hotkey">P</u>revious</span></button>
        <button className="navigator-button" aria-label="Navigator" aria-keyshortcuts="Alt+V" onClick={openNavigator}><ExamNavigatorIcon className="exam-glyph exam-navigator-icon" /><span>Na<u className="exam-hotkey">v</u>igator</span></button>
        <button className={isFinalQuestion ? 'next-button terminal-next' : 'next-button'} aria-label="Next" aria-keyshortcuts="Alt+N"
          data-evidence-state={isFinalQuestion ? isPractice ? 'observed-prescore' : 'isolated-rehearsal' : undefined}
          onClick={advance}><span><u className="exam-hotkey">N</u>ext</span> <ExamArrowRightIcon className="exam-glyph exam-arrow-icon" /></button>
      </div>
    </footer>
    {(navigatorOpen || confirmOpen) && <Navigator suspended={confirmOpen} attempt={attempt} ids={ids} current={attempt.currentIndex} seenQuestionIds={seenQuestionIds} referenceContract={isPractice} onJump={(index) => { move(index); setNavigatorOpen(false); }} onClose={() => setNavigatorOpen(false)} onEnd={() => { setNavigatorOpen(false); setConfirmOpen(true); }} />}
    {quitDialog}
    {finishDialog}
    {isPractice ? timeExpiredDialog : expiredRehearsal}
    {calculatorOpen && <CalculatorPanel ref={calculatorRef} onClose={() => setCalculatorOpen(false)} />}
  </div>;
}

function scrollExpiryMessage(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const message = event.currentTarget.querySelector<HTMLElement>('.expiry-message');
  if (!message || message.scrollHeight <= message.clientHeight) return;
  const page = Math.max(1, message.clientHeight - 20);
  const offset = { PageUp: -page, PageDown: page, ArrowUp: -40, ArrowDown: 40, Home: -message.scrollHeight, End: message.scrollHeight };
  if (!Object.hasOwn(offset, event.key)) return;
  event.preventDefault();
  message.scrollTop += offset[event.key as keyof typeof offset];
}

function useDialogFocus(open: boolean, selector: string, preferred?: string) {
  useLayoutEffect(() => {
    if (!open) return;
    // Set focus as the dialog mounts. A later frame can otherwise take focus
    // back from Continue/No after the user has already tabbed there.
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overlay = document.querySelector<HTMLElement>(selector);
    if (!overlay) return;
    const controls = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const initial = preferred ? overlay.querySelector<HTMLElement>(preferred) : null;
    (initial ?? overlay.querySelector<HTMLElement>(controls) ?? overlay).focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = Array.from(overlay.querySelectorAll<HTMLElement>(controls)).filter((element) => element.offsetParent !== null);
      if (!focusable.length) { event.preventDefault(); overlay.focus(); return; }
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (!focusable.includes(document.activeElement as HTMLElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', trapFocus);
    return () => {
      window.removeEventListener('keydown', trapFocus);
      if (returnFocus?.isConnected && !returnFocus.matches(':disabled')) returnFocus.focus();
    };
  }, [open, selector, preferred]);
}

function statementAnswers(question: PublicQuestion, response?: ResponseValue) {
  // Carry forward only known, valid statements when correcting a damaged
  // response. Otherwise one stale key would also invalidate every new save.
  const values: Record<string, string> = Object.create(null);
  if (question.renderer === 'yesno' && validResponseMap(response)) {
    for (const { id } of question.statements ?? []) {
      const answer = response[id];
      if (answer === 'Yes' || answer === 'No') values[id] = answer;
    }
  }
  return values;
}

type Conclusion = 'Yes' | 'No';

function ConclusionBank({ statements, values, onChange }: {
  statements: NonNullable<PublicQuestion['statements']>;
  values: Record<string, string>;
  onChange: (answer: Conclusion, statementId: string) => void;
}) {
  const prefix = useId();
  const [choice, setChoice] = useState<Conclusion>();
  const [target, setTarget] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  // Keep the source inside this mounted question. Neither a text drop from
  // another tab nor a stale drag after navigation can change a response.
  const drag = useRef<Conclusion | null>(null);
  const touch = useRef<number | null>(null);
  const touchMoved = useRef(false);
  const clear = useCallback(() => {
    drag.current = null;
    // Escape can arrive while a finger is still down. Ignore the remainder
    // of that gesture, including a compatibility click on the source.
    if (touch.current !== null) touchMoved.current = true;
    touch.current = null;
    setHovered(undefined);
    setTarget(undefined);
    setChoice(undefined);
  }, []);
  useEffect(() => {
    // Navigator can return focus to the toolbar while a box or choice is
    // still armed. Cancel it without consuming the dialog's own Escape.
    const cancelPending = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
    };
    window.addEventListener('keydown', cancelPending, true);
    return () => window.removeEventListener('keydown', cancelPending, true);
  }, [clear]);
  const assign = (value: Conclusion, id: string) => {
    clear();
    onChange(value, id);
  };
  const touchTarget = (event: React.PointerEvent<HTMLButtonElement>) => {
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.yesno-target');
    if (!element || !event.currentTarget.closest('.dm-statement-workspace')?.contains(element)) return;
    return element.dataset.statement;
  };
  return <div className="dm-statement-workspace" role="group" aria-label="Conclusions" aria-describedby={prefix}>
    <span className="visually-hidden" id={prefix}>Drag Yes or No to a box, select a box and an answer in either order, or press Y or N while a box is focused. Repeat to replace an answer.</span>
    <div className="statement-list">{statements.map(({ id, text }, index) =>
      <div className="statement-row" key={id}>
        <div className="statement-copy" id={prefix + index}>
          <span className="statement-text"><QuestionText text={text} /></span>
        </div>
        <button type="button" className="yesno-target" data-statement={id} data-over={hovered === id || undefined}
          aria-labelledby={prefix + index} aria-description={values[id] ?? 'Unanswered'} aria-pressed={target === id}
          aria-keyshortcuts="Y N" title="Drop an answer here, select a choice, or press Y or N"
          onClick={() => choice ? assign(choice, id) : setTarget(target === id ? undefined : id)}
          onKeyDown={event => {
            if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing) return;
            const key = event.key.toLowerCase();
            if (key !== 'y' && key !== 'n' && key !== 'arrowup' && key !== 'arrowdown') return;
            event.preventDefault();
            if (!event.repeat) assign(key === 'y' || key === 'arrowup' ? 'Yes' : 'No', id);
          }}
          onDragOver={event => {
            if (!drag.current) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            setHovered(id);
          }}
          onDragLeave={() => setHovered(undefined)}
          onDrop={event => {
            event.preventDefault();
            if (drag.current) assign(drag.current, id);
          }}>{values[id]}</button>
      </div>)}</div>
    <div className="yesno-bank" role="group" aria-label="Answer bank">{(['Yes', 'No'] as const).map(value =>
      <button type="button" draggable key={value} aria-pressed={choice === value}
        onClick={event => {
          // Some browsers synthesize a click on the source after touch
          // capture ends. Do not arm a second answer after a drag.
          if (event.detail && touchMoved.current) return;
          if (target) assign(value, target);
          else setChoice(choice === value ? undefined : value);
        }}
        onPointerDown={event => {
          if (!event.isPrimary) return;
          touch.current = event.pointerType === 'touch' ? event.pointerId : null;
          touchMoved.current = false;
        }}
        onDragStart={event => {
          // Native dragging can cancel pointer capture. Let dragend own it.
          touch.current = null;
          touchMoved.current = true;
          drag.current = value;
          event.dataTransfer.effectAllowed = 'copy';
          event.dataTransfer.setData('text/plain', value);
        }}
        onDragEnd={clear}
        onPointerMove={event => {
          if (event.pointerId !== touch.current || !event.buttons) return;
          setHovered(touchTarget(event));
        }}
        onPointerCancel={event => { if (event.pointerId === touch.current) clear(); }}
        onLostPointerCapture={event => { if (event.pointerId === touch.current) clear(); }}
        onPointerUp={event => {
          if (event.pointerId !== touch.current) return;
          touch.current = null;
          const id = touchTarget(event);
          setHovered(undefined);
          const underFinger = document.elementFromPoint(event.clientX, event.clientY);
          touchMoved.current = !event.currentTarget.contains(underFinger);
          if (id) assign(value, id);
        }}>{value}</button>)}</div>
  </div>;
}

function QuestionView({ attemptId, question, response, onChange }: { attemptId: string; question: PublicQuestion; response?: ResponseValue; onChange: (answer: string, statementId?: string) => void }) {
  const split = Boolean(question.stimulus) && question.section !== 'DM' && question.section !== 'QR';
  const damaged = !isUnanswered(response) && !isValidQuestionResponse(question, response);
  const values = statementAnswers(question, response);
  const [leftWidth, setLeftWidth] = useState(60);
  const layoutRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layout = layoutRef.current!;
    const body = layout.parentElement!;
    const answers = layout.querySelector<HTMLElement>('.answer-pane')!;
    const choices = answers.querySelector<HTMLElement>('.dm-statement-workspace, .option-list')!;
    // Browsers can restore an old offset when overflow switches from visible
    // or clip back to auto. Reset each scroller once per question, when it
    // actually owns scroll, before bringing any focused choice into view.
    const pendingReset = new Set([body, layout, answers]);
    const resetPendingScroll = () => {
      for (const pane of pendingReset) {
        if (getComputedStyle(pane).overflowY !== 'auto') continue;
        pane.scrollTop = 0;
        pendingReset.delete(pane);
      }
    };
    const revealChoice = () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !choices.contains(focused)) return;
      const label = focused.closest('label') ?? focused;
      const bounds = body.getBoundingClientRect();
      const rect = label.getBoundingClientRect();
      const tools = body.nextElementSibling;
      const obscured = focused.matches(':focus-visible') && tools?.matches('.exam-tools')
        && rect.bottom > tools.getBoundingClientRect().top - 4;
      if (obscured || rect.top < bounds.top || rect.bottom > bounds.bottom) {
        label.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    const fitAnswers = () => {
      resetPendingScroll();
      const bounds = body.getBoundingClientRect();
      const box = choices.getBoundingClientRect();
      // Measure the unscrolled content, not its instantaneous position.
      // The 48px launcher sits 16px from the right and 17px above the footer.
      const bottom = box.bottom + answers.scrollTop + layout.scrollTop + body.scrollTop;
      body.toggleAttribute('data-compact-mai', box.right > bounds.right - 66 && bottom > bounds.bottom - 65);
      revealChoice();
    };
    fitAnswers();
    // At a breakpoint, input can reach the new scroller before ResizeObserver.
    // Clear its old offset first so the observer keeps the user's first scroll.
    const listeners = new AbortController();
    const { signal } = listeners;
    choices.addEventListener('focusin', () => {
      if (body.nextElementSibling?.matches('.exam-tools')) revealChoice();
    }, { signal });
    window.addEventListener('keydown', event => examShortcut(event, resetPendingScroll), { signal });
    body.addEventListener('wheel', resetPendingScroll, { passive: true, signal });
    body.addEventListener('pointerdown', resetPendingScroll, { passive: true, signal });
    const observer = new ResizeObserver(fitAnswers);
    for (const item of [body, layout, ...layout.children, ...answers.children]) observer.observe(item);
    return () => {
      listeners.abort();
      observer.disconnect();
    };
  }, [attemptId, question.id]);
  const resizeCleanup = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => resizeCleanup.current?.(), [attemptId, question.id]);
  const startResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (resizeCleanup.current || event.button !== 0) return;
    const { currentTarget: divider, pointerId, clientX: startX } = event;
    const width = divider.parentElement?.getBoundingClientRect().width;
    if (!width) return;
    divider.setPointerCapture(pointerId);
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    const moveDivider = (pointer: PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      const next = leftWidth + (pointer.clientX - startX) * 100 / width;
      setLeftWidth(Math.max(35, Math.min(75, next)));
    };
    const stopResize = () => {
      listeners.abort();
      resizeCleanup.current = null;
      if (divider.hasPointerCapture(pointerId)) divider.releasePointerCapture(pointerId);
    };
    const finish = (pointer: PointerEvent) => {
      if (pointer.pointerId === pointerId) stopResize();
    };
    resizeCleanup.current = stopResize;
    window.addEventListener('pointermove', moveDivider, options);
    window.addEventListener('pointerup', finish, options);
    window.addEventListener('pointercancel', finish, options);
    divider.addEventListener('lostpointercapture', finish, options);
    window.addEventListener('blur', stopResize, options);
    window.addEventListener('resize', stopResize, options);
  };
  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
      ? leftWidth - 5
      : event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? leftWidth + 5
        : event.key === 'Home'
          ? 35
          : event.key === 'End'
            ? 75
            : null;
    if (next === null) return;
    event.preventDefault();
    setLeftWidth(Math.max(35, Math.min(75, next)));
  };
  return <div ref={layoutRef} className={`question-layout question-${question.section.toLowerCase()} renderer-${question.renderer} ${split ? 'split' : ''}`} style={split ? { gridTemplateColumns: `calc(${leftWidth}% - 4px) 8px minmax(0, 1fr)` } : undefined}>
    {split && <section className="stimulus-pane" key={question.stimulus}>
      <QuestionText block text={question.stimulus} />
    </section>}
    {split && <button className="question-divider" role="separator" aria-label="Resize question panels" aria-orientation="vertical" aria-valuemin={35} aria-valuemax={75} aria-valuenow={Math.round(leftWidth)} aria-valuetext={`${Math.round(leftWidth)}% stimulus panel`} onKeyDown={resizeWithKeyboard} onPointerDown={startResize}>Ⅱ</button>}
    {/* Keep the stimulus in place across a set, but give each question a
        fresh answer pane, including the table's horizontal scroll position. */}
    <section className="answer-pane" key={question.id}>
      {!split && question.stimulus && <div className="question-stem"><QuestionText block text={question.stimulus} /></div>}
      <QuestionAssets attemptId={attemptId} question={question} />
      <PracticeChart question={question} />
      {question.table && <div className="question-table-wrap"><QuestionTable className="question-table" table={question.table} /></div>}
      <h2><QuestionText text={question.prompt} /></h2>
      {damaged && <p role="alert" className="error-text">Part of this saved answer is invalid. Check your choices and correct the answer.</p>}
      {question.renderer === 'yesno' && question.statements ? <ConclusionBank key={attemptId + question.id}
        statements={question.statements} values={values} onChange={onChange} /> : <div className="option-list">{question.options?.map((option, index) => {
        // TFCT records store the full answer text as the response ID.
        // The displayed letter is only a shortcut, never the saved answer.
        const letter = question.renderer === 'tfct' ? 'ABC'[index] : option.id;
        return <label className={`option-row ${response === option.id ? 'selected' : ''}`} key={option.id}>
          <input type="radio" name={question.id} checked={response === option.id} aria-keyshortcuts={/^[A-E]$/.test(letter) ? letter : undefined}
            onChange={() => onChange(option.id)} />
          <span className="option-letter">{letter}. </span><span><QuestionText text={option.text} /></span>
        </label>;
      })}</div>}
    </section>
  </div>;
}

function QuestionAssets({ attemptId, question }: { attemptId: string; question: PublicQuestion }) {
  const visible = (question.assets ?? []).filter((asset) => {
    if (asset.role !== 'question') return false;
    const match = asset.path.match(questionAssetPath);
    return match?.[1].toLowerCase() === attemptId.toLowerCase() && questionAssetFile.test(match[2]);
  });
  if (!visible.length) return null;
  return <div className="question-assets" role="group" aria-label="Question images">{visible.map((asset, index) => {
    const detail = asset.view?.trim();
    const alt = detail ? `Question image: ${detail}` : `Question image ${index + 1}`;
    return <QuestionAsset key={`${asset.path}-${index}`} path={asset.path} alt={alt} />;
  })}</div>;
}

function QuestionAsset({ path, alt }: { path: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return <figure className={`question-asset ${failed ? 'failed' : ''}`}>
    {failed
      ? <div className="question-asset-fallback" role="img" aria-label={`${alt} unavailable`}>Question image unavailable</div>
      : <img src={path} alt={alt} decoding="async" draggable={false} onError={() => setFailed(true)} />}
  </figure>;
}

function Navigator({ suspended, attempt, ids, current, seenQuestionIds, referenceContract, onJump, onClose, onEnd }: { suspended: boolean; attempt: Attempt; ids: string[]; current: number; seenQuestionIds: Set<string>; referenceContract: boolean; onJump: (index: number) => void; onClose: () => void; onEnd: () => void }) {
  const [filter, setFilter] = useState<'all' | 'incomplete' | 'flagged'>('all');
  // Keep the selected filter through End Review without exposing a second
  // dialog. Exiting the Navigator altogether still resets the next visit.
  if (suspended) return null;
  if (referenceContract) {
    const incomplete = ids.filter((id) => !isComplete(attempt.questions.find((question) => question.id === id), attempt.responses[id])).length;
    return <div className="navigator-overlay" role="dialog" aria-modal="true" aria-labelledby="question-navigator-title" tabIndex={-1}><div className="navigator-panel practice-navigator-panel"><header><div><h2 id="question-navigator-title">Navigator</h2><p>- select a question to go to it</p></div></header><QuestionStatusTable attempt={attempt} ids={ids} current={current} seenQuestionIds={seenQuestionIds} onJump={onJump} /><div className="navigator-reference-summary">{incomplete} Unseen/Incomplete</div><footer className="navigator-reference-footer"><button className="button primary" onClick={onClose}>Close</button></footer></div></div>;
  }
  const visible = ids.map((id, index) => ({ id, index })).filter(({ id }) => filter === 'all' || (filter === 'flagged' ? attempt.flags.includes(id) : !isComplete(attempt.questions.find((q) => q.id === id), attempt.responses[id])));
  return <div className="navigator-overlay" role="dialog" aria-modal="true" aria-labelledby="question-navigator-title" tabIndex={-1}><div className="navigator-panel"><header><div><h2 id="question-navigator-title">Question Navigator</h2><p>Jump directly to any question before submitting.</p></div><button className="icon-button" aria-label="Close question navigator" onClick={onClose}><X /></button></header><div className="navigator-legend"><span><i className="answered" />Answered</span><span><i className="incomplete" />Incomplete</span><span><i className="flagged" />Flagged</span></div><div className="navigator-tabs" role="group" aria-label="Question navigator filter"><button aria-pressed={filter === 'all'} className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>Review All</button><button aria-pressed={filter === 'incomplete'} className={filter === 'incomplete' ? 'selected' : ''} onClick={() => setFilter('incomplete')}>Review Incomplete</button><button aria-pressed={filter === 'flagged'} className={filter === 'flagged' ? 'selected' : ''} onClick={() => setFilter('flagged')}>Review Flagged</button></div><div className="navigator-grid">{visible.length ? visible.map(({ id, index }) => {
    const complete = isComplete(attempt.questions.find((q) => q.id === id), attempt.responses[id]);
    const flagged = attempt.flags.includes(id);
    return <button aria-current={index === current ? 'page' : undefined} aria-label={`Question ${index + 1}, ${complete ? 'answered' : 'incomplete'}${flagged ? ', flagged' : ''}`} key={id} className={`${index === current ? 'current' : ''} ${complete ? 'answered' : 'incomplete'} ${flagged ? 'flagged' : ''}`} onClick={() => onJump(index)}>{index + 1}{flagged && <Flag size={10} />}</button>;
  }) : <p className="navigator-empty" role="status">No {filter === 'flagged' ? 'flagged' : 'incomplete'} questions.</p>}</div><footer><button className="button outline" onClick={onClose}>CANCEL</button><button className="button primary" onClick={onEnd}>END REVIEW</button></footer></div></div>;
}

function PracticePrescore({ header, attempt, ids, section, seenQuestionIds, feedback, onJump, onQuit, onEnd }: {
  header: React.ReactNode; attempt: Attempt; ids: string[]; section: Section; seenQuestionIds: Set<string>;
  feedback: React.ReactNode; onJump: (index: number) => void; onQuit: () => void; onEnd: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'incomplete' | 'flagged'>('all');
  const [sectionOpen, setSectionOpen] = useState(true);
  const incompleteIds = ids.filter(id => !isComplete(attempt.questions.find(q => q.id === id), attempt.responses[id]));
  const visibleIds = new Set(filter === 'all' ? ids : filter === 'flagged' ? ids.filter(id => attempt.flags.includes(id)) : incompleteIds);
  const review = (value: typeof filter) => { setFilter(value); setSectionOpen(true); };
  const Toggle = sectionOpen ? SquareMinus : SquarePlus;
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => examShortcut(event, () => {});
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return <div className="prescore-screen">
    {header}
    <h2 className="prescore-instructions"><FilePenLine aria-hidden size={18} />Instructions</h2>
    <main className="prescore-main">
      {feedback}
      <h1 tabIndex={-1}>{sectionNames[section]} Review Prescore</h1>
      <section className="prescore-section" aria-labelledby="prescore-section-title">
        <button className="prescore-section-toggle" aria-expanded={sectionOpen} aria-controls="prescore-question-list"
          aria-label={`${sectionNames[section]} (${incompleteIds.length} Unseen/Incomplete)`} onClick={() => setSectionOpen(open => !open)}>
          <span id="prescore-section-title"><Toggle size={20} aria-hidden />{sectionNames[section]} Section</span>
          <span>({incompleteIds.length} Unseen/Incomplete)</span>
        </button>
        <div hidden={!sectionOpen} id="prescore-question-list">
          {visibleIds.size ? <QuestionStatusTable attempt={attempt} ids={ids} seenQuestionIds={seenQuestionIds}
            visibleIds={visibleIds} onJump={onJump} /> :
            <p className="prescore-empty" role="status">No {filter === 'flagged' ? 'flagged' : 'incomplete'} questions.</p>}
        </div>
      </section>
      <VisitTimes id={attempt.id} ids={ids} current={attempt.currentIndex} jump={onJump} />
    </main>
    <footer className="prescore-footer">
      <div>
        <button onClick={onQuit}><ExamQuitIcon className="exam-glyph exam-quit-icon" />Quit Question Bank</button>
        <button onClick={onEnd} aria-label="End Review" aria-keyshortcuts="Alt+E">
          <ExamQuitIcon className="exam-glyph exam-quit-icon" /><span><u>E</u>nd Review</span>
        </button>
      </div>
      <div className="prescore-filters" role="group" aria-label="Prescore question filter">
        <button aria-label="Review All" aria-keyshortcuts="Alt+A" aria-pressed={filter === 'all'} onClick={() => review('all')}>
          <ListChecks aria-hidden size={18} /><span>Review <u>A</u>ll</span>
        </button>
        <button aria-label="Review Incomplete" aria-keyshortcuts="Alt+I" aria-pressed={filter === 'incomplete'} onClick={() => review('incomplete')}>
          <X aria-hidden size={18} strokeWidth={4} /><span>Rev<u>i</u>ew Incomplete</span>
        </button>
        <button aria-label="Review Flagged" aria-keyshortcuts="Alt+V" aria-pressed={filter === 'flagged'} onClick={() => review('flagged')}>
          <Flag aria-hidden size={18} fill="currentColor" /><span>Re<u>v</u>iew Flagged</span>
        </button>
      </div>
    </footer>
  </div>;
}

function QuestionStatusTable({ attempt, ids, current, seenQuestionIds, visibleIds, onJump }: { attempt: Attempt; ids: string[]; current?: number; seenQuestionIds: Set<string>; visibleIds?: Set<string>; onJump: (index: number) => void }) {
  return <div className="question-status-table-wrap"><table className="question-status-table" aria-label="Question status"><thead><tr><th>Question #</th><th>Status</th><th>Flagged - Review</th></tr></thead><tbody>{ids.map((id, index) => {
    if (visibleIds && !visibleIds.has(id)) return null;
    const question = attempt.questions.find((candidate) => candidate.id === id);
    const status = questionStatus(question, attempt.responses[id], seenQuestionIds.has(id));
    const flagged = attempt.flags.includes(id);
    return <tr key={id} className={index === current ? 'current' : undefined}>
      <td><button aria-current={index === current ? 'page' : undefined} onClick={() => onJump(index)}>
        {visibleIds && <Flag aria-hidden size={20} fill={flagged ? 'currentColor' : 'none'} />}Question {index + 1}
      </button></td>
      <td data-complete={status === 'Complete'}>{status}</td>
      <td>{flagged ? 'Flagged' : '—'}</td>
    </tr>;
  })}</tbody></table></div>;
}

function questionStatus(question: PublicQuestion | undefined, response: ResponseValue | undefined, seen: boolean) {
  if (isComplete(question, response)) return 'Complete';
  if (seen || response !== undefined) return 'Incomplete';
  return 'Unseen';
}

function isComplete(question: PublicQuestion | undefined, response: ResponseValue | undefined) {
  if (!question || !isValidQuestionResponse(question, response)) return false;
  if (question.renderer === 'yesno') return typeof response === 'object' && question.statements?.every((statement) => Object.hasOwn(response, statement.id));
  return true;
}

function formatTime(total: number) {
  const minutes = Math.floor(total / 60); const seconds = Math.max(0, total % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
