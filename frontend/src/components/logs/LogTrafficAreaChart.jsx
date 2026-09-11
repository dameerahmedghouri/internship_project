import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Activity, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Play, 
  Pause, 
  Maximize2, 
  BarChart2, 
  TrendingUp, 
  Zap, 
  Clock, 
  Flame,
  Layers,
  Eye,
  EyeOff
} from 'lucide-react';

/**
 * Generate smooth SVG path from a series of (x, y) coordinates using cubic bezier spline
 * Clamps bezier control points to baseline so curve never dips below baseline (zero undershoot).
 */
function getSmoothPath(points, baselineY) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;

  let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i > 0 ? points[i - 1] : points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i < points.length - 2 ? points[i + 2] : p2;

    const cp1x = p1.x + (p2.x - p0.x) / 5;
    let cp1y = p1.y + (p2.y - p0.y) / 5;
    const cp2x = p2.x - (p3.x - p1.x) / 5;
    let cp2y = p2.y - (p3.y - p1.y) / 5;

    // Prevent dips below baseline
    if (baselineY !== undefined) {
      if (p1.y >= baselineY - 0.5 && p2.y >= baselineY - 0.5) {
        cp1y = baselineY;
        cp2y = baselineY;
      } else {
        cp1y = Math.min(baselineY, Math.max(15, cp1y));
        cp2y = Math.min(baselineY, Math.max(15, cp2y));
      }
    }

    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }

  return d;
}

/**
 * Generate stepped (digital square-wave) telemetry path
 */
function getStepPath(points, baselineY) {
  if (!points || points.length === 0) return '';
  let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` H ${points[i].x.toFixed(1)} V ${points[i].y.toFixed(1)}`;
  }
  return d;
}

/**
 * Safe parser for log timestamps ensuring UTC handling
 */
function parseLogTimestamp(log) {
  const raw = log?.created_at || log?.timestamp || log?.metadata?.created_at;
  if (!raw) return null;
  let str = String(raw);
  if (!str.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(str)) {
    str += 'Z';
  }
  const parsed = new Date(str).getTime();
  return isNaN(parsed) ? null : parsed;
}

export default function LogTrafficAreaChart({ logs = [], timeFilter = '24H' }) {
  const chartContainerRef = useRef(null);
  const [hoverIndex, setHoverIndex] = useState(null);
  const [hoverCoord, setHoverCoord] = useState(null);

  // Time Range / Resolution state: 'AUTO' (Spans all loaded logs) | '60S' (Live 1s) | '5M' | '15M' | '1H' | '24H'
  const [activeRange, setActiveRange] = useState('AUTO');
  const [chartStyle, setChartStyle] = useState('SPLINE'); // 'SPLINE' | 'STEP' | 'BARS'
  const [streamView, setStreamView] = useState('ALL'); // 'ALL' | 'SUCCESS' | 'ERRORS'
  const [isLiveStreaming, setIsLiveStreaming] = useState(true);
  const [currentNow, setCurrentNow] = useState(Date.now());
  const [showHudBoxes, setShowHudBoxes] = useState(true);

  // Real-time clock ticker (ticks every 1,000ms in live mode)
  useEffect(() => {
    if (!isLiveStreaming) return;
    const timer = setInterval(() => {
      setCurrentNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isLiveStreaming]);

  // Compute fine-grained data buckets spanning the responsive 1000 x 120 canvas
  const chartData = useMemo(() => {
    const numBuckets = 60; // 60 distinct time slices
    const viewWidth = 1000;
    const viewHeight = 120; // Sleek, compact proportions with ample peak headroom
    const paddingTop = 18;
    const paddingBottom = 20;
    const paddingLeft = 34;
    const paddingRight = 10;
    const availWidth = viewWidth - paddingLeft - paddingRight;
    const availHeight = viewHeight - paddingTop - paddingBottom;
    const baselineY = viewHeight - paddingBottom;

    const bucketSuccess = new Array(numBuckets).fill(0);
    const bucketErrors = new Array(numBuckets).fill(0);
    const bucketDurations = new Array(numBuckets).fill(0);
    const bucketDurationsCount = new Array(numBuckets).fill(0);

    const now = isLiveStreaming ? currentNow : currentNow;

    let windowStart = 0;
    let windowEnd = now;
    let windowMs = 60 * 1000;
    let stepUnit = 'sec';

    if (activeRange === 'AUTO') {
      let minTs = Infinity;
      let maxTs = -Infinity;
      logs.forEach((log) => {
        const ts = parseLogTimestamp(log);
        if (ts) {
          if (ts < minTs) minTs = ts;
          if (ts > maxTs) maxTs = ts;
        }
      });

      if (minTs === Infinity || maxTs === -Infinity) {
        windowStart = now - 60000;
        windowEnd = now;
      } else {
        if (maxTs - minTs < 60000) {
          windowStart = minTs - 30000;
          windowEnd = maxTs + 30000;
        } else {
          const span = maxTs - minTs;
          windowStart = minTs - span * 0.02;
          windowEnd = maxTs + span * 0.02;
        }
      }
      windowMs = Math.max(60000, windowEnd - windowStart);
      const spanMin = windowMs / (60 * 1000);
      if (spanMin < 3) stepUnit = 'sec';
      else if (spanMin < 60) stepUnit = `${Math.max(1, Math.round(spanMin / numBuckets))}m`;
      else stepUnit = `${(spanMin / 60).toFixed(1)}h`;
    } else if (activeRange === '60S') {
      windowMs = 60 * 1000;
      windowStart = now - windowMs;
      windowEnd = now;
      stepUnit = 'sec';
    } else if (activeRange === '5M') {
      windowMs = 5 * 60 * 1000;
      windowStart = now - windowMs;
      windowEnd = now;
      stepUnit = '5s';
    } else if (activeRange === '15M') {
      windowMs = 15 * 60 * 1000;
      windowStart = now - windowMs;
      windowEnd = now;
      stepUnit = '15s';
    } else if (activeRange === '1H') {
      windowMs = 60 * 60 * 1000;
      windowStart = now - windowMs;
      windowEnd = now;
      stepUnit = '1m';
    } else if (activeRange === '24H') {
      windowMs = 24 * 60 * 60 * 1000;
      windowStart = now - windowMs;
      windowEnd = now;
      stepUnit = '24m';
    }

    const stepMs = windowMs / numBuckets;

    // Distribute actual log events into time buckets across the window
    logs.forEach((log) => {
      const ts = parseLogTimestamp(log);
      if (!ts) return;
      if (ts >= windowStart && ts <= windowEnd) {
        const bucketIndex = Math.min(
          numBuckets - 1,
          Math.max(0, Math.floor((ts - windowStart) / stepMs))
        );

        const code = Number(log.response_code || log.status_code || 200);
        const isError = code >= 400 || log.status === 'FAILED';

        if (isError) {
          bucketErrors[bucketIndex] += 1;
        } else {
          bucketSuccess[bucketIndex] += 1;
        }

        const duration = log.processing_duration_ms ?? log.metadata?.processing_duration_ms ?? log.duration_ms;
        if (typeof duration === 'number' && !isNaN(duration) && duration >= 0) {
          bucketDurations[bucketIndex] += duration;
          bucketDurationsCount[bucketIndex] += 1;
        }
      }
    });

    const bucketCounts = bucketSuccess.map((s, i) => s + bucketErrors[i]);
    const maxVal = Math.max(...bucketCounts, 0);
    // Headroom for clean visual arc with zero clipping
    const peakVal = maxVal > 0 ? Math.max(Math.ceil(maxVal * 1.55), 6) : 6;

    // Generate Points
    const successPts = [];
    const errorPts = [];
    const pts = [];

    for (let i = 0; i < numBuckets; i++) {
      const x = paddingLeft + (i / (numBuckets - 1)) * availWidth;
      const sCount = bucketSuccess[i];
      const eCount = bucketErrors[i];
      const tCount = bucketCounts[i];

      const successY = baselineY - (sCount / peakVal) * availHeight;
      const errorY = baselineY - (eCount / peakVal) * availHeight;
      const totalY = baselineY - (tCount / peakVal) * availHeight;

      const bucketTime = new Date(windowStart + (i + 0.5) * stepMs);
      const timeStr = bucketTime.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const avgDur = bucketDurationsCount[i] > 0
        ? Math.round(bucketDurations[i] / bucketDurationsCount[i])
        : null;

      successPts.push({ x, y: successY, count: sCount });
      errorPts.push({ x, y: errorY, count: eCount });

      pts.push({
        idx: i,
        x,
        y: totalY,
        successY,
        errorY,
        success: sCount,
        errors: eCount,
        total: tCount,
        time: timeStr,
        relativeSec: Math.round((windowEnd - bucketTime.getTime()) / 1000),
        avgLatency: avgDur,
      });
    }

    // Paths
    const smoothSuccess = getSmoothPath(successPts, baselineY);
    const stepSuccess = getStepPath(successPts, baselineY);
    const areaSuccessSpline = `${smoothSuccess} L ${paddingLeft + availWidth},${baselineY} L ${paddingLeft},${baselineY} Z`;
    const areaSuccessStep = `${stepSuccess} L ${paddingLeft + availWidth},${baselineY} L ${paddingLeft},${baselineY} Z`;

    const smoothError = getSmoothPath(errorPts, baselineY);
    const stepError = getStepPath(errorPts, baselineY);
    const areaErrorSpline = `${smoothError} L ${paddingLeft + availWidth},${baselineY} L ${paddingLeft},${baselineY} Z`;
    const areaErrorStep = `${stepError} L ${paddingLeft + availWidth},${baselineY} L ${paddingLeft},${baselineY} Z`;

    // Dynamic High Peak & Error Spike Detection
    const peaks = [];
    if (maxVal > 0) {
      let maxIdx = -1;
      let maxCount = 0;
      bucketCounts.forEach((c, idx) => {
        if (c > maxCount) {
          maxCount = c;
          maxIdx = idx;
        }
      });

      if (maxIdx !== -1 && maxCount > 0) {
        const pt = pts[maxIdx];
        const isOnlyError = pt.errors > 0 && pt.success === 0;
        const hasBoth = pt.errors > 0 && pt.success > 0;
        peaks.push({
          x: pt.x,
          y: isOnlyError ? pt.errorY : pt.y,
          val: maxCount,
          errors: pt.errors,
          success: pt.success,
          isError: isOnlyError,
          isMixed: hasBoth,
          label: isOnlyError ? 'Error Spike' : 'Peak Burst',
        });
      }

      // Secondary error spike if exists
      let errMaxIdx = -1;
      let errMaxCount = 0;
      bucketErrors.forEach((e, idx) => {
        if (e > errMaxCount && idx !== maxIdx) {
          errMaxCount = e;
          errMaxIdx = idx;
        }
      });

      if (errMaxIdx !== -1 && errMaxCount >= 2) {
        const pt = pts[errMaxIdx];
        peaks.push({
          x: pt.x,
          y: pt.errorY,
          val: errMaxCount,
          errors: pt.errors,
          success: pt.success,
          isError: true,
          isMixed: false,
          label: 'Error Peak',
        });
      }
    }

    // Y-Axis Ticks (0, 1/3, 2/3, Peak)
    const yTicks = [
      { val: 0, y: baselineY },
      { val: Math.round(peakVal * 0.33), y: baselineY - 0.33 * availHeight },
      { val: Math.round(peakVal * 0.66), y: baselineY - 0.66 * availHeight },
      { val: peakVal, y: baselineY - availHeight },
    ];

    // X-Axis Time Labels (6 markers across the timeline)
    const xLabels = [];
    const markerSteps = [0, 12, 24, 36, 48, 59];
    markerSteps.forEach((bIdx) => {
      const bucketTime = new Date(windowStart + (bIdx / (numBuckets - 1)) * windowMs);
      const isLive = activeRange === '60S' && bIdx === 59;
      let labelText = '';
      if (isLive) {
        labelText = 'Now (Live)';
      } else if (activeRange === '60S') {
        const secAgo = Math.round((59 - bIdx) * 1);
        labelText = `-${secAgo}s`;
      } else if (activeRange === '5M') {
        const secAgo = Math.round((59 - bIdx) * 5);
        labelText = `-${secAgo}s`;
      } else {
        labelText = bucketTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }

      xLabels.push({
        x: paddingLeft + (bIdx / (numBuckets - 1)) * availWidth,
        text: labelText,
        fullTime: bucketTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        isLive,
      });
    });

    // Real Metrics
    const totalInWindow = bucketCounts.reduce((a, b) => a + b, 0);
    const errorsInWindow = bucketErrors.reduce((a, b) => a + b, 0);
    const successInWindow = bucketSuccess.reduce((a, b) => a + b, 0);
    const windowSRate = totalInWindow > 0 ? (((successInWindow) / totalInWindow) * 100).toFixed(1) : '100.0';

    // Live Velocity (RPS in last 3 seconds)
    const last3Buckets = pts.slice(-3);
    const recentCount = last3Buckets.reduce((acc, p) => acc + p.total, 0);
    const liveRps = activeRange === '60S' 
      ? (recentCount / 3).toFixed(1) 
      : (recentCount / (3 * (stepMs / 1000))).toFixed(1);

    // Latest bucket error check
    const latestPt = pts[pts.length - 1];
    const latestHasErrors = latestPt ? latestPt.errors > 0 : false;
    const latestHasSuccess = latestPt ? latestPt.success > 0 : false;

    return {
      viewWidth,
      viewHeight,
      availWidth,
      availHeight,
      paddingLeft,
      paddingTop,
      baselineY,
      points: pts,
      lineSuccessPath: chartStyle === 'STEP' ? stepSuccess : smoothSuccess,
      areaSuccessPath: chartStyle === 'STEP' ? areaSuccessStep : areaSuccessSpline,
      lineErrorPath: chartStyle === 'STEP' ? stepError : smoothError,
      areaErrorPath: chartStyle === 'STEP' ? areaErrorStep : areaErrorSpline,
      peakPoints: peaks,
      peakValue: maxVal,
      totalInWindow,
      errorsInWindow,
      successInWindow,
      successRate: windowSRate,
      liveRps,
      yTicks,
      xLabels,
      stepUnit,
      stepMs,
      latestHasErrors,
      latestHasSuccess,
    };
  }, [logs, activeRange, chartStyle, isLiveStreaming, currentNow]);

  // Interactive Hover Handler
  const handleMouseMove = (e) => {
    if (!chartContainerRef.current) return;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * chartData.viewWidth;
    
    // Find closest bucket point
    const { paddingLeft, availWidth, points } = chartData;
    const boundedX = Math.max(paddingLeft, Math.min(paddingLeft + availWidth, relX));
    const ratio = (boundedX - paddingLeft) / availWidth;
    const targetIdx = Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1))));
    
    setHoverIndex(targetIdx);
    setHoverCoord({
      clientX: e.clientX - rect.left,
      clientY: e.clientY - rect.top,
      point: points[targetIdx],
    });
  };

  const handleMouseLeave = () => {
    setHoverIndex(null);
    setHoverCoord(null);
  };

  const activeHoverPoint = hoverIndex !== null ? chartData.points[hoverIndex] : null;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#222226] bg-[#0e0e11] p-3 shadow-xl select-none transition-all w-full">
      
      {/* ── TOP CONTROL & TELEMETRY HEADER ── */}
      <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#1f1f23] pb-2">
        
        {/* Left: Title + Live Status Badge */}
        <div className="flex items-center gap-2.5">
          <div className={`h-7 w-7 rounded-lg flex items-center justify-center border transition-all duration-300 ${
            chartData.latestHasErrors
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-400 shadow-[0_0_15px_rgba(244,63,94,0.3)]'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 shadow-[0_0_15px_rgba(34,197,94,0.15)]'
          }`}>
            <Activity size={14} className={isLiveStreaming ? 'animate-pulse' : ''} />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-white tracking-wide uppercase font-mono">
                Live Ingress Telemetry
              </h3>
              
              {isLiveStreaming ? (
                chartData.latestHasErrors ? (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-mono font-semibold border border-rose-500/50 shadow-sm animate-pulse">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                    LIVE • ERRORS SPIKING
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-mono font-semibold border border-emerald-500/30 shadow-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                    1s LIVE TICK
                  </span>
                )
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-mono font-semibold border border-amber-500/30">
                  PAUSED
                </span>
              )}
            </div>
            <p className="text-[10px] text-zinc-400 font-mono flex items-center gap-1 mt-0.5">
              <span>Resolution: {chartData.stepUnit === 'sec' ? '1s/bucket' : `${chartData.stepUnit}/bucket`}</span>
              <span>•</span>
              <span>Window: {activeRange === 'AUTO' ? 'All Loaded Logs (Auto-Fit)' : activeRange}</span>
            </p>
          </div>
        </div>

        {/* Center/Right: Resolution / Granularity Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap">
          
          {/* Time Range Selector */}
          <div className="flex items-center bg-[#161619] border border-[#27272a] rounded-xl p-1 text-[11px] font-mono">
            {[
              { id: 'AUTO', label: '📊 All Logs' },
              { id: '60S', label: '⚡ 60s Live' },
              { id: '5M', label: '5m' },
              { id: '15M', label: '15m' },
              { id: '1H', label: '1h' },
              { id: '24H', label: '24h' },
            ].map((rng) => (
              <button
                key={rng.id}
                type="button"
                onClick={() => {
                  setActiveRange(rng.id);
                  if (rng.id === '60S') setIsLiveStreaming(true);
                }}
                className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                  activeRange === rng.id
                    ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-800/60'
                }`}
              >
                {rng.label}
              </button>
            ))}
          </div>

          {/* Chart Style Switcher (Spline Wave, Digital Step, Bars) */}
          <div className="hidden sm:flex items-center bg-[#161619] border border-[#27272a] rounded-xl p-1 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => setChartStyle('SPLINE')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                chartStyle === 'SPLINE'
                  ? 'bg-zinc-800 text-white font-bold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Smooth Cubic Spline Wave"
            >
              <TrendingUp size={11} />
              <span>Wave</span>
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('STEP')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                chartStyle === 'STEP'
                  ? 'bg-zinc-800 text-white font-bold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Digital Stepped Telemetry"
            >
              <Layers size={11} />
              <span>Steps</span>
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('BARS')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                chartStyle === 'BARS'
                  ? 'bg-zinc-800 text-white font-bold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Discrete Columns"
            >
              <BarChart2 size={11} />
              <span>Bars</span>
            </button>
          </div>

          {/* Stream Filter (All, Success, Errors) */}
          <div className="flex items-center bg-[#161619] border border-[#27272a] rounded-xl p-1 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => setStreamView('ALL')}
              className={`px-2 py-1 rounded-lg transition ${
                streamView === 'ALL'
                  ? 'bg-zinc-800 text-white font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStreamView('SUCCESS')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                streamView === 'SUCCESS'
                  ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-emerald-400'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              2xx
            </button>
            <button
              type="button"
              onClick={() => setStreamView('ERRORS')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${
                streamView === 'ERRORS'
                  ? 'bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30'
                  : 'text-zinc-400 hover:text-rose-400'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              5xx {chartData.errorsInWindow > 0 && `(${chartData.errorsInWindow})`}
            </button>
          </div>

          {/* Toggle HUD Stat Boxes */}
          <button
            type="button"
            onClick={() => setShowHudBoxes(!showHudBoxes)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-medium border flex items-center gap-1 transition active:scale-95 ${
              showHudBoxes
                ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white hover:bg-zinc-800'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 font-bold'
            }`}
            title={showHudBoxes ? 'Hide metric boxes (Show chart only)' : 'Show metric boxes'}
          >
            {showHudBoxes ? <EyeOff size={11} /> : <Eye size={11} />}
            <span>{showHudBoxes ? 'Hide Stats' : 'Show Stats'}</span>
          </button>

          {/* Pause / Resume Live Streaming */}
          <button
            type="button"
            onClick={() => setIsLiveStreaming(!isLiveStreaming)}
            className={`px-2.5 py-1 rounded-xl text-xs font-mono font-medium border flex items-center gap-1.5 transition active:scale-95 ${
              isLiveStreaming
                ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white hover:bg-zinc-800'
                : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
            }`}
            title={isLiveStreaming ? 'Pause live graph tick' : 'Resume real-time live graph tick'}
          >
            {isLiveStreaming ? <Pause size={12} /> : <Play size={12} />}
            <span className="text-[11px]">{isLiveStreaming ? 'Pause' : 'Live'}</span>
          </button>

        </div>
      </div>

      {/* ── REAL-TIME STATS HUD CARDS (COLLAPSIBLE) ── */}
      {showHudBoxes && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 font-mono animate-in fade-in duration-150">
          
          {/* Real-time Ingress Rate */}
          <div className="px-2.5 py-1 rounded-lg bg-[#141417] border border-[#222226] flex flex-col justify-center">
            <span className="text-[9px] text-zinc-500 uppercase tracking-tight flex items-center gap-1 leading-tight">
              <Zap size={9} className="text-amber-400" />
              Rate
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-extrabold text-white">{chartData.liveRps}</span>
              <span className="text-[9px] text-zinc-400">req/s</span>
            </div>
          </div>

          {/* Peak Spike in Window */}
          <div className="px-2.5 py-1 rounded-lg bg-[#141417] border border-[#222226] flex flex-col justify-center">
            <span className="text-[9px] text-zinc-500 uppercase tracking-tight flex items-center gap-1 leading-tight">
              <Flame size={9} className="text-rose-400" />
              Peak
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-extrabold text-white">{chartData.peakValue}</span>
              <span className="text-[9px] text-zinc-400">reqs</span>
            </div>
          </div>

          {/* Total Events in Window */}
          <div className="px-2.5 py-1 rounded-lg bg-[#141417] border border-[#222226] flex flex-col justify-center">
            <span className="text-[9px] text-zinc-500 uppercase tracking-tight leading-tight">Total</span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-sm font-extrabold text-zinc-200">{chartData.totalInWindow.toLocaleString()}</span>
              <span className="text-[9px] text-zinc-500">events</span>
            </div>
          </div>

          {/* Success Rate */}
          <div className="px-2.5 py-1 rounded-lg bg-[#141417] border border-[#222226] flex flex-col justify-center">
            <span className="text-[9px] text-zinc-500 uppercase tracking-tight flex items-center gap-1 leading-tight">
              <CheckCircle2 size={9} className="text-emerald-400" />
              Success
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-sm font-extrabold ${
                Number(chartData.successRate) >= 95 ? 'text-emerald-400' : 'text-amber-400'
              }`}>
                {chartData.successRate}%
              </span>
            </div>
          </div>

          {/* Failed / Error Events (Alert Styled) */}
          <div className={`px-2.5 py-1 rounded-lg border flex flex-col justify-center transition-all ${
            chartData.errorsInWindow > 0
              ? 'bg-rose-500/10 border-rose-500/40 shadow-[0_0_15px_rgba(244,63,94,0.15)]'
              : 'bg-[#141417] border-[#222226]'
          }`}>
            <span className="text-[9px] text-zinc-500 uppercase tracking-tight flex items-center gap-1 leading-tight">
              <XCircle size={9} className={chartData.errorsInWindow > 0 ? 'text-rose-400' : 'text-zinc-500'} />
              Failures
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className={`text-sm font-extrabold ${
                chartData.errorsInWindow > 0 ? 'text-rose-400 animate-pulse' : 'text-zinc-400'
              }`}>
                {chartData.errorsInWindow.toLocaleString()}
              </span>
              <span className="text-[9px] text-zinc-500">errs</span>
            </div>
          </div>

        </div>
      )}

      {/* ── RESPONSIVE COMPACT 120px CHART CANVAS ── */}
      <div 
        ref={chartContainerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative w-full h-[120px] rounded-xl border border-[#222226] bg-[#08080a] cursor-crosshair overflow-hidden"
      >
        {/* Subtle Background Grid Lines */}
        <div className="absolute inset-0 pointer-events-none">
          {chartData.yTicks.map((tick, idx) => (
            <div 
              key={idx}
              className="absolute left-0 right-0 border-b border-dashed border-zinc-800/50 flex items-center justify-between px-3 pointer-events-none"
              style={{ top: `${(tick.y / chartData.viewHeight) * 100}%` }}
            >
              <span className="text-[9px] font-mono text-zinc-600 bg-[#08080a] px-1 -mt-2">
                {tick.val}
              </span>
            </div>
          ))}
        </div>

        {/* Dynamic Peak & Spike Badges with Safe Headroom (Never clipped) */}
        {chartData.peakPoints.map((p, idx) => {
          const isNearTop = (p.y / chartData.viewHeight) < 0.36;
          return (
            <div 
              key={idx}
              className={`absolute z-20 pointer-events-none transform -translate-x-1/2 transition-all duration-300 ${
                isNearTop ? 'translate-y-1.5' : '-translate-y-full -mt-1'
              }`}
              style={{ 
                left: `${Math.max(10, Math.min(90, (p.x / chartData.viewWidth) * 100))}%`, 
                top: `${(p.y / chartData.viewHeight) * 100}%` 
              }}
            >
              {isNearTop && (
                <div className={`w-2 h-2 border-l border-t transform rotate-45 mx-auto -mb-1 z-30 relative ${
                  p.isError 
                    ? 'bg-[#1d1012] border-rose-500/60' 
                    : p.isMixed 
                      ? 'bg-[#1a140f] border-amber-500/60' 
                      : 'bg-[#0d1812] border-emerald-500/50'
                }`} />
              )}
              <div className={`rounded-lg border px-2.5 py-1 shadow-2xl backdrop-blur-md flex items-center gap-1.5 leading-none ${
                p.isError
                  ? 'border-rose-500/60 bg-[#1d1012]/95 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.3)]'
                  : p.isMixed
                    ? 'border-amber-500/60 bg-[#1a140f]/95 text-amber-300'
                    : 'border-emerald-500/50 bg-[#0d1812]/95 text-emerald-300 shadow-[0_0_15px_rgba(34,197,94,0.2)]'
              }`}>
                <span className="text-[9px] font-mono uppercase tracking-tight text-zinc-400">
                  {p.label}:
                </span>
                <span className={`text-[10px] font-mono font-black ${
                  p.isError ? 'text-rose-400' : p.isMixed ? 'text-amber-400' : 'text-emerald-400'
                }`}>
                  {p.val} {p.isError ? 'errs' : 'reqs'}
                </span>
              </div>
              {!isNearTop && (
                <div className={`w-2 h-2 border-r border-b transform rotate-45 mx-auto -mt-1 ${
                  p.isError 
                    ? 'bg-[#1d1012] border-rose-500/60' 
                    : p.isMixed 
                      ? 'bg-[#1a140f] border-amber-500/60' 
                      : 'bg-[#0d1812] border-emerald-500/50'
                }`} />
              )}
            </div>
          );
        })}

        {/* Real-time Hover Scrubber HUD */}
        {activeHoverPoint && hoverCoord && (
          <div 
            className="absolute z-30 pointer-events-none transform -translate-x-1/2 -translate-y-full mb-3"
            style={{ 
              left: `${(activeHoverPoint.x / chartData.viewWidth) * 100}%`, 
              top: `${Math.max(20, (Math.min(activeHoverPoint.successY, activeHoverPoint.errorY) / chartData.viewHeight) * 100)}%` 
            }}
          >
            <div className="rounded-xl border border-zinc-700 bg-[#121215]/95 px-3 py-2 shadow-2xl backdrop-blur-xl flex flex-col gap-1.5 text-xs font-mono min-w-[170px]">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-1 text-[10px] text-zinc-400">
                <span className="text-zinc-300 font-bold">{activeHoverPoint.time}</span>
                <span className="text-zinc-500">
                  {activeHoverPoint.relativeSec === 0 ? 'Just now' : `-${activeHoverPoint.relativeSec}s ago`}
                </span>
              </div>
              
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Success (2xx)
                </span>
                <span className="font-bold text-white">{activeHoverPoint.success}</span>
              </div>

              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className={`flex items-center gap-1.5 ${activeHoverPoint.errors > 0 ? 'text-rose-400 font-bold' : 'text-zinc-400'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${activeHoverPoint.errors > 0 ? 'bg-rose-500' : 'bg-zinc-600'}`} />
                  Failures (5xx)
                </span>
                <span className={`font-bold ${activeHoverPoint.errors > 0 ? 'text-rose-400' : 'text-zinc-500'}`}>
                  {activeHoverPoint.errors}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-zinc-800/80 pt-1 text-[10px]">
                <span className="text-zinc-400">Total Volume</span>
                <span className="font-bold text-white">{activeHoverPoint.total} reqs</span>
              </div>

              {activeHoverPoint.avgLatency !== null && (
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span>Avg Latency</span>
                  <span className="text-zinc-300 font-medium">{activeHoverPoint.avgLatency}ms</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main High-Performance Vector SVG */}
        <svg 
          viewBox={`0 0 ${chartData.viewWidth} ${chartData.viewHeight}`} 
          preserveAspectRatio="none" 
          className="w-full h-full overflow-visible"
        >
          <defs>
            {/* Emerald Gradient Fill */}
            <linearGradient id="liveSuccessGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.40" />
              <stop offset="60%" stopColor="#10b981" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
            </linearGradient>

            {/* Crimson Error Gradient Fill */}
            <linearGradient id="liveErrorGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.48" />
              <stop offset="60%" stopColor="#f43f5e" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.01" />
            </linearGradient>

            {/* Neon Glow Filters */}
            <filter id="emeraldGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="roseGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Baseline horizontal guide */}
          <line 
            x1={chartData.paddingLeft} 
            y1={chartData.baselineY} 
            x2={chartData.paddingLeft + chartData.availWidth} 
            y2={chartData.baselineY} 
            stroke="#27272a" 
            strokeWidth="1.5" 
          />

          {/* 1. Bar Columns Mode */}
          {chartStyle === 'BARS' && (
            <g>
              {chartData.points.map((pt, i) => {
                const barWidth = Math.max(3, (chartData.availWidth / chartData.points.length) * 0.7);
                const barX = pt.x - barWidth / 2;

                if (streamView === 'ERRORS') {
                  if (pt.errors === 0) return null;
                  const h = chartData.baselineY - pt.errorY;
                  return (
                    <rect
                      key={i}
                      x={barX}
                      y={pt.errorY}
                      width={barWidth}
                      height={h}
                      rx="2"
                      fill="#f43f5e"
                      opacity="0.8"
                    />
                  );
                }

                if (streamView === 'SUCCESS') {
                  if (pt.success === 0) return null;
                  const h = chartData.baselineY - pt.successY;
                  return (
                    <rect
                      key={i}
                      x={barX}
                      y={pt.successY}
                      width={barWidth}
                      height={h}
                      rx="2"
                      fill="#10b981"
                      opacity="0.8"
                    />
                  );
                }

                // All streams: Stacked or layered bars
                const successH = chartData.baselineY - pt.successY;
                const errorH = chartData.baselineY - pt.errorY;
                return (
                  <g key={i}>
                    {pt.success > 0 && (
                      <rect
                        x={barX}
                        y={pt.successY}
                        width={barWidth}
                        height={successH}
                        rx="2"
                        fill="#10b981"
                        opacity="0.75"
                      />
                    )}
                    {pt.errors > 0 && (
                      <rect
                        x={barX}
                        y={pt.errorY}
                        width={barWidth}
                        height={errorH}
                        rx="2"
                        fill="#f43f5e"
                        opacity="0.9"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* 2. Wave (Spline) or Step Modes */}
          {chartStyle !== 'BARS' && (
            <>
              {/* SUCCESS AREA & LINE */}
              {(streamView === 'ALL' || streamView === 'SUCCESS') && chartData.successInWindow > 0 && (
                <>
                  <path 
                    d={chartData.areaSuccessPath} 
                    fill="url(#liveSuccessGradient)" 
                  />
                  <path 
                    d={chartData.lineSuccessPath} 
                    fill="none" 
                    stroke="#10b981" 
                    strokeWidth="2.0" 
                    strokeLinecap="round" 
                    strokeLinejoin="round" 
                    filter="url(#emeraldGlow)"
                  />
                </>
              )}

              {/* ERROR AREA & LINE (CRIMSON SPIKES) */}
              {(streamView === 'ALL' || streamView === 'ERRORS') && chartData.errorsInWindow > 0 && (
                <>
                  <path 
                    d={chartData.areaErrorPath} 
                    fill="url(#liveErrorGradient)" 
                  />
                  <path 
                    d={chartData.lineErrorPath} 
                    fill="none" 
                    stroke="#f43f5e" 
                    strokeWidth="2.2" 
                    strokeLinecap="round" 
                    strokeLinejoin="round" 
                    filter="url(#roseGlow)"
                  />
                </>
              )}
            </>
          )}

          {/* Peak Dots */}
          {chartData.peakPoints.map((p, idx) => (
            <g key={idx} transform={`translate(${p.x}, ${p.y})`}>
              <circle 
                r="6" 
                fill={p.isError ? '#f43f5e' : p.isMixed ? '#f59e0b' : '#10b981'} 
                opacity="0.4" 
                className="animate-ping" 
              />
              <circle 
                r="4" 
                fill={p.isError ? '#f43f5e' : p.isMixed ? '#f59e0b' : '#10b981'} 
                stroke="#08080a" 
                strokeWidth="2" 
              />
            </g>
          ))}

          {/* Live Pulsing Dot on Right Edge */}
          {chartData.points.length > 0 && isLiveStreaming && (
            <g transform={`translate(${chartData.points[chartData.points.length - 1].x}, ${
              chartData.latestHasErrors
                ? chartData.points[chartData.points.length - 1].errorY
                : chartData.latestHasSuccess
                  ? chartData.points[chartData.points.length - 1].successY
                  : chartData.baselineY
            })`}>
              <circle 
                r="7" 
                fill={chartData.latestHasErrors ? '#f43f5e' : '#10b981'} 
                opacity="0.5" 
                className="animate-ping" 
              />
              <circle 
                r="4.5" 
                fill={chartData.latestHasErrors ? '#f43f5e' : '#10b981'} 
                stroke="#0e0e11" 
                strokeWidth="2" 
              />
            </g>
          )}

          {/* Interactive Hover Laser Line & Node */}
          {activeHoverPoint && (
            <g>
              <line 
                x1={activeHoverPoint.x} 
                y1={chartData.paddingTop} 
                x2={activeHoverPoint.x} 
                y2={chartData.baselineY} 
                stroke="#71717a" 
                strokeWidth="1.2" 
                strokeDasharray="3 3" 
              />
              <circle 
                cx={activeHoverPoint.x} 
                cy={activeHoverPoint.errors > 0 && activeHoverPoint.success === 0 ? activeHoverPoint.errorY : activeHoverPoint.successY} 
                r="5.5" 
                fill={activeHoverPoint.errors > 0 ? '#f43f5e' : '#10b981'} 
                stroke="#ffffff" 
                strokeWidth="2.5" 
              />
            </g>
          )}
        </svg>

        {/* Bottom Time Axis Markers */}
        <div 
          className="absolute bottom-1 pointer-events-none flex items-center justify-between text-[10px] font-mono text-zinc-500"
          style={{ 
            left: `${chartData.paddingLeft}px`, 
            right: `${chartData.viewWidth - (chartData.paddingLeft + chartData.availWidth)}px` 
          }}
        >
          {chartData.xLabels.map((lbl, idx) => {
            const isLast = idx === chartData.xLabels.length - 1;
            return (
              <span 
                key={idx} 
                className={`transform -translate-x-1/2 ${
                  isLast 
                    ? chartData.latestHasErrors 
                      ? 'text-rose-400 font-bold' 
                      : 'text-emerald-400 font-bold' 
                    : ''
                }`}
              >
                {lbl.text}
              </span>
            );
          })}
        </div>
      </div>

      {/* ── FOOTER STATUS BAR ── */}
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 px-1">
        <div className="flex items-center gap-2">
          <Clock size={11} className="text-zinc-400" />
          <span>Move cursor over the waves to inspect exact seconds</span>
        </div>

        {chartData.latestHasErrors ? (
          <span className="text-rose-400 font-semibold flex items-center gap-1.5 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Active Error Traffic Spike Detected
          </span>
        ) : (
          <span className="text-emerald-400 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Normal Ingress Flow
          </span>
        )}
      </div>

    </div>
  );
}
