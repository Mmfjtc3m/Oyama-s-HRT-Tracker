import React, { useMemo, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import { Ester, SimulationResult, interpolateConcentration_Adjunct } from '../domain';
import { esterName } from '../utils/regimenText';
import { monotonePath } from '../utils/chartGeometry';
import { formatDate } from '../utils/helpers';
import { useElementSize } from '../hooks/useElementSize';

/**
 * A small plot for a modeled adjunct the main chart has no room for: the main
 * chart draws the primary hormone plus one adjunct (CPA when present), so a
 * second adjunct such as oral progesterone would otherwise be logged and
 * modeled but never shown. Same simulation, same ng/mL, a 7-day window
 * centred on now, past "now" dashed like the main chart's ahead part.
 */
const AdjunctMiniChart: React.FC<{
    sim: SimulationResult | null;
    ester: Ester;
    isDarkMode?: boolean;
}> = ({ sim, ester, isDarkMode = false }) => {
    const { t, lang } = useTranslation();
    const [plotEl, setPlotEl] = useState<HTMLDivElement | null>(null);
    const { width } = useElementSize(plotEl);
    const height = 150;

    const nowH = Date.now() / 3600000;
    const { past, ahead, yMax, t0, t1, nowVal } = useMemo(() => {
        const empty = {
            past: [] as [number, number][],
            ahead: [] as [number, number][],
            yMax: 1,
            t0: 0,
            t1: 1,
            nowVal: null as number | null,
        };
        if (!sim || sim.timeH.length === 0) return empty;
        const conc = sim.adjunctConc?.[ester];
        if (!conc) return empty;
        const lo = Math.max(sim.timeH[0], nowH - 3.5 * 24);
        const hi = Math.min(sim.timeH[sim.timeH.length - 1], nowH + 3.5 * 24);
        const pastPts: [number, number][] = [];
        const aheadPts: [number, number][] = [];
        let max = 0;
        for (let i = 0; i < sim.timeH.length; i++) {
            const h = sim.timeH[i];
            if (h < lo || h > hi) continue;
            const v = conc[i] ?? 0;
            if (v > max) max = v;
            (h <= nowH ? pastPts : aheadPts).push([h, v]);
        }
        const nowV = interpolateConcentration_Adjunct(sim, ester, nowH);
        if (nowV !== null) {
            pastPts.push([nowH, nowV]);
            if (aheadPts.length) aheadPts.unshift([nowH, nowV]);
            if (nowV > max) max = nowV;
        }
        return { past: pastPts, ahead: aheadPts, yMax: max > 0 ? max * 1.15 : 1, t0: lo, t1: hi, nowVal: nowV };
        // nowH changes every render; the window only needs to be right to the hour.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sim, ester, Math.floor(nowH)]);

    if (!sim || (past.length === 0 && ahead.length === 0)) return null;

    const mL = 40;
    const mR = 8;
    const mT = 10;
    const mB = 22;
    const plotW = Math.max(0, width - mL - mR);
    const plotH = height - mT - mB;
    const X = (h: number) => mL + (t1 === t0 ? 0 : ((h - t0) / (t1 - t0)) * plotW);
    const Y = (v: number) => mT + plotH - (v / yMax) * plotH;
    const path = (pts: [number, number][]) =>
        pts.length > 1
            ? monotonePath(
                  pts.map(p => X(p[0])),
                  pts.map(p => Y(p[1])),
              )
            : '';

    const line = isDarkMode ? '#a7a49e' : '#838078';
    const grid = isDarkMode ? '#2c2a26' : '#eeedea';
    const axis = isDarkMode ? '#a7a49e' : '#6b6860';
    const ticks = [0, yMax / 2, yMax];
    const fmt = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1));

    return (
        <div className="mt-6">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-medium text-[var(--text-muted)]">
                    {esterName(ester, t)} · {t('status.estimate_short')}
                </p>
                {nowVal !== null && (
                    <p className="text-xs tabular-nums text-[var(--text-muted)]">{nowVal.toFixed(1)} ng/mL</p>
                )}
            </div>
            <div ref={setPlotEl} className="w-full" style={{ height }}>
                {width > 0 && (
                    <svg width={width} height={height} role="img" aria-label={`${esterName(ester, t)} ng/mL`}>
                        {ticks.map(v => (
                            <g key={v}>
                                <line x1={mL} x2={mL + plotW} y1={Y(v)} y2={Y(v)} stroke={grid} strokeWidth={1} />
                                <text x={mL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill={axis}>
                                    {fmt(v)}
                                </text>
                            </g>
                        ))}
                        {nowH >= t0 && nowH <= t1 && (
                            <line
                                x1={X(nowH)}
                                x2={X(nowH)}
                                y1={mT}
                                y2={mT + plotH}
                                stroke={axis}
                                strokeWidth={1}
                                strokeDasharray="2 3"
                                opacity={0.6}
                            />
                        )}
                        <path d={path(past)} fill="none" stroke={line} strokeWidth={2} />
                        <path
                            d={path(ahead)}
                            fill="none"
                            stroke={line}
                            strokeWidth={2}
                            strokeDasharray="5 4"
                            opacity={0.7}
                        />
                        {nowVal !== null && nowH >= t0 && nowH <= t1 && (
                            <circle cx={X(nowH)} cy={Y(nowVal)} r={3.5} fill={line} />
                        )}
                        <text x={mL} y={height - 6} fontSize={11} fill={axis}>
                            {formatDate(new Date(t0 * 3600000), lang)}
                        </text>
                        <text x={mL + plotW} y={height - 6} textAnchor="end" fontSize={11} fill={axis}>
                            {formatDate(new Date(t1 * 3600000), lang)}
                        </text>
                    </svg>
                )}
            </div>
        </div>
    );
};

export default AdjunctMiniChart;
