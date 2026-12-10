import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shibei-feedback-'));
process.env.SHIBEI_DATA_DIR = dataDir;

const engine = await import('../server/radarEngine.ts');
const {
  recordFeedbackVote,
  getFeedbackDeltasSnapshot,
  flushFeedbackDeltas,
  reloadFeedbackDeltas,
} = engine;

after(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('feedback deltas', () => {
  it('投票状态迁移数值正确', () => {
    recordFeedbackVote('t1', 'valid');
    let snap = getFeedbackDeltasSnapshot();
    assert.deepEqual(snap['t1'], { validDelta: 1, expiredDelta: 0 });

    recordFeedbackVote('t1', 'expired', 'valid');
    snap = getFeedbackDeltasSnapshot();
    assert.deepEqual(snap['t1'], { validDelta: 0, expiredDelta: 1 });

    recordFeedbackVote('t1', null, 'expired');
    snap = getFeedbackDeltasSnapshot();
    assert.equal(snap['t1'], undefined, '撤销到全零应移除记录');
  });

  it('同票重复提交为幂等（先减后加）', () => {
    recordFeedbackVote('t2', 'valid');
    recordFeedbackVote('t2', 'valid', 'valid');
    assert.equal(getFeedbackDeltasSnapshot()['t2'].validDelta, 1);
  });

  it('累加不会低于 0', () => {
    recordFeedbackVote('t3', null, 'valid');
    const snap = getFeedbackDeltasSnapshot()['t3'];
    assert.ok(snap === undefined || snap.validDelta === 0);
  });

  it('落盘后重启可恢复', () => {
    recordFeedbackVote('persist-me', 'valid');
    recordFeedbackVote('persist-me', 'valid');
    flushFeedbackDeltas();

    const file = path.join(dataDir, 'feedback-deltas.json');
    assert.ok(fs.existsSync(file));
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    const row = disk.find((r: { itemId: string }) => r.itemId === 'persist-me');
    assert.equal(row.validDelta, 2);

    reloadFeedbackDeltas();
    assert.equal(getFeedbackDeltasSnapshot()['persist-me'].validDelta, 2);
  });

  it('全零条目不写入文件', () => {
    const file = path.join(dataDir, 'feedback-deltas.json');
    flushFeedbackDeltas();
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(
      disk.every((r: { validDelta: number; expiredDelta: number }) => r.validDelta + r.expiredDelta > 0)
    );
  });

  it('损坏文件降级后仍可继续投票', () => {
    fs.writeFileSync(path.join(dataDir, 'feedback-deltas.json'), 'broken', 'utf8');
    reloadFeedbackDeltas();
    assert.equal(Object.keys(getFeedbackDeltasSnapshot()).length, 0);
    recordFeedbackVote('after-corrupt', 'expired');
    assert.equal(getFeedbackDeltasSnapshot()['after-corrupt'].expiredDelta, 1);
  });

  it('过滤非法条目', () => {
    fs.writeFileSync(
      path.join(dataDir, 'feedback-deltas.json'),
      JSON.stringify([
        { itemId: '', validDelta: 5 },
        { itemId: 'good', validDelta: 3, expiredDelta: 1 },
        { itemId: 'neg', validDelta: -2, expiredDelta: 0 },
        { itemId: 'zero', validDelta: 0, expiredDelta: 0 },
        'garbage',
        null,
      ]),
      'utf8'
    );
    reloadFeedbackDeltas();
    const snap = getFeedbackDeltasSnapshot();
    assert.deepEqual(Object.keys(snap), ['good']);
    assert.deepEqual(snap['good'], { validDelta: 3, expiredDelta: 1 });
  });
});