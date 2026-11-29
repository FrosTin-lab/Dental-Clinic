import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addDays, eachSlot, inDateRange, nowHm, todayStr, toHm, toMin, weekdayOf,
} from '../src/domain/time.js';
import { buildSlots, generateShifts } from '../src/domain/schedule.js';
import { canPatientCancel, canTransition, canMarkNoShow } from '../src/domain/appointment.js';
import { computePayable, lineAmount, reversalAmount } from '../src/domain/billing.js';
import { canPatientConfirmPlan, planStatusAfterVisit } from '../src/domain/plan.js';
import { roleCan } from '../src/domain/permissions.js';

test('时区日期与时间工具', () => {
  const date = new Date('2026-11-16T13:30:00.000Z'); // 北京时间 21:30
  assert.equal(todayStr('Asia/Shanghai', date), '2026-11-16');
  assert.equal(nowHm('Asia/Shanghai', date), '21:30');
  assert.equal(addDays('2026-11-16', 1), '2026-11-17');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(weekdayOf('2026-11-16'), 1); // 周一
  assert.equal(weekdayOf('2026-11-22'), 7); // 周日
  assert.equal(toMin('08:30'), 510);
  assert.equal(toHm(510 + 30), '09:00');
  assert.deepEqual(eachSlot('08:30', '10:00', 30), ['08:30', '09:00', '09:30']);
  assert.equal(inDateRange('2026-11-16', '2026-11-01', '2026-11-30'), true);
});

test('排班模板生成值班表', () => {
  const template = {
    id: 1, doctor_id: 4, store_id: 1, weekday: 1, period: 'AM',
    start_time: '08:30', end_time: '12:00', slot_minutes: 30,
    effective_from: '2026-11-01', effective_to: '2026-11-30', status: 'active',
  };
  const shifts = generateShifts(template, '2026-11-16', '2026-11-23');
  assert.equal(shifts.length, 2);
  assert.deepEqual(shifts.map((s) => s.date), ['2026-11-16', '2026-11-23']);
  assert.equal(shifts[0].startTime, '08:30');
  assert.equal(generateShifts({ ...template, status: 'disabled' }, '2026-11-16', '2026-11-23').length, 0);
});

test('可约时段计算：已过 / 已约 / 可约', () => {
  const slots = buildSlots({
    date: '2026-11-16',
    startTime: '08:30',
    endTime: '10:00',
    slotMinutes: 30,
    bookedTimes: ['09:00'],
    nowDate: '2026-11-16',
    nowTime: '08:45',
  });
  assert.deepEqual(slots.map((s) => s.status), ['past', 'booked', 'available']);
});

test('预约状态机', () => {
  assert.equal(canTransition('pending', 'confirmed'), true);
  assert.equal(canTransition('pending', 'completed'), false);
  assert.equal(canTransition('confirmed', 'checked_in'), true);
  assert.equal(canTransition('checked_in', 'in_progress'), true);
  assert.equal(canTransition('in_progress', 'completed'), true);
  assert.equal(canTransition('completed', 'cancelled'), false);
  assert.equal(canTransition('cancelled', 'confirmed'), false);
});

test('患者取消需提前 1 小时', () => {
  assert.equal(canPatientCancel({
    date: '2026-11-17', startTime: '10:00', nowDate: '2026-11-16', nowTime: '09:00', limitHours: 1,
  }), true);
  assert.equal(canPatientCancel({
    date: '2026-11-16', startTime: '10:00', nowDate: '2026-11-16', nowTime: '09:30', limitHours: 1,
  }), false);
  assert.equal(canPatientCancel({
    date: '2026-11-16', startTime: '10:00', nowDate: '2026-11-16', nowTime: '09:00', limitHours: 1,
  }), true);
});

test('未到标记只在时段结束之后', () => {
  assert.equal(canMarkNoShow('confirmed', '2026-11-16', '10:00', '2026-11-16', '10:20'), true);
  assert.equal(canMarkNoShow('confirmed', '2026-11-16', '10:00', '2026-11-16', '09:50'), false);
  assert.equal(canMarkNoShow('cancelled', '2026-11-16', '10:00', '2026-11-16', '10:20'), false);
});

test('收费金额计算', () => {
  assert.equal(computePayable(100000, 10000), 90000);
  assert.equal(computePayable(100000, 200000), 0);
  assert.equal(lineAmount(38000, 2), 76000);
  assert.equal(reversalAmount(58000), -58000);
});

test('高风险方案确认规则', () => {
  assert.deepEqual(canPatientConfirmPlan({ status: 'draft', requiresConsent: true, hasConsent: false }), {
    ok: false, reason: '含高风险项目，请先阅读并勾选知情同意',
  });
  assert.equal(canPatientConfirmPlan({ status: 'draft', requiresConsent: false, hasConsent: false }).ok, true);
  assert.equal(canPatientConfirmPlan({ status: 'agreed', requiresConsent: false, hasConsent: true }).ok, false);
  assert.equal(planStatusAfterVisit({ currentStatus: 'agreed', completedStep: 1, totalSteps: 2 }), 'active');
  assert.equal(planStatusAfterVisit({ currentStatus: 'active', completedStep: 2, totalSteps: 2 }), 'completed');
});

test('角色权限矩阵', () => {
  assert.equal(roleCan('admin', 'settings.write'), true);
  assert.equal(roleCan('admin', 'template.write.all'), true);
  assert.equal(roleCan('front', 'template.write.all'), false);
  assert.equal(roleCan('front', 'dashboard.front'), true);
  assert.equal(roleCan('doctor', 'record.write.own'), true);
  assert.equal(roleCan('doctor', 'bill.reverse.all'), false);
  assert.equal(roleCan('patient', 'appointment.cancel.own'), true);
  assert.equal(roleCan('patient', 'record.read.own'), true);
});
