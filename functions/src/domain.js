export const STEP = 900000, SIX_HOURS = 24 * STEP;
export const CP_IDS = ['CP-001', 'CP-002', 'CP-003'];
export const DEFAULTS = { lossPercent: 5, minLossKw: 1, spikeRatio: 2.5, sustainedIntervals: 2, staleMinutes: 90, defaultTechnician: '' };
export const meterId = i => `EKM-${100001 + i}`;
export function buildDataset(anchor) {
    const end = Math.floor(anchor / STEP) * STEP;

    // The same anchor reproduces the same dataset.
    // A new refresh uses a new anchor and generates a new variation.
    let state = (
        Math.floor(anchor) ^
        Math.floor(anchor / 4294967296)
    ) >>> 0;

    if (!state) state = 123456789;

    const random = () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        return (state >>> 0) / 4294967296;
    };

    const integer = (minimum, maximum) =>
        minimum + Math.floor(random() * (maximum - minimum + 1));

    const choose = (values, count) => {
        const shuffled = [...values];

        for (let index = shuffled.length - 1; index > 0; index--) {
            const other = integer(0, index);
            [shuffled[index], shuffled[other]] =
                [shuffled[other], shuffled[index]];
        }

        return new Set(shuffled.slice(0, count));
    };

    // Under the default thresholds, these introduce up to:
    // 5 spikes + 3 communication failures + 1 coverage condition
    // + 2 checkpoint discrepancies = 11 conditions.
    const spikeCount = integer(0, 5);
    const offlineCount = integer(0, 3);
    const underReporting = random() < 0.65;
    const unmeteredLoad = random() < 0.65;

    const spikeMeters = choose(
        Array.from({ length: 40 }, (_, index) => index + 10),
        spikeCount,
    );

    // Keep communication failures on CP-003 so their associated
    // incomplete-coverage condition is confined to one checkpoint.
    const offlineMeters = choose(
        Array.from({ length: 50 }, (_, index) => index + 100),
        offlineCount,
    );

    const underReportingMeters = choose(
        Array.from({ length: 10 }, (_, index) => index),
        integer(4, 8),
    );

    const householdBases = Array.from(
        { length: 150 },
        () => 0.3 + random() * 1.15,
    );

    const spikeMultipliers = Array.from(
        { length: 150 },
        () => 4 + random() * 2,
    );

    const reportingFactor = 0.25 + random() * 0.2;
    const additionalLoadKw = 5 + random() * 7;

    const intervals = [];
    const histories = Array.from({ length: 150 }, () => []);
    const lastSeen = Array(150).fill(0);

    for (let n = 0; n < 192; n++) {
        const at = end - (191 - n) * STEP;
        const hour = (at / 3600000 + 2) % 24;

        const reference = [0, 0, 0];
        const readings = [];

        for (let i = 0; i < 150; i++) {
            const dailyPattern =
                0.6 +
                0.35 * Math.exp(-((hour - 7) ** 2) / 5) +
                0.55 * Math.exp(-((hour - 19) ** 2) / 9);

            const noise = 0.94 + random() * 0.12;

            let actual = householdBases[i] * dailyPattern * noise;

            if (n >= 188 && spikeMeters.has(i)) {
                actual *= spikeMultipliers[i];
            }

            const checkpointIndex = Math.floor(i / 50);
            reference[checkpointIndex] += actual;

            let reported =
                n >= 168 &&
                    underReporting &&
                    underReportingMeters.has(i)
                    ? actual * reportingFactor
                    : actual;

            if (n >= 184 && offlineMeters.has(i)) {
                reported = null;
            }

            if (reported !== null) lastSeen[i] = at;

            const powerKw = reported === null
                ? null
                : Number(reported.toFixed(4));

            readings.push({
                id: meterId(i),
                checkpointId: CP_IDS[checkpointIndex],
                powerKw,
            });

            histories[i].push({ at, powerKw });
        }

        if (n >= 168 && unmeteredLoad) {
            reference[1] += additionalLoadKw;
        }

        intervals.push({
            id: String(at),
            at,
            source: 'sample',
            meters: readings,
            checkpoints: reference.map((power, index) => ({
                id: CP_IDS[index],
                supplyKw: power / 0.97,
            })),
        });
    }

    const meters = histories.map((points, index) => ({
        id: meterId(index),
        householdId: `HH-${String(index + 1).padStart(3, '0')}`,
        location: `Sample household ${String(index + 1).padStart(3, '0')}`,
        checkpointId: CP_IDS[Math.floor(index / 50)],
        transformerId: 'TRF-001',
        source: 'sample',
        powerKw: points.at(-1).powerKw,
        at: end,
        lastSeenAt: lastSeen[index],
    }));

    return {
        // Different refreshes within the same 15-minute interval
        // receive different dataset identities.
        id: `sample-${end}-${Math.floor(anchor)}`,
        source: 'sample',
        end,
        meters,
        intervals,
        histories,
    };
}
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
export function evaluate(meters, intervals, config, now) {
    const sorted = [...intervals].sort((a, b) => a.at - b.at), recent = sorted.filter(x => x.at > now - SIX_HOURS && x.at <= now), latest = recent.at(-1), candidates = [], summaries = [], networks = [];
    const add = (key, type, checkpointId, id, severity, title, evidenceIds, metrics) => candidates.push({ id: key.replaceAll(':', '-'), type, checkpointId, meterId: id, severity, title, evidenceIds: [...new Set(evidenceIds)], metrics });
    if (!latest || now - latest.at > config.staleMinutes * 60000) {
        add('quality-stale', 'data_quality', null, null, 'warning', 'Fresh network readings are unavailable', latest ? [`intervals/${latest.id}`] : [], { lastReadingAt: latest?.at ?? null, detectedAt: now });
        return { candidates, summaries, networks, telemetryComplete: false, source: latest?.source ?? 'unavailable', coverage: 0, expectedHouseholds: meters.length, fresh: false };
    }
    for (const meter of meters) {
        const samples = recent.map(x => ({ id: x.id, at: x.at, power: x.meters.find(m => m.id === meter.id)?.powerKw ?? null }));
        const baseline = sorted.filter(x => x.at <= now - SIX_HOURS).map(x => x.meters.find(m => m.id === meter.id)?.powerKw).filter(x => typeof x === 'number').sort((a, b) => a - b);
        const baselineKw = baseline.length ? baseline[Math.floor(baseline.length / 2)] : null, tail = samples.slice(-config.sustainedIntervals), latestPower = samples.at(-1)?.power ?? null;
        summaries.push({ meterId: meter.id, checkpointId: meter.checkpointId, currentKw: latestPower, meanKw: mean(samples.filter(x => x.power !== null).map(x => x.power)), baselineKw, received: samples.filter(x => x.power !== null).length, expected: recent.length });
        if (now - meter.lastSeenAt > config.staleMinutes * 60000 || latestPower === null) {
            add(`telemetry:${meter.id}`, 'communication_failure', meter.checkpointId, meter.id, 'warning', 'Meter telemetry requires attention', [`meters/${meter.id}`, ...samples.slice(-2).map(s => `intervals/${s.id}`)], { lastSeenAt: meter.lastSeenAt, detectedAt: now });
        } else if (baselineKw > 0 && tail.length === config.sustainedIntervals && tail.every(x => x.power !== null && x.power / baselineKw >= config.spikeRatio)) {
            add(`spike:${meter.id}`, 'consumption_spike', meter.checkpointId, meter.id, 'warning', 'Sustained consumption spike', tail.map(x => `intervals/${x.id}`), { currentKw: latestPower, baselineKw, ratio: latestPower / baselineKw });
        }
    }
    for (const cp of CP_IDS) {
        const cpMeters = meters.filter(m => m.checkpointId === cp);
        const rows = recent.map(interval => {
            const supply = interval.checkpoints.find(x => x.id === cp)?.supplyKw, values = cpMeters.map(m => interval.meters.find(x => x.id === m.id)?.powerKw ?? null), complete = values.every(v => v !== null) && typeof supply === 'number', reported = values.reduce((s, v) => s + (v ?? 0), 0), loss = complete ? Math.max(0, supply * .97 - reported) : null;
            return { id: interval.id, complete, supply, reported, loss, percent: complete && supply > 0 ? loss / supply * 100 : null };
        });
        const tail = rows.slice(-config.sustainedIntervals), last = rows.at(-1), completeWindow = rows.length === 24 && rows.every(r => r.complete), lossEnergyKwh = completeWindow ? rows.reduce((s, r) => s + r.loss * .25, 0) : null;
        networks.push({ id: cp, householdCount: cpMeters.length, supplyKw: last?.supply ?? null, reportedKw: last?.complete ? last.reported : null, lossKw: last?.loss ?? null, lossPercent: last?.percent ?? null, lossEnergyKwh, completeIntervals: rows.filter(r => r.complete).length, expectedIntervals: 24 });
        if (tail.length === config.sustainedIntervals && tail.every(r => r.complete && r.loss >= config.minLossKw && r.percent >= config.lossPercent)) add(`loss:${cp}`, 'reporting_discrepancy', cp, null, 'critical', 'Unexplained checkpoint imbalance', tail.map(r => `intervals/${r.id}`), { lossKw: last.loss, percent: last.percent, lossEnergyKwh });
        if (!completeWindow) add(`quality:${cp}`, 'data_quality', cp, null, 'warning', 'Incomplete six-hour measurement coverage', recent.slice(-2).map(r => `intervals/${r.id}`), { receivedCompleteIntervals: rows.filter(r => r.complete).length, expectedIntervals: 24 });
    }
    return { candidates, summaries, networks, telemetryComplete: networks.every(n => n.reportedKw !== null), source: latest.source, coverage: summaries.length, expectedHouseholds: meters.length, fresh: true };
}
export const ACTIONS = ['check_meter', 'inspect_checkpoint', 'restore_telemetry', 'compare_intervals', 'review_baseline'];
export function validateAI(value, candidates) {
    if (!value || !Array.isArray(value.findings)) throw Error('Missing AI findings');
    const seen = new Set();
    for (const f of value.findings) {
        const source = candidates.find(c => c.id === f.candidateId);
        if (!source || seen.has(f.candidateId)) throw Error('Invalid or duplicate candidate reference'); seen.add(f.candidateId);
        if (!['review_recommended', 'insufficient_evidence'].includes(f.assessment) || !['normal', 'high'].includes(f.priority)) throw Error('Invalid assessment');
        if (!Array.isArray(f.evidenceIds) || !f.evidenceIds.length || !f.evidenceIds.every(id => source.evidenceIds.includes(id))) throw Error('Invalid evidence reference');
        if (!Array.isArray(f.actions) || !f.actions.length || !f.actions.every(a => ACTIONS.includes(a))) throw Error('Invalid action');
    }
    return value.findings;
}
export function allowedTransition(role, before, after) {
    const map = role === 'admin' ? { open: ['assigned', 'investigating', 'dismissed'], assigned: ['investigating', 'dismissed'], investigating: ['review', 'dismissed'], review: ['investigating', 'confirmed', 'dismissed', 'resolved'], confirmed: ['resolved'], dismissed: ['open'], resolved: ['open'] } : { assigned: ['investigating'], investigating: ['review'] };
    return (map[before] ?? []).includes(after);
}
