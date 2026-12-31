import { describe, expect, it } from 'vitest';
import { Ester, Route, type DoseEvent } from '../src/domain';
import { eventsForPlanItem, planStatus, regimensFromPlan, type PlanItem } from '../src/utils/plan';
import { reminderTimes } from '../src/utils/reminderTimes';
import { planToCalendar } from '../src/utils/planCalendar';

// The same drug twice in the plan at different amounts: progesterone
// 100 mg in the morning and 200 mg in the evening, each once a day.
const morning: PlanItem = {
    id: 'p4-am',
    route: Route.oral,
    ester: Ester.P4,
    doseMG: 100,
    extras: {},
    everyDays: 1,
    timesPerDay: 1,
};
const evening: PlanItem = { ...morning, id: 'p4-pm', doseMG: 200 };
const plan = [morning, evening];

const dose = (mg: number, h: number): DoseEvent => ({
    id: `e-${mg}-${h}`,
    route: Route.oral,
    ester: Ester.P4,
    doseMG: mg,
    extras: {},
    timeH: new Date(2026, 11, 31, h).getTime() / 3600000,
});
const noon = new Date(2026, 11, 31, 12).getTime() / 3600000;

describe('the same drug twice in the plan', () => {
    it('logging the morning 100 mg does not mark the evening 200 mg taken', () => {
        const events = [dose(100, 8)];
        expect(planStatus(morning, events, noon, 0, plan).kind).toBe('taken');
        expect(planStatus(evening, events, noon, 0, plan)).toEqual({ kind: 'due', done: 0, total: 1 });
    });

    it('logging the evening 200 mg does not mark the morning 100 mg taken', () => {
        const events = [dose(200, 8)];
        expect(planStatus(evening, events, noon, 0, plan).kind).toBe('taken');
        expect(planStatus(morning, events, noon, 0, plan).kind).toBe('due');
    });

    it('both logged reads as both taken', () => {
        const events = [dose(100, 8), dose(200, 11)];
        expect(planStatus(morning, events, noon, 0, plan).kind).toBe('taken');
        expect(planStatus(evening, events, noon, 0, plan).kind).toBe('taken');
    });

    it('a dose near one amount belongs to that item', () => {
        expect(eventsForPlanItem(morning, plan, [dose(90, 8)])).toHaveLength(1);
        expect(eventsForPlanItem(evening, plan, [dose(90, 8)])).toHaveLength(0);
    });

    it('a single item still counts a dose of any amount, as before', () => {
        expect(planStatus(morning, [dose(300, 8)], noon, 0, [morning]).kind).toBe('taken');
    });

    it('each item becomes its own regimen at its own amount', () => {
        const regimens = regimensFromPlan(plan, [dose(100, 8)], noon);
        expect(regimens.map(r => r.doseMG).sort()).toEqual([100, 200]);
        expect(new Set(regimens.map(r => r.key)).size).toBe(2);
    });

    it('reminders keep the evening one after the morning dose is logged', () => {
        const now = new Date(2026, 11, 31, 12).getTime();
        const times = reminderTimes(plan, [dose(100, 8)], { 'p4-am': 8 * 60, 'p4-pm': 21 * 60 }, now);
        expect(times).toContain(new Date(2026, 11, 31, 21).getTime() / 1000);
        expect(times).not.toContain(new Date(2026, 11, 31, 8).getTime() / 1000);
    });

    it('the calendar file gives each item its own series', () => {
        const ics = planToCalendar(
            plan,
            [],
            { title: i => `P4 ${i.doseMG} mg`, note: 'log it' },
            new Date(2026, 11, 31, 6).getTime(),
        );
        expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
        expect(ics).toContain('UID:plan-p4-am-0@oyama-tracker');
        expect(ics).toContain('UID:plan-p4-pm-0@oyama-tracker');
    });
});

import { draftToItem, freshDraft, itemToDraft, normalizePlanItem, sanitizePlanNote, PLAN_NOTE_MAX } from '../src/utils/plan';

describe('plan item note', () => {
    it('keeps a note through draft, item and back', () => {
        const draft = { ...freshDraft(Route.oral, Ester.P4), dose: '100', note: '早上服用1顆' };
        const item = draftToItem(draft, 'p4-am')!;
        expect(item.note).toBe('早上服用1顆');
        expect(itemToDraft(item).note).toBe('早上服用1顆');
    });

    it('old data without a note still loads, with no note', () => {
        const item = normalizePlanItem({ ...morning });
        expect(item).not.toBeNull();
        expect(item!.note).toBeUndefined();
    });

    it('normalize keeps and cleans a note, drops junk', () => {
        expect(normalizePlanItem({ ...morning, note: '  晚上服用2顆\n' })!.note).toBe('晚上服用2顆');
        expect(normalizePlanItem({ ...morning, note: 42 })!.note).toBeUndefined();
        expect(normalizePlanItem({ ...morning, note: '   ' })!.note).toBeUndefined();
        expect(sanitizePlanNote('x'.repeat(200))).toHaveLength(PLAN_NOTE_MAX);
    });

    it('clearing the note removes the field', () => {
        const item = draftToItem({ ...freshDraft(Route.oral, Ester.P4), dose: '200', note: '  ' }, 'p4-pm')!;
        expect('note' in item).toBe(false);
    });
});
