import { describe, expect, it } from 'vitest';
import { splitAlertUpdates } from './pedagogical-alerts';

describe('splitAlertUpdates', () => {
  const content = { kind: 'K', severity: 'HIGH', classId: 'c1', studentId: null, questionKey: null, title: 'T', detail: '40%', recommendation: 'R', metric: 40 };
  const rows = ['a', 'b', 'c'].map((id) => ({ id, ...content }));
  const now = new Date();

  it('junta só os alertas em que muda apenas o lastSeenAt', () => {
    const result = splitAlertUpdates(rows, [
      { id: 'a', data: { ...content, lastSeenAt: now } },
      { id: 'b', data: { ...content, detail: '35%', metric: 35, lastSeenAt: now } },
      { id: 'c', data: { status: 'RESOLVED', autoResolved: true, closedAt: now, history: [] } },
    ]);
    expect(result.touched).toEqual(['a']);
    expect(result.changed.map((u) => u.id)).toEqual(['b', 'c']);
  });
});
